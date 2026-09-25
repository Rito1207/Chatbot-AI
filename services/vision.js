// ═══════════════════════════════════════════════════════════════
// 👁️ VISION — ЗУРАГ, СКРИНШОТ ОЙЛГОХ ДАВХАРГА
// ═══════════════════════════════════════════════════════════════
//
// Хэрэглэгчид юу илгээдэг вэ:
//   📷 Банкны аппын "Гүйлгээ амжилттай" скриншот  ← хамгийн олон
//   📷 Зээлийн аппын дэлгэц (үлдэгдэл, хуваарь)
//   📷 Алдааны мессежийн скриншот
//   📷 Иргэний үнэмлэх / бичиг баримт
//   📷 Хамаагүй зураг (мим, наалт...)
//
// Өмнө нь: "зураг уншиж чаддаггүй" гэсэн хатуу хариу.
// Одоо:    зургаас ТЕКСТИЙГ нь уншиж, юу болохыг таньж,
//          дүн/данс/зээлийн дугаарыг сугалж, яриагаа үргэлжлүүлнэ.
//
// ───────────────────────────────────────────────────────────────
// ⚙️ ТЕХНОЛОГИ: tesseract.js — СЕРВЕР ДЭЭРЭЭ ажилладаг OCR.
//    Гаднын AI үйлчилгээ БИШ: зураг хаашаа ч илгээгдэхгүй,
//    интернэт ч шаардахгүй (tessdata/ фолдерт хэлний өгөгдөл бий).
//
// ⚠️ ХЯЗГААР: OCR бол текст уншигч — "юу дүрслэгдсэн"-ийг ойлгохгүй.
//    Скриншот (цэвэр текст) дээр сайн, гар зураг/бүдэг фото дээр муу.
//    Уншиж чадаагүй үед ХУДЛАА таамаглахгүй — хүн шиг тодруулж асууна.
// ═══════════════════════════════════════════════════════════════

const path = require('path');
const fs = require('fs');

const TESSDATA_DIR = path.join(__dirname, '..', 'tessdata');
const RECOGNIZE_TIMEOUT_MS = parseInt(process.env.OCR_TIMEOUT_MS) || 20000;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;   // 8МБ-аас том зургийг татахгүй

// OCR идэвхтэй эсэх: сан суусан + хэлний өгөгдөл байгаа үед л
function isAvailable() {
  if (String(process.env.DISABLE_OCR).toLowerCase() === 'true') return false;
  try {
    require.resolve('tesseract.js');
  } catch (e) { return false; }
  return fs.existsSync(path.join(TESSDATA_DIR, 'mon.traineddata'));
}

// ═══════════════════════════════════════════════════════════════
// 🧵 WORKER — нэг л удаа үүсгэж дахин ашиглана
// ═══════════════════════════════════════════════════════════════
// Worker үүсгэх нь ~0.7с — мессеж бүрд шинээр үүсгэвэл удаан.
// Нэгийг үүсгээд бүх хүсэлтэд дараалуулж ашиглана (recognize
// дуудлагууд worker дотроо өөрөө дараалдаг).
let workerPromise = null;

async function getWorker() {
  if (workerPromise) return workerPromise;
  const { createWorker } = require('tesseract.js');
  workerPromise = createWorker(['mon', 'eng'], 1, {
    langPath: TESSDATA_DIR,
    gzip: false,
    // Лог хэвлэхгүй (чатын урсгалыг бохирдуулахгүй)
    logger: () => {}
  }).catch(err => {
    workerPromise = null;   // дараагийн оролдлогод дахин үүсгэнэ
    throw err;
  });
  return workerPromise;
}

// ═══════════════════════════════════════════════════════════════
// 📥 ЗУРАГ ТАТАХ (Meta CDN эсвэл base64)
// ═══════════════════════════════════════════════════════════════
async function fetchImage(url) {
  const axios = require('axios');
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 10000,
    maxContentLength: MAX_IMAGE_BYTES,
    maxBodyLength: MAX_IMAGE_BYTES
  });
  return Buffer.from(res.data);
}

