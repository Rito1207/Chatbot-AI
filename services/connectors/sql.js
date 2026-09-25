// ═══════════════════════════════════════════════════════════════
// 🗄️ SQL ХОЛБОГЧ — API ОГТ БАЙХГҮЙ СИСТЕМД
// ═══════════════════════════════════════════════════════════════
//
// БОДИТ БАЙДАЛ:
//   Монголын жижиг, дунд зээлийн газруудын нэлээд нь API-гүй.
//   Тэдэнд байдаг зүйл бол:
//
//     • MSSQL сан + Delphi/C# дэлгэцийн програм
//     • MySQL сан + PHP админ хуудас
//     • Oracle сан + Java систем
//     • Excel/Access (энэ тохиолдолд file холбогч)
//
//   "API бичээд өг" гэж шаардвал тэд ХЭЗЭЭ Ч хийхгүй — тэдэнд
//   програмист байхгүй. Тиймээс бид ӨӨРСДӨӨ тэдний сан руу
//   ЗӨВХӨН УНШИХ эрхээр холбогдоно.
//
// ───────────────────────────────────────────────────────────────
// ⚠️ АЮУЛГҮЙ БАЙДАЛ
//
//   1. Байгууллагаас ЗӨВХӨН УНШИХ (SELECT) эрхтэй хэрэглэгч авна.
//      Бичих эрх ОГТ шаардлагагүй — бид тэдний санг өөрчлөхгүй.
//
//   2. Query-г тохиргоонд бичнэ. Хэрэглэгчийн бичсэн текстийг
//      ХЭЗЭЭ Ч query дотор нийлүүлэхгүй — зөвхөн параметрээр
//      дамжуулна (SQL injection-оос хамгаална).
//
//   3. Бичих үйлдлийг (сунгалт, хаалт) анхдагчаар ХОРИГЛОНО.
//      Байгууллага зөвшөөрвөл `allowWrites: true` гэж тохируулна.
// ═══════════════════════════════════════════════════════════════

const mapping = require('./mapping');
const schema = require('./schema');

// ═══════════════════════════════════════════════════════════════
// ДРАЙВЕРУУД — хэрэгтэй үед нь л ачаална
// ═══════════════════════════════════════════════════════════════
// Бүх драйверыг урьдчилж суулгах шаардлагагүй. Байгууллага MySQL
// ашигладаг бол зөвхөн mysql2 суулгана.
const DRIVERS = {
  postgres:   { pkg: 'pg',            install: 'npm i pg' },
  postgresql: { pkg: 'pg',            install: 'npm i pg' },
  mysql:      { pkg: 'mysql2/promise', install: 'npm i mysql2' },
  mariadb:    { pkg: 'mysql2/promise', install: 'npm i mysql2' },
  mssql:      { pkg: 'mssql',         install: 'npm i mssql' },
  sqlserver:  { pkg: 'mssql',         install: 'npm i mssql' },
  oracle:     { pkg: 'oracledb',      install: 'npm i oracledb' },
  sqlite:     { pkg: 'better-sqlite3', install: 'npm i better-sqlite3' }
};

function loadDriver(kind) {
  const d = DRIVERS[String(kind || '').toLowerCase()];
  if (!d) {
    throw new Error(
      `Танихгүй өгөгдлийн сангийн төрөл: "${kind}". ` +
      `Боломжтой: ${Object.keys(DRIVERS).join(', ')}`);
  }
  try {
    return require(d.pkg);
  } catch (err) {
    throw new Error(
      `${kind} драйвер суулгаагүй байна. Дараах командыг ажиллуулна уу:\n  ${d.install}`);
  }
}

// ═══════════════════════════════════════════════════════════════
// НЭРТЭЙ ПАРАМЕТРИЙГ ДРАЙВЕРИЙН ХЭЛБЭРТ ХӨРВҮҮЛЭХ
// ═══════════════════════════════════════════════════════════════
// Тохиргоонд бүх сангийн хувьд ИЖИЛ бичнэ:
//     SELECT * FROM loans WHERE customer_id = :customerId
//
// Драйвер бүр өөр хэлбэр шаарддаг тул энд хөрвүүлнэ:
//     pg      → $1
//     mysql   → ?
//     mssql   → @customerId
//     oracle  → :customerId  (өөрчлөхгүй)
function bindParams(sql, params, dialect) {
  const used = [];
  const values = [];

  const converted = sql.replace(/:([a-zA-Z_][\w]*)/g, (m, name) => {
    const value = params[name];
    switch (dialect) {
      case 'pg':
        values.push(value);
        return '$' + values.length;
      case 'mysql':
        values.push(value);
        return '?';
      case 'mssql':
        if (!used.includes(name)) used.push(name);
        return '@' + name;
      default:                       // oracle
        if (!used.includes(name)) used.push(name);
        return m;
    }
  });

  return { sql: converted, values, named: used };
}

