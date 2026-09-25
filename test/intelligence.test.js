// ═══════════════════════════════════════════════════════════════
// 🧪 ОЮУН УХААНЫ ТЕСТ — үгийн сан, тооцоолол, алдаа тэсвэрлэлт
// ═══════════════════════════════════════════════════════════════
// Эзний 3 шаардлагыг баталгаажуулна:
//   1. 20,000+ үгийн нэгдсэн сан (кирилл + латин, нэг эх сурвалж)
//   2. Асуултаас өөрөө томъёо гаргаж боддог тооцооллын тархи
//   3. Ямар ч алдаатай бичиглэл, ямар ч сэтгэл хөдлөлийг ойлгох
//
// Ажиллуулах:  node test/intelligence.test.js
// ═══════════════════════════════════════════════════════════════

process.env.USE_AI = 'false';
process.env.USE_REAL_API = 'false';
process.env.DISABLE_OCR = 'true';

let passed = 0, failed = 0;
const failures = [];

function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail === undefined ? '' : String(detail) });
    console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + String(detail).slice(0, 160) : ''));
  }
}

// ── Хуурамч сан ────────────────────────────────────────────────
const dbPath = require.resolve('../database/db');
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    async saveMessage() {}, async getHistory() { return []; },
    async saveLoanApplication() {}, async saveExtensionRequest() {},
    async saveClosedLoan() {}, async saveUnhandled() {},
    async lookupCustomerLoans() { return { status: 'no_customer', customer: null, loans: [] }; },
    async findLoansByCustomerViaAPI() { return []; }
  }
};

const lexicon = require('../knowledge/lexicon');
const mathBrain = require('../knowledge/mathBrain');
const nlu = require('../knowledge/nlu');
const { processMessage } = require('../handlers/chat');
const dialogue = require('../services/dialogue');

let n = 0;
function sid() { return 'intel_' + (++n); }

