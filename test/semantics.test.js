// ═══════════════════════════════════════════════════════════════
// 🔬 УТГА ЗҮЙН ДАРАЛТЫН ТЕСТ — 28 бодит хэлбэр, латин эвдрэлтэй
// ═══════════════════════════════════════════════════════════════
// Хэрэглэгчид яг ингэж бичдэг: латин галиг, товчлол, залгамал
// үг, сэтгэл хөдлөл холилдсон. Мессеж бүрд ХОРИОТОЙ хариу (буруу
// зам руу унасны шинж — ихэвчлэн каталог) болон ХҮЛЭЭСЭН хариуны
// хэв шинжийг хоёуланг нь шалгана.
//
// Ажиллуулах:  node test/semantics.test.js
// ═══════════════════════════════════════════════════════════════

process.env.USE_AI = 'false';
process.env.USE_REAL_API = 'false';
process.env.DISABLE_OCR = 'true';

let passed = 0, failed = 0;
const failures = [];
function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: String(detail || '').slice(0, 200) });
    console.log('  ❌ ' + name + '  → ' + String(detail || '').slice(0, 140));
  }
}

// Хуурамч сан (complaints.test.js-тэй ижил загвар)
const dbPath = require.resolve('../database/db');
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    async saveMessage() {}, async getHistory() { return []; },
    async saveLoanApplication() {}, async saveExtensionRequest() {},
    async saveClosedLoan() {}, async saveUnhandled() {},
    async lookupCustomerLoans() { return { status: 'no_customer', customer: null, loans: [] }; },
    async findLoansByCustomerViaAPI() { return { status: 'no_customer', customer: null, loans: [] }; }
  }
};

const { processMessage } = require('../handlers/chat');

