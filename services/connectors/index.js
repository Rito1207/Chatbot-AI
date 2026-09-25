// ═══════════════════════════════════════════════════════════════
// 🔗 CONNECTORS — БҮРТГЭЛ ба ТЭСВЭРЛЭХ ЧАДВАР
// ═══════════════════════════════════════════════════════════════
//
// Байгууллага бүр өөрийн системтэй. Энэ файл нь:
//   1. Тохиргооноос ЗӨВ холбогчийг сонгоно
//   2. Байгууллага бүрд нэг л удаа үүсгэж кэшлэнэ
//   3. Дахин оролдох, circuit breaker-ээр хамгаална
//
// ───────────────────────────────────────────────────────────────
// ТОХИРГООНЫ ЖИШЭЭ (`tenants.connector_config` баганад хадгална)
//
//   { "type": "rest", "baseUrl": "https://api.company.mn",
//     "auth": { "type": "bearer", "token": "…" } }
//
//   { "type": "sql", "driver": "mssql",
//     "connection": { "host": "10.0.0.5", "database": "LoanDB", … },
//     "queries": { "searchCustomer": "SELECT … WHERE utas = :query" } }
//
//   { "type": "exec", "command": "php", "args": ["/opt/bridge.php"] }
//
//   { "type": "native" }        ← таны loanCorpAPI (анхдагч)
//
// ⚠️ Байгууллага бүрд ТУСДАА circuit breaker. А компанийн сервер
//    унтарахад Б компани хэвийн үргэлжилнэ.
// ═══════════════════════════════════════════════════════════════

const { RestConnector } = require('./rest');
const { SqlConnector } = require('./sql');
const { ExecConnector } = require('./exec');
const { FileConnector } = require('./file');
const schema = require('./schema');
const mapping = require('./mapping');

// ═══════════════════════════════════════════════════════════════
// ХОЛБОГЧИЙН ТӨРЛҮҮД
// ═══════════════════════════════════════════════════════════════
const TYPES = {
  rest: {
    build: cfg => new RestConnector(cfg),
    label: 'REST / HTTP API',
    description: 'JSON, XML эсвэл SOAP буцаадаг ямар ч вэб API. ' +
                 'PHP, Java, C#, Python, Go — хэл хамаарахгүй.',
    required: ['baseUrl']
  },
  soap: {
    build: cfg => new RestConnector({ ...cfg, format: 'soap' }),
    label: 'SOAP / XML вэб үйлчилгээ',
    description: 'Хуучин .NET, Java системүүд. WSDL-тэй үйлчилгээ.',
    required: ['baseUrl']
  },
  sql: {
    build: cfg => new SqlConnector(cfg),
    label: 'Шууд өгөгдлийн сан',
    description: 'API байхгүй үед. PostgreSQL, MySQL, MSSQL, Oracle, SQLite. ' +
                 'Зөвхөн УНШИХ эрх шаардана.',
    required: ['driver', 'connection', 'queries']
  },
  exec: {
    build: cfg => new ExecConnector(cfg),
    label: 'Гүүр скрипт (ямар ч хэл)',
    description: 'Компанийн програмист өөрийн хэлээр 30 мөр скрипт бичнэ. ' +
                 'stdin-ээс JSON уншиж, stdout руу JSON хэвлэнэ.',
    required: ['command']
  },
  file: {
    build: cfg => new FileConnector(cfg),
    label: 'Excel / CSV файл',
    description: 'Хамгийн жижиг байгууллагад. Өдөр бүр экспортолсон файлыг уншина.',
    required: ['path']
  },
  native: {
    build: cfg => new RestConnector({
      ...cfg,
      // loanCorpAPI-гийн стандарт хэлбэр
      endpoints: {
        searchCustomer: { method: 'GET', path: '/api/customers/search',
                          query: { q: '{{query}}' }, resultPath: 'customer' },
        customerLoans:  { method: 'GET', path: '/api/loans/customer/{{customerId}}',
                          resultPath: 'loans' },
        loanDetail:     { method: 'GET', path: '/api/loans/{{loanNumber}}',
                          resultPath: 'loan' },
        submitExtension: { method: 'POST', path: '/api/transactions/extension' },
        submitClosure:   { method: 'POST', path: '/api/transactions/closure' },
        submitApplication: { method: 'POST', path: '/api/applications' },
        organization:    { method: 'GET', path: '/api/organization' },
        health:          { method: 'GET', path: '/health' },
        ...(cfg.endpoints || {})
      }
    }),
    label: 'LoanCorp API (стандарт)',
    description: 'Энэ төслийн стандарт хэлбэрийг дагасан API.',
    required: ['baseUrl']
  }
};

