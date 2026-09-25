// ═══════════════════════════════════════════════════════════════
// 📖 ЛЕКСИКОН — 100,000+ ҮГИЙН НЭГДСЭН САН (runtime)
// ═══════════════════════════════════════════════════════════════
//
// НЭГ Л ЭХ СУРВАЛЖ: nlu.js, dictionary.js, dialogue.js бүгд эндээс
// уншина. Санг өргөжүүлэх бол knowledge/lexicon/roots/-д үндэс нэмээд
//   node knowledge/lexicon/build.js
// гэж дахин угсарна — бүх хэлбэр, латин галиг автоматаар гарна.
//
// ЧАДВАРУУД:
//   isKnown(үг)        — үг санд байгаа эсэх (кирилл/латин)
//   fromLatin(үг)      — латин бичлэгийг кирилл болгох (үг түвшинд)
//   correctWord(үг)    — үсгийн алдааг хамгийн ойрын жинхэнэ үг рүү
//   fixMixedScript(үг) — "зeeл" мэт латин-кирилл хольсон үгийг засах
//   decodeLayout(текст)— гарын байрлал сольчихоод бичсэн QWERTY
//                        замбараагүйг монгол болгох ("pttk" → "зээл")
//   correctText(текст) — дээрх бүгдийг хамтад нь, БОЛГООМЖТОЙ
//
// ⚠️ БОЛГООМЖЛОЛ — засвар бүр ӨӨРИЙГӨӨ ШАЛГАДАГ:
//   Тоо, регистр, нэр зэрэг ЗАСАЖ БОЛОХГҮЙ зүйлд халддаггүй.
//   Гарын байрлалын хөрвүүлэлт зөвхөн үр дүн нь САНД ТААРСАН
//   үед л хэрэгждэг — буруу таамаг өөрөө идэвхжихгүй.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

let DATA = null;
let bucketsCyr = null;      // "эхний үсэг|уртын бүлэг" → [үгс]
let foldIndex = null;       // fold(үг) → жинхэнэ үг (ү/у, ө/о андуурал)
const correctionCache = new Map();

// Монголчууд латин гараас ороход ү→у, ө→о гэж бичих нь маш элбэг.
// Тиймээс хайлтыг "fold" хэлбэр дээр хийж, жинхэнэ үгийг нь буцаана.
function fold(w) {
  return String(w).replace(/ү/g, 'у').replace(/ө/g, 'о').replace(/ё/g, 'е');
}

function load() {
  if (DATA) return DATA;
  try {
    // Үгийн сан бүхэлдээ words/ доторх УНШИГДАХУЙЦ JS кодоос ирнэ —
    // үсэг бүрийн файлыг нээгээд 117 мянган үгийг нүдээр харж болно
    DATA = require('./lexicon/words/index.js');
  } catch (err) {
    console.error('⚠️ Үгийн сан ачаалагдсангүй (node knowledge/lexicon/build.js ажиллуулна уу):', err.message);
    DATA = { counts: { total: 0 }, cyr: {}, lat: {}, emotionTags: {}, slangMap: {} };
  }
  return DATA;
}

// ── Fuzzy хайлтын индекс: эхний үсэг + уртын бүлгээр ──────────
// 38 мянган үгтэй шууд харьцуулбал удаан тул багцлана. Эхний үсэг
// андуурагдаж болох хосуудыг (у/ү, о/ө, е/э) нэг багцад нэгтгэнэ.
const FIRST_FOLD = { 'ү': 'у', 'ө': 'о', 'э': 'е', 'ё': 'е', 'й': 'и' };

function bucketKey(word) {
  const f = FIRST_FOLD[word[0]] || word[0];
  return f + '|' + Math.min(12, word.length);
}

function ensureBuckets() {
  if (bucketsCyr) return;
  load();
  bucketsCyr = new Map();
  foldIndex = new Map();
  for (const w of Object.keys(DATA.cyr)) {
    if (w.includes(' ')) continue;             // хэллэгийг fuzzy-д оруулахгүй
    const fw = fold(w);
    if (!foldIndex.has(fw)) foldIndex.set(fw, w);
    const k = bucketKey(fw);
    let arr = bucketsCyr.get(k);
    if (!arr) bucketsCyr.set(k, arr = []);
    // Багцад FOLD хэлбэрээр хадгалж, жинхэнэ үгтэй нь хослуулна
    arr.push([fw, w]);
  }
}

