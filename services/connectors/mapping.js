// ═══════════════════════════════════════════════════════════════
// 🗺️ MAPPING — ТАЛБАР ТААРУУЛАХ ХӨДӨЛГҮҮР
// ═══════════════════════════════════════════════════════════════
//
// АСУУДАЛ:
//   "А" компанийн API:  { "creditNo": "C-001", "principal": 1500000 }
//   "Б" компанийн API:  { "loan": { "number": "L-9", "amt": "1,500,000" } }
//   "В" компанийн SQL:  { "ZEEL_DUGAAR": "Z1", "ZEEL_DUN": 1500000 }
//
//   Гурвуулаа ижил зүйлийг өөр нэрээр хэлж байна. Chatbot нэг л
//   хэлбэрийг мэддэг. Хооронд нь ХӨРВҮҮЛЭХ давхарга хэрэгтэй.
//
// ШИЙДЭЛ — гурван шат:
//
//   1️⃣ АВТОМАТ ТААЛТ (тохиргоо бичихгүйгээр)
//      schema.js доторх alias жагсаалтаас өөрөө олно. Ихэнх
//      системд энэ л хангалттай.
//
//   2️⃣ ГАР ТОХИРГОО (тааруулж чадаагүй талбарт)
//      { "amount": "principal_amt" }
//      { "due_date": { "from": "DT_END", "type": "date", "order": "MDY" } }
//
//   3️⃣ ТООЦООЛОЛ (тухайн систем хадгалдаггүй талбарт)
//      { "remaining_balance": { "expr": "{{amount}} - {{totalPaid}}" } }
//
// ⚠️ Хөрвүүлэлт бүр АЛДААГ БҮРТГЭНЭ. Тааруулж чадаагүй талбарыг
//    чимээгүй алгасахгүй — `/api/connectors/test` хаягаар яг юу
//    таарсан, юу таараагүйг харуулна. Таамаглал биш, баримт.
// ═══════════════════════════════════════════════════════════════

const schema = require('./schema');

