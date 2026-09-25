// ═══════════════════════════════════════════════════════════════
// 🧪 ХҮН ШИГ ХАРИЛЦААНЫ ТЕСТ — занга, андуурал, үнэнч байдал
// ═══════════════════════════════════════════════════════════════
// Эзний шаардлага:
//   1. Урсгал дундуур асуулт асуухад гацахгүй — хариулаад үргэлжилнэ
//   2. "яаж төлөх вэ?" гэхэд зээл ХААХГҮЙ (санхүүгийн аюул)
//   3. "За, гэхдээ хүү нь?" гэхэд сунгалт ЗӨВШӨӨРӨХГҮЙ
//   4. Асуулт баталгаажуулалтын оролдлого шатаахгүй
//   5. Ойлгоогүй үед оператор руу шилжүүлэхгүй — тодруулна
//   6. Байхгүй бүтээгдэхүүнийг зохиохгүй
//
// Ажиллуулах:  node test/humanlike.test.js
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

// ── Хуурамч сан: Батболд гэдэг бодит харилцагчтай ──────────────
const dbPath = require.resolve('../database/db');
const writes = { closures: [], extensions: [], applications: [] };
const TEST_LOAN = {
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
};
const fakeDb = {
  async saveMessage() {},
  async getHistory() { return []; },
  async saveLoanApplication(d) { writes.applications.push(d); },
  async saveExtensionRequest(d) { writes.extensions.push(d); },
  async saveClosedLoan(d) { writes.closures.push(d); },
  async saveUnhandled() {},
  async lookupCustomerLoans(term) {
    if (term === '99112233' || String(term).toUpperCase() === 'УБ95011234') {
      return {
        status: 'ok',
        customer: { name: 'Тест Батболд', register_number: 'УБ95011234', phone: '99112233' },
        loans: [TEST_LOAN]
      };
    }
    return { status: 'no_customer', customer: null, loans: [] };
  },
  async findLoansByCustomerViaAPI(term) {
    const r = await this.lookupCustomerLoans(term);
    return r.loans;
  }
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };

const { processMessage } = require('../handlers/chat');
const dialogue = require('../services/dialogue');

let sessionCounter = 0;
function newSession() { return 'human_test_' + (++sessionCounter); }

// Баталгаажуулалт давсан session бэлдэнэ (регистр → утас)
async function verifiedSession() {
  const sid = newSession();
  await processMessage(sid, 'миний зээл', 'web');
  await processMessage(sid, 'УБ95011234', 'web');
  await processMessage(sid, '99112233', 'web');
  return sid;
}