// [мессеж, ХОРИОТОЙ хэв, ХҮЛЭЭСЭН хэв]
const CASES = [
  // ── Хэтрэлт, хүндрэл ──
  ['zeel hetertsen aygu ketsu bn', /санал болгож буй/i, /хэтэрс|хоног/i],
  ['tulultuu hotsorchihloo yaah we', /санал болгож буй/i, /хоцор|хоног|төлөлт/i],
  ['zeelee tulj chadku bn ajlaas garsan', /санал болгож буй/i, /чадахгүй|хүндрэл|ойлго/i],
  ['hugatsaa sungamaar bn', /санал болгож буй/i, /сунга/i],
  // ── Гэр бүлийн өмнөөс (нас барсан / цэрэгт / гадаадад / эмнэлэгт) ──
  ['manai huu uud bolchihjee uldegdel n hed be', /настай вэ|18-65/i, /эмгэнэл/i],
  ['sn bnu manai huu tseregt yvsan gesiin tanaid zeeltei geed her ih zeel bga bol??', /настай вэ|18-65/i, /өмнөөс нь/i],
  ['ohin maani gadaadad ajillaj bga zeeliig n bi tulj boloh uu', /настай вэ|18-65/i, /гадаадад|өмнөөс/i],
  ['nuhur mini emnelegt hevtej bn zeelnii uldegdliig n helj uguuch', /настай вэ|18-65/i, /эмнэлэгт|РЕГИСТР/i],
  ['huudee zeel avch ugmuur bn', /эмгэнэл/i, /нэр дээр зээл|нөхцөл/i],
  // ── Татгалзал / амлалт / төлчихсөн ──
  ['tulku llr min', /санал болгож буй/i, /тэмдэглэж авлаа|ШҮҮХ/i],
  ['za za tulnu shu de margaash', /санал болгож буй/i, /тэмдэглэлээ|Төлнө гэдгийг/i],
  ['zeelee tulchihsen baihad yugaa neheed bgan', /санал болгож буй/i, /шалга|ТӨЛЧИХСӨН/i],
  // ── Гүйлгээ, данс ──
  ['guilgeenii utga buruu bichсhihsen yaana', /санал болгож буй/i, /баримт|зураг|шалга/i],
  ['ymar dans ruu shiljuuleh be', /санал болгож буй/i, /данс|төлбөр/i],
  // ── Энгийн мэдээлэл ──
  ['zeeliin huu hed we', /Уучлаарай, танд яг ямар/i, /хүү|2\.5/i],
  ['bichig barimt yu heregtei ve', /Уучлаарай, танд яг ямар/i, /бичиг баримт|иргэний/i],
  ['5 saya zeel avmaar bn', /Уучлаарай, танд яг ямар/i, /зээл|нөхцөл|сар/i],
  ['nuat avch boloh uu ebarimt uguh uu', /Уучлаарай, танд яг ямар/i, /НӨАТ|баримт/i],
  // ── Сэдвийн хил + чат андуурал ──
  ['1950 mun uu?', /санал болгож буй/i, /зөвхөн зээлийн/i],
  ['uu yaanaa chat anduurchjee', /үйлчилгээ үзүүлдэггүй/i, /^Ойлголоо/],
  // ── Уур, бүдүүлэг ──
  ['pezda tanaih ymar laitai llrud be zeele tulchinshde', /санал болгож буй/i, /Төлнө гэдгийг|хүлээж авлаа/i],
  ['novshnuud yamar udaan yum be', /санал болгож буй/i, /юу болсныг|бухимд/i],
  // ── Тооцоолол ──
  ['3 sayag 12 sar avbal sard hed tuluh we', /Уучлаарай, танд яг ямар/i, /₮|төгрөг|сар/i],
  ['1500000 iin 2.5 huvi hed ve', /Уучлаарай, танд яг ямар/i, /37,?500|₮/i],
  // ── Гэрээ, хаалт ──
  ['gereenii huulbar avch boloh uu', /санал болгож буй/i, /гэрээ|баталгаажуул|регистр/i],
  ['zeelee haahad hed tuluh be', /Уучлаарай, танд яг ямар/i, /хаах|дүн|регистр|утас/i],
  // ── Латин элэгдэл: чадХгүй, маань→маан, зээлүүд ──
  ['zeelude tulj chadhgui pesda nar min utsaar ysn ih daramt uzuuldeg alnud be',
   /санал болгож буй|Төлбөрөө ХИЙЧИХСЭН/i, /хэтэрс|хоног|чадах/i],
  ['zaza togolsin\naav maan uud bolchihson\nymar2 zeelud bga be',
   /санал болгож буй|настай/i, /эмгэнэл/i],
  // ── Харьяалахын тийн ялгал: өөр хүний зээл ──
  ['aaviin zeel', /санал болгож буй/i, /аавын тань/i],
  ['eejiin zeeliin uldegdel hed bga', /санал болгож буй/i, /ээжийн тань|РЕГИСТР/i],
  ['nohriin zeel yaj tulh we', /санал болгож буй/i, /нөхрийн тань|РЕГИСТР|данс/i],
  // ── Даралт #2-оос (2026-09-25 орой): утга зүйн нарийн ялгаанууд ──
  ['төлөхгүй гэсэндээ биш чадахгүй байгаа юм', /хариултыг албан ёсоор тэмдэглэж/i, /хэтэрс|хоног|чадах/i],
  ['shine zeel avhad yamar material burduuleh we', /санал болгож буй зээлүүд/i, /Иргэний үнэмлэх|бичиг баримт/i],
  ['зээлээ өөр хүнд шилжүүлж болдог юм уу', /түр хүлээнэ үү/i, /бүртгэлгүй|таамаглаж хэлэхгүй/i],
  ['зээлийн хугацаа дуусахад мессэж ирдэг үү', /санал болгож буй зээлүүд/i, /сануулга|миний зээл/i],
  ['zel avmar bn', /ойлгосонгүй/i, /хүсэлт|Нэрээ бичнэ/i],
  ['hu hed we', /зөвхөн зээлийн/i, /2\.5|Хүүгийн талаар/i],
  ['дараа сарын 5нд төлье болох уу', /Дансаар шилжүүлэх/i, /тэмдэглэлээ/i],
  ['bi unuudur tsalin avaagui margaash avna teg magad daraa sard tulchihne',
   /хэтэрсэн байна/i, /цалин орохоор|тэмдэглэлээ/i],
  ['тэтгэврийн хүн зээл авч болдог уу', /түр хүлээнэ үү|санал болгож буй зээлүүд/i, /настай|тэтгэвэр/i],
  ['малчин хүн юугаар баталгаажуулах вэ', /ойлгосонгүй/i, /Барьцаа|барьцаа/i],
  // ── Холимог ──
  ['zeel gej yu we ta nariinh yamar bodlogotoi yum', /Уучлаарай, танд яг ямар/i, /зээл/i],
  ['minii zeel', /санал болгож буй/i, /утас|регистр|дугаар/i]
];

(async function run() {
  console.log('\n═══ 🔬 Утга зүйн даралтын тест (28 бодит хэлбэр) ═══');
  let n = 0;
  for (const [msg, badRe, goodRe] of CASES) {
    n++;
    const r = await processMessage('sem' + n, msg, 'web');
    ok(`«${msg.slice(0, 48)}»`, !badRe.test(r) && goodRe.test(r),
       r.replace(/\n/g, ' ⏎ '));
  }

  console.log('\n' + '═'.repeat(55));
  console.log('  ✅ Тэнцсэн: ' + passed + '    ❌ Унасан: ' + failed);
  console.log('═'.repeat(55));
  if (failures.length) {
    console.log('\n📋 УНАСАН:\n');
    for (const f of failures) console.log('❌ ' + f.name + '\n   ' + f.detail + '\n');
    process.exitCode = 1;
  }
})().catch(err => {
  console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
  process.exitCode = 1;
});