// ═══════════════════════════════════════════════════════════════
// 1️⃣ ЗАМААР УТГА АВАХ  ("a.b.0.c", "data.items[2].name")
// ═══════════════════════════════════════════════════════════════
function getPath(obj, path) {
  if (obj == null || path == null || path === '') return undefined;
  if (path === '.' || path === '$') return obj;

  const parts = String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(p => p !== '' && p !== '$');

  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    if (Array.isArray(cur) && /^\d+$/.test(p)) { cur = cur[Number(p)]; continue; }
    if (typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

// ═══════════════════════════════════════════════════════════════
// 2️⃣ ТҮЛХҮҮР НОРМЧЛОХ — бичиглэлийн ялгааг арилгана
// ═══════════════════════════════════════════════════════════════
//   "LoanAmount", "loan_amount", "LOAN_AMOUNT", "loan-amount",
//   "Loan Amount" → бүгд "loanamount"
function normKey(k) {
  return String(k)
    .replace(/([a-zа-я])([A-ZА-Я])/g, '$1_$2')   // camelCase → camel_Case
    .toLowerCase()
    .replace(/[\s\-.]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .replace(/_/g, '');
}

// Объектын бүх түлхүүрийг (гүн рүү) нормчилсон индекс болгоно
function buildIndex(obj, maxDepth = 3) {
  const index = new Map();

  function walk(o, depth, prefix) {
    if (o == null || typeof o !== 'object' || depth > maxDepth) return;
    if (Array.isArray(o)) return;
    for (const [k, v] of Object.entries(o)) {
      const nk = normKey(k);
      if (!index.has(nk)) index.set(nk, v);
      // Гүн доторх талбарыг ч индекслэнэ (давхардвал гадаад нь давуу)
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        walk(v, depth + 1, prefix ? prefix + '.' + k : k);
      }
    }
  }
  walk(obj, 0, '');
  return index;
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ЖИЖИГ ИЛЭРХИЙЛЭЛ ТООЦООЛОГЧ
// ═══════════════════════════════════════════════════════════════
// Зарим систем `remaining_balance`-ыг ХАДГАЛДАГГҮЙ — тооцоолдог.
// Тиймээс энгийн арифметик зөвшөөрнө:
//     "{{amount}} - {{totalPaid}}"
//     "{{monthly_payment}} * ({{total_months}} - {{paid_months}})"
//
// ⚠️ eval АШИГЛАХГҮЙ. Зөвхөн тоо, + - * / ( ) тэмдэгтийг зөвшөөрсөн
//    жижиг задлагч. Тохиргоо нь админаас ирдэг ч гэсэн код
//    гүйцэтгүүлэх сувгийг нээх ёсгүй.
function evalExpr(expr, vars) {
  // {{нэр}} → утга
  let filled = String(expr).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, name) => {
    const v = getPath(vars, name);
    const n = schema.toNumber(v);
    return n == null ? 'null' : String(n);
  });

  if (filled.includes('null')) return null;      // дутуу өгөгдөл — тооцохгүй
  if (!/^[\d\s+\-*/().]+$/.test(filled)) return null;

  const tokens = filled.match(/\d+\.?\d*|[+\-*/()]/g);
  if (!tokens) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = next();
      const right = parseTerm();
      if (left == null || right == null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = next();
      const right = parseFactor();
      if (left == null || right == null) return null;
      if (op === '/' && right === 0) return null;
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }
  function parseFactor() {
    if (peek() === '(') {
      next();
      const v = parseExpr();
      if (peek() === ')') next();
      return v;
    }
    if (peek() === '-') { next(); const v = parseFactor(); return v == null ? null : -v; }
    const t = next();
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  const result = parseExpr();
  if (pos !== tokens.length) return null;        // дутуу задарсан
  return Number.isFinite(result) ? result : null;
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ ЗАГВАР БИЧИГЛЭЛ  "{{a}} {{b}}"
// ═══════════════════════════════════════════════════════════════
function fillTemplate(tpl, vars) {
  return String(tpl).replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, name) => {
    const v = getPath(vars, name);
    return v == null ? '' : String(v);
  });
}

// ═══════════════════════════════════════════════════════════════
// 5️⃣ НЭГ ОБЪЕКТЫГ ХӨРВҮҮЛЭХ
// ═══════════════════════════════════════════════════════════════
//
// fields  — LOAN_FIELDS эсвэл CUSTOMER_FIELDS
// map     — байгууллагын гар тохиргоо (заавал биш)
// opts    — { dateOrder, autoMatch, strict }
//
// Буцаана: { value, report }
//   report.matched   — талбар бүр ХААНААС ирсэн (нотолгоо)
//   report.missing   — олдоогүй талбарууд
//   report.computed  — томьёогоор тооцсон талбарууд
function mapObject(source, fields, map = {}, opts = {}) {
  const out = {};
  const matched = {};
  const missing = [];
  const computed = [];
  const dateOrder = opts.dateOrder || 'DMY';
  const autoMatch = opts.autoMatch !== false;
  const index = autoMatch ? buildIndex(source) : null;

  // Эхлээд шууд авч болох талбаруудыг бөглөнө (томьёо тэдгээрийг ашиглана)
  const deferred = [];

  for (const [canonical, spec] of Object.entries(fields)) {
    const rule = map[canonical];

    // ── Томьёо — дараа тооцно ──
    if (rule && typeof rule === 'object' && rule.expr) {
      deferred.push([canonical, spec, rule]);
      continue;
    }

    const found = resolveField(source, index, canonical, spec, rule, dateOrder, autoMatch);
    if (found.from !== null) {
      out[canonical] = found.value;
      matched[canonical] = found.from;
    } else {
      if (spec.default !== undefined) out[canonical] = spec.default;
      else out[canonical] = null;
      missing.push(canonical);
    }
  }

  // ── Томьёогоор тооцох талбарууд ──
  for (const [canonical, spec, rule] of deferred) {
    const raw = evalExpr(rule.expr, { ...out, ...flatten(source) });
    if (raw != null) {
      out[canonical] = schema.coerce(raw, spec, { dateOrder });
      matched[canonical] = 'томьёо: ' + rule.expr;
      computed.push(canonical);
      const i = missing.indexOf(canonical);
      if (i >= 0) missing.splice(i, 1);
    } else if (out[canonical] == null) {
      out[canonical] = spec.default !== undefined ? spec.default : null;
      if (!missing.includes(canonical)) missing.push(canonical);
    }
  }

  return { value: out, report: { matched, missing, computed } };
}

// Нэг талбарыг олж хөрвүүлэх
function resolveField(source, index, canonical, spec, rule, dateOrder, autoMatch) {
  const NONE = { value: null, from: null };

  // ── Тогтмол утга ──
  if (rule && typeof rule === 'object' && rule.const !== undefined) {
    return { value: schema.coerce(rule.const, spec, { dateOrder }), from: 'тогтмол' };
  }

  // ── Загвар ──
  if (rule && typeof rule === 'object' && rule.template) {
    const v = fillTemplate(rule.template, source).trim();
    return v ? { value: schema.coerce(v, spec, { dateOrder }), from: 'загвар' } : NONE;
  }

  // ── Гар тохиргоо ──
  let candidates = [];
  let effSpec = spec;

  if (typeof rule === 'string') {
    candidates = [rule];
  } else if (Array.isArray(rule)) {
    candidates = rule;
  } else if (rule && typeof rule === 'object') {
    candidates = Array.isArray(rule.from) ? rule.from : (rule.from ? [rule.from] : []);
    // Тохиргоо нь төрөл/утгын хүснэгтийг дарж бичиж болно
    effSpec = {
      ...spec,
      type: rule.type || spec.type,
      values: rule.values ? { ...(spec.values || {}), ...rule.values } : spec.values,
      default: rule.default !== undefined ? rule.default : spec.default
    };
    if (rule.order) dateOrder = rule.order;
  }

  for (const path of candidates) {
    const raw = getPath(source, path);
    if (raw !== undefined && raw !== null && raw !== '') {
      let v = schema.coerce(raw, effSpec, { dateOrder });
      if (v != null && rule && typeof rule === 'object' && rule.scale) {
        // Зарим систем мөнгийг мөнгөн тэмдэгтийн 1/100-аар хадгална
        const n = schema.toNumber(v);
        if (n != null) v = n * Number(rule.scale);
      }
      if (v != null) return { value: v, from: String(path) };
    }
  }

  // ── Автомат таалт ──
  if (autoMatch && index) {
    for (const alias of (spec.aliases || [])) {
      const raw = index.get(normKey(alias));
      if (raw !== undefined && raw !== null && raw !== '') {
        const v = schema.coerce(raw, effSpec, { dateOrder });
        if (v != null) return { value: v, from: 'авто: ' + alias };
      }
    }
  }

  return NONE;
}

// Гүн объектыг нэг түвшний "a.b" түлхүүртэй болгоно (томьёонд ашиглана)
function flatten(obj, prefix = '', out = {}, depth = 0) {
  if (obj == null || typeof obj !== 'object' || depth > 3) return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out, depth + 1);
    else out[key] = v;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// 6️⃣ ЖАГСААЛТ ХӨРВҮҮЛЭХ
// ═══════════════════════════════════════════════════════════════
function mapList(sourceList, fields, map, opts = {}) {
  const list = Array.isArray(sourceList) ? sourceList : (sourceList ? [sourceList] : []);
  const values = [];
  const reports = [];
  for (const item of list) {
    const { value, report } = mapObject(item, fields, map, opts);
    values.push(value);
    reports.push(report);
  }
  return { values, reports };
}

// ═══════════════════════════════════════════════════════════════
// 7️⃣ ХАРИУЛТААС ЖАГСААЛТ СУГАЛАХ
// ═══════════════════════════════════════════════════════════════
// Систем бүр өөр бүрхүүлтэй хариу буцаана:
//   { loans: [...] }                       ← энгийн
//   { data: { items: [...] } }             ← REST түгээмэл
//   { result: { records: [...] } }          ← .NET
//   { Envelope: { Body: { Response: ... }}} ← SOAP
//   [...]                                   ← шууд массив
//
// resultPath заасан бол түүнийг ашиглана. Үгүй бол ӨӨРӨӨ олно.
const LIST_HINTS = ['loans', 'data', 'items', 'records', 'results', 'result', 'rows',
                    'list', 'content', 'values', 'entries', 'payload', 'response',
                    'recordset', 'Table', 'd'];

function extractList(body, resultPath) {
  if (resultPath) {
    const v = getPath(body, resultPath);
    return Array.isArray(v) ? v : (v == null ? [] : [v]);
  }
  if (Array.isArray(body)) return body;
  if (body == null || typeof body !== 'object') return [];

  // Түгээмэл нэрсээр эхэлж хайна
  for (const hint of LIST_HINTS) {
    const v = body[hint];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') {
      const inner = extractList(v, null);
      if (inner.length) return inner;
    }
  }
  // Ямар ч массив талбар олдвол түүнийг авна
  for (const v of Object.values(body)) {
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') return v;
  }
  return [];
}

function extractObject(body, resultPath) {
  if (resultPath) {
    const v = getPath(body, resultPath);
    return Array.isArray(v) ? (v[0] || null) : (v || null);
  }
  if (Array.isArray(body)) return body[0] || null;
  if (body == null || typeof body !== 'object') return null;

  // Жагсаалт байвал эхнийхийг авна
  const list = extractList(body, null);
  if (list.length) return list[0];

  // Нэг объект буцаасан байж болно
  for (const hint of ['customer', 'client', 'data', 'result', 'loan', 'record']) {
    if (body[hint] && typeof body[hint] === 'object') return body[hint];
  }
  return body;
}

module.exports = {
  getPath, normKey, buildIndex, evalExpr, fillTemplate,
  mapObject, mapList, resolveField, flatten,
  extractList, extractObject
};