async function run() {
  console.log('\n🧪 ХҮН ШИГ ХАРИЛЦААНЫ ТЕСТ\n' + '═'.repeat(55));

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 1. ⚠️ САНХҮҮГИЙН АЮУЛ: асуулт → үйлдэл болохгүй ═══');
  // ══════════════════════════════════════════════════════════
  {
    // "яаж төлөх вэ" гэхэд зээл ХААГДАХ ёсгүй
    const sid = await verifiedSession();
    writes.closures.length = 0;
    const r = await processMessage(sid, 'яаж төлөх вэ?', 'web');
    ok('«яаж төлөх вэ?» → зээл ХААГДААГҮЙ', writes.closures.length === 0,
       JSON.stringify(writes.closures[0] || null));
    ok('«яаж төлөх вэ?» → төлбөрийн мэдээлэл өгнө',
       /данс|төлбөр|банк/i.test(r), r.slice(0, 150));
    ok('өөрийнх нь зээлийн дансыг хэлнэ', r.includes('5012345678') || r.includes('Хаан'),
       r.slice(0, 200));

    const sid2 = await verifiedSession();
    writes.closures.length = 0;
    await processMessage(sid2, 'хаана төлөх вэ', 'web');
    ok('«хаана төлөх вэ» → мөн хаагдаагүй', writes.closures.length === 0);

    // Жинхэнэ хаах хүсэлт АЖИЛЛАСААР байх ёстой
    const sid3 = await verifiedSession();
    writes.closures.length = 0;
    const r3 = await processMessage(sid3, 'хаах', 'web');
    ok('жинхэнэ «хаах» хүсэлт ажиллана', writes.closures.length === 1, r3.slice(0, 100));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 2. ⚠️ "За, гэхдээ..." зөвшөөрөл БИШ ═══');
  // ══════════════════════════════════════════════════════════
  {
    const sid = await verifiedSession();
    await processMessage(sid, 'сунгах', 'web');
    await processMessage(sid, '3', 'web');           // 3 сар
    writes.extensions.length = 0;

    const r = await processMessage(sid, 'За, гэхдээ хүү нь хэд вэ?', 'web');
    ok('«За, гэхдээ хүү нь хэд вэ?» → сунгалт БҮРТГЭГДЭЭГҮЙ',
       writes.extensions.length === 0, JSON.stringify(writes.extensions[0] || null));

    // Дан "тийм" гэвэл бүртгэгдэнэ
    const r2 = await processMessage(sid, 'тийм', 'web');
    ok('дан «тийм» → сунгалт бүртгэгдэнэ', writes.extensions.length === 1, r2.slice(0, 100));

    // "заримдаа" гэсэн үг зөвшөөрөл биш
    const sid2 = await verifiedSession();
    await processMessage(sid2, 'сунгах', 'web');
    await processMessage(sid2, '2', 'web');
    writes.extensions.length = 0;
    await processMessage(sid2, 'заримдаа бодох хэрэгтэй юм даа', 'web');
    ok('«заримдаа...» → зөвшөөрөл гэж андуураагүй', writes.extensions.length === 0);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 3. Урсгал дундуур асуулт — хариулаад үргэлжилнэ ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Утас хүлээж байхад хүү асуувал
    const sid = newSession();
    await processMessage(sid, 'миний зээл', 'web');
    const r = await processMessage(sid, 'зээлийн хүү хэд вэ?', 'web');
    ok('identify алхамд хүү асуувал ХАРИУЛНА',
       /хүү|%/i.test(r) && !/утасны дугаар.*(таарахгүй|буруу)/i.test(r), r.slice(0, 150));
    ok('дараа нь урсгалаа үргэлжлүүлэхийг сануулна',
       /утас|регистр|үргэлжлүүл/i.test(r), r.slice(-200));

    // Мөн урсгал амьд хэвээр — дугаар өгвөл үргэлжилнэ
    const r2 = await processMessage(sid, 'УБ95011234', 'web');
    ok('асуултын дараа урсгал АМЬД (регистр хүлээж авна)',
       /утас|баталгаа/i.test(r2), r2.slice(0, 150));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 4. Асуулт баталгаажуулалтын оролдлого шатаахгүй ═══');
  // ══════════════════════════════════════════════════════════
  {
    const sid = newSession();
    await processMessage(sid, 'миний зээл', 'web');
    await processMessage(sid, 'УБ95011234', 'web');   // одоо утас хүлээж байна

    // Хоёр удаа асуулт — түгжигдэх ёсгүй (өмнө нь 2 оролдлогоор түгждэг байсан)
    await processMessage(sid, 'яагаад утас хэрэгтэй юм бэ?', 'web');
    await processMessage(sid, 'та нар мэдээллийг минь юунд ашигладаг юм?', 'web');
    const r = await processMessage(sid, '99112233', 'web');
    ok('2 асуултын дараа зөв утас АЖИЛЛАСААР байна',
       /Батболд|үлдэгдэл|LN-2024/i.test(r), r.slice(0, 200));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 5. Оператор руу шилжүүлэхгүй ═══');
  // ══════════════════════════════════════════════════════════
  {
    // 3 удаа ойлгомжгүй зүйл бичихэд оператор руу ЯВУУЛАХГҮЙ
    const sid = newSession();
    dialogue.forget(sid);
    const r1 = await processMessage(sid, 'асдф жклө', 'web');
    const r2 = await processMessage(sid, 'бөвөө цэвэө', 'web');
    const r3 = await processMessage(sid, 'хөөеөө мөөн', 'web');
    const all = r1 + r2 + r3;
    ok('ойлгоогүй ч оператор/ажилтан руу чиглүүлэхгүй',
       !/ажилтантай шууд холбогдох|оператор/i.test(all), all.slice(-200));
    ok('оронд нь тодруулж асуудаг',
       /нэг үгээр|өөр үгээр|юуны талаар|хэлээд өгөөч|тайлбарла/i.test(all), r3.slice(0, 150));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 6. Байхгүй зүйлийг зохиохгүй, үнэнчээр хэлнэ ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Машины зээл — байгууллагад тусгай бүтээгдэхүүн байхгүй
    const sid = newSession();
    const r = await processMessage(sid, 'автомашины лизинг байгаа юу', 'web');
    ok('машины зээлд ХАТУУ тоо зохиохгүй (бодит бүтээгдэхүүнээс)',
       !/100,000 - 5,000,000/.test(r) || /хэрэглээ/i.test(r), r.slice(0, 200));

    // Ипотек — банк руу явуулахгүй (өрсөлдөгч рүү чиглүүлэхгүй)
    const r2 = await processMessage(newSession(), 'ипотекийн зээл авмаар байна', 'web');
    ok('ипотект банк руу (өрсөлдөгч рүү) явуулахгүй',
       !/банктай холбоо барина уу/i.test(r2), r2.slice(0, 200));
    ok('өөрийн бүтээгдэхүүнээ санал болгоно',
       /зээл/i.test(r2), r2.slice(0, 150));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 7. Хугацаа хэтрэлт хүлээх горим — өөр асуулт залгихгүй ═══');
  // ══════════════════════════════════════════════════════════
  {
    const sid = newSession();
    dialogue.forget(sid);
    // Хэтрэлтийн яриа эхлүүлнэ (хоног асуух хүртэл)
    await processMessage(sid, 'зээлээ төлж чадахгүй байна', 'web');
    // Огт өөр асуулт — мөнхийн давталтад орох ёсгүй
    const r = await processMessage(sid, 'та нарын хаяг хаана байдаг вэ?', 'web');
    ok('хэтрэлт хүлээж байхад өөр асуултад ХАРИУЛНА',
       /хаяг|дүүрэг|байрлал|Улаанбаатар/i.test(r) || !/хэдэн хоног/i.test(r),
       r.slice(0, 200));

    // Харин хоногийн хариу хэвээр ажиллана
    const sid2 = newSession();
    dialogue.forget(sid2);
    await processMessage(sid2, 'зээлээ төлж чадахгүй байна', 'web');
    const r2 = await processMessage(sid2, '10 хоног', 'web');
    ok('хоногийн хариу хэвээр ажиллана',
       /10|хоног|алданги|сунга/i.test(r2), r2.slice(0, 200));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 8. Тодруулгад үгээр хариулж болно ═══');
  // ══════════════════════════════════════════════════════════
  {
    // handleUnknown-ы тодруулах цэсэнд "1" биш үгээр хариулахад ойлгоно
    // (шууд тестлэхэд dialogue-ийн clarify төлөвт оруулах хэрэгтэй тул
    //  зөвхөн unknown-ы streak reset ажиллаж буйг шалгана)
    const sid = newSession();
    dialogue.forget(sid);
    await processMessage(sid, 'юүэөбдө хжик', 'web');
    const r = await processMessage(sid, 'сунгалтын тухай асуумаар байна', 'web');
    ok('тодруулгын дараа үгээр хариулахад ойлгоно',
       /сунга/i.test(r), r.slice(0, 150));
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