// ── Хурдан Damerau-Levenshtein (босго давбал шууд гарна) ──────
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const al = a.length, bl = b.length;
  let prev2 = null;
  let prev = Array.from({ length: bl + 1 }, (_, j) => j);
  for (let i = 1; i <= al; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (prev2 && i > 1 && j > 1 &&
          a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);     // сэлгэлт (зэлэ→зээл)
      }
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;          // эрт гарах
    prev2 = prev; prev = cur;
  }
  return prev[bl];
}

// ═══════════════════════════════════════════════════════════════
// ХАЙЛТУУД
// ═══════════════════════════════════════════════════════════════
function isKnown(word) {
  load();
  const w = String(word).toLowerCase().trim();
  return DATA.cyr[w] !== undefined || DATA.lat[w] !== undefined;
}

function rootOf(word) {
  load();
  return DATA.cyr[String(word).toLowerCase().trim()] || null;
}

// Кирилл үгийг LAT1 галигаар латин болгох (correctWord-ийн
// "латинаар сэтгэсэн" сувагт хэрэглэнэ)
const CYR2LAT = {
  'а':'a','б':'b','в':'v','г':'g','д':'d','е':'ye','ё':'yo','ж':'j','з':'z',
  'и':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','ө':'u','п':'p',
  'р':'r','с':'s','т':'t','у':'u','ү':'u','ф':'f','х':'h','ц':'ts','ч':'ch',
  'ш':'sh','щ':'sh','ъ':'','ы':'ii','ь':'i','э':'e','ю':'yu','я':'ya'
};
function cyrToLatin(w) {
  let out = '';
  for (const ch of w) {
    const m = CYR2LAT[ch];
    if (m === undefined) return null;    // кирилл биш тэмдэгт байвал болих
    out += m;
  }
  return out;
}

function fromLatin(word) {
  load();
  return DATA.lat[String(word).toLowerCase().trim()] || null;
}

// ── Үсгийн алдаа засах ────────────────────────────────────────
function toleranceFor(len) {
  if (len <= 3) return 0;                      // богино үгийг засахгүй (эрсдэлтэй)
  if (len <= 5) return 1;
  if (len <= 9) return 2;
  return 3;
}

function correctWord(word) {
  const w = String(word).toLowerCase().trim();
  if (w.length < 4) return null;
  if (/\d/.test(w)) return null;               // тоотой үгэнд халдахгүй
  if (isKnown(w)) return null;                 // зөв үгийг "засахгүй"

  const hit = correctionCache.get(w);
  if (hit !== undefined) return hit;

  ensureBuckets();

  // ⚡ ү/у, ө/о андуурал бол алдаа биш — fold индексээс шууд олдоно
  //    ("тулбур" → fold → "тулбур" → төлбөр)
  const fw = fold(w);
  const foldHit = foldIndex.get(fw);
  if (foldHit) {
    correctionCache.set(w, foldHit);
    return foldHit;
  }

  // ⚡ "Латинаар сэтгэж кириллээр бичих" суваг: ө-г у гэж бичдэг
  //    хүн "унуудур" гэж бичнэ — үүнийг латин болгоод (unuudur)
  //    латин индексээс жинхэнэ үгийг нь (өнөөдөр) олно.
  const asLatin = cyrToLatin(w);
  if (asLatin) {
    const latHit = DATA.lat[asLatin];
    if (latHit && latHit !== w) {
      correctionCache.set(w, latHit);
      return latHit;
    }
  }

  // ⚡ 🔤 ЦАГААН ТОЛГОЙН ДҮРМИЙН СУВАГ (knowledge/alphabet.js):
  //    35 үсгийн мэдлэгээр системтэй андуурлыг засна —
  //    "саин"→"сайн" (и↔й), "зээлын"→"зээлийн" (ы↔ий),
  //    "сургуул"→"сургууль" (ь гээгдэл), "щалгах"→"шалгах" (щ→ш),
  //    "авя"→"авъя" (ъ гээгдэл). Fuzzy хайлтаас өмнө — учир нь
  //    эдгээр нь ТААМАГ биш, дүрмээр тайлбарлагдах алдаанууд.
  const alphabet = require('./alphabet');
  for (const v of alphabet.variants(w)) {
    if (DATA.cyr[v] !== undefined) {
      correctionCache.set(w, v);
      return v;
    }
    const vf = foldIndex.get(fold(v));
    if (vf) {
      correctionCache.set(w, vf);
      return vf;
    }
  }

  const max = toleranceFor(w.length);
  let best = null, bestD = max + 1;

  // Урт ±1 бүлгүүдээс FOLD хэлбэр дээр хайна
  for (const len of [fw.length, fw.length - 1, fw.length + 1]) {
    if (len < 2) continue;
    const arr = bucketsCyr.get((FIRST_FOLD[fw[0]] || fw[0]) + '|' + Math.min(12, len));
    if (!arr) continue;
    for (const [candFold, candReal] of arr) {
      const d = distance(fw, candFold, Math.min(bestD - 1, max));
      if (d < bestD) { bestD = d; best = candReal; if (d === 0) break; }
    }
  }

  // Алдааны тоо үгийн уртын 1/3-ээс хэтэрвэл итгэхгүй
  const result = (best && bestD <= max && bestD * 3 <= w.length + 2) ? best : null;
  if (correctionCache.size > 5000) correctionCache.clear();
  correctionCache.set(w, result);
  return result;
}

