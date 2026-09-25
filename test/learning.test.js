// ═══════════════════════════════════════════════════════════════
// 🧪 СУРАЛЦАХ ДАВХАРГЫН ТЕСТ
// ═══════════════════════════════════════════════════════════════
// "Бот үнэхээр суралцаж байна уу?" гэдгийг нотлох тестүүд.
// Ажиллуулах:  node test/learning.test.js
// ═══════════════════════════════════════════════════════════════

const path = require('path');

// ── Өгөгдлийн санг хуурамчаар орлуулах ─────────────────────────
const dbPath = require.resolve('../database/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  pool: null,   // DB байхгүй → санах ойн горим
  async saveMessage() {}, async getHistory() { return []; },
  async saveLoanApplication() {}, async saveExtensionRequest() {},
  async saveClosedLoan() {}, async saveUnhandled() {},
  async findLoansByCustomerViaAPI() { return []; },
  async lookupCustomerLoans() { return { status: 'no_customer', customer: null, loans: [] }; }
} };

process.env.USE_AI = 'false';
process.env.USE_REAL_API = 'false';

const chat = require('../handlers/chat');
const learning = require('../services/learning');
const dialogue = require('../services/dialogue');
const nlu = require('../knowledge/nlu');

let passed = 0, failed = 0;
const failures = [];

function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail || '' });
    console.log('  ❌ ' + name + (detail ? '  → ' + detail : ''));
  }
}

// ⚠️ ЭДГЭЭР ХЭЛЛЭГИЙГ ДҮРЭМ ТАНИХГҮЙ БАЙХ ЁСТОЙ.
// Суралцах давхаргыг шалгахын тулд бот огт мэдэхгүй зүйл хэрэгтэй.
// Хэрэв ирээдүйд эдгээр үгийг topics.js-д нэмбэл ЭНЭ ТЕСТ УНАНА —
// тэр үед доорх хэллэгүүдийг өөр танихгүй үгээр солино уу.
// (Шалгах: node -e "…TOPICS.resolve(nlu.analyze('…'))" → topic null байх)
const UNKNOWN_PHRASE = 'ачааллаа хөнгөвчлөх боломж байгаа юу';
const UNKNOWN_PHRASE_2 = 'дарамтаа багасгах арга байна уу';
const NOVEL_WORD_PHRASE = 'зээлээ зөөлрүүлмээр байна';

let n = 0;
const S = () => 'learn-session-' + (++n);
const say = (s, m) => chat.processMessage(s, m, 'web');

