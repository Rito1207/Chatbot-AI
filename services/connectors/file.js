// ═══════════════════════════════════════════════════════════════
// 📁 FILE ХОЛБОГЧ — EXCEL / CSV
// ═══════════════════════════════════════════════════════════════
//
// БОДИТ БАЙДАЛ:
//   Хамгийн жижиг зээлийн газруудад систем гэж юу ч байхгүй.
//   Байдаг зүйл нь ганц Excel файл. Нягтлан бодогч гараар хөтөлдөг.
//
//   Тэдэнд "API бич" гэж хэлэх нь утгагүй. Гэхдээ тэд өдөр бүр
//   нэг файл сервер дээр тавьж чадна — эсвэл автоматаар экспортлох
//   тохиргоо хийж болно.
//
//   Энэ холбогч тэр файлыг уншиж, chatbot-ыг ажиллуулна.
//
// ───────────────────────────────────────────────────────────────
// ТОХИРГОО
//   { "type": "file",
//     "path": "\\\\server\\share\\loans.xlsx",
//     "sheet": "Зээл",          // заавал биш — эхнийхийг авна
//     "headerRow": 1,           // толгойн мөр
//     "refreshMs": 300000 }     // 5 минут тутам дахин уншина
//
// ⚠️ ХЯЗГААР — энэ бол ГАЧИГДЛЫН шийдэл:
//   • Өгөгдөл нь файл шинэчлэгдсэн үеийнх — БОДИТ ЦАГИЙН биш
//   • Бичих боломжгүй (сунгалт, хаалтыг chatbot өөрөө бүртгэнэ)
//   Тиймээс хэрэглэгчид өгөгдлийн ХУГАЦААГ ил хэлнэ.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');
const mapping = require('./mapping');
const schema = require('./schema');

// ═══════════════════════════════════════════════════════════════
// CSV ЗАДЛАГЧ — хашилт, мөр таслалт, BOM-ыг зөв уншина
// ═══════════════════════════════════════════════════════════════
function parseCsv(text, delimiter) {
  // BOM арилгах (Excel-ээс экспортолсон файлд байнга байдаг)
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  // Тусгаарлагчийг өөрөө таана: , ; \t |
  if (!delimiter) {
    const head = text.slice(0, 4000);
    const counts = { ',': 0, ';': 0, '\t': 0, '|': 0 };
    let inQ = false;
    for (const ch of head) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && counts[ch] !== undefined) counts[ch]++;
    }
    delimiter = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    if (counts[delimiter] === 0) delimiter = ',';
  }

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
      continue;
    }

    if (ch === '"') { inQuotes = true; continue; }
    if (ch === delimiter) { row.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }

  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}

