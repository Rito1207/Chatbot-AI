// ═══════════════════════════════════════════════════════════════
// 🎓 LEARNING — ӨӨРӨӨ СУРДАГ ДАВХАРГА
// ═══════════════════════════════════════════════════════════════
//
// ЗАРЧИМ: Бот ХЭЛ сурна, БАРИМТ зохиохгүй.
//
//   ✅ Сурч болох зүйл:  "энэ өгүүлбэр аль сэдэв рүү хамаарах вэ"
//   ❌ Сурч болохгүй:    "хүү хэдэн хувь вэ" гэсэн ХАРИУЛТ
//
// Яагаад гэвэл зээлийн газарт бот өөрөө тоо зохиовол хууль зүйн
// хариуцлага үүснэ. Тиймээс энэ модуль ЗӨВХӨН одоо байгаа сэдвүүд
// рүү чиглүүлэх чадвараа сайжруулна. Хариулт байхгүй бол шинээр
// зохиохгүй — админд "47 хүн үүнийг асуулаа, хариулт алга" гэж
// мэдэгдэнэ.
//
// ───────────────────────────────────────────────────────────────
// ЯАЖ СУРАХ ВЭ? (хэрэглэгч тусгайлан юу ч хийхгүйгээр)
//
//   1️⃣ ТОДРУУЛГААР      Бот "1. Барьцаа уу? 2. Хүү юу?" гэж асуухад
//                        хэрэглэгч "1" гэвэл → ЗӨВ хариу нь баттай
//                        мэдэгдэнэ. Анхны өгүүлбэр + зөв сэдэв =
//                        сургалтын цэвэр жишээ.
//
//   2️⃣ ДАХИН БИЧСЭНЭЭР   Хэрэглэгч ойлгогдоогүй зүйл бичээд, дараа нь
//                        өөрөөр бичихэд ойлгогдвол → ЭХНИЙ өгүүлбэр
//                        нь мөн тэр сэдэв байсан гэж дүгнэнэ.
//
//   3️⃣ ҮР ДҮНГЭЭР        Хариултын дараа "баярлалаа" гэвэл ✅,
//                        "тийм биш", "ойлгосонгүй" гэвэл ❌.
//
//   4️⃣ ҮГИЙН УУРХАЙ      Тодорхой сэдэвт байнга давтагддаг ШИНЭ үгсийг
//                        илрүүлж, түлхүүр үг болгохоор санал болгоно.
//
// ───────────────────────────────────────────────────────────────
// ЯМАР ЗАГВАР ВЭ?
//
//   A. Хэллэгийн санах ой (phrase memory) — хамгийн хурдан.
//      Үгийн ҮНДСИЙГ эрэмбэлж "гарын үсэг" болгоно:
//        "зээлээ сунгамаар байна" → "зээл|сунга"
//      Ижил гарын үсэгтэй өгүүлбэр дахин ирвэл шууд таана.
//
//   B. Naive Bayes ангилагч — ерөнхийлж сурна.
//      Үг бүр сэдэв бүрт хэр давтагдсаныг тоолж магадлал бодно.
//      Энэ бол ЖИНХЭНЭ машин сургалт — зүгээр л гаднын үйлчилгээ
//      шаардахгүй, Node дотроо ажиллана.
//
// ⚠️ АЮУЛГҮЙ БАЙДАЛ: суралцах давхарга нь баталгаажуулалт, төлбөр,
//    зээлийн урсгалд ОГТ нөлөөлөхгүй. Зөвхөн чөлөөт асуултын
//    сэдэв таних хэсэгт л ажиллана.
// ═══════════════════════════════════════════════════════════════

const nlu = require('../knowledge/nlu');