function fromBase64(dataUrl) {
  const m = String(dataUrl).match(/^data:image\/(png|jpe?g|webp|bmp|gif);base64,(.+)$/i);
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGE_BYTES) return null;
  return buf;
}

// ═══════════════════════════════════════════════════════════════
// 🔍 OCR — зургаас текст унших
// ═══════════════════════════════════════════════════════════════
async function readText(input) {
  const worker = await getWorker();

  let image = input;
  if (typeof input === 'string' && /^https?:\/\//i.test(input)) {
    image = await fetchImage(input);
  } else if (typeof input === 'string' && input.startsWith('data:image/')) {
    image = fromBase64(input);
    if (!image) throw new Error('base64 зураг уншигдсангүй');
  }

  // Гацсан OCR серверийг унагаах ёсгүй — хугацааны хязгаар
  const result = await Promise.race([
    worker.recognize(image),
    new Promise((_, rej) => setTimeout(
      () => rej(new Error('OCR хугацаа хэтэрлээ')), RECOGNIZE_TIMEOUT_MS))
  ]);

  const text = (result.data.text || '').trim();
  // Дундаж итгэлцэл — маш бага бол "уншиж чадаагүй" гэж үзнэ
  const confidence = result.data.confidence || 0;
  return { text, confidence };
}

// ═══════════════════════════════════════════════════════════════
// 🧠 УНШСАН ТЕКСТИЙГ ОЙЛГОХ
// ═══════════════════════════════════════════════════════════════
// OCR-ын гаралт эмх цэгцгүй байдаг — жижиг алдаануудыг тэвчихээр
// түлхүүр үгсээр оноожуулж ангилна.

const KIND_SIGNALS = {
  receipt: [   // банкны гүйлгээний баримт
    'гүйлгээ амжилттай', 'гуйлгээ амжилттай', 'амжилттай',
    'шилжүүлэг', 'шилжүүллээ', 'хүлээн авагч', 'хулээн авагч',
    'гүйлгээний утга', 'гүйлгээний дүн', 'transaction', 'successful',
    'transfer', 'socialpay', 'monpay', 'qpay', 'дансны хуулга'
  ],
  loan_screen: [   // зээлийн апп/системийн дэлгэц
    'зээлийн үлдэгдэл', 'үндсэн зээл', 'төлөх дүн', 'төлбөрийн хуваарь',
    'зээлийн гэрээ', 'сарын төлөлт', 'хугацаа хэтэрсэн', 'алданги',
    'зээлийн мэдээлэл', 'эргэн төлөлт'
  ],
  error_screen: [   // алдааны скриншот
    'алдаа гарлаа', 'амжилтгүй', 'хүчингүй', 'error', 'failed',
    'дахин оролдоно уу', 'боломжгүй', 'татгалзсан', 'declined',
    'insufficient', 'үлдэгдэл хүрэлцэхгүй'
  ],
  id_document: [   // иргэний үнэмлэх, бичиг баримт
    'иргэний үнэмлэх', 'регистрийн дугаар', 'ургийн овог',
    'төрсөн он', 'national id', 'монгол улс'
  ]
};

function classify(text) {
  const low = String(text).toLowerCase();
  let best = { kind: 'unknown', score: 0 };
  for (const [kind, signals] of Object.entries(KIND_SIGNALS)) {
    let score = 0;
    for (const sig of signals) if (low.includes(sig)) score++;
    if (score > best.score) best = { kind, score };
  }
  return best.kind;
}