// Толгойн мөрийг ашиглан массивыг объект болгоно
function rowsToObjects(rows, headerIndex) {
  if (!rows.length) return [];
  const hi = Math.max(0, (headerIndex || 1) - 1);
  const header = (rows[hi] || []).map(h => String(h).trim());
  const out = [];

  for (let i = hi + 1; i < rows.length; i++) {
    const obj = {};
    let hasValue = false;
    for (let c = 0; c < header.length; c++) {
      const key = header[c];
      if (!key) continue;
      const v = rows[i][c];
      obj[key] = v === undefined ? null : v;
      if (v != null && String(v).trim() !== '') hasValue = true;
    }
    if (hasValue) out.push(obj);
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
class FileConnector {
  constructor(config = {}) {
    this.config = config;
    this.type = 'file';
    this.name = config.name || ('file/' + path.basename(config.path || '?'));
    this.map = config.map || {};
    this.dateOrder = config.dateOrder || 'DMY';
    this.refreshMs = config.refreshMs || 5 * 60 * 1000;
    this.lastReport = null;

    if (!config.path) throw new Error('file холбогчид path шаардлагатай');
    this.path = config.path;

    this._rows = null;
    this._loadedAt = 0;
    this._fileTime = 0;
    this._loading = null;
  }

  // ── Файлыг уншиж кэшлэх ─────────────────────────────────────
  async _load() {
    const now = Date.now();

    // Файл өөрчлөгдсөн эсэхийг шалгана (хугацаанаас өмнө ч дахин уншина)
    let changed = false;
    try {
      const st = fs.statSync(this.path);
      if (st.mtimeMs !== this._fileTime) { changed = true; this._fileTime = st.mtimeMs; }
    } catch (err) {
      const e = new Error(`Файл олдсонгүй: ${this.path}`);
      e.code = 'unavailable';
      throw e;
    }

    if (this._rows && !changed && (now - this._loadedAt) < this.refreshMs) return this._rows;
    if (this._loading) return this._loading;

    this._loading = this._read()
      .then(rows => {
        this._rows = rows;
        this._loadedAt = Date.now();
        this._loading = null;
        return rows;
      })
      .catch(err => { this._loading = null; throw err; });

    return this._loading;
  }

  async _read() {
    const ext = path.extname(this.path).toLowerCase();

    if (ext === '.csv' || ext === '.txt' || ext === '.tsv') {
      const buf = fs.readFileSync(this.path);
      // Хуучин Windows системүүд cp1251 ашигладаг
      const enc = this.config.encoding || 'utf8';
      let text;
      try {
        text = new TextDecoder(enc === 'utf8' ? 'utf-8' : enc).decode(buf);
      } catch (e) {
        text = buf.toString('utf8');
      }
      const rows = parseCsv(text, this.config.delimiter);
      return rowsToObjects(rows, this.config.headerRow);
    }

    if (ext === '.xlsx' || ext === '.xlsm' || ext === '.xls') {
      let ExcelJS;
      try {
        ExcelJS = require('exceljs');
      } catch (err) {
        throw new Error('Excel унших сан суулгаагүй байна: npm i exceljs');
      }
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(this.path);

      const ws = this.config.sheet
        ? (wb.getWorksheet(this.config.sheet) || wb.worksheets[0])
        : wb.worksheets[0];
      if (!ws) throw new Error('Excel файлд хуудас олдсонгүй');

      const rows = [];
      ws.eachRow({ includeEmpty: false }, r => {
        const vals = [];
        r.eachCell({ includeEmpty: true }, cell => {
          let v = cell.value;
          // ExcelJS томьёо, холбоос, огноог объектоор буцаана
          if (v && typeof v === 'object') {
            if (v instanceof Date) v = v;
            else if (v.result !== undefined) v = v.result;
            else if (v.text !== undefined) v = v.text;
            else if (v.richText) v = v.richText.map(t => t.text).join('');
            else if (v.hyperlink !== undefined) v = v.text || v.hyperlink;
          }
          vals.push(v == null ? '' : v);
        });
        rows.push(vals);
      });
      return rowsToObjects(rows, this.config.headerRow);
    }

    if (ext === '.json') {
      const raw = JSON.parse(fs.readFileSync(this.path, 'utf8'));
      return mapping.extractList(raw, this.config.resultPath);
    }

    throw new Error(`Дэмжигдээгүй файлын төрөл: ${ext} (.csv, .xlsx, .json)`);
  }

  // Өгөгдөл хэдийд шинэчлэгдсэн бэ — хэрэглэгчид үнэнийг хэлэхэд хэрэгтэй
  dataAge() {
    if (!this._fileTime) return null;
    return { updatedAt: new Date(this._fileTime).toISOString(),
             ageMinutes: Math.round((Date.now() - this._fileTime) / 60000) };
  }

  // ═══════════════════════════════════════════════════════════
  async searchCustomer(query) {
    const rows = await this._load();
    const q = String(query).trim().toLowerCase();
    const qPhone = schema.toPhone(query);

    const hit = rows.find(r => {
      const { value } = mapping.mapObject(r, schema.CUSTOMER_FIELDS,
        this.map.customer || this.map, { dateOrder: this.dateOrder });
      if (qPhone && value.phone && schema.toPhone(value.phone) === qPhone) return true;
      if (value.register_number &&
          String(value.register_number).toLowerCase() === q) return true;
      if (value.customer_id && String(value.customer_id).toLowerCase() === q) return true;
      return false;
    });
    if (!hit) return null;

    const { value, report } = mapping.mapObject(hit, schema.CUSTOMER_FIELDS,
      this.map.customer || this.map, { dateOrder: this.dateOrder });
    this.lastReport = { operation: 'searchCustomer', raw: hit, report };

    // Файлд харилцагчийн ID байхгүй бол утсыг нь ашиглана
    if (!value.customer_id) value.customer_id = value.phone || value.register_number;
    return (value.name || value.customer_id) ? value : null;
  }

  async getCustomerLoans(customerId) {
    const rows = await this._load();
    const key = String(customerId).toLowerCase();
    const keyPhone = schema.toPhone(customerId);

    const matches = rows.filter(r => {
      const { value } = mapping.mapObject(r, schema.LOAN_FIELDS,
        this.map.loan || this.map, { dateOrder: this.dateOrder });
      if (value.customer_id && String(value.customer_id).toLowerCase() === key) return true;
      if (keyPhone && value.phone && schema.toPhone(value.phone) === keyPhone) return true;
      if (value.register_number &&
          String(value.register_number).toLowerCase() === key) return true;
      return false;
    });

    const { values, reports } = mapping.mapList(matches, schema.LOAN_FIELDS,
      this.map.loan || this.map, { dateOrder: this.dateOrder });
    this.lastReport = { operation: 'customerLoans', raw: matches[0], report: reports[0] };
    return values;
  }

  async getLoanDetails(loanNumber) {
    const rows = await this._load();
    const key = String(loanNumber).trim().toLowerCase();

    for (const r of rows) {
      const { value, report } = mapping.mapObject(r, schema.LOAN_FIELDS,
        this.map.loan || this.map, { dateOrder: this.dateOrder });
      if (value.loan_number && String(value.loan_number).toLowerCase() === key) {
        this.lastReport = { operation: 'loanDetail', raw: r, report };
        return value;
      }
    }
    return null;
  }

  // ── Бичих боломжгүй ─────────────────────────────────────────
  // Файл нь зөвхөн уншигдана. Хүсэлтийг chatbot ӨӨРИЙН санд
  // бүртгэж, ажилтан харна — алдагдахгүй.
  async submitExtension() { throw notWritable(); }
  async submitClosure() { throw notWritable(); }
  async submitApplication() { throw notWritable(); }

  async getOrganizationProfile() { return null; }

  async healthCheck() {
    try {
      const rows = await this._load();
      return { healthy: true, rows: rows.length, ...this.dataAge() };
    } catch (err) {
      return { healthy: false, error: err.message };
    }
  }
}

function notWritable() {
  const err = new Error(
    'Файлын холболт бичих боломжгүй — хүсэлт chatbot-ийн санд бүртгэгдэнэ');
  err.code = 'not_configured';
  return err;
}

module.exports = { FileConnector, parseCsv, rowsToObjects };