// ── Тохиргоо ───────────────────────────────────────────────────
const CONFIG = {
  // Хэллэгийн санах ойд итгэхэд шаардах баталгааны тоо
  minPhraseEvidence: 2,
  // Naive Bayes-д итгэхэд шаардах нийт сургалтын жишээ
  minModelExamples: 25,
  // Bayes-ийн итгэлцлийн доод босго (log-магадлалын зөрүү)
  minBayesMargin: 1.2,
  // Дахин бичсэнийг "залруулга" гэж үзэх хамгийн урт хугацаа
  rephraseWindowMs: 120 * 1000,
  // Үгийн уурхай: админд санал болгоход шаардах нотолгоо
  vocabMinEvidence: 4,
  vocabMinSessions: 3,
  // Санах ойд барих дээд хэмжээ (DB байхгүй үед хамгаалалт)
  maxPhrases: 20000,
  // DB рүү бичих давтамж
  flushIntervalMs: 30 * 1000
};

// ═══════════════════════════════════════════════════════════════
// 1️⃣ ЗАГВАРЫН САНАХ ОЙ (hot path — DB хүлээхгүй)
// ═══════════════════════════════════════════════════════════════

const model = {
  // signature → { topics: { topicId: {pos, neg} }, lastSeen, example }
  phrases: new Map(),
  // "topicId::feature" → count
  tokenCounts: new Map(),
  // topicId → нийт шинжийн тоо
  topicTokenTotals: new Map(),
  // topicId → сургалтын жишээний тоо
  topicExamples: new Map(),
  totalExamples: 0,
  vocabSize: new Set()
};

// Админд санал болгох дараалал: key → { term, topicId, evidence, sessions }
const vocabCandidates = new Map();

// DB рүү бичих хүлээлгийн жагсаалт
const pending = { phrases: new Map(), tokens: new Map(), events: [], vocab: new Map() };

let db = null;            // database/db.js (заавал биш)
let ready = false;
let dirty = false;

// ═══════════════════════════════════════════════════════════════
// 2️⃣ ШИНЖ ЧАНАР ГАРГАХ (feature extraction)
// ═══════════════════════════════════════════════════════════════

// Утга багатай үгсийг хасна — эдгээр сэдэв ялгахад тус болохгүй.
// ⚠️ ҮНДЭСЛЭСЭН хэлбэрээр нь ч хасах ёстой: "гэсэн" бол түгээмэл үг
//    боловч үндэс нь "гэсэ" болох тул шууд шалгалтаас мултардаг байв.
const STOPWORD_STEMS = new Set();
for (const w of nlu.STOPWORDS) {
  STOPWORD_STEMS.add(w);
  STOPWORD_STEMS.add(nlu.stem(w));
}
// Ярианы "цавуу" үгс — сэдэв заахгүй ч байнга давтагддаг
for (const w of ['гэсэ', 'гэж', 'гээ', 'юмуу', 'даа', 'вээ', 'билээ', 'болов',
                 'уучлаарай', 'сайн', 'та', 'би', 'надад', 'танд']) {
  STOPWORD_STEMS.add(nlu.stem(w));
}

function contentStems(analysis) {
  return analysis.stems.filter(s =>
    s && s.length >= 2 && !STOPWORD_STEMS.has(s) && !/^\d+$/.test(s)
  );
}

// Хэллэгийн "гарын үсэг" — үг сольж бичсэн ч ижил гарна.
//   "зээлээ сунгамаар байна"  →  "зээл|сунга"
//   "сунгах гэсэн юм зээлээ"  →  "зээл|сунга"   ← ижил!
function signature(analysis) {
  const stems = [...new Set(contentStems(analysis))].sort();
  return stems.join('|');
}

// Хоёр өгүүлбэр утгын хувьд хэр давхцаж байна вэ (Jaccard).
// "Дахин бичсэн" ба "шинэ асуулт асуусан" хоёрыг ялгахад хэрэглэнэ.
function stemOverlap(a1, a2) {
  const s1 = new Set(contentStems(a1));
  const s2 = new Set(contentStems(a2));
  if (!s1.size || !s2.size) return 0;
  let inter = 0;
  for (const x of s1) if (s2.has(x)) inter++;
  return inter / (s1.size + s2.size - inter);
}