async function run() {
  learning.reset();

  console.log('\n═══ 1. Хэллэгийн гарын үсэг (үгийн дараалал хамаагүй) ═══');
  {
    const sigs = [
      'зээлээ сунгамаар байна',
      'сунгах гэсэн юм зээлээ',
      'би зээлээ сунгах гэсэн юм даа'
    ].map(t => learning.signature(nlu.analyze(t)));
    ok('Ижил утгатай 3 өгүүлбэр → ижил гарын үсэг',
       new Set(sigs).size === 1, sigs.join(' / '));

    const other = learning.signature(nlu.analyze('зээлээ хаамаар байна'));
    ok('Өөр утгатай өгүүлбэр → өөр гарын үсэг', other !== sigs[0]);
  }

  console.log('\n═══ 2. Тодруулгаас суралцах (хамгийн баттай дохио) ═══');
  {
    learning.reset();
    // Ботод огт танихгүй хэллэг
    const unknown = nlu.analyze(UNKNOWN_PHRASE);
    ok('Эхлээд мэдэхгүй', learning.predict(unknown) === null);

    // Хэрэглэгч тодруулгад "extend" гэж заасан мэт
    learning.learnFromClarify('s1', unknown, 'extend');

    const guess = learning.predict(nlu.analyze(UNKNOWN_PHRASE));
    ok('Нэг удаагийн заавраас шууд сурлаа',
       guess && guess.topicId === 'extend', JSON.stringify(guess));
    ok('Эх сурвалж нь хэллэгийн санах ой', guess && guess.source === 'phrase');
  }

  console.log('\n═══ 3. Дахин бичсэнээс АВТОМАТААР суралцах ═══');
  {
    learning.reset();
    const s = S();

    // 1) Хэрэглэгч ойлгогдохгүй үгээр асууна
    await say(s, UNKNOWN_PHRASE_2);
    // 2) Тэгээд ойлгомжтойгоор дахин бичнэ → бот ойлгоно
    await say(s, 'зээл сунгах');

    // 3) Одоо ЭХНИЙ хэллэгийг бот сурсан байх ёстой
    const guess = learning.predict(nlu.analyze(UNKNOWN_PHRASE_2));
    ok('Дахин бичсэнээс эхний хэллэгийг сурлаа',
       guess && guess.topicId === 'extend', JSON.stringify(guess));
  }

  console.log('\n═══ 4. Сөрөг санал — буруу сурсныг мартах ═══');
  {
    learning.reset();
    const a = nlu.analyze('ямар нэг тусгай зүйл асуумаар байна');
    learning.learn(a, 'interest', 3);
    ok('Эхлээд сурсан', learning.predict(a)?.topicId === 'interest');

    // Хэрэглэгч "тийм биш" гэсэн 2 удаа
    learning.learn(a, 'interest', -1);
    learning.learn(a, 'interest', -1);
    ok('Сөрөг саналын дараа итгэхээ болилоо',
       learning.predict(a) === null, JSON.stringify(learning.predict(a)));
  }

  console.log('\n═══ 5. Naive Bayes ерөнхийлөл (шинэ өгүүлбэр таних) ═══');
  {
    learning.reset();
    // "хойшлуул" гэдэг үгийг extend-тэй холбож олон жишээгээр сургана
    const extendSamples = [
      'зээлээ хойшлуулмаар байна',
      'төлөлтөө хойшлуулах хүсэлтэй',
      'хойшлуулах боломжтой юу',
      'хугацаагаа хойшлуулъя',
      'төлбөрөө хойшлуулах',
      'хойшлуулах гэсэн юм',
      'зээл хойшлуулах',
      'хойшлуулж болох уу',
      'хойшлуулмаар байна',
      'хугацаа хойшлуул',
      'зээлээ хойшлуулах гэсэн',
      'хойшлуулах хүсэлт',
      'төлөлт хойшлуулъя'
    ];
    const contactSamples = [
      'оффис хаана байрладаг вэ',
      'байршил хаана вэ',
      'хаяг хаана байна',
      'газрын зураг өгөөч',
      'оффис руу яаж очих вэ',
      'байрлал хаана вэ',
      'хаана байрлалтай вэ',
      'оффисын байршил',
      'хаана очиж болох вэ',
      'газар хаана вэ',
      'оффис хаана',
      'байршлаа хэлээч',
      'хаяг хэлээч'
    ];
    extendSamples.forEach((t, i) => learning.learn(nlu.analyze(t), 'extend', 1, { sessionId: 'sx' + i }));
    contactSamples.forEach((t, i) => learning.learn(nlu.analyze(t), 'contact', 1, { sessionId: 'sc' + i }));

    const st = learning.stats();
    ok('Загвар идэвхжсэн (25+ жишээ)', st.modelActive, JSON.stringify(st.totalExamples));

    // Яг ижил өгүүлбэр биш — ШИНЭ хослол
    const g1 = learning.predict(nlu.analyze('хойшлуулах талаар асуумаар'));
    ok('Шинэ өгүүлбэрийг ерөнхийлж таньсан (extend)',
       g1 && g1.topicId === 'extend', JSON.stringify(g1));

    const g2 = learning.predict(nlu.analyze('оффис нь хаана вэ дээ'));
    ok('Шинэ өгүүлбэрийг ерөнхийлж таньсан (contact)',
       g2 && g2.topicId === 'contact', JSON.stringify(g2));
  }

  console.log('\n═══ 6. Үгийн уурхай — админд санал болгох ═══');
  {
    learning.reset();
    // 5 өөр хэрэглэгч "хойшлуулах" гэсэн үгийг extend-д хэрэглэв
    for (let i = 0; i < 5; i++) {
      learning.learn(nlu.analyze(NOVEL_WORD_PHRASE), 'extend', 1, { sessionId: 'u' + i });
    }
    const sug = learning.vocabularySuggestions();
    const found = sug.find(x => x.term.startsWith('зөөл'));
    ok('Шинэ түлхүүр үг илрүүлж санал болголоо', !!found, JSON.stringify(sug.slice(0, 3)));
    ok('Нотолгооны тоо бүртгэгдсэн', found && found.evidence >= 4 && found.sessions >= 3);

    // Аль хэдийн topics.js-д байгаа үгийг давхар санал болгохгүй
    const dup = sug.find(x => x.term === 'зээл' || x.term === 'сунга');
    ok('Байгаа түлхүүр үгийг давхардуулаагүй', !dup);
  }

  console.log('\n═══ 7. АЮУЛГҮЙ БАЙДАЛ — дүрэм давуу эрхтэй ═══');
  {
    learning.reset();
    // Санаатай БУРУУ зүйл сургая: "миний зээл" → contact гэж
    const bad = nlu.analyze('миний зээл');
    for (let i = 0; i < 6; i++) learning.learn(bad, 'contact', 3, { sessionId: 'bad' + i });

    // Гэвч дүрэм итгэлтэй тул урсгал ЗӨВ хэвээр байх ёстой
    const s = S();
    const reply = await say(s, 'миний зээл');
    ok('Буруу сурсан ч дүрэм ялсан (myLoan урсгал хэвээр)',
       /Утасны дугаар эсвэл регистр/.test(reply), reply.slice(0, 80));
  }

  console.log('\n═══ 8. Сурсан зүйл ярианд бодитоор нөлөөлөх ═══');
  {
    learning.reset();
    const phrase = UNKNOWN_PHRASE;

    // Сургалтын өмнө — ойлгохгүй
    const before = await say(S(), phrase);
    ok('Сургалтын өмнө ойлгосонгүй',
       /ойлгосонгүй|ойлгож чадсангүй|болов уу|тусал/i.test(before), before.slice(0, 70));

    // Тодруулгаар зааж өгнө
    learning.learnFromClarify('teacher', nlu.analyze(phrase), 'extend');

    // Сургалтын дараа — ЗӨВ урсгал руу орох ёстой
    const after = await say(S(), phrase);
    ok('Сургалтын дараа зөв урсгал руу орлоо',
       /Утасны дугаар эсвэл регистр|сунгах/i.test(after), after.slice(0, 90));
    ok('Хариулт өөрчлөгдсөн', before !== after);
  }

  console.log('\n═══ 9. Статистик, ил тод байдал ═══');
  {
    const st = learning.stats();
    ok('Статистик бүтэн', typeof st.phrases === 'number' &&
       typeof st.totalExamples === 'number' && Array.isArray(st.topics));
    const ph = learning.learnedPhrases(10);
    ok('Сурсан хэллэгийг жагсаан харуулж чадна', Array.isArray(ph));
    ok('Хэллэг бүр жишээ өгүүлбэртэй',
       ph.length === 0 || ph.every(x => x.signature && x.topicId));
  }

  console.log('\n' + '═'.repeat(55));
  console.log('  ✅ Тэнцсэн: ' + passed + '    ❌ Унасан: ' + failed);
  console.log('═'.repeat(55));

  if (failures.length) {
    console.log('\n📋 УНАСАН:\n');
    for (const f of failures) console.log('❌ ' + f.name + '\n   ' + f.detail + '\n');
    process.exitCode = 1;
  }
}

run().catch(err => {
  console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
  process.exitCode = 1;
});
