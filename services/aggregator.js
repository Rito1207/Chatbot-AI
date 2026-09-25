// ═══════════════════════════════════════════════════════════════
// 🧩 ХЭСЭГЧИЛСЭН МЕССЕЖ ЦУГЛУУЛАГЧ (message aggregation / debounce)
// ═══════════════════════════════════════════════════════════════
//
// Хүмүүс бодлоо НЭГ мессежээр биш, таслаж хэд хэдээр бичдэг:
//
//     "tulku"          ← 1-р фрагмент
//     "llr min"        ← 2 секундын дараа
//     "chi henin?"     ← дахиад 3 секундын дараа
//
// Фрагмент бүрт нь тусад нь хариулбал бот мессеж болгонд давтан
// ярьдаг робот шиг харагдаж, утга нь ч тасарч ойлгогдоно
// ("tulku" дангаараа юу ч биш, "tulku llr min" бол ТАТГАЛЗАЛ).
//
// Тиймээс СҮҮЛИЙН фрагментаас хойш дор хаяж 10 секунд шинэ мессеж
// ирэхгүй болтол хүлээж, бүгдийг НЭГ ДОР нийлүүлж уншиж байж
// НЭГ хариу өгнө. Шинэ фрагмент ирэх бүрт таймер шинээр эхэлнэ.
//
// Түлхүүр нь session тул нэг хэрэглэгчийн хүлээлт нөгөөд нөлөөлөхгүй.
// Товч дарах (postback/quick reply) мэт ШУУД үйлдэлд flush() дуудаж
// хүлээгдэж буй текстийг эхэлж боловсруулуулна.
// ═══════════════════════════════════════════════════════════════

const buffers = new Map();

// Хүлээх хугацаа — эзний шаардлагаар дор хаяж 10 секунд.
// (Тестэд MESSAGE_AGGREGATE_MS-ээр богиносгодог тул push бүрт уншина.)
function waitMs() {
  const n = Number(process.env.MESSAGE_AGGREGATE_MS);
  return Number.isFinite(n) && n > 0 ? n : 10000;
}

// Фрагмент нэмнэ. deliver({ text, attachments }) нь таймер дуусахад
// НЭГ удаа, нийлүүлсэн текстээр дуудагдана.
function push(key, fragment = {}, deliver) {
  let b = buffers.get(key);
  if (!b) {
    b = { parts: [], attachments: [], timer: null, deliver: null };
    buffers.set(key, b);
  }
  const text = String(fragment.text || '').trim();
  if (text) b.parts.push(text);
  if (fragment.attachments && fragment.attachments.length) {
    b.attachments.push(...fragment.attachments);
  }
  if (deliver) b.deliver = deliver;

  // Шинэ фрагмент ирлээ — хүлээлтийг ЭХНЭЭС нь эхлүүлнэ
  if (b.timer) clearTimeout(b.timer);
  b.timer = setTimeout(() => flush(key), waitMs());
  if (b.timer.unref) b.timer.unref(); // тест/процесс хаагдахад саад болохгүй
  return b.parts.length;
}

// Хүлээгдэж буйг ШУУД боловсруулна (таймер дуусахыг хүлээхгүй).
// Товч дарах, зайлшгүй шууд хариулах үед хэрэглэнэ.
function flush(key) {
  const b = buffers.get(key);
  if (!b) return false;
  buffers.delete(key);
  if (b.timer) clearTimeout(b.timer);
  const text = b.parts.join('\n');
  if ((!text && !b.attachments.length) || !b.deliver) return false;
  try {
    b.deliver({ text, attachments: b.attachments });
  } catch (err) {
    console.error('❌ Цуглуулагч flush алдаа:', err.message);
  }
  return true;
}

// Хүлээгдэж буй фрагмент байгаа эсэх (тест, оношилгоонд)
function pending(key) {
  const b = buffers.get(key);
  return b ? b.parts.length : 0;
}

module.exports = { push, flush, pending };