// ═══════════════════════════════════════════════════════════════
// 🗄️ SQL ХОЛБОГЧ
// ═══════════════════════════════════════════════════════════════
class SqlConnector {
  constructor(config = {}) {
    this.config = config;
    this.type = 'sql';
    this.name = config.name || ('SQL/' + config.driver);
    this.driverKind = String(config.driver || '').toLowerCase();
    this.map = config.map || {};
    this.dateOrder = config.dateOrder || 'DMY';
    this.queries = config.queries || {};
    this.allowWrites = config.allowWrites === true;
    this.timeout = config.timeout || 8000;
    this.pool = null;
    this.lastReport = null;

    if (!this.driverKind) throw new Error('sql холбогчид driver шаардлагатай');
    if (!this.queries.searchCustomer || !this.queries.customerLoans) {
      throw new Error(
        'sql холбогчид дор хаяж searchCustomer ба customerLoans query шаардлагатай');
    }

    this.dialect =
      /postgres/.test(this.driverKind) ? 'pg' :
      /mysql|mariadb/.test(this.driverKind) ? 'mysql' :
      /mssql|sqlserver/.test(this.driverKind) ? 'mssql' :
      /sqlite/.test(this.driverKind) ? 'mysql' :   // ? тэмдэглэгээ ижил
      'oracle';
  }

  // ── Холболтын сан үүсгэх (нэг удаа) ─────────────────────────
  async _connect() {
    if (this.pool) return this.pool;
    const drv = loadDriver(this.driverKind);
    const c = this.config.connection || {};

    switch (this.dialect) {
      case 'pg':
        this.pool = new drv.Pool({
          host: c.host, port: c.port || 5432, database: c.database,
          user: c.user, password: c.password,
          ssl: c.ssl ? { rejectUnauthorized: c.rejectUnauthorized !== false } : false,
          max: c.poolSize || 4,
          connectionTimeoutMillis: this.timeout,
          ...(c.connectionString ? { connectionString: c.connectionString } : {})
        });
        break;

      case 'mysql':
        if (/sqlite/.test(this.driverKind)) {
          this.pool = new drv(c.file || c.database, { readonly: !this.allowWrites });
        } else {
          this.pool = await drv.createPool({
            host: c.host, port: c.port || 3306, database: c.database,
            user: c.user, password: c.password,
            connectionLimit: c.poolSize || 4,
            connectTimeout: this.timeout,
            charset: c.charset || 'utf8mb4',
            ssl: c.ssl || undefined
          });
        }
        break;

      case 'mssql':
        this.pool = await new drv.ConnectionPool({
          server: c.host, port: c.port || 1433, database: c.database,
          user: c.user, password: c.password,
          options: {
            encrypt: c.encrypt !== false,
            trustServerCertificate: c.trustServerCertificate === true,
            instanceName: c.instance || undefined
          },
          pool: { max: c.poolSize || 4 },
          connectionTimeout: this.timeout,
          requestTimeout: this.timeout
        }).connect();
        this._mssql = drv;
        break;

      case 'oracle':
        this.pool = await drv.createPool({
          user: c.user, password: c.password,
          connectString: c.connectString || `${c.host}:${c.port || 1521}/${c.database}`,
          poolMax: c.poolSize || 4
        });
        this._oracle = drv;
        break;
    }
    return this.pool;
  }

