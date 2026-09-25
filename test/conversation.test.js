// ═══════════════════════════════════════════════════════════════
// 🧪 ЯРИАНЫ РЕГРЕССИЙН ТЕСТ
// ═══════════════════════════════════════════════════════════════
// Өгөгдлийн сан, LoanCorp API-гүйгээр chatbot-ийн БҮХ урсгалыг
// шалгана. Ажиллуулах:
//     node test/conversation.test.js
//
// Шинэ сэдэв/дүрэм нэмсний дараа ЗААВАЛ энэ тестийг гүйлгээрэй —
// хуучин зан алдагдаагүй эсэхийг шууд харуулна.
// ═══════════════════════════════════════════════════════════════

const path = require('path');

// ── 1. Өгөгдлийн санг хуурамчаар орлуулах ──────────────────────
const dbPath = require.resolve('../database/db');
const fakeDb = {
  messages: [],
  applications: [],
  async saveMessage(sessionId, role, content) { this.messages.push({ sessionId, role, content }); },
  async getHistory() { return []; },
  async saveLoanApplication(d) { this.applications.push(d); },
  async saveExtensionRequest() {},
  async saveClosedLoan() {},
  async saveUnhandled() {},
  // chat.js одоо lookupCustomerLoans-ийг дуудна (гурван төлөв ялгана)
  async lookupCustomerLoans(term) {
    const loans = await this.findLoansByCustomerViaAPI(term);
    if (loans.length) {
      return { status: 'ok', customer: { name: loans[0].customer_name }, loans };
    }
    // Тусгай тест дугаар: бүртгэлтэй ч зээлгүй харилцагч
    if (term === '99999999') {
      return { status: 'no_loans', customer: { name: 'Зээлгүй Дорж' }, loans: [] };
    }
    return { status: 'no_customer', customer: null, loans: [] };
  },
  async findLoansByCustomerViaAPI(term) {
    // Тест харилцагч: утас 99112233 / регистр УБ95011234
    if (term === '99112233' || term.toUpperCase() === 'УБ95011234') {
      return [{
        loan_number: 'LN-2024-0001',
        customer_name: 'Тест Батболд',
        register_number: 'УБ95011234',
        phone: '99112233',
        classification: 'B',
        amount: 3000000,
        remaining_balance: 1500000,
        monthly_payment: 300000,
        currentMonthInterest: 37500,
        totalPaid: 1500000,
        totalToClose: 1537500,
        paid_months: 5,
        total_months: 12,
        consecutive_ontime_months: 2,
        overdue_days: 0,
        payment_bank: 'Хаан банк',
        payment_account: '5012345678',
        next_payment_date: '2026-09-15',
        due_date: '2027-01-15'
      }];
    }
    return [];
  }
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };

// AI fallback-ийг унтраана (тест дэлхийн сүлжээнд хандахгүй)
process.env.USE_AI = 'false';
process.env.USE_REAL_API = 'false';

const chat = require('../handlers/chat');
const dialogue = require('../services/dialogue');

// ── 2. Туслах ─────────────────────────────────────────────────
let passed = 0, failed = 0;
const failures = [];

function check(name, reply, expectations) {
  const list = Array.isArray(expectations) ? expectations : [expectations];
  const missing = list.filter(e =>
    e instanceof RegExp ? !e.test(reply) : !reply.includes(e)
  );
  if (missing.length) {
    failed++;
    failures.push({ name, missing: missing.map(String), got: reply.slice(0, 220) });
    console.log(`  ❌ ${name}`);
  } else {
    passed++;
    console.log(`  ✅ ${name}`);
  }
}

let sessionCounter = 0;
function newSession() { return 'test-session-' + (++sessionCounter); }

async function say(session, message) {
  return await chat.processMessage(session, message, 'web');
}

