// ═══════════════════════════════════════════════════════════════
// 🧮 MATH BRAIN — АСУУЛТААС ӨӨРӨӨ ТОМЪЁО ГАРГАЖ БОДДОГ ТАРХИ
// ═══════════════════════════════════════════════════════════════
//
// Зээлийн тооцоо (calculator.js) бол нэг л төрлийн бодлого.
// Хэрэглэгчид үүнээс хамаагүй өргөн зүйл асуудаг:
//
//   "25000 * 12 + 40000"                    → арифметик
//   "3 саяын 15 хувь хэд вэ"                → хувийн тооцоо
//   "1200000-г 20 хувиар хямдруулбал"       → хувиар өөрчлөх
//   "450000 нь 3 саяын хэдэн хувь вэ"       → эзлэх хувь
//   "45 хоногийн дараа ямар өдөр вэ"        → огнооны тооцоо
//   "2026-10-15 хүртэл хэдэн хоног вэ"      → хугацааны зөрүү
//   "сард 200 мянга 2 жил хадгалвал"        → хуримтлал
//   "5 сая жилийн 12 хувийн хүүтэй 3 жил"   → хүүгийн өсөлт
//
// ЗАРЧИМ:
//   • eval ОГТ ашиглахгүй — өөрийн аюулгүй задлагч
//   • Хариулт болгонд БОДОЛТОО ҮЗҮҮЛНЭ (хүн шиг тайлбарлана)
//   • Итгэлгүй бол null — таамаглаж буруу тоо хэлэхгүй
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// 1️⃣ АЮУЛГҮЙ ИЛЭРХИЙЛЭЛ БОДОГЧ
// ═══════════════════════════════════════════════════════════════
// Дэмжинэ: + - * / % ^ ( ) бутархай, ×·÷ тэмдэг, sqrt
function evaluate(exprRaw) {
  let s = String(exprRaw)
    .replace(/[×xх]/gi, '*')     // 3x4, 3х4 (кирилл х) — үржүүлэх
    .replace(/[÷:]/g, '/')
    .replace(/,/g, '')           // 1,500,000
    .replace(/\s+/g, '');

  if (!/^[\d+\-*/%^().sqrt]+$/.test(s)) return null;
  if (!/\d/.test(s)) return null;

  const tokens = s.match(/\d+\.?\d*|sqrt|[+\-*/%^()]/g);
  if (!tokens) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr() {          // + -
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = next(); const right = parseTerm();
      if (left == null || right == null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }
  function parseTerm() {          // * / %
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = next(); const right = parsePower();
      if (left == null || right == null) return null;
      if (op === '*') left = left * right;
      else if (op === '/') { if (right === 0) return null; left = left / right; }
      else { if (right === 0) return null; left = left % right; }
    }
    return left;
  }
  function parsePower() {         // ^
    const base = parseFactor();
    if (peek() === '^') {
      next(); const exp = parsePower();
      if (base == null || exp == null) return null;
      const v = Math.pow(base, exp);
      return Number.isFinite(v) ? v : null;
    }
    return base;
  }
  function parseFactor() {
    if (peek() === '(') {
      next(); const v = parseExpr();
      if (peek() === ')') next(); else return null;
      return v;
    }
    if (peek() === '-') { next(); const v = parseFactor(); return v == null ? null : -v; }
    if (peek() === 'sqrt') {
      next();
      const v = parseFactor();
      if (v == null || v < 0) return null;
      return Math.sqrt(v);
    }
    const t = next();
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  const result = parseExpr();
  if (pos !== tokens.length) return null;
  return Number.isFinite(result) ? result : null;
}

// ═══════════════════════════════════════════════════════════════
// 2️⃣ МОНГОЛ ТООНЫ УНШИГЧ — "2 сая 300 мянга", "хагас сая"
// ═══════════════════════════════════════════════════════════════
function parseNumber(str) {
  if (str == null) return null;
  let s = String(str).toLowerCase().replace(/төгрөг|төг|₮/g, '').trim();

  if (/хагас\s*сая/.test(s)) return 500000;
  if (/хагас\s*(мянга|мянган)/.test(s)) return 500;

  // "2 сая 300 мянга" — хэсэгчлэн нийлүүлнэ
  let total = 0, matched = false;
  const compound = s.matchAll(/(\d+(?:[.,]\d+)?)\s*(тэрбум|бум|сая|мянган|мянга|мянг)?/g);
  for (const m of compound) {
    if (!m[1]) continue;
    const n = parseFloat(m[1].replace(',', '.'));
    const unit = m[2] || '';
    const mult = unit.startsWith('тэрбум') ? 1e9
      : unit === 'бум' ? 1e9
      : unit === 'сая' ? 1e6
      : unit.startsWith('мянг') ? 1e3 : 1;
    if (unit || !matched) { total += n * mult; matched = true; }
    else if (!unit && matched && total > 0) {
      // "2 сая 300" — нэгжгүй сүүл тоог шууд нэмнэ
      total += n;
    }
  }
  if (!matched) return null;
  return Math.round(total * 100) / 100;
}

function fmt(n) {
  if (n == null) return '?';
  const r = Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100;
  return r.toLocaleString('en-US');
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ОГНООНЫ ТООЦОО
// ═══════════════════════════════════════════════════════════════
const WEEKDAYS = ['ням', 'даваа', 'мягмар', 'лхагва', 'пүрэв', 'баасан', 'бямба'];

function parseDate(s) {
  let m = String(s).match(/(20\d{2})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  // "10 сарын 15" — энэ жилийнх (өнгөрсөн бол ирэх жил)
  m = String(s).match(/(\d{1,2})\s*(?:-р|дугаар|дүгээр)?\s*сарын\s*(\d{1,2})/);
  if (m) {
    const now = new Date();
    let d = new Date(Date.UTC(now.getFullYear(), +m[1] - 1, +m[2]));
    if (d.getTime() < Date.now() - 86400000) {
      d = new Date(Date.UTC(now.getFullYear() + 1, +m[1] - 1, +m[2]));
    }
    return d;
  }
  return null;
}

function fmtDate(d) {
  const y = d.getUTCFullYear(), mo = d.getUTCMonth() + 1, da = d.getUTCDate();
  return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')} (${WEEKDAYS[d.getUTCDay()]} гараг)`;
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ АСУУЛТ → ТОМЪЁО ХӨРВҮҮЛЭГЧИД (дарааллаар оролдоно)
// ═══════════════════════════════════════════════════════════════
const SOLVERS = [

  // ── Цэвэр арифметик: "25000*12+40000", "(2+3)*4" ──
  {
    id: 'arithmetic',
    try(text) {
      const cleaned = text.replace(/[=?]|хэд вэ|хэд|бодоод өг(өөч)?|тооцоод өг(өөч)?/gi, '').trim();
      // Илэрхийлэл шиг харагдах ёстой: тоо + үйлдлийн тэмдэг
      if (!/\d/.test(cleaned)) return null;
      if (!/[+\-*/%^×х÷]/i.test(cleaned)) return null;
      // Кирилл үг агуулж байвал (х-үржихээс бусад) арифметик биш
      if (/[а-яөүё]{2,}/i.test(cleaned)) return null;
      const v = evaluate(cleaned);
      if (v == null) return null;
      return `🧮 ${cleaned.replace(/\s+/g, ' ').trim()} = **${fmt(v)}**`;
    }
  },

  // ── "X-ийн Y хувь" ──
  {
    id: 'percentOf',
    try(text) {
      const m = text.match(/(.+?)(?:-?[ыи]йн|-?ын|гийн|ийн)\s*(\d+(?:[.,]\d+)?)\s*(?:хувь|%|процент)/i);
      if (!m) return null;
      const base = parseNumber(m[1]);
      const pct = parseFloat(m[2].replace(',', '.'));
      if (base == null || !Number.isFinite(pct)) return null;
      const v = base * pct / 100;
      return `🧮 ${fmt(base)}-ийн ${pct}% нь:\n\n   ${fmt(base)} × ${pct}/100 = **${fmt(v)}₮**`;
    }
  },

  // ── "X-г Y хувиар нэмэгдүүлбэл / хямдруулбал" ──
  {
    id: 'percentChange',
    try(text) {
      const m = text.match(/(.+?)(?:-г|-ийг|-ыг|ийг|ыг)?\s*(\d+(?:[.,]\d+)?)\s*(?:хувиар|%-иар|%-аар|процентоор)\s*(нэмэгд|өсг|өс|ихэсг|хямдр|бууруул|буур|хас)/i);
      if (!m) return null;
      const base = parseNumber(m[1]);
      const pct = parseFloat(m[2].replace(',', '.'));
      if (base == null || !Number.isFinite(pct)) return null;
      const up = /нэмэгд|өсг|өс|ихэсг/.test(m[3]);
      const delta = base * pct / 100;
      const v = up ? base + delta : base - delta;
      return `🧮 ${fmt(base)}-г ${pct} хувиар ${up ? 'нэмэгдүүлбэл' : 'бууруулбал'}:\n\n` +
        `   Өөрчлөлт: ${fmt(base)} × ${pct}% = ${fmt(delta)}\n` +
        `   Үр дүн: ${fmt(base)} ${up ? '+' : '−'} ${fmt(delta)} = **${fmt(v)}₮**`;
    }
  },

  // ── "A нь B-ийн хэдэн хувь вэ" ──
  {
    id: 'whatPercent',
    try(text) {
      const m = text.match(/(.+?)\s*(?:нь|бол)\s*(.+?)(?:-?[ыи]йн|-?ын|гийн|ийн)\s*хэдэн\s*хувь/i);
      if (!m) return null;
      const a = parseNumber(m[1]);
      const b = parseNumber(m[2]);
      if (a == null || b == null || b === 0) return null;
      const v = a / b * 100;
      return `🧮 ${fmt(a)} нь ${fmt(b)}-ийн хэдэн хувь вэ:\n\n` +
        `   ${fmt(a)} ÷ ${fmt(b)} × 100 = **${fmt(v)}%**`;
    }
  },

  // ── "N хоногийн дараа ямар өдөр" ──
  {
    id: 'daysAfter',
    try(text) {
      const m = text.match(/(\d+)\s*(хоног|өдр|өдөр|долоо хоног|сар)(?:ийн|ын)?\s*дараа/i);
      if (!m) return null;
      if (!/өдөр|огноо|хэзээ|хэд/i.test(text)) return null;
      const n = parseInt(m[1], 10);
      const unit = m[2];
      const d = new Date();
      const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
      if (unit.startsWith('долоо')) target.setUTCDate(target.getUTCDate() + n * 7);
      else if (unit === 'сар') target.setUTCMonth(target.getUTCMonth() + n);
      else target.setUTCDate(target.getUTCDate() + n);
      return `📅 Өнөөдрөөс ${n} ${unit}ийн дараа: **${fmtDate(target)}**`;
    }
  },

  // ── "X хүртэл хэдэн хоног" / "хэдэн хоног үлдсэн" ──
  {
    id: 'daysUntil',
    try(text) {
      if (!/хэдэн хоног|хэд хоног|хоног үлд|хоног байна/i.test(text)) return null;
      const target = parseDate(text);
      if (!target) return null;
      const now = new Date();
      const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      const days = Math.round((target.getTime() - today) / 86400000);
      if (days >= 0) {
        return `📅 ${fmtDate(target)} хүртэл **${days} хоног** байна.`;
      }
      return `📅 ${fmtDate(target)} өнгөрсөн байна — ${-days} хоногийн өмнө.`;
    }
  },

  // ── "сард X, Y жил/сар хадгалвал (жилийн Z% хүүтэй)" ──
  {
    id: 'savings',
    try(text) {
      if (!/хадгалвал|хадгалбал|хуримтлуулбал|хуримтлал/i.test(text)) return null;
      const per = text.match(/сар(?:д|т|\s*бүр|\s*тутам)\s+(\d+(?:[.,]\d+)?\s*(?:тэрбум|сая|мянган|мянга|мянг)?)/i);
      const amt = per ? parseNumber(per[1]) : null;
      if (!amt || amt < 100) return null;

      let months = null;
      const yM = text.match(/(\d+(?:[.,]\d+)?)\s*жил/i);
      const mM = text.match(/(\d+)\s*сар(?!д| бүр| тутам)/i);
      if (yM) months = Math.round(parseFloat(yM[1].replace(',', '.')) * 12);
      else if (mM) months = parseInt(mM[1], 10);
      if (!months || months < 1 || months > 1200) return null;

      const rM = text.match(/жилийн\s*(\d+(?:[.,]\d+)?)\s*(?:хувийн|хувиар|хувь|%)/i);
      const annual = rM ? parseFloat(rM[1].replace(',', '.')) / 100 : 0;

      const principal = amt * months;
      let total;
      let rateLine = '';
      if (annual > 0) {
        const r = annual / 12;
        total = amt * ((Math.pow(1 + r, months) - 1) / r);
        rateLine = `\n   Жилийн ${rM[1]}% хүү (сард ${fmt(annual / 12 * 100)}%) тооцов`;
      } else {
        total = principal;
      }
      let out = `💰 Сард ${fmt(amt)}₮-ийг ${months} сар хадгалвал:\n\n` +
        `   Нийт хийсэн: ${fmt(amt)} × ${months} = ${fmt(principal)}₮` + rateLine;
      if (annual > 0) {
        out += `\n   Хүүгийн өгөөж: ${fmt(total - principal)}₮` +
               `\n   **Нийт хуримтлал: ≈${fmt(total)}₮**`;
      } else {
        out += `\n   **Нийт хуримтлал: ${fmt(total)}₮**` +
               `\n\n💡 Хүүтэй хадгаламж бол "жилийн 10 хувийн хүүтэй" гэж нэмээд асуугаарай — хүүтэй нь тооцож өгье.`;
      }
      return out;
    }
  },

  // ── "X төгрөг жилийн Y% хүүтэй Z жил" (нийлмэл өсөлт) ──
  {
    id: 'compound',
    try(text) {
      const m = text.match(/(.+?)(?:төгрөг|төг|₮)?\s*жилийн\s*(\d+(?:[.,]\d+)?)\s*(?:хувийн|хувиар|хувь|%)\s*хүүтэй(?:гээр)?\s*(\d+(?:[.,]\d+)?)\s*жил/i);
      if (!m) return null;
      if (/хадгалвал|сард/i.test(text)) return null;   // savings solver-т
      const p = parseNumber(m[1]);
      const rate = parseFloat(m[2].replace(',', '.')) / 100;
      const years = parseFloat(m[3].replace(',', '.'));
      if (p == null || p < 100 || !Number.isFinite(rate) || years <= 0 || years > 100) return null;
      const total = p * Math.pow(1 + rate, years);
      return `💰 ${fmt(p)}₮, жилийн ${m[2]}% хүүтэйгээр ${years} жилийн дараа:\n\n` +
        `   ${fmt(p)} × (1 + ${m[2]}%)^${years} = **≈${fmt(total)}₮**\n` +
        `   Хүүгийн өсөлт: ${fmt(total - p)}₮`;
    }
  },

  // ── "X-г N хуваавал / N-д хуваавал" ──
  {
    id: 'divide',
    try(text) {
      const m = text.match(/(.+?)(?:-г|-ийг|-ыг)?\s*(\d+)(?:-д|-т| хүн| хэсэг| сар)?(?:\s*тэнцүү)?\s*хуваа/i);
      if (!m) return null;
      const base = parseNumber(m[1]);
      const by = parseInt(m[2], 10);
      if (base == null || !by) return null;
      return `🧮 ${fmt(base)}-г ${by} хуваавал:\n\n   ${fmt(base)} ÷ ${by} = **${fmt(base / by)}**`;
    }
  }
];

// ═══════════════════════════════════════════════════════════════
// 🎯 ГОЛ ХААЛГА
// ═══════════════════════════════════════════════════════════════
// Мессежийг эхнээс нь солверуудаар үзээд, аль нэг нь ИТГЭЛТЭЙ
// бодож чадвал хариултыг буцаана. Чадахгүй бол null — таамаглахгүй.
function answer(rawText) {
  const text = String(rawText || '').trim();
  if (!text || text.length > 300) return null;
  if (!/\d/.test(text)) return null;           // тоогүй бол математик биш

  for (const solver of SOLVERS) {
    try {
      const res = solver.try(text);
      if (res) return { ok: true, text: res, solver: solver.id };
    } catch (e) { /* нэг солверын алдаа бусдыг нь зогсоохгүй */ }
  }
  return null;
}

module.exports = { answer, evaluate, parseNumber, parseDate, SOLVERS };