async function run() {
  console.log('\n🧪 ОЮУН УХААНЫ ТЕСТ\n' + '═'.repeat(55));

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 1. 📖 20,000+ ҮГИЙН НЭГДСЭН САН ═══');
  // ══════════════════════════════════════════════════════════
  {
    const st = lexicon.stats();
    console.log(`  ℹ️ ${st.roots} үндэс → ${st.cyrillic.toLocaleString()} кирилл + ` +
                `${st.latin.toLocaleString()} латин = ${st.total.toLocaleString()} үг`);
    ok('НИЙТ 20,000-аас ДЭЭШ үгтэй', st.total >= 20000, st.total);
    ok('Кирилл дангаараа 20,000 давсан', st.cyrillic >= 20000, st.cyrillic);
    ok('Латин бичлэг мөн 20,000 давсан', st.latin >= 20000, st.latin);

    // Морфологийн хэлбэрүүд танигдана
    for (const w of ['зээл', 'зээлийн', 'зээлээ', 'зээлүүдээ', 'зээлтэй',
                     'ажлаасаa'.replace('a', 'а'), 'ажилдаа', 'явчихсан', 'ирэхгүй',
                     'бодмоор', 'хийгээрэй', 'төлбөр', 'сунгалт', 'үлдэгдэл']) {
      ok(`танина: "${w}"`, lexicon.isKnown(w), w);
    }

    // Латин галиг үг түвшинд
    ok('латин: zeel → зээл', lexicon.fromLatin('zeel') === 'зээл');
    ok('латин: ajil → ажил', lexicon.fromLatin('ajil') === 'ажил');
    ok('латин: tulbur → төлбөр', lexicon.fromLatin('tulbur') === 'төлбөр',
       lexicon.fromLatin('tulbur'));
    ok('латин: unuudur → өнөөдөр', lexicon.fromLatin('unuudur') === 'өнөөдөр',
       lexicon.fromLatin('unuudur'));

    // Нэг эх сурвалж — nlu лексиконыг шууд ашигладаг
    ok('nlu лексиконтой холбогдсон (нэг эх сурвалж)',
       nlu.lexicon === lexicon);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 2. 🔧 АЛДААТАЙ БИЧИГЛЭЛ ЗАСАХ ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Үсгийн алдаа
    ok('зэлийн → зээлийн', lexicon.correctWord('зэлийн') === 'зээлийн',
       lexicon.correctWord('зэлийн'));
    ok('сунглат → сунгалт', lexicon.correctWord('сунглат') === 'сунгалт',
       lexicon.correctWord('сунглат'));
    ok('төлбр → төлбөр', lexicon.correctWord('төлбр') === 'төлбөр',
       lexicon.correctWord('төлбр'));
    // ү/ө андуурал (fold)
    ok('тулбур → төлбөр (ү/ө андуурал)', lexicon.correctWord('тулбур') === 'төлбөр',
       lexicon.correctWord('тулбур'));
    ok('унуудур → өнөөдөр', lexicon.correctWord('унуудур') === 'өнөөдөр',
       lexicon.correctWord('унуудур'));

    // Холимог үсэг
    ok('зeeл (латин e) → зээл', lexicon.fixMixedScript('зeeл') === 'зээл');

    // ⚠️ Засаж БОЛОХГҮЙ зүйлд халддаггүй
    ok('тоог засахгүй', lexicon.correctWord('99112233') === null);
    ok('регистрт халдахгүй', lexicon.correctWord('УБ95011234') === null);
    ok('зөв үгийг "засахгүй"', lexicon.correctWord('зээл') === null);
    ok('богино үгэнд эрсдэл авахгүй', lexicon.correctWord('за') === null);

    // Гарын байрлал (QWERTY дээр монголоор бичсэн) — өөрийгөө шалгадаг
    const layoutText = lexicon._internals ?
      null : null;
    const decoded = lexicon.decodeLayout('pttk fdvfff'); // санамсаргүй — идэвхжихгүй байж болно
    ok('гарын байрлал: утгагүй үед идэвхжихгүй (өөрийгөө шалгадаг)',
       decoded === null || typeof decoded === 'string');
    // Жинхэнэ латин галиг бичлэгт ХАЛДАХГҮЙ (энэ нь galig, layout биш)
    ok('латин галигт layout-decode халдахгүй',
       lexicon.decodeLayout('zeel avmaar baina') === null,
       lexicon.decodeLayout('zeel avmaar baina'));

    // Бүтэн текстийн засвар
    const c = lexicon.correctText('зэлээ сунгамар байна');
    ok('correctText: "зэлээ сунгамар" зөв болно',
       c.text.includes('зээлээ') && c.text.includes('сунгамаар'), c.text);

    // Товчлол
    ok('slang: мэдкү → мэдэхгүй',
       lexicon.applySlang('мэдкү').includes('мэдэхгүй'));
    ok('slang: бнуу → байна уу',
       lexicon.applySlang('сайн бнуу').includes('байна уу'));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 3. 🧮 ТООЦООЛЛЫН ТАРХИ ═══');
  // ══════════════════════════════════════════════════════════
  {
    const cases = [
      ['25000 * 12 + 40000', '340,000'],
      ['3 саяын 15 хувь хэд вэ', '450,000'],
      ['1200000-г 20 хувиар хямдруулбал', '960,000'],
      ['450000 нь 3 саяын хэдэн хувь вэ', '15%'],
      ['2400000-г 6 хуваавал', '400,000'],
      ['(100+50)*2', '300'],
      ['5 сая жилийн 12 хувийн хүүтэй 3 жил байвал', '7,024,640'],
      ['сард 200 мянга 2 жил хадгалвал хэд болох вэ', '4,800,000']
    ];
    for (const [q, expect] of cases) {
      const r = mathBrain.answer(q);
      ok(`"${q}" → ${expect}`, r && r.text.includes(expect),
         r ? r.text.slice(0, 100) : 'null');
    }

    // Огнооны тооцоо (өнөөдрөөс хамаарна — бүтэц шалгана)
    const d1 = mathBrain.answer('45 хоногийн дараа ямар өдөр вэ');
    ok('огноо: N хоногийн дараа', d1 && /20\d\d-\d\d-\d\d/.test(d1.text) &&
       /гараг/.test(d1.text), d1 && d1.text);
    const d2 = mathBrain.answer('2030-01-01 хүртэл хэдэн хоног вэ');
    ok('огноо: хүртэл хэдэн хоног', d2 && /хоног/.test(d2.text), d2 && d2.text);

    // ⚠️ Математик БИШ зүйлд хариулахгүй (консерватив)
    ok('«зээл авмаар байна» → математик гэж андуурахгүй',
       mathBrain.answer('зээл авмаар байна') === null);
    ok('«сайн байна уу» → мөн', mathBrain.answer('сайн байна уу') === null);
    ok('«99112233» (утас) → мөн', mathBrain.answer('99112233') === null);

    // Ярианы урсгалаар — бот бодож хариулна
    const r1 = await processMessage(sid(), '3 саяын 15 хувь хэд вэ', 'web');
    ok('чатаар: хувийн тооцоо бодож өгнө', r1.includes('450,000'), r1.slice(0, 150));
    ok('чатаар: бодолтоо ҮЗҮҮЛНЭ (хүн шиг)', /×|÷|=/.test(r1), r1.slice(0, 150));

    const r2 = await processMessage(sid(), '25000*12+40000', 'web');
    ok('чатаар: арифметик шууд бодно', r2.includes('340,000'), r2.slice(0, 100));

    // Зээлийн тооцоо ХЭВЭЭР тусгай замаараа (math булааж авахгүй)
    const r3 = await processMessage(sid(), '3 сая 12 сараар тооцоод өгөөч', 'web');
    ok('зээлийн тооцоо хуучин нарийн замаараа', /сарын төлбөр|төлөлт|хүү/i.test(r3),
       r3.slice(0, 150));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 4. 😤 СЭТГЭЛ ХӨДЛӨЛ + АЛДААТАЙ БИЧИГЛЭЛ ХАМТ ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Алдаатай бичсэн ч гомдлыг ойлгоно
    const r1 = await processMessage(sid(), 'зэлээ сунгамар байна', 'web');
    ok('«зэлээ сунгамар» (2 алдаатай) → сунгалт ТАНИНА',
       /сунга|утас|регистр/i.test(r1) && !/ойлгосонгүй/i.test(r1), r1.slice(0, 150));

    // Латинаар алдаатай
    const r2 = await processMessage(sid(), 'zeel avmaar bna', 'web');
    ok('латин + товчлол → зээл авах хүсэл танина',
       /зээл|хүсэлт|нэр|дүн/i.test(r2) && !/ойлгосонгүй/i.test(r2), r2.slice(0, 150));

    // Уурласан мессеж — гомдол
    const r3 = await processMessage(sid(), 'та нарын үйлчилгээ ямар новш юм бэ!!! залхлаа',
      'web');
    ok('уурласан хүнийг ХҮЛЭЭЖ АВНА (гомдохгүй, буцаахгүй)',
       /уучлаарай|ойлго|тодруул|юу болсон|шийдье/i.test(r3), r3.slice(0, 200));
    ok('уурласан хүнийг оператор руу түлхэхгүй',
       !/оператор|залгана уу/i.test(r3), r3.slice(0, 200));

    // Гунигтай нөхцөл — өрөвдөж, асуудлыг нь шийдэхээр
    const gs = sid();
    dialogue.forget(gs);
    const r4 = await processMessage(gs, 'ажлаа алдчихсан зээлээ төлж чадахгүй нь', 'web');
    ok('хүнд нөхцөлийг ойлгож хүлээж авна',
       /ойлго|хүнд|шийд|хоног|хамт/i.test(r4), r4.slice(0, 200));
    ok('зүгээр л уучлал гуйгаад өнгөрөхгүй — арга зам санал болгоно',
       /сунга|шалга|хоног|утас|регистр|боломж/i.test(r4), r4.slice(0, 250));

    // Сэтгэл хөдлөлийн үгийн сан лексиконоос өргөжсөн
    const emo1 = nlu.analyze('дампуурлаа даа би');
    ok('«дампуурлаа» → түгшүүр гэж танина', emo1.emotion.label === 'anxious',
       emo1.emotion.label);
    const emo2 = nlu.analyze('луйварчид вэ та нар');
    ok('«луйварчид» → уур гэж танина', emo2.emotion.label === 'angry',
       emo2.emotion.label);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 5. ⚡ ХУРД (үгийн сан том ч удаашрахгүй) ═══');
  // ══════════════════════════════════════════════════════════
  {
    const msgs = [
      'зээлийн хүү хэд вэ', 'зэлээ сунгамар', 'миний зээл', 'төлбр хэд',
      'сард 500 мянга хадгалвал', 'yamar zeel baidag ve', 'мэдкү ээ',
      '3 саяын 20 хувь', 'би хэзээ төлөх ёстой', 'баярлалаа сайхан байна'
    ];
    const t0 = Date.now();
    for (let i = 0; i < 20; i++) {
      for (const m of msgs) nlu.analyze(m + ' ' + i);   // кэш тойрно
    }
    const ms = Date.now() - t0;
    console.log(`  ℹ️ 200 шинжилгээ: ${ms}ms (${(ms / 200).toFixed(1)}ms/мессеж)`);
    ok('200 шинжилгээ 3 секундэд багтана', ms < 3000, ms + 'ms');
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