// ═══════════════════════════════════════════════════════════════
// 🛡️ ТЭСВЭРЛЭХ БҮРХҮҮЛ
// ═══════════════════════════════════════════════════════════════
// Гадны систем унтарч, удааширч, түр алдаа өгч БОЛНО. Тэр үед:
//   • Хэрэглэгчид "та манай харилцагч биш" гэж ХУДЛА хэлэхгүй
//   • Унтарсан систем рүү дахин дахин тоншихгүй
//   • Түр зуурын алдааг чимээгүй дахин оролдоно
const RETRYABLE = new Set(['unavailable', 'timeout', 'ECONNRESET', 'ETIMEDOUT',
                           'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE']);

// Уншилтын үйлдэл — дахин оролдоход аюулгүй
const READ_OPS = new Set(['searchCustomer', 'getCustomerLoans', 'getLoanDetails',
                          'getOrganizationProfile', 'healthCheck']);

function isRetryable(err) {
  if (!err) return false;
  if (err.retryable === true) return true;
  if (RETRYABLE.has(err.code)) return true;
  const status = err.response?.status;
  return status === 502 || status === 503 || status === 504 || status === 429;
}

function classify(err) {
  if (!err) return 'unknown';
  if (err.code === 'auth') return 'auth';
  if (err.code === 'not_configured') return 'not_configured';
  if (err.code === 'forbidden') return 'forbidden';
  if (err.code === 'timeout' || err.code === 'ETIMEDOUT') return 'timeout';
  const status = err.response?.status;
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'not_found';
  if (status >= 500 || isRetryable(err)) return 'unavailable';
  return err.code || 'unknown';
}

class ResilientConnector {
  constructor(inner, opts = {}) {
    this.inner = inner;
    this.type = inner.type;
    this.name = inner.name;
    this.retries = opts.retries != null ? opts.retries : 2;
    this.breaker = {
      failures: 0,
      openedAt: 0,
      threshold: opts.threshold || 4,
      cooldownMs: opts.cooldownMs || 30000,
      lastError: null
    };
    // Бүх стандарт үйлдлийг бүрхэнэ
    for (const op of ['searchCustomer', 'getCustomerLoans', 'getLoanDetails',
                      'submitExtension', 'submitClosure', 'submitApplication',
                      'getOrganizationProfile']) {
      this[op] = (...args) => this._guard(op, args);
    }
  }

  get lastReport() { return this.inner.lastReport; }

  _breakerOpen() {
    const b = this.breaker;
    if (!b.openedAt) return false;
    if (Date.now() - b.openedAt > b.cooldownMs) {
      b.openedAt = 0; b.failures = 0;      // дахин оролдох цаг болов
      return false;
    }
    return true;
  }

  async _guard(op, args) {
    if (this._breakerOpen()) {
      const err = new Error(
        `${this.name}: систем түр хариу өгөхгүй байна (дахин холбогдохыг оролдож байна)`);
      err.code = 'unavailable';
      err.breakerOpen = true;
      throw err;
    }

    const maxTries = READ_OPS.has(op) ? this.retries + 1 : 1;
    let lastErr;

    for (let attempt = 0; attempt < maxTries; attempt++) {
      try {
        const result = await this.inner[op](...args);
        this.breaker.failures = 0;
        this.breaker.openedAt = 0;
        return result;
      } catch (err) {
        lastErr = err;
        err.code = classify(err);

        // Тохируулаагүй / эрхгүй — дахин оролдох утгагүй
        if (['not_configured', 'forbidden', 'auth', 'not_found'].includes(err.code)) break;
        if (!isRetryable(err) || attempt === maxTries - 1) break;

        await new Promise(r => setTimeout(r, 300 * Math.pow(2, attempt)));
      }
    }

    // Circuit breaker — зөвхөн системийн доголдолд
    if (['unavailable', 'timeout'].includes(lastErr.code)) {
      const b = this.breaker;
      b.failures++;
      b.lastError = lastErr.message;
      if (b.failures >= b.threshold && !b.openedAt) {
        b.openedAt = Date.now();
        console.error(
          `🔌 [${this.name}] ${b.failures} удаа дараалан амжилтгүй — ` +
          `${b.cooldownMs / 1000}с завсарлав`);
      }
    }
    throw lastErr;
  }