// Naive Bayes-ийн шинжүүд: ганц үг + зэргэлдээ хосууд
function features(analysis) {
  const stems = contentStems(analysis);
  const out = stems.slice();
  for (let i = 0; i < stems.length - 1; i++) {
    out.push(stems[i] + '_' + stems[i + 1]);
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ТААМАГЛАЛ (predict)
// ═══════════════════════════════════════════════════════════════

function predictFromPhrase(analysis) {
  const sig = signature(analysis);
  if (!sig) return null;
  const rec = model.phrases.get(sig);
  if (!rec) return null;

  let bestTopic = null, bestScore = 0;
  for (const topicId of Object.keys(rec.topics)) {
    const s = rec.topics[topicId];
    const net = s.pos - s.neg * 2;   // сөрөг санал 2 дахин хүнд
    if (net > bestScore) { bestScore = net; bestTopic = topicId; }
  }
  if (!bestTopic || bestScore < CONFIG.minPhraseEvidence) return null;

  return {
    topicId: bestTopic,
    evidence: bestScore,
    source: 'phrase',
    // Баталгаа их байх тусам итгэл өндөр (0.6 → 0.95)
    confidence: Math.min(0.95, 0.6 + bestScore * 0.08)
  };
}

function predictFromBayes(analysis) {
  if (model.totalExamples < CONFIG.minModelExamples) return null;

  const feats = features(analysis);
  if (!feats.length) return null;

  const vocab = model.vocabSize.size || 1;
  const scores = [];

  for (const entry of model.topicExamples) {
    const topicId = entry[0];
    const exCount = entry[1];
    // log P(topic)
    let score = Math.log(exCount / model.totalExamples);
    const total = model.topicTokenTotals.get(topicId) || 0;

    for (const f of feats) {
      const c = model.tokenCounts.get(topicId + '::' + f) || 0;
      // Laplace smoothing — хараагүй үгэнд ч 0 биш утга өгнө
      score += Math.log((c + 1) / (total + vocab));
    }
    scores.push({ topicId, score });
  }

  if (scores.length < 2) return null;
  scores.sort((a, b) => b.score - a.score);

  const margin = scores[0].score - scores[1].score;
  if (margin < CONFIG.minBayesMargin) return null;

  return {
    topicId: scores[0].topicId,
    margin,
    source: 'bayes',
    confidence: Math.min(0.9, 0.5 + margin / 20)
  };
}

// Үндсэн таамаглал — эхлээд хэллэгийн санах ой, дараа нь Bayes
function predict(analysis) {
  if (!ready) return null;
  return predictFromPhrase(analysis) || predictFromBayes(analysis);
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ СУРАЛЦАХ (learn)
// ═══════════════════════════════════════════════════════════════
//
// weight > 0 = зөв байсан (бататгах)
// weight < 0 = буруу байсан (сулруулах)
//
function learn(analysis, topicId, weight, meta) {
  if (!topicId || !analysis) return;
  if (weight === undefined) weight = 1;
  meta = meta || {};

  const sig = signature(analysis);
  if (!sig) return;

  // ── A. Хэллэгийн санах ой ──
  let rec = model.phrases.get(sig);
  if (!rec) {
    if (model.phrases.size >= CONFIG.maxPhrases) pruneOldPhrases();
    rec = { topics: {}, lastSeen: Date.now(), example: String(analysis.raw || '').slice(0, 200) };
    model.phrases.set(sig, rec);
  }
  if (!rec.topics[topicId]) rec.topics[topicId] = { pos: 0, neg: 0 };
  if (weight > 0) rec.topics[topicId].pos += weight;
  else rec.topics[topicId].neg += Math.abs(weight);
  rec.lastSeen = Date.now();
  pending.phrases.set(sig, rec);

  // ── B. Naive Bayes (зөвхөн эерэг жишээгээр сурна) ──
  if (weight > 0) {
    const feats = features(analysis);
    for (const f of feats) {
      const key = topicId + '::' + f;
      model.tokenCounts.set(key, (model.tokenCounts.get(key) || 0) + weight);
      model.vocabSize.add(f);
      pending.tokens.set(key, model.tokenCounts.get(key));
    }
    model.topicTokenTotals.set(topicId,
      (model.topicTokenTotals.get(topicId) || 0) + feats.length * weight);
    model.topicExamples.set(topicId, (model.topicExamples.get(topicId) || 0) + 1);
    model.totalExamples++;

    // ── C. Үгийн уурхай ──
    mineVocabulary(analysis, topicId, meta.sessionId);
  }

  dirty = true;
}

// Хуучирсан хэллэгүүдийг цэвэрлэх (санах ой хамгаалах)
function pruneOldPhrases() {
  const entries = Array.from(model.phrases.entries())
    .sort((a, b) => (a[1].lastSeen || 0) - (b[1].lastSeen || 0));
  const removeCount = Math.floor(entries.length * 0.2);
  for (let i = 0; i < removeCount; i++) model.phrases.delete(entries[i][0]);
}

// ═══════════════════════════════════════════════════════════════
// 5️⃣ ҮГИЙН УУРХАЙ — шинэ түлхүүр үг олох
// ═══════════════════════════════════════════════════════════════
// Тодорхой сэдэв рүү дахин дахин чиглэдэг ШИНЭ үгсийг илрүүлж,
// админд "үүнийг topics.js-д нэмэх үү?" гэж санал болгоно.
// Ингэснээр УДААН суралцсан зүйл нь ХУРДАН дүрэм болж хувирна.

let knownKeywordCache = null;

function knownKeywords() {
  if (knownKeywordCache) return knownKeywordCache;
  knownKeywordCache = new Set();
  try {
    const TOPICS = require('../knowledge/topics');
    for (const t of TOPICS.TOPICS) {
      const all = (t.keywords || []).concat(t.latin || []);
      for (const kw of all) {
        for (const w of kw.split(/[\s*]+/)) {
          if (w) knownKeywordCache.add(nlu.stem(w.toLowerCase()));
        }
      }
    }
  } catch (e) { /* topics ачаалагдаагүй байж болно */ }
  return knownKeywordCache;
}

function mineVocabulary(analysis, topicId, sessionId) {
  const known = knownKeywords();
  for (const stem of new Set(contentStems(analysis))) {
    if (stem.length < 4) continue;
    if (known.has(stem)) continue;

    const key = topicId + '::' + stem;
    let cand = vocabCandidates.get(key);
    if (!cand) {
      cand = { term: stem, topicId, evidence: 0, sessions: new Set(), examples: [] };
      vocabCandidates.set(key, cand);
    }
    cand.evidence++;
    if (sessionId) cand.sessions.add(sessionId);
    if (cand.examples.length < 3) cand.examples.push(String(analysis.raw || '').slice(0, 120));
    pending.vocab.set(key, cand);
  }
}

// Админд үзүүлэх бэлэн саналууд
function vocabularySuggestions(limit) {
  limit = limit || 30;
  const out = [];
  for (const cand of vocabCandidates.values()) {
    if (cand.evidence >= CONFIG.vocabMinEvidence &&
        cand.sessions.size >= CONFIG.vocabMinSessions) {
      out.push({
        term: cand.term,
        topicId: cand.topicId,
        evidence: cand.evidence,
        sessions: cand.sessions.size,
        examples: cand.examples
      });
    }
  }
  return out.sort((a, b) => b.evidence - a.evidence).slice(0, limit);
}

// ═══════════════════════════════════════════════════════════════
// 6️⃣ ЯРИАНЫ ТУРШИД СИГНАЛ ЦУГЛУУЛАХ
// ═══════════════════════════════════════════════════════════════
// dialogue.js мессеж бүрийн дараа observe()-ийг дуудна.
// Энэ функц ӨМНӨХ ээлжийн үр дүнг ОДООГИЙН мессежээр дүгнэнэ.

const turnLog = new Map();   // sessionId → сүүлийн ээлжийн мэдээлэл
const TURN_TTL_MS = 15 * 60 * 1000;

// Хэрэглэгч "буруу ойлголоо" гэж хэлж байгаа эсэх
const NEGATIVE_RE = /^(биш|тийм биш|үгүй биш|буруу|ойлгосонгүй|ойлгохгүй|тэр биш|энэ биш|өөр юм)/;
// Хэрэглэгч сэтгэл хангалуун байгаа эсэх
const POSITIVE_RE = /(баярла|ойлголоо|за зөв|тийм ээ|мундаг|гоё|болж байна)/;

function observe(sessionId, analysis, resolution) {
  const now = Date.now();
  const prev = turnLog.get(sessionId);

  // ── Өмнөх ээлжийг дүгнэх ──
  if (prev && now - prev.at < TURN_TTL_MS) {
    const t = analysis.text;

    // ❌ ТОДОРХОЙ СӨРӨГ: "тийм биш", "буруу"
    if (NEGATIVE_RE.test(t) && prev.topicId) {
      learn(prev.analysis, prev.topicId, -1, { sessionId });
      recordEvent(sessionId, prev, 'negative');
    }
    // ✅ ТОДОРХОЙ ЭЕРЭГ: "баярлалаа", "ойлголоо"
    else if (POSITIVE_RE.test(t) && prev.topicId && prev.understood) {
      learn(prev.analysis, prev.topicId, 1, { sessionId });
      recordEvent(sessionId, prev, 'positive');
    }
    // 🔁 ЗАЛРУУЛГА: хэрэглэгч дахин бичсэн үү?
    //
    //    Хоёр тохиолдол бий:
    //
    //    (a) Өмнөх нь ОГТ ойлгогдоогүй → одоо итгэлтэй ойлгогдлоо.
    //        "Ойлгосонгүй" гэсэн хариу авсан хүн сэдэв солихоос илүү
    //        ДАХИН БИЧИХ магадлалтай тул шууд сургалтын жишээ болгоно.
    //
    //    (b) Өмнөх нь ДУНД зэрэг итгэлтэй таарсан (бот таамагласан) →
    //        одоо өөрөөр бичихэд ӨӨР сэдэв гарлаа. Энэ нь бот буруу
    //        таасан байж болно. ГЭХДЭЭ хэрэглэгч зүгээр л шинэ асуулт
    //        асуусан байж бас болно. Тиймээс хоёр өгүүлбэр УТГЫН
    //        ХУВЬД ДАВХЦАЖ байвал л залруулга гэж үзнэ.
    else if (resolution && resolution.topic &&
             resolution.confidence === 'high' &&
             now - prev.at < CONFIG.rephraseWindowMs &&
             resolution.topic.id !== prev.topicId) {

      if (!prev.understood) {
        learn(prev.analysis, resolution.topic.id, 2, { sessionId });
        recordEvent(sessionId, prev, 'rephrase-' + resolution.topic.id);
      } else if (prev.confidence === 'medium' &&
                 stemOverlap(prev.analysis, analysis) >= 0.3) {
        // Бот таасан ч хэрэглэгч ижил утгыг өөрөөр давтсан → зассан
        learn(prev.analysis, resolution.topic.id, 1, { sessionId });
        learn(prev.analysis, prev.topicId, -1, { sessionId });
        recordEvent(sessionId, prev, 'correction-' + resolution.topic.id);
      }
    }
  }

  // ── Одоогийн ээлжийг тэмдэглэх ──
  turnLog.set(sessionId, {
    at: now,
    analysis,
    topicId: (resolution && resolution.topic) ? resolution.topic.id : null,
    confidence: resolution ? resolution.confidence : 'none',
    understood: !!(resolution && resolution.topic && resolution.confidence !== 'low'),
    text: String(analysis.raw || '').slice(0, 200)
  });

  if (turnLog.size > 5000) {
    for (const entry of turnLog) {
      if (now - entry[1].at > TURN_TTL_MS) turnLog.delete(entry[0]);
    }
  }
}

// Тодруулгын хариултаас суралцах — ХАМГИЙН БАТТАЙ дохио.
// Хэрэглэгч өөрөө "1" гэж заасан тул алдаа гарах магадлал бага.
function learnFromClarify(sessionId, originalAnalysis, chosenTopicId) {
  if (!originalAnalysis || !chosenTopicId) return;
  learn(originalAnalysis, chosenTopicId, 3, { sessionId });
  recordEvent(sessionId, { text: originalAnalysis.raw, topicId: chosenTopicId }, 'clarify');
}

// Урсгал амжилттай дуустал хүрсэн — сэдэв зөв байсан гэсэн үг
function learnFromCompletion(sessionId, topicId) {
  const prev = turnLog.get(sessionId);
  if (prev && prev.analysis && topicId) {
    learn(prev.analysis, topicId, 1, { sessionId });
  }
}

function recordEvent(sessionId, turn, outcome) {
  pending.events.push({
    sessionId,
    message: String(turn.text || '').slice(0, 300),
    topicId: turn.topicId,
    outcome
  });
  if (pending.events.length > 500) pending.events.splice(0, 250);
}

// ═══════════════════════════════════════════════════════════════
// 7️⃣ ХАДГАЛАЛТ (DB) — байхгүй бол санах ойд ажиллана
// ═══════════════════════════════════════════════════════════════

async function ensureTables() {
  if (!db || !db.pool) return false;
  await db.pool.query(
    'CREATE TABLE IF NOT EXISTS learned_phrases (' +
    ' signature TEXT PRIMARY KEY,' +
    ' topics JSONB NOT NULL DEFAULT \'{}\',' +
    ' example TEXT,' +
    ' last_seen TIMESTAMP DEFAULT NOW())');
  await db.pool.query(
    'CREATE TABLE IF NOT EXISTS learned_tokens (' +
    ' topic_id VARCHAR(60) NOT NULL,' +
    ' feature TEXT NOT NULL,' +
    ' count REAL DEFAULT 0,' +
    ' PRIMARY KEY (topic_id, feature))');
  await db.pool.query(
    'CREATE TABLE IF NOT EXISTS learned_topic_stats (' +
    ' topic_id VARCHAR(60) PRIMARY KEY,' +
    ' examples INTEGER DEFAULT 0,' +
    ' token_total REAL DEFAULT 0)');
  await db.pool.query(
    'CREATE TABLE IF NOT EXISTS learning_events (' +
    ' id SERIAL PRIMARY KEY,' +
    ' session_id VARCHAR(100),' +
    ' message TEXT,' +
    ' topic_id VARCHAR(60),' +
    ' outcome VARCHAR(40),' +
    ' created_at TIMESTAMP DEFAULT NOW())');
  await db.pool.query(
    'CREATE TABLE IF NOT EXISTS learned_vocab (' +
    ' id SERIAL PRIMARY KEY,' +
    ' term VARCHAR(80) NOT NULL,' +
    ' topic_id VARCHAR(60) NOT NULL,' +
    ' evidence INTEGER DEFAULT 0,' +
    ' sessions INTEGER DEFAULT 0,' +
    ' examples JSONB DEFAULT \'[]\',' +
    ' status VARCHAR(20) DEFAULT \'pending\',' +
    ' created_at TIMESTAMP DEFAULT NOW(),' +
    ' UNIQUE (term, topic_id))');
  return true;
}

async function loadModel() {
  if (!db || !db.pool) return;

  const phrases = await db.pool.query(
    'SELECT signature, topics, example FROM learned_phrases');
  for (const r of phrases.rows) {
    model.phrases.set(r.signature, {
      topics: r.topics || {},
      example: r.example,
      lastSeen: Date.now()
    });
  }

  const tokens = await db.pool.query(
    'SELECT topic_id, feature, count FROM learned_tokens');
  for (const r of tokens.rows) {
    model.tokenCounts.set(r.topic_id + '::' + r.feature, Number(r.count));
    model.vocabSize.add(r.feature);
  }

  const stats = await db.pool.query(
    'SELECT topic_id, examples, token_total FROM learned_topic_stats');
  for (const r of stats.rows) {
    model.topicExamples.set(r.topic_id, r.examples);
    model.topicTokenTotals.set(r.topic_id, Number(r.token_total));
    model.totalExamples += r.examples;
  }

  const vocab = await db.pool.query(
    'SELECT term, topic_id, evidence, sessions, examples FROM learned_vocab WHERE status = \'pending\'');
  for (const r of vocab.rows) {
    const sessions = new Set();
    for (let i = 0; i < (r.sessions || 0); i++) sessions.add('restored' + i);
    vocabCandidates.set(r.topic_id + '::' + r.term, {
      term: r.term, topicId: r.topic_id,
      evidence: r.evidence, sessions,
      examples: r.examples || []
    });
  }

  console.log('🎓 Суралцсан загвар ачааллаа: ' + model.phrases.size + ' хэллэг, ' +
              model.totalExamples + ' жишээ, ' + vocabCandidates.size + ' үгийн санал');
}

async function flush() {
  if (!db || !db.pool || !dirty) return;

  try {
    for (const entry of pending.phrases) {
      await db.pool.query(
        'INSERT INTO learned_phrases (signature, topics, example, last_seen)' +
        ' VALUES ($1, $2, $3, NOW())' +
        ' ON CONFLICT (signature) DO UPDATE SET topics = $2, last_seen = NOW()',
        [entry[0], JSON.stringify(entry[1].topics), entry[1].example || null]
      );
    }
    pending.phrases.clear();

    for (const entry of pending.tokens) {
      const key = entry[0];
      const idx = key.indexOf('::');
      await db.pool.query(
        'INSERT INTO learned_tokens (topic_id, feature, count) VALUES ($1, $2, $3)' +
        ' ON CONFLICT (topic_id, feature) DO UPDATE SET count = $3',
        [key.slice(0, idx), key.slice(idx + 2), entry[1]]
      );
    }
    pending.tokens.clear();

    for (const entry of model.topicExamples) {
      await db.pool.query(
        'INSERT INTO learned_topic_stats (topic_id, examples, token_total) VALUES ($1, $2, $3)' +
        ' ON CONFLICT (topic_id) DO UPDATE SET examples = $2, token_total = $3',
        [entry[0], entry[1], model.topicTokenTotals.get(entry[0]) || 0]
      );
    }

    for (const ev of pending.events) {
      await db.pool.query(
        'INSERT INTO learning_events (session_id, message, topic_id, outcome) VALUES ($1, $2, $3, $4)',
        [ev.sessionId, ev.message, ev.topicId, ev.outcome]
      );
    }
    pending.events.length = 0;

    for (const cand of pending.vocab.values()) {
      await db.pool.query(
        'INSERT INTO learned_vocab (term, topic_id, evidence, sessions, examples)' +
        ' VALUES ($1, $2, $3, $4, $5)' +
        ' ON CONFLICT (term, topic_id) DO UPDATE SET evidence = $3, sessions = $4, examples = $5',
        [cand.term, cand.topicId, cand.evidence, cand.sessions.size,
         JSON.stringify(cand.examples)]
      );
    }
    pending.vocab.clear();

    dirty = false;
  } catch (err) {
    console.error('⚠️ Сургалтын өгөгдөл хадгалах алдаа:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// 8️⃣ АДМИН ҮЙЛДЛҮҮД
// ═══════════════════════════════════════════════════════════════

async function approveVocab(term, topicId) {
  vocabCandidates.delete(topicId + '::' + term);
  knownKeywordCache = null;   // дахин тооцоолуулна
  if (db && db.pool) {
    await db.pool.query(
      'UPDATE learned_vocab SET status = \'approved\' WHERE term = $1 AND topic_id = $2',
      [term, topicId]);
  }
  return { term, topicId, status: 'approved' };
}

async function rejectVocab(term, topicId) {
  vocabCandidates.delete(topicId + '::' + term);
  if (db && db.pool) {
    await db.pool.query(
      'UPDATE learned_vocab SET status = \'rejected\' WHERE term = $1 AND topic_id = $2',
      [term, topicId]);
  }
  return { term, topicId, status: 'rejected' };
}

// Буруу сурсан хэллэгийг устгах
async function forgetPhrase(sig) {
  model.phrases.delete(sig);
  if (db && db.pool) {
    await db.pool.query('DELETE FROM learned_phrases WHERE signature = $1', [sig]);
  }
  return { signature: sig, status: 'forgotten' };
}

function stats() {
  const perTopic = [];
  for (const entry of model.topicExamples) {
    perTopic.push({ topicId: entry[0], examples: entry[1] });
  }
  perTopic.sort((a, b) => b.examples - a.examples);

  return {
    enabled: ready,
    phrases: model.phrases.size,
    totalExamples: model.totalExamples,
    features: model.vocabSize.size,
    topics: perTopic.slice(0, 20),
    vocabPending: vocabularySuggestions(100).length,
    modelActive: model.totalExamples >= CONFIG.minModelExamples,
    needsMoreExamples: Math.max(0, CONFIG.minModelExamples - model.totalExamples)
  };
}

// Сурсан хэллэгүүдийг үзэх (админ шалгахад)
function learnedPhrases(limit) {
  limit = limit || 50;
  const out = [];
  for (const entry of model.phrases) {
    const rec = entry[1];
    const ranked = Object.keys(rec.topics)
      .map(id => ({ id, net: rec.topics[id].pos - rec.topics[id].neg * 2 }))
      .sort((a, b) => b.net - a.net);
    if (ranked.length && ranked[0].net > 0) {
      out.push({
        signature: entry[0],
        topicId: ranked[0].id,
        strength: ranked[0].net,
        example: rec.example
      });
    }
  }
  return out.sort((a, b) => b.strength - a.strength).slice(0, limit);
}

// ═══════════════════════════════════════════════════════════════
// 9️⃣ ЭХЛҮҮЛЭХ
// ═══════════════════════════════════════════════════════════════

let flushTimer = null;

async function init(database) {
  db = database || null;
  try {
    if (db && db.pool) {
      await ensureTables();
      await loadModel();
    } else {
      console.log('🎓 Сургалтын давхарга санах ойн горимд ажиллаж байна (DB алга)');
    }
    ready = true;
  } catch (err) {
    // DB асуудалтай ч чат ажиллах ёстой — санах ойд үргэлжилнэ
    console.error('⚠️ Сургалтын давхарга DB-гүйгээр эхэллээ:', err.message);
    ready = true;
  }

  if (!flushTimer) {
    flushTimer = setInterval(function () { flush().catch(function () {}); }, CONFIG.flushIntervalMs);
    if (flushTimer.unref) flushTimer.unref();
  }
  return ready;
}

// Тестэд: загварыг цэвэрлэх
function reset() {
  model.phrases.clear();
  model.tokenCounts.clear();
  model.topicTokenTotals.clear();
  model.topicExamples.clear();
  model.vocabSize.clear();
  model.totalExamples = 0;
  vocabCandidates.clear();
  turnLog.clear();
  pending.phrases.clear();
  pending.tokens.clear();
  pending.vocab.clear();
  pending.events.length = 0;
  knownKeywordCache = null;
  ready = true;
}

module.exports = {
  init, flush, reset,
  predict, learn,
  observe, learnFromClarify, learnFromCompletion,
  vocabularySuggestions, approveVocab, rejectVocab, forgetPhrase,
  learnedPhrases, stats,
  signature, features,
  CONFIG,
  _model: model
};