// ── Латин-кирилл хольсон үг засах ("зeeл" → "зээл") ───────────
const LOOKALIKE = {
  'a': ['а'], 'e': ['э', 'е'], 'o': ['о', 'ө'], 'c': ['с'], 'p': ['р'],
  'x': ['х'], 'y': ['у', 'ү'], 'b': ['в', 'б'], 'h': ['х', 'н'],
  'k': ['к'], 'm': ['м'], 't': ['т'], 'u': ['и', 'у'], 'i': ['и'],
  'n': ['п', 'н'], 'r': ['г', 'р'], 'l': ['л'], 'd': ['д'], 'g': ['г'],
  'z': ['з'], 's': ['с'], 'v': ['в'], 'j': ['ж'], 'w': ['ш'], '3': ['з'],
  '0': ['о'], '6': ['б']
};

function fixMixedScript(word) {
  const w = String(word).toLowerCase();
  const hasCyr = /[а-яөүё]/.test(w);
  const hasLat = /[a-z]/.test(w);
  if (!hasCyr || !hasLat) return null;

  // Латин үсэг бүрийг кирилл хоснуудаар нь орлуулж, санд байгаа
  // хувилбарыг хайна (комбинац хязгаартай — 64 хүртэл)
  let candidates = [''];
  for (const ch of w) {
    const subs = /[a-z0-9]/.test(ch) ? (LOOKALIKE[ch] || [ch]) : [ch];
    const next = [];
    for (const c of candidates) {
      for (const s of subs) {
        next.push(c + s);
        if (next.length > 64) break;
      }
      if (next.length > 64) break;
    }
    candidates = next;
  }
  for (const c of candidates) {
    if (isKnown(c)) return c;
  }
  return null;
}

// ── Гарын байрлалын алдаа (QWERTY дээр монголоор бичих) ───────
// Монгол стандарт (МНС) гарын байрлал: хэрэглэгч гараа монгол гэж
// бодоод, бодит байдалд EN горимд байхад гарах хөрвүүлэлт.
const LAYOUT = {
  'q': 'ф', 'w': 'ц', 'e': 'у', 'r': 'ж', 't': 'э', 'y': 'н', 'u': 'г',
  'i': 'ш', 'o': 'ү', 'p': 'з', '[': 'х', ']': 'ъ',
  'a': 'й', 's': 'ы', 'd': 'б', 'f': 'ө', 'g': 'а', 'h': 'х', 'j': 'р',
  'k': 'о', 'l': 'л', ';': 'д', "'": 'п',
  'z': 'я', 'x': 'ч', 'c': 'ё', 'v': 'с', 'b': 'м', 'n': 'и', 'm': 'т',
  ',': 'ь', '.': 'в', '/': 'ю'
};