// ═══════════════════════════════════════════════════════════════
// 3. ТЕСТҮҮД
// ═══════════════════════════════════════════════════════════════
async function run() {
  console.log('\n═══ 1. Мэндчилгээ ба үндсэн сэдвүүд ═══');
  {
    const s = newSession();
    check('Кирилл мэндчилгээ', await say(s, 'сайн байна уу'), 'Сайн байна уу');
    check('Латин мэндчилгээ', await say(newSession(), 'sain bn uu'), 'Сайн байна уу');
    check('Зээлийн жагсаалт', await say(newSession(), 'ямар зээл байдаг вэ'), ['Хэрэглээний зээл', 'Бизнесийн зээл']);
    check('Холбоо барих', await say(newSession(), 'утасны дугаараа өгөөч'), '7711-1234');
    check('Хүү', await say(newSession(), 'хүү нь хэд вэ'), '2.5%');
    check('Бичиг баримт', await say(newSession(), 'ямар материал хэрэгтэй вэ'), 'Иргэний үнэмлэх');
  }

  console.log('\n═══ 2. Үсгийн алдаа, дагавар, холимог бичлэг ═══');
  {
    check('Алдаатай "баригцаа"', await say(newSession(), 'баригцаа хэрэгтэй юу'), 'БАРЬЦАА');
    check('Дагавартай "зээлийнхээ хүү"', await say(newSession(), 'зээлийнхээ хүүг мэдмээр байна'), /хүү|2\.5/i);
    check('Латин "sungamaar"', await say(newSession(), 'zeelee sungamaar bna'), /сунга|мэдээлл/i);
    check('Холимог бичлэг', await say(newSession(), 'минии zeel hed ve'), /утас|регистр|зээл/i);
    check('ТОМ ҮСЭГ', await say(newSession(), 'ЗЭЭЛИЙН МЭДЭЭЛЭЛ'), 'Хэрэглээний зээл');
  }

  console.log('\n═══ 3. 🧮 Тооцоолол (шинэ чадвар) ═══');
  {
    const s = newSession();
    check('Бүтэн тооцоо нэг мөрөөр',
      await say(s, '3 сая 12 сараар авбал сард хэд төлөх вэ'),
      ['3,000,000₮', 'Нийт хүү', 'Хэрэглээний зээл']);

    const s2 = newSession();
    check('Дүн асуух', await say(s2, 'тооцоо хийж өгөөч'), 'Хэдэн төгрөгийн');
    check('Дүн хүлээж авах', await say(s2, '5 сая'), 'Хэдэн сарын');
    check('Хугацаа → үр дүн', await say(s2, '12 сар'), ['5,000,000₮', 'Нийт төлөх']);
    check('Дагалдах: өөр хугацаа', await say(s2, 'тэгвэл 24 сараар бол?'), ['5,000,000₮', '24 сараар']);
  }

  console.log('\n═══ 4. ✅ Зөвлөх горим (шинэ чадвар) ═══');
  {
    const s = newSession();
    check('Хувийн мэдээлэл → асуулт', await say(s, 'би 19 настай оюутан'), /орлого|цалин/i);
    // Зөвлөх нь зээлийн ТҮҮХИЙГ мөн асуудаг болсон (жинхэнэ ажилтан шиг)
    check('Орлого хэлэх → зээлийн түүх асуух',
      await say(s, 'цалин 600 мянга'), /өмнө нь зээл авч байсан/);
    check('Түүх хэлэх → бүрэн дүгнэлт',
      await say(s, 'үгүй анх удаа'), ['оюутан', 'батлан даагч']);

    check('Насанд хүрээгүй → татгалзал',
      await say(newSession(), 'би 17 настай зээл авмаар байна'),
      ['18 нас', 'боломжгүй']);

    check('Ажилгүй → гарц санал болгох',
      await say(newSession(), 'би ажилгүй байгаа зээл авч чадах уу'),
      ['батлан даагч', 'Барьцаа']);
  }

  console.log('\n═══ 5. 😔 Сэтгэл хөдлөл ба хүн рүү шилжүүлэх ═══');
  {
    // ⚠️ ЗАН ҮЙЛ ӨӨРЧЛӨГДСӨН: уурласан хүнийг оператор руу ТҮЛХЭХГҮЙ.
    //    Оронд нь юу болсныг асууж, асуудлыг нь өөрөө шийднэ.
    //    (Хэрэглэгчийн шаардлагаар: "ингэж хэн нэгэн рүү чиглүүлж
    //     ингэ тэг гэдэг хариулт байвал програм хог болно")
    check('Уурласан → уучлаад ЮУ БОЛСНЫГ асуусан',
      await say(newSession(), 'яасан новш үйлчилгээ вэ хэдэн удаа хэлэх вэ'),
      [/уучлаарай|хүлцэл|тайвшир/i, /юу болсныг|ЯГ ЮУ БОЛОВ|сэтгэл дундуур/i]);

    check('Сандарсан → ойлголт + тодорхой алхам',
      await say(newSession(), 'зээлээ төлж чадахгүй байна яах вэ'),
      [/ойлго/i, /сунга|хугацаа|төлбөр/i]);

    // Гомдолд ЭХЛЭЭД сонсоно — утасны дугаар шидэхгүй
    check('Гомдол → юу болсныг сонсоно',
      await say(newSession(), 'гомдол гаргамаар байна'),
      [/уучлаарай/i, 'Юу болсныг товчхон хэлээрэй']);
  }

  console.log('\n═══ 6. 📝 Хүсэлтийн урсгал + slot filling ═══');
  {
    // Сонгодог алхам алхмаар
    const s = newSession();
    check('Хүсэлт эхлэх', await say(s, 'зээлийн хүсэлт өгмөөр байна'), 'Нэрээ бичнэ үү');
    check('Нэр', await say(s, 'Батболд'), 'Регистр');
    check('Регистр', await say(s, 'УБ95011234'), 'Утасны дугаар');
    check('Утас', await say(s, '99112233'), 'төгрөгийн зээл');
    check('Дүн', await say(s, '2 сая'), 'зориулалт');
    check('Зориулалт → бүртгэв', await say(s, 'машин засварлах'), ['амжилттай бүртгэлээ', '2,000,000']);

    // 🆕 Нэг мөрөөр бүгдийг
    const s2 = newSession();
    const r = await say(s2, 'хүсэлт: Батболд УБ95011234 99112233 2 сая');
    check('Нэг мөрөөр бүх талбар', r, ['тэмдэглэлээ', 'Батболд', 'зориулалт']);
    check('Зориулалт → шууд бүртгэв', await say(s2, 'гэр ахуйн хэрэгцээнд'), 'амжилттай бүртгэлээ');
  }

  console.log('\n═══ 7. 🔐 Миний зээл + баталгаажуулалт (аюулгүй байдал) ═══');
  {
    const s = newSession();
    check('Урсгал эхлэх', await say(s, 'миний зээл'), 'Утасны дугаар эсвэл регистр');
    check('Утсаар олох → регистр нэхэх', await say(s, '99112233'), /регистрийн дугаараа/i);
    check('Латин регистр → татгалзах', await say(s, 'UB95011234'), 'КИРИЛЛ');
    check('Зөв регистр → мэдээлэл', await say(s, 'УБ95011234'), ['LN-2024-0001', 'Үлдэгдэл']);
    check('Үйлдэл: гэрээ', await say(s, 'гэрээ'), /баримт|гэрээ/i);

    // Регистрээр эхэлбэл утсаар баталгаажуулна
    const s2 = newSession();
    await say(s2, 'миний зээл');
    check('Регистрээр олох → утас нэхэх', await say(s2, 'УБ95011234'), 'утасны дугаараа');
    check('Буруу утас', await say(s2, '88888888'), 'таарахгүй');

    // Байхгүй хэрэглэгч
    const s3 = newSession();
    await say(s3, 'миний зээл');
    check('Байхгүй харилцагч', await say(s3, '77777777'), 'харилцагч биш');

    // 🆕 Бүртгэлтэй ч идэвхтэй зээлгүй — "харилцагч биш" гэж ГОМДООХГҮЙ
    const s5 = newSession();
    await say(s5, 'миний зээл');
    const noLoanReply = await say(s5, '99999999');
    check('Зээлгүй харилцагчийг гомдоохгүй', noLoanReply,
      ['бүртгэлтэй харилцагч мөн', 'идэвхтэй зээл алга']);
    check('"харилцагч биш" гэж хэлээгүй',
      noLoanReply.includes('харилцагч биш') ? '' : 'ok', 'ok');

    // Латин регистрийг эхний алхамд хөрвүүлж болохгүй
    const s4 = newSession();
    await say(s4, 'миний зээл');
    check('Эхний алхамд латин регистр', await say(s4, 'ub95011234'), 'КИРИЛЛ');
  }

  console.log('\n═══ 8. 🔄 Урсгал солих, цуцлах ═══');
  {
    const s = newSession();
    await say(s, 'хүсэлт өгөх');
    check('Урсгал дундаас цуцлах', await say(s, 'буцах'), 'Болилоо');

    const s2 = newSession();
    await say(s2, 'хүсэлт өгөх');
    check('Урсгал дундаас өөр урсгал', await say(s2, 'миний зээл'), ['түр зогсоолоо', 'Утасны дугаар']);

    const s3 = newSession();
    await say(s3, 'хүсэлт өгөх');
    await say(s3, 'Батболд');
    check('Урсгал дундаас мэдээлэл асуух', await say(s3, 'хүү хэд вэ'), /2\.5|хүү/i);
  }

  console.log('\n═══ 9. 🤔 Ойлгогдоогүй үед ухаалаг таамаглал ═══');
  {
    check('Ойролцоо сэдэв санал болгох',
      await say(newSession(), 'мөнгө хэрэгтэй байна яана'),
      /зээл|тусал|санал/i);

    const s = newSession();
    const r1 = await say(s, 'здфкйцв');
    check('Утгагүй текст → эелдэг', r1, /ойлгосонгүй|ойлгож чадсангүй|тусал/i);
  }

  console.log('\n═══ 10. 🔁 Давталт таних ═══');
  {
    const s = newSession();
    const a = await say(s, 'хүү хэд вэ');
    const b = await say(s, 'хүү хэд вэ');
    check('Ижил асуултад өөрөөр хариулах', b, /Өөрөөр тайлбарлая|Товчхондоо|Дахин цэгцлэвэл/);
    if (a === b) { failed++; failures.push({ name: 'Хариулт яг давхардсан', missing: ['өөр эхлэл'], got: b.slice(0, 100) }); }
  }

  console.log('\n═══ 11. 🔤 Латин бичлэг (кирилл гаргүй хэрэглэгч) ═══');
  {
    check('Латин тооцоо', await say(newSession(), '3 saya 12 saraar tootsood ogooch'), '3,000,000₮');
    check('Латин хүн рүү', await say(newSession(), 'jinhene huntei yarimaar bna'), '7711-1234');
    check('Латин барьцаа', await say(newSession(), 'baritsaagui zeel bolh uu'), 'БАРЬЦАА');
    check('Латин гэрээ', await say(newSession(), 'geree avmaar bna'), /гэрээ|баримт|дугаар/i);
    check('Латин хугацаа хэтрэл', await say(newSession(), 'tulburiin hugatsaa hetersen'), /хугацаа хэтэр|хугацаа хэтр|алданги/i);
  }

  console.log('\n═══ 12. 💡 Шинэ сэдвүүд ═══');
  {
    // ⚠️ "Торгуульгүй" гэдэг нь БАЙГУУЛЛАГЫН шийдвэр — зарим нь
    //    эрт хаалтын шимтгэл авдаг. Тохируулаагүй бол амлахгүй.
    check('Эрт хаах → шимтгэлийг таамаглахгүй',
      await say(newSession(), 'зээлээ эрт хаавал торгууль байгаа юу'),
      [/гэрээний нөхцөлөөс хамаарна|торгууль байхгүй|шимтгэл тооцогддог/i, /хэмнэлт/]);
    check('Батлан даагч', await say(newSession(), 'батлан даагч хэрэгтэй юу'), 'Батлан даагч');
    check('Зээл нэгтгэх', await say(newSession(), 'хоёр зээлээ нэгтгэж болох уу'), 'нэгтгэх');
    check('Онлайн', await say(newSession(), 'онлайнаар зээл авч болох уу'), 'Цахим үйлчилгээ');
    check('Нууцлал', await say(newSession(), 'миний мэдээлэл найдвартай юу'), 'нууц үг');
    check('Бот өөрийгөө танилцуулах', await say(newSession(), 'чи юу хийж чадах вэ'), 'тооцож өгөх');
  }

  console.log('\n═══ 13.5 🔑 "ӨӨРИЙН ЗЭЭЛ" vs "ЗЭЭЛИЙН БҮТЭЭГДЭХҮҮН" ═══');
  {
    // 🐛 БОДИТ АЛДАА (хэрэглэгчийн зурагнаас илэрсэн):
    //    "zeelee medeh heregtei bn" → бот бүтээгдэхүүний каталог үзүүлдэг байв.
    //    Учир нь "зээлЭЭ" (МИНИЙ зээл) гэдгийг "зээл" болгож
    //    үндэслэхдээ эзэмшлийн утгыг устгадаг байсан.
    const r1 = await say(newSession(), 'zeelee medeh heregtei bn');
    check('Латин "зээлээ мэдэх" → өөрийн зээл рүү', r1,
      [/Утасны дугаар эсвэл регистр/]);
    check('Каталог үзүүлээгүй',
      /Бидний санал болгож буй|1\. Хэрэглээний зээл/.test(r1) ? '' : 'ok', 'ok');

    const r2 = await say(newSession(), 'uurin zeelee medeh heregtei bn');
    check('"өөрийн зээлээ" → өөрийн зээл рүү', r2, [/Утасны дугаар эсвэл регистр/]);

    check('Кирилл хувилбар', await say(newSession(), 'зээлээ мэдэх хэрэгтэй байна'),
      [/Утасны дугаар эсвэл регистр/]);

    // Эсрэгээр: эзэмшлийн дагаваргүй бол каталог ЗӨВ хариулт
    check('"ямар зээлүүд байдаг вэ" → каталог зөв',
      await say(newSession(), 'ямар зээлүүд байдаг вэ'), 'Хэрэглээний зээл');
    check('"би зээл авмаар" → ШИНЭ зээлийн хүсэлт (өөрийн зээл биш)',
      await say(newSession(), 'би зээл авмаар байна'), 'Нэрээ бичнэ үү');
  }

  console.log('\n═══ 13.6 🗣️ Хоёрдмол утгатай үед ТОДРУУЛЖ асуух ═══');
  {
    const s = newSession();
    const q = await say(s, 'зээл');
    check('Ганц "зээл" → каталог биш, тодруулга', q,
      ['Тодруулж асууя', 'Шинэ зээлийн нөхцөл', 'Өөрийн зээлийн']);
    check('Сонголт 1 → бүтээгдэхүүний мэдээлэл', await say(s, '1'), 'Хэрэглээний зээл');

    const s2 = newSession();
    check('Ганц "хүү" → тодруулга', await say(s2, 'хүү'), ['Хүүгийн талаар', 'Миний зээлийн хүү']);
    check('Сонголт 2 → өөрийн зээл рүү', await say(s2, '2'), /Утасны дугаар эсвэл регистр/);

    // ⚠️ Цэсний ТОВЧ тодруулга шаардах ёсгүй
    check('Цэсний товч шууд ажиллана',
      await say(newSession(), 'Зээлийн мэдээлэл'), 'Хэрэглээний зээл');
  }

  console.log('\n═══ 13.7 🆘 ХУГАЦАА ХЭТЭРСЭН — асуудлыг ӨӨРӨӨ шийдэх ═══');
  {
    // 🐛 БОДИТ АЛДАА (хэрэглэгчийн зурагнаас):
    //    Хараал агуулсан, хугацаа хэтэрсэн тухай мессежид бот
    //    ерөнхий хүүгийн танилцуулга өгдөг байв. Дараа нь
    //    "би бололцоо байсангүй" гэхэд ОПЕРАТОР РУУ түлхдэг байсан —
    //    энэ нь ботын утгыг бүрэн үгүйсгэдэг.
    const s = newSession();
    const r1 = await say(s, 'pesda uchigdur zeelee hetruulchihjee hediin huviin huu bodogdoh be?');
    check('Хараалыг үл хайхран асуудлыг барьсан', r1, [/хоног хэтэрсэн/]);
    check('Ерөнхий хүүгийн танилцуулга ӨГӨӨГҮЙ',
      /Жилийн хүү: 30%/.test(r1) ? '' : 'ok', 'ok');
    check('Хэтэрсэн хоногийг өөрөө таьсан (өчигдөр = 1)', r1, '1 хоног');

    // ⚠️ ХАМГИЙН ЧУХАЛ ШАЛГУУР: байхгүй хөнгөлөлт АМЛАХГҮЙ.
    //    Өмнө нь "эхний 7 хоногт алданги тооцогддоггүй" гэж
    //    батлан хэлдэг байсан нь Монголын нөхцөлд ХУДАЛ байв.
    check('❗ Байхгүй "7 хоногийн хөнгөлөлт" АМЛААГҮЙ',
      /алданги тооцогддоггүй|нэмэлт төлбөр гараагүй|зардалгүй өнгөрнө/.test(r1) ? '' : 'ok', 'ok');
    check('Гэрээнд заасны дагуу гэж хэлсэн', r1, /гэрээнд заасны дагуу/i);
    check('Баталгаажуулалт руу чиглүүлсэн', r1, /Утасны дугаар эсвэл регистр/);

    const r2 = await say(s, 'guee baijilda bi harin uchigdur uneheer bololtsoo baisangui');
    check('Оператор руу ТҮЛХЭЭГҮЙ',
      /Ажилтантай шууд холбогдох/.test(r2) ? '' : 'ok', 'ok');
    check('Ижил хариултыг ДАВТААГҮЙ', r1 !== r2 ? 'ok' : '', 'ok');

    // Урт хугацаа хэтэрсэн → сунгах боломжгүй гэж ҮНЭНИЙГ хэлэх
    const s2 = newSession();
    await say(s2, 'зээлээ төлж амжаагүй');
    const r3 = await say(s2, '45 хоног');
    // ⚠️ ДҮРЭМ ТОХИРУУЛАГДААГҮЙ үед "боломжгүй" гэж БАТЛАН хэлэхгүй.
    //    Байгууллага бүр өөр журамтай — 30 хоног бол миний таамаг байсан.
    check('45 хоног → дүрмийг мэдэхгүй тул шалгана гэж хэлсэн', r3,
      [/гэрээний тань нөхцөлөөр шалгана/i]);
    check('❗ Тохируулаагүй журмыг БАТЛАН хэлээгүй',
      /хоногоос хэтэрсэн тул сунгах боломжгүй/.test(r3) ? '' : 'ok', 'ok');
    check('45 хоногт ч зохиосон хувь хэмжээ хэлээгүй',
      /0\.5%\/өдөр|1%\/өдөр/.test(r3) ? '' : 'ok', 'ok');

    // Богино хугацаа → сунгах боломжтой гэж хэлэх
    const s3 = newSession();
    await say(s3, 'хугацаа хэтэрчихлээ');
    const r4 = await say(s3, '10 хоног');
    check('10 хоног → сонголтуудыг үзүүлсэн', r4, [/Зээлээ сунгах/]);

    // "Мэдэхгүй" → системээс шалгах урсгал руу
    const s4 = newSession();
    await say(s4, 'зээлээ хэтрүүлчихсэн');
    check('"мэдэхгүй" → баталгаажуулалт руу',
      await say(s4, 'мэдэхгүй'), /Утасны дугаар эсвэл регистр/);
  }

  console.log('\n═══ 13.75 📜 Сунгалтын дүрэм — байгууллага бүр ӨӨР ═══');
  {
    // ⚠️⚠️ ХАМГИЙН ЧУХАЛ ТЕСТ:
    //    "30 хоногоос хэтэрсэн тул сунгах боломжгүй" гэдэг нь
    //    БҮХ байгууллагад үнэн БИШ. Зарим нь 15 хоног, зарим нь
    //    огт сунгадаггүй, зарим нь 90 хоног хүртэл зөвшөөрдөг.
    //    Мэдэхгүй байж батлан хэлбэл хэрэглэгч боломжоо алдана.
    const { EXTENSION_RULES, extensionEligibility } = require('../knowledge/loan_info');
    const saved = { ...EXTENSION_RULES };

    // ── Төлөв 1: дүрэм тодорхойгүй → "unknown" ──
    EXTENSION_RULES.configured = false;
    check('Дүрэм тодорхойгүй → таамаглахгүй',
      extensionEligibility(null, 45).status === 'unknown' ? 'ok' : 'бүтэлгүй', 'ok');

    // ── Төлөв 2: байгууллага 15 хоног гэж зарлав ──
    EXTENSION_RULES.configured = true;
    EXTENSION_RULES.maxOverdueDays = 15;
    check('15 хоногийн журамтай газарт 10 хоног → боломжтой',
      extensionEligibility(null, 10).status === 'yes' ? 'ok' : 'бүтэлгүй', 'ok');
    check('15 хоногийн журамтай газарт 20 хоног → боломжгүй',
      extensionEligibility(null, 20).status === 'no' ? 'ok' : 'бүтэлгүй', 'ok');

    // ── Төлөв 3: хугацаа хэтэрсэн бол ОГТ сунгадаггүй газар ──
    EXTENSION_RULES.maxOverdueDays = 0;
    check('Огт сунгадаггүй газарт 1 хоног → боломжгүй',
      extensionEligibility(null, 1).status === 'no' ? 'ok' : 'бүтэлгүй', 'ok');

    // ── Төлөв 4: зээл дээрх талбар БҮХ дүрмээс давуу ──
    EXTENSION_RULES.maxOverdueDays = 0;
    check('Зээл дээрх extension_eligible нь журмаас давуу',
      extensionEligibility({ extension_eligible: true }, 999).status === 'yes' ? 'ok' : 'бүтэлгүй', 'ok');
    check('Зээл дээр false бол журам зөвшөөрсөн ч боломжгүй',
      (() => { EXTENSION_RULES.maxOverdueDays = 90;
        return extensionEligibility({ extension_eligible: false }, 1).status === 'no'; })() ? 'ok' : 'бүтэлгүй', 'ok');

    Object.assign(EXTENSION_RULES, saved);
  }

  console.log('\n═══ 13.76 🏛️ Байгууллагын журмаар БҮГД өөрчлөгдөх ═══');
  {
    // 🔑 ХАМГИЙН ЧУХАЛ АРХИТЕКТУРЫН ТЕСТ:
    //    Байгууллага журмаа бүртгэхэд chatbot-ийн БҮХ хариулт
    //    тэр дүрмээр өөрчлөгдөх ёстой. Код засах шаардлагагүй.
    const policy = require('../knowledge/policy');
    const TOPICS = require('../knowledge/topics');
    const { extensionEligibility } = require('../knowledge/loan_info');

    policy.reset();

    // ── Бүртгэхээс ӨМНӨ: таамаглахгүй ──
    check('Журам бүртгэхээс өмнө насыг батлан хэлэхгүй',
      /гэрээний нөхцөлөөс хамаарна/.test(TOPICS.getTopic('age').reply({})) ? 'ok' : '', 'ok');
    check('Данс мэдэхгүй бол ЗОХИОХГҮЙ',
      /ЗЭЭЛ ТУС БҮРД өөр/.test(TOPICS.getTopic('payment').reply({})) ? 'ok' : '', 'ok');
    check('Сунгалт тодорхойгүй',
      extensionEligibility(null, 5).status === 'unknown' ? 'ok' : '', 'ok');

    // ── Байгууллага журмаа бүртгэв ──
    const applied = policy.applyOrgPolicies({
      'age.min': 21,
      'age.max': 60,
      'earlyPayoff.penaltyFree': false,
      'extension.maxOverdueDays': 7,
      'income.minimum': 700000,
      'payment.accounts': [{ bank: 'Голомт банк', account: '1122334455' }]
    });
    check('Журам хэрэгжлээ', applied.length === 6 ? 'ok' : String(applied.length), 'ok');

    // ── Бүртгэсний ДАРАА: тухайн байгууллагын дүрмээр ──
    check('Нас → байгууллагын журмаар', TOPICS.getTopic('age').reply({}), ['21 нас', '60 нас']);
    check('Данс → байгууллагын дансаар',
      TOPICS.getTopic('payment').reply({}), ['Голомт банк: 1122334455']);
    check('Эрт хаалт → шимтгэлтэй гэж зөв хэлсэн',
      TOPICS.getTopic('earlyPayoff').reply({}), [/шимтгэл тооцогддог/]);
    check('Орлого → байгууллагын босгоор',
      TOPICS.getTopic('income').reply({}), ['700,000₮']);
    check('Сунгалт 5 хоног → боломжтой',
      extensionEligibility(null, 5).status === 'yes' ? 'ok' : '', 'ok');
    check('Сунгалт 20 хоног → боломжгүй (7 хоногийн журам)',
      extensionEligibility(null, 20).status === 'no' ? 'ok' : '', 'ok');

    // ── Огт сунгадаггүй байгууллага ──
    policy.applyOrgPolicies({ 'extension.allowedWhenOverdue': false });
    check('Огт сунгадаггүй журамтай газар → 1 хоног ч боломжгүй',
      extensionEligibility(null, 1).status === 'no' ? 'ok' : '', 'ok');

    policy.reset();
    check('reset → дахин тодорхойгүй болов',
      extensionEligibility(null, 5).status === 'unknown' ? 'ok' : '', 'ok');
  }

  console.log('\n═══ 13.8 🤬 Бүдүүлэг үг — гомдохгүй, асуудлыг барих ═══');
  {
    // Бухимдсан хүнийг оператор руу түлхэхгүй, ЮУ БОЛСНЫГ асуух
    const r = await say(newSession(), 'ямар новш үйлчилгээ вэ');
    check('Уурласан → юу болсныг асуусан', r, [/юу болсныг|ЯГ ЮУ БОЛОВ/i]);
    check('"Өөр газар оч" гэсэн хариулт БИШ',
      /Манай ажилтантай шууд холбогдоно уу/.test(r) ? '' : 'ok', 'ok');

    // Харин хэрэглэгч ӨӨРӨӨ хүсвэл холбоно
    check('Өөрөө хүсвэл оператор руу холбоно',
      await say(newSession(), 'жинхэнэ хүнтэй ярьмаар байна'), '7711-1234');
  }

  console.log('\n═══ 14. 🧠 Ярианы санах ой (олон ээлж) ═══');
  {
    const s = newSession();
    await say(s, 'хэрэглээний зээл');
    check('Дагалдах: "хүү нь хэд вэ"', await say(s, 'хүү нь хэд вэ'), /2\.5|хүү/i);

    const s2 = newSession();
    await say(s2, '2 сая 6 сараар тооцоод өгөөч');
    check('Санамсаргүй дараалал: зөвхөн хугацаа сольсон', await say(s2, '12 сар бол?'), ['2,000,000₮', '12 сараар']);
  }

  // ── Дүн ──────────────────────────────────────────────────────
  console.log('\n' + '═'.repeat(55));
  console.log(`  ✅ Тэнцсэн: ${passed}    ❌ Унасан: ${failed}`);
  console.log('═'.repeat(55));

  if (failures.length) {
    console.log('\n📋 УНАСАН ТЕСТҮҮД:\n');
    for (const f of failures) {
      console.log(`❌ ${f.name}`);
      console.log(`   Хүлээсэн: ${f.missing.join(' | ')}`);
      console.log(`   Гарсан:   ${f.got.replace(/\n/g, ' ⏎ ')}\n`);
    }
    process.exitCode = 1;
  }
}

run().catch(err => {
  console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
  process.exitCode = 1;
});