  // ── Query ажиллуулах ────────────────────────────────────────
  async query(name, params = {}) {
    const raw = this.queries[name];
    if (!raw) {
      const err = new Error(`"${name}" query тохируулаагүй байна`);
      err.code = 'not_configured';
      throw err;
    }

    // ⚠️ Бичих үйлдлийг шалгана
    if (!this.allowWrites && /^\s*(insert|update|delete|drop|alter|truncate|merge)\b/i.test(raw)) {
      const err = new Error(
        'Энэ холболт зөвхөн уншихаар тохируулагдсан. ' +
        'Бичих бол allowWrites: true болгоно уу.');
      err.code = 'forbidden';
      throw err;
    }

    await this._connect();
    const { sql, values, named } = bindParams(raw, params, this.dialect);

    switch (this.dialect) {
      case 'pg': {
        const r = await this.pool.query(sql, values);
        return r.rows;
      }
      case 'mysql': {
        if (/sqlite/.test(this.driverKind)) {
          return this.pool.prepare(sql).all(...values);
        }
        const [rows] = await this.pool.query(sql, values);
        return rows;
      }
      case 'mssql': {
        const req = this.pool.request();
        for (const n of named) req.input(n, params[n]);
        const r = await req.query(sql);
        return r.recordset || [];
      }
      case 'oracle': {
        const conn = await this.pool.getConnection();
        try {
          const binds = {};
          for (const n of named) binds[n] = params[n];
          const r = await conn.execute(sql, binds, {
            outFormat: this._oracle.OUT_FORMAT_OBJECT
          });
          return r.rows || [];
        } finally {
          await conn.close();
        }
      }
    }
    return [];
  }

  // ═══════════════════════════════════════════════════════════
  // СТАНДАРТ ҮЙЛДЛҮҮД
  // ═══════════════════════════════════════════════════════════
  async searchCustomer(q) {
    // ⚠️ Хэрэглэгчийн бичсэн текст ЗӨВХОН параметрээр орно.
    //    Query дотор шууд нийлүүлэхгүй.
    const rows = await this.query('searchCustomer', {
      query: q,
      phone: schema.toPhone(q) || q,
      register: String(q).toUpperCase()
    });
    if (!rows.length) return null;

    const { value, report } = mapping.mapObject(
      rows[0], schema.CUSTOMER_FIELDS, this.map.customer || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'searchCustomer', raw: rows[0], report };
    return (value.name || value.customer_id) ? value : null;
  }

  async getCustomerLoans(customerId) {
    const rows = await this.query('customerLoans', { customerId });
    const { values, reports } = mapping.mapList(
      rows, schema.LOAN_FIELDS, this.map.loan || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'customerLoans', raw: rows[0], report: reports[0] };
    return values;
  }

  async getLoanDetails(loanNumber) {
    if (!this.queries.loanDetail) return null;
    const rows = await this.query('loanDetail', { loanNumber });
    if (!rows.length) return null;

    const { value, report } = mapping.mapObject(
      rows[0], schema.LOAN_FIELDS, this.map.loan || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'loanDetail', raw: rows[0], report };
    return value;
  }

  // ── Бичих үйлдлүүд ──────────────────────────────────────────
  // Ихэнх байгууллага бидэнд бичих эрх өгөхгүй. Тэр тохиолдолд
  // хүсэлт chatbot-ийн ӨӨРИЙН санд бүртгэгдэж, ажилтан харна.
  async submitExtension(data) {
    if (!this.queries.submitExtension) {
      const err = new Error('Энэ холболт сунгалт бүртгэх боломжгүй');
      err.code = 'not_configured';
      throw err;
    }
    await this.query('submitExtension', data);
    return { success: true, source: 'sql' };
  }

  async submitClosure(data) {
    if (!this.queries.submitClosure) {
      const err = new Error('Энэ холболт хаалт бүртгэх боломжгүй');
      err.code = 'not_configured';
      throw err;
    }
    await this.query('submitClosure', data);
    return { success: true, source: 'sql' };
  }

  async submitApplication(data) {
    if (!this.queries.submitApplication) {
      const err = new Error('Энэ холболт хүсэлт бүртгэх боломжгүй');
      err.code = 'not_configured';
      throw err;
    }
    await this.query('submitApplication', data);
    return { success: true, source: 'sql' };
  }

  async getOrganizationProfile() {
    if (!this.queries.organization) return null;
    const rows = await this.query('organization', {});
    return rows.length ? { products: rows } : null;
  }

  async healthCheck() {
    try {
      await this._connect();
      const probe = this.queries.health ||
        (this.dialect === 'oracle' ? 'SELECT 1 FROM DUAL' : 'SELECT 1');
      const saved = this.queries.health;
      this.queries.health = probe;
      await this.query('health', {});
      if (saved === undefined) delete this.queries.health;
      return { healthy: true };
    } catch (err) {
      return { healthy: false, error: err.message };
    }
  }

  async close() {
    if (!this.pool) return;
    try {
      if (typeof this.pool.end === 'function') await this.pool.end();
      else if (typeof this.pool.close === 'function') await this.pool.close();
    } catch (e) { /* хаах үед алдаа чухал биш */ }
    this.pool = null;
  }
}

module.exports = { SqlConnector, DRIVERS, bindParams, loadDriver };