function decodeLayout(text) {
  const raw = String(text);
  // Зөвхөн латин + цэг тэмдэгтээс бүрдсэн, "үг шиг харагдахгүй"
  // текстэд л оролдоно
  if (/[а-яөүёА-ЯӨҮЁ]/.test(raw)) return null;
  if (!/[a-z]/i.test(raw)) return null;

  const decoded = raw.toLowerCase().replace(/[a-z\[\];',./]/g, ch => LAYOUT[ch] || ch);

  // ӨӨРИЙГӨӨ ШАЛГАХ: хөрвүүлсний дараах үгсийн дийлэнх нь санд
  // байвал л "гарын байрлал андуурчээ" гэж дүгнэнэ. Эс бөгөөс
  // жинхэнэ латин бичлэг (transliteration) байсан гэсэн үг —
  // түүнд огт халдахгүй.
  const words = decoded.split(/\s+/).filter(x => x.length >= 2);
  if (!words.length) return null;
  let known = 0;
  for (const w of words) {
    if (isKnown(w) || correctWord(w)) known++;
  }
  if (known / words.length >= 0.6) return decoded;
  return null;
}

// ── Ярианы товчлол ("мэдкү" → "мэдэхгүй") ────────────────────
function applySlang(text) {
  load();
  let out = String(text);
  const low = out.toLowerCase();
  for (const [from, to] of Object.entries(DATA.slangMap || {})) {
    if (low.includes(from)) {
      out = out.replace(new RegExp('(^|\\s)' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|$|[?!.,])', 'gi'),
        (m, pre) => pre + to);
    }
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// 🎯 БҮТЭН ЗАСВАРЛАГЧ — текстийг алхам алхмаар сайжруулна
// ═══════════════════════════════════════════════════════════════
// ── АЮУЛГҮЙ засвар: зөвхөн ДҮРМЭЭР тайлбарлагдах алдаанууд ─────
// fold (ү↔у, ө↔о), латин суваг, цагаан толгойн 35 үсгийн андуурал
// (и↔й, ы↔ий, щ→ш, ь/ъ гээгдэл). Таамаглаж ойролцоо үг ХАЙДАГГҮЙ
// тул "төлөгдөөгүй", "нэхээд" мэт санд байхгүй ч ЗӨВ хэлбэрүүдийг
// эвддэггүй. normalize-ийн (мессеж бүрийн) зам энийг хэрэглэнэ;
// бүрэн fuzzy (correctWord) нь сүүлчийн шатны тодруулгад л үлдэнэ.
function correctWordSafe(word) {
  const w = String(word).toLowerCase().trim();
  if (w.length < 4) return null;
  if (/\d/.test(w)) return null;
  if (isKnown(w)) return null;
  ensureBuckets();

  const fw = fold(w);
  const foldHit = foldIndex.get(fw);
  if (foldHit) return foldHit;

  const asLatin = cyrToLatin(w);
  if (asLatin) {
    const latHit = DATA.lat[asLatin];
    if (latHit && latHit !== w) return latHit;
  }

  const alphabet = require('./alphabet');
  for (const v of alphabet.variants(w)) {
    if (DATA.cyr[v] !== undefined) return v;
    const vf = foldIndex.get(fold(v));
    if (vf) return vf;
  }
  return null;
}

function correctText(text, opts = {}) {
  let t = String(text);
  const notes = [];
  // safe: true → зөвхөн дүрмийн засвар (таамгийн fuzzy-гүй)
  const fixWord = opts.safe ? correctWordSafe : correctWord;

  // 1. Гарын байрлал (бүтэн текстээр, өөрийгөө шалгадаг)
  const layoutFixed = decodeLayout(t);
  if (layoutFixed) {
    notes.push('layout');
    t = layoutFixed;
  }

  // 2. Товчлол, ярианы хэллэг
  const slangFixed = applySlang(t);
  if (slangFixed !== t) { notes.push('slang'); t = slangFixed; }

  // 3. Үг бүрээр: холимог үсэг → латин → үсгийн алдаа
  const tokens = t.split(/(\s+)/);
  let changed = false;
  const fixed = tokens.map(tok => {
    if (/^\s+$/.test(tok) || tok.length < 3) return tok;
    if (/\d/.test(tok)) return tok;                    // тоонд халдахгүй
    const clean = tok.toLowerCase().replace(/[?!.,]+$/, '');
    const tail = tok.slice(clean.length);
    if (isKnown(clean)) return tok;

    const mixed = fixMixedScript(clean);
    if (mixed) { changed = true; return mixed + tail; }

    const latin = fromLatin(clean);
    if (latin) { changed = true; return latin + tail; }

    const corr = fixWord(clean);
    if (corr) { changed = true; return corr + tail; }
    return tok;
  }).join('');
  if (changed) notes.push('typo');

  return { text: fixed, changed: fixed !== String(text), notes };
}

function emotionWords(tag) {
  load();
  return (DATA.emotionTags && DATA.emotionTags[tag]) || [];
}

function stats() {
  load();
  return DATA.counts;
}

module.exports = {
  isKnown, rootOf, fromLatin, correctWord, correctWordSafe, fixMixedScript,
  decodeLayout, applySlang, correctText, emotionWords, stats,
  _internals: { distance, bucketKey, LAYOUT, LOOKALIKE }
};