  async healthCheck() {
    try {
      const r = await this.inner.healthCheck();
      if (r && r.healthy) { this.breaker.failures = 0; this.breaker.openedAt = 0; }
      return { ...r, breakerOpen: this._breakerOpen() };
    } catch (err) {
      return { healthy: false, error: err.message, breakerOpen: this._breakerOpen() };
    }
  }

  state() {
    return {
      type: this.type, name: this.name,
      breakerOpen: this._breakerOpen(),
      failures: this.breaker.failures,
      lastError: this.breaker.lastError
    };
  }

  async close() {
    if (typeof this.inner.close === 'function') await this.inner.close();
  }
}

// ═══════════════════════════════════════════════════════════════
// ҮҮСГЭХ
// ═══════════════════════════════════════════════════════════════
function create(config) {
  if (!config || !config.type) {
    throw new Error('Холбогчийн тохиргоонд type шаардлагатай');
  }
  const kind = String(config.type).toLowerCase();
  const def = TYPES[kind];
  if (!def) {
    throw new Error(
      `Танихгүй холбогчийн төрөл: "${config.type}". ` +
      `Боломжтой: ${Object.keys(TYPES).join(', ')}`);
  }

  const missing = (def.required || []).filter(k => !config[k]);
  if (missing.length) {
    throw new Error(
      `"${kind}" холбогчид дараах тохиргоо дутуу: ${missing.join(', ')}`);
  }

  const inner = def.build(config);
  return new ResilientConnector(inner, config.resilience || {});
}

// ═══════════════════════════════════════════════════════════════
// БАЙГУУЛЛАГААР КЭШЛЭХ
// ═══════════════════════════════════════════════════════════════
const cache = new Map();     // tenantKey → { fingerprint, connector }

function fingerprint(config) {
  try { return JSON.stringify(config); } catch (e) { return String(Date.now()); }
}

// Байгууллагын холбогчийг буцаана. Тохиргоогүй бол null —
// дуудагч тал хуучин loancorpClient руу шилжинэ.
function forTenant(tenant) {
  const config = tenant && tenant.connector;
  if (!config || !config.type) return null;

  const key = tenant.id != null ? String(tenant.id) : (tenant.slug || 'default');
  const fp = fingerprint(config);
  const hit = cache.get(key);
  if (hit && hit.fingerprint === fp) return hit.connector;

  // Тохиргоо өөрчлөгдсөн — хуучныг хаана
  if (hit && hit.connector) {
    Promise.resolve(hit.connector.close()).catch(() => {});
  }

  const connector = create(config);
  cache.set(key, { fingerprint: fp, connector });
  return connector;
}

function clearCache(tenantKey) {
  if (tenantKey == null) {
    for (const { connector } of cache.values()) {
      Promise.resolve(connector.close()).catch(() => {});
    }
    cache.clear();
    return;
  }
  const hit = cache.get(String(tenantKey));
  if (hit) {
    Promise.resolve(hit.connector.close()).catch(() => {});
    cache.delete(String(tenantKey));
  }
}

// Админд харуулах төрлүүдийн жагсаалт
function describeTypes() {
  return Object.entries(TYPES).map(([key, d]) => ({
    type: key, label: d.label, description: d.description, required: d.required || []
  }));
}

module.exports = {
  create, forTenant, clearCache, describeTypes,
  ResilientConnector, TYPES, classify, isRetryable,
  schema, mapping
};