// Дүн, данс, зээлийн дугаар, огноо, утас сугалах
function extractEntities(text) {
  const out = {};
  const t = String(text);

  // Мөнгөн дүн: "300,000₮", "Дүн: 300 000", "1.500.000"
  // OCR ₮-г F/T/₸ гэж андуурдаг тул тэдгээрийг ч хүлээн авна
  const amounts = [];
  const amountRe = /(\d{1,3}(?:[, .]\d{3})+|\d{4,})(?:\s*(?:₮|₸|төг|mnt|f|t)\b)?/gi;
  let m;
  while ((m = amountRe.exec(t)) !== null) {
    const n = parseInt(m[1].replace(/[, .]/g, ''), 10);
    // Данс/утас/огноо биш бодит мөнгөн дүн байх магадлалтай хязгаар
    if (n >= 1000 && n <= 1000000000) amounts.push(n);
  }
  if (amounts.length) out.amounts = [...new Set(amounts)];

  // Зээлийн дугаар: LN-2024-0001 маягийн
  const loanM = t.match(/\b([A-ZА-Я]{1,4}[-–]\s?\d{2,}(?:[-–]\d+)?)\b/);
  if (loanM) out.loanNumber = loanM[1].replace(/\s/g, '');

  // Дансны дугаар: 9-12 оронтой дараалсан тоо
  const accM = t.match(/\b(\d{9,12})\b/);
  if (accM) out.account = accM[1];

  // Огноо
  const dateM = t.match(/\b(20\d{2}[-./]\d{1,2}[-./]\d{1,2})\b/) ||
                t.match(/\b(\d{1,2}[-./]\d{1,2}[-./]20\d{2})\b/);
  if (dateM) out.date = dateM[1];

  // Утас: 8 оронтой, 5-9-өөр эхэлдэг
  const phoneM = t.match(/\b([5-9]\d{7})\b/);
  if (phoneM && phoneM[1] !== out.account) out.phone = phoneM[1];

  // Банк
  const banks = ['хаан', 'голомт', 'худалдаа хөгжил', 'төрийн банк',
                 'хас', 'капитрон', 'богд', 'ариг', 'м банк', 'khan', 'golomt', 'tdb'];
  const low = t.toLowerCase();
  const bank = banks.find(b => low.includes(b));
  if (bank) out.bank = bank;

  return out;
}

// ═══════════════════════════════════════════════════════════════
// 🎯 БҮТЭН УРСГАЛ: зураг → { kind, entities, text }
// ═══════════════════════════════════════════════════════════════
// Алдаа гарвал шидэхгүй — { ok:false } буцаана. Дуудагч тал
// "уншиж чадаагүй" гэсэн ХҮН ШИГ тодруулах хариу өгнө.
async function analyzeImage(input) {
  if (!isAvailable()) {
    return { ok: false, reason: 'unavailable' };
  }
  try {
    const { text, confidence } = await readText(input);

    // Текст бараг олдоогүй — фото зураг, мим, наалт байх магадлалтай
    if (!text || text.replace(/\s/g, '').length < 6 || confidence < 25) {
      return { ok: false, reason: 'no_text', confidence };
    }

    return {
      ok: true,
      kind: classify(text),
      entities: extractEntities(text),
      text,
      confidence
    };
  } catch (err) {
    console.error('👁️ Зураг уншихад алдаа:', err.message);
    return { ok: false, reason: 'error', error: err.message };
  }
}

// Урьдчилж халаах (серверийн эхлэлд дуудаж болно — заавал биш)
async function warmup() {
  if (!isAvailable()) return false;
  try { await getWorker(); return true; }
  catch (err) {
    console.error('👁️ OCR worker эхлэхгүй байна:', err.message);
    return false;
  }
}

async function shutdown() {
  if (!workerPromise) return;
  try { const w = await workerPromise; await w.terminate(); }
  catch (e) { /* хаах үеийн алдаа чухал биш */ }
  workerPromise = null;
}

module.exports = {
  isAvailable, analyzeImage, readText, classify, extractEntities,
  warmup, shutdown,
  _internals: { fromBase64, KIND_SIGNALS }
};
