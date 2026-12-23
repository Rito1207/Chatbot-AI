// ═══════════════════════════════════════════════════
// 💬 CHAT HANDLER — Засварласан хувилбар
// ═══════════════════════════════════════════════════
// Гол өөрчлөлтүүд:
//   1. confirmIdentity → askRegister (2 түвшинт баталгаажуулалт)
//   2. Регистр буруу үед 2 удаа дахин оролдох эрхтэй
//   3. Кирилл үсгийн анхааруулга
//   4. RESPONSES.extension цэс бүхэлдээ нэмэгдсэн
//   5. state.formatDate(loan.due_date) алдааг зассан
// ═══════════════════════════════════════════════════

// ═══════════════════════════════════════════════════
// 🧠 ХЭЛ БОЛОВСРУУЛАЛТ — knowledge/nlu.js рүү шилжсэн
// ═══════════════════════════════════════════════════
// Өмнө нь латин→кирилл хүснэгт, толь бичгийн орлуулалт бүгд энд
// байсан. Одоо nlu.js дараах нэмэлт чадвартайгаар хийнэ:
//   • холимог бичлэг дэмжинэ ("минии zeel" → "миний зээл")
//   • нэг regex-ээр хөрвүүлнэ (дарааллын эвдрэлгүй)
//   • дагавар салгаж үндсийг олно ("зээлийнхээ" → "зээл")
//   • дүн/утас/регистр/нас/орлогыг таньж гаргана
//   • сэтгэл хөдлөл, асуултын төрлийг тодорхойлно
const nlu = require('../knowledge/nlu');

function normalizeInput(text) {
  return nlu.normalize(text);
}



const db = require('../database/db');

// LoanCorp API-аас зээлийн дэлгэрэнгүй татах
async function fetchLoanDetail(loanNumber, tenant) {
  if (process.env.USE_REAL_API !== 'true') return null;
  try {
    const loancorp = require('../services/loancorpClient');
    const loan = await loancorp.getLoanDetails(loanNumber, tenant);
    return loan;
  } catch (err) {
    console.error('LoanCorp алдаа:', err.message);
    return null;
  }
}

const { LOAN_KNOWLEDGE } = require('../knowledge/loan_info');
// 🧠 СЭДВИЙН САН — бүх түлхүүр үг, хариултууд knowledge/topics.js-д байна.
// Шинэ үг/сэдэв нэмэхдээ ЗӨВХӨН тэр файлыг засна!
const TOPICS = require('../knowledge/topics');

// ── Зээл сунгах дүрэм ───────────────────────────
// ⚠️ Одоо knowledge/loan_info.js-д НЭГ эх сурвалж болгон төвлөрүүлэв.
//    dialogue.js мөн тэндээс уншиж "сунгах боломжтой юу?" гэдгийг
//    шийддэг тул хоёр газар өөр тоо бичигдэх эрсдэлгүй боллоо.
const { EXTENSION_RULES, extensionEligibility } = require('../knowledge/loan_info');

// ── Регистр баталгаажуулалтын дүрэм ────────────
const REGISTER_VERIFICATION = {
  maxAttempts: 2  // 2 удаа дахин оролдох эрх
};

// ── Хайлтын brute-force хамгаалалт ──────────────
// Нэг session (FB хэрэглэгч/web session) 10 минутад дээд тал нь
// 5 удаа хайлт хийх эрхтэй. Регистр/утасны дугаар мөрөөр туршиж
// бусдын мэдээлэл олох оролдлогыг таслан зогсооно.
const IDENTIFY_LIMIT = { maxLookups: 5, windowMs: 10 * 60 * 1000 };
const identifyLimiter = new Map(); // sessionId → { count, windowStart }

function identifyAllowed(sessionId) {
  const now = Date.now();

  // Map хэт томрохоос сэргийлж хуучирсан бичлэгүүдийг цэвэрлэнэ
  if (identifyLimiter.size > 5000) {
    for (const [k, v] of identifyLimiter) {
      if (now - v.windowStart > IDENTIFY_LIMIT.windowMs) identifyLimiter.delete(k);
    }
  }

  const rec = identifyLimiter.get(sessionId);
  if (!rec || now - rec.windowStart > IDENTIFY_LIMIT.windowMs) {
    identifyLimiter.set(sessionId, { count: 1, windowStart: now });
    return true;
  }
  rec.count++;
  return rec.count <= IDENTIFY_LIMIT.maxLookups;
}

// Огноог Монгол хэлбэрээр форматлах
function formatDate(dateValue) {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return String(dateValue);

  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

// Регистрийн формат шалгах (2 кирилл үсэг + 8 тоо)
function isValidRegisterFormat(register) {
  return /^[А-ЯӨҮЁ]{2}\d{8}$/.test(register.toUpperCase());
}

// ── Бэлэн хариултууд ────────────────────────────
const RESPONSES = {
  greeting: `Сайн байна уу! 👋\nБи ${LOAN_KNOWLEDGE.orgName}-н туслах ажилтан байна.\n\nТа доорх сонголтуудаас сонгоно уу 👇`,

  loanInfo: () => {
    const list = LOAN_KNOWLEDGE.loanTypes.map((l, i) =>
      `${i + 1}. ${l.name}\n   💰 ${l.amount}\n   📅 ${l.duration}\n   📊 ${l.rate}`
    ).join('\n\n');
    return `📋 Бидний санал болгож буй зээлүүд:\n\n${list}\n\n💡 Аль зээлийн талаар дэлгэрэнгүй мэдэхийг хүсэж байна вэ?`;
  },

  loanDetail: (loanName) => {
    const loan = LOAN_KNOWLEDGE.loanTypes.find(l =>
      l.name.toLowerCase().includes(loanName.toLowerCase())
    );
    if (!loan) return null;
    return `📌 ${loan.name}\n\n💰 Зээлийн дүн: ${loan.amount}\n📅 Хугацаа: ${loan.duration}\n📊 Хүү: ${loan.rate}\n⏱️ Шийдвэрлэх хугацаа: ${loan.process}\n\n📋 Шаардлагатай бичиг баримт:\n${loan.requirements.map(r => `  • ${r}`).join('\n')}\n\n📞 Дэлгэрэнгүй мэдээлэл: ${LOAN_KNOWLEDGE.phone}`;
  },

  contact: () => `📞 Холбоо барих мэдээлэл:\n\n☎️ Утас: ${LOAN_KNOWLEDGE.phone}\n📍 Хаяг: ${LOAN_KNOWLEDGE.address}\n🕐 Цагийн хуваарь: ${LOAN_KNOWLEDGE.workingHours}`,

  application: {
    start: '📝 Зээлийн хүсэлт бүртгэе!\n\nНэрээ бичнэ үү:',
    askRegister: name => `Сайн байна уу, ${name}! 🙋\n\nРегистрийн дугаараа бичнэ үү:`,
    askPhone: 'Утасны дугаараа бичнэ үү (8 оронтой):',
    askAmount: 'Хэдэн төгрөгийн зээл хүсэх вэ?\n\nЖишээ: "2 сая", "2,000,000", "500 мянга":',
    askPurpose: 'Зээлийн зориулалтаа товч бичнэ үү:',
    done: data => `✅ Таны хүсэлтийг амжилттай бүртгэлээ!\n\n👤 Нэр: ${data.name}\n🆔 Регистр: ${data.register_number}\n📞 Утас: ${data.phone}\n💰 Дүн: ${Number(data.amount).toLocaleString()}₮\n📌 Зориулалт: ${data.purpose}\n\nБид 1 ажлын өдрийн дотор холбогдох болно. Баярлалаа! 🙏`
  },

  myLoan: {
    // 🗣️ Хүн шиг: эхлээд ХҮСЭЛТИЙГ НЬ ХҮЛЭЭН АВСНАА мэдэгдэж, дараа нь
    //    яагаад дугаар асууж байгаагаа тайлбарлана. Хуучин хувилбар
    //    "🔍 Зээлийн мэдээлэл харахын тулд" гэж хүйтэн, тушаалын
    //    өнгөтэй байсан нь хэрэглэгчид робот мэдрэмж төрүүлдэг байв.
    // 🗣️ Хүн ингэж эхэлдэг: ХҮЛЭЭН АВСНАА хэлээд шууд ажилдаа орно.
    //    "Тэгье, ... харъя" гэдэг нь өөрийгөө зарлаж байгаа мэт сонсогддог.
    //    "За, ойлголоо. Таны ... харъя" гэдэг нь харилцан яриа.
    start: `За, ойлголоо. Таны зээлийн мэдээллийг харъя.

📱 Утасны дугаар эсвэл регистрийн дугаараа бичээрэй:

🔐 Таны мэдээллийг хамгаалахын тулд утас, регистр хоёуланг нь шалгадаг.`,

    // 🆕 Утсаар олдсон үед регистр асуух
    askRegisterByPhone: (customerName) =>
      `✅ Уг утсаар бүртгэлтэй харилцагч олдлоо.

🔐 Аюулгүй байдлын үүднээс РЕГИСТРИЙН ДУГААРАА баталгаажуулна уу:

📝 Бүтэн регистрээ кирилл үсгээр бичнэ үү

Жишээ: УБ95011234

⚠️ Заавал кирилл үсгээр бичнэ үү (UB95011234 биш — УБ95011234)`,

    // 🆕 Регистр буруу — дахин оролдох эрхтэй
    wrongRegister: (attemptsLeft) =>
      `❌ Регистрийн дугаар таарахгүй байна.

💡 Магадгүй дараах шалтгаантай байж болзошгүй:
  • Утсаа шинээр сольсон
  • Бичих үед алдаа гарсан
  • Кирилл биш латинаар бичсэн

🔄 Үлдсэн оролдлого: ${attemptsLeft}

📝 Регистрээ дахин кирилл үсгээр бичнэ үү (жишээ: УБ95011234):`,

    // 🆕 Бүх оролдлогыг ашигласан — эхнээс эхлэх
    tooManyAttempts: `❌ Регистрийн дугаар олон удаа таарахгүй боллоо.

💡 Таны утасны дугаар өөр хүний нэр дээр бүртгэлтэй байж магадгүй.

🔄 Та утасны дугаар эсвэл регистрийн дугаараа бичиж зээлээ дахин шалгах боломжтой:`,

    // 🆕 Регистрийн формат буруу (тоо, үсгийн тоо буруу)
    invalidRegisterFormat: (attemptsLeft) =>
      `❌ Регистрийн дугаарын формат буруу байна.

📋 Зөв формат: 2 кирилл үсэг + 8 тоо
   Жишээ: УБ95011234

🔄 Үлдсэн оролдлого: ${attemptsLeft}

📝 Дахин кирилл үсгээр бичнэ үү:`,

    // 🆕 Латин үсгээр бичсэн үед тусгай зөвлөгөө
    latinRegister: (attemptsLeft) =>
      `⚠️ Та латин үсгээр бичжээ. Заавал КИРИЛЛ үсгээр бичнэ үү.

❌ Буруу: UB95011234 (латин U, B)
✅ Зөв:  УБ95011234 (кирилл У, Б)

💡 Гар дээрээ кирилл бичгийн горимыг асаагаад дахин оролдоно уу.

🔄 Үлдсэн оролдлого: ${attemptsLeft}`,

    // 🆕 Хайлтын эхний алхамд латинаар регистр бичсэн үед
    latinRegisterIdentify: `⚠️ Уучлаарай, регистрийн дугаараа зөвхөн КИРИЛЛ үсгээр бичнэ үү.

❌ Буруу: UB95011234 (латин U, B)
✅ Зөв:  УБ95011234 (кирилл У, Б)

💡 Гар дээрээ кирилл бичгийн горимыг асаагаад дахин бичнэ үү:`,

    // 🆕 Регистрээр олдсон үед утсаар баталгаажуулах
    askPhoneByRegister: `✅ Уг регистрээр бүртгэлтэй харилцагч олдлоо.

🔐 Аюулгүй байдлын үүднээс бүртгэлтэй УТАСНЫ ДУГААРАА баталгаажуулна уу:

📝 8 оронтой утасны дугаараа бичнэ үү (жишээ: 99112233):`,

    // 🆕 Утасны дугаар таарахгүй
    wrongPhone: (attemptsLeft) =>
      `❌ Утасны дугаар таарахгүй байна.

💡 Зээл дээр бүртгэлтэй утасны дугаараа бичих ёстойг анхаарна уу.

🔄 Үлдсэн оролдлого: ${attemptsLeft}

📝 Утасны дугаараа дахин бичнэ үү:`,

    // 🆕 Утасны форматын алдаа
    invalidPhoneFormat: (attemptsLeft) =>
      `❌ Утасны дугаарын формат буруу байна.

📋 Зөв формат: 8 оронтой тоо (жишээ: 99112233)

🔄 Үлдсэн оролдлого: ${attemptsLeft}

📝 Дахин бичнэ үү:`,

    // 🆕 Хайлтын хязгаар хэтэрсэн (brute-force хамгаалалт)
    tooManyLookups: `🔒 Аюулгүй байдлын үүднээс хайлтыг түр түгжлээ.

Та хэт олон удаа хайлт хийлээ. 10 минутын дараа дахин оролдоно уу.

📞 Яаралтай бол 7711-1234 дугаарт залгаж лавлана уу.`,

    // 🆕 Бүртгэлтэй ч ИДЭВХТЭЙ зээлгүй — өмнө нь "харилцагч биш"
    //     гэж хэлж гомдоодог байсан тохиолдол
    noActiveLoans: (customer) =>
      `👋 Сайн байна уу, ${customer?.name || 'эрхэм харилцагч'}!

✅ Та манай бүртгэлтэй харилцагч мөн байна.

📭 Гэхдээ таны нэр дээр ОДООГООР идэвхтэй зээл алга байна.

💡 Магадгүй:
  • Зээлээ бүрэн төлж хаасан байж болно (баяр хүргэе! 🎉)
  • Шинэ хүсэлт тань хараахан батлагдаагүй байж болно

📝 Шинэ зээл авах бол "хүсэлт" гэж бичээрэй — хуучин харилцагчийн хувьд илүү таатай нөхцөл санал болгоно.

📞 Лавлах: ${LOAN_KNOWLEDGE.phone}`,

    notFound: `❌ Уучлаарай, та манай харилцагч биш байна.

💡 Бид зөвхөн бүртгэлтэй харилцагчдын мэдээллийг өгөх боломжтой.

📝 Зээлийн хүсэлт өгөхийг хүсвэл "хүсэлт" гэж бичнэ үү.`,

    // 🆕 Систем холбогдохгүй үед — "харилцагч биш" гэж гомдоохгүй
    systemBusy: `⚙️ Уучлаарай, системд түр зуурын саатал гарлаа.

🔄 Хэдэн минутын дараа дахин оролдоно уу.

📞 Яаралтай бол 7711-1234 дугаарт залгаж лавлана уу.`,

    loanList: (loans, customer) => {
      const classIcons = { A: '🟢', B: '🟡', C: '🟠', D: '🔴', E: '⚫' };
      const list = loans.map((l, i) => {
        const statusIcon = l.overdue_days > 0 ? '⚠️' : '✅';
        const statusText = l.overdue_days > 0 ? `${l.overdue_days} хоног хэтэрсэн` : 'Хэвийн';
        return `${i + 1}️⃣ ${l.loan_number}\n   💰 Үлдэгдэл: ${l.remaining_balance.toLocaleString()}₮\n   🏦 ${l.payment_bank}: ${l.payment_account}\n   📅 Дараагийн төлбөр: ${formatDate(l.next_payment_date)}\n   ${statusIcon} ${statusText}`;
      }).join('\n\n');

      return `👤 ${customer.name}\n${classIcons[customer.classification] || '⚪'} Ангилал: ${customer.classification}\n\n📋 Танд ${loans.length} зээл байна:\n\n${list}\n\nАль зээлийн дэлгэрэнгүйг үзэх вэ? (1-${loans.length}):`;
    },

    info: (loan, customer) => {
      const classIcons = { A: '🟢', B: '🟡', C: '🟠', D: '🔴', E: '⚫' };
      let alert = '';
      let advice = '';

      // Дутуу төлсөн шалгах
      const lastPayment = loan.recentPayments?.[0];
      if (lastPayment && lastPayment.shortage > 0) {
        alert += `\n⚠️ Сүүлийн төлбөр дутуу: ${lastPayment.shortage.toLocaleString()}₮ дутуу төлөгдсөн\n`;
      }

      // ── Хугацаа хэтрэлт: БОДИТ тоогоор, тодорхой дүгнэлттэй ──
      // ⚠️ Энд тоо ЗОХИОХГҮЙ. Хэтэрсэн хоног, дүн бүгд LoanCorp-оос
      //    ирсэн бодит өгөгдөл. Сунгах боломжтой эсэхийг гэрээний
      //    дүрмээр (EXTENSION_RULES) шийдэж, ТОДОРХОЙ хэлнэ.
      if (loan.overdue_days > 0) {
        alert += `\n⚠️ Хугацаа ${loan.overdue_days} хоног хэтэрсэн байна.\n`;
        alert += `   Гэрээнд заасны дагуу нэмэлт хүү бодогдож, төлөх дүн өөрчлөгдсөн.\n`;

        // ⚠️ Сунгах боломжтой эсэхийг ЗӨВХӨН мэдэж байвал батлан хэлнэ.
        //    Эрэмбэ: зээл дээрх талбар > байгууллагын дүрэм > мэдэхгүй
        const elig = extensionEligibility(loan, loan.overdue_days);
        if (elig.status === 'yes') {
          advice += `\n📌 Сунгалт: манай журмаар сунгах боломжтой байна.` +
            `\n   Сунгах бол "сунгах", төлж хаах бол "хаах" гэж бичнэ үү.`;
        } else if (elig.status === 'no') {
          advice += `\n📌 Сунгалт: манай журмаар энэ зээлийг сунгах боломжгүй.` +
            `\n   Зээлийг бүрэн хааж барагдуулах шаардлагатай — "хаах" гэж бичвэл шаардагдах дүнг гаргана.`;
        } else {
          // Дүрэм тодорхойгүй → ТААМАГЛАХГҮЙ
          advice += `\n📌 Сунгалт: сунгах боломжтой эсэхийг гэрээний тань нөхцөлөөр шалгах шаардлагатай.` +
            `\n   "Сунгах" гэж бичвэл хүсэлт үүсгэж, мэргэжилтэн хариу өгнө.`;
        }
      }

      // Ангилал засагдах боломж
      if (customer.classification === 'B' || customer.classification === 'C') {
        const monthsNeeded = 3 - loan.consecutive_ontime_months;
        if (monthsNeeded > 0 && loan.overdue_days === 0) {
          advice += `\n💡 Ангилал ${customer.classification} → ${String.fromCharCode(customer.classification.charCodeAt(0) - 1)} болгох:\n   Дараагийн ${monthsNeeded} төлбөрийг хугацаандаа хийвэл засагдана.`;
        }
      }

      // Эрт хаах урамшуулал
      if (loan.remaining_balance < loan.amount / 2 && customer.classification !== 'A') {
        advice += `\n💡 Эрт хаах: Гэрээний өдрөөс өмнө хаавал ангилал нэг шат сайжирна.`;
      }

      const progress = Math.round((loan.paid_months / loan.total_months) * 100);

      // 🗣️ ХҮН ШИГ ЭХЛЭЛ — хамгийн чухал зүйлийг НЭГ ӨГҮҮЛБЭРЭЭР хэлнэ.
      // Хүн ярихдаа хүснэгт уншдаггүй: "Танд 1.5 сая үлдэгдэлтэй, дараагийн
      // төлбөр 9-р сарын 15-нд" гэж хэлээд дараа нь дэлгэрэнгүйг өгдөг.
      // Хуучин хувилбар шууд 15 мөрийн хүснэгтээр эхэлдэг байсан нь
      // хэрэглэгчид "робот" мэдрэмж төрүүлдэг байв.
      const bal = Number(loan.remaining_balance) || 0;
      const nextDate = loan.next_payment_date ? formatDate(loan.next_payment_date) : null;
      let headline = `${customer.name}, мэдээлэл тань баталгаажлаа.\n\n`;

      if (loan.overdue_days > 0) {
        headline += `Таны ${loan.loan_number} зээлд ${bal.toLocaleString()}₮ үлдэгдэлтэй байна. `;
        headline += `Хугацаа ${loan.overdue_days} хоног хэтэрсэн байна.`;
      } else if (nextDate) {
        headline += `Таны ${loan.loan_number} зээлд ${bal.toLocaleString()}₮ үлдэгдэлтэй байна. `;
        headline += `Дараагийн төлбөр ${nextDate}-нд ${Number(loan.monthly_payment || 0).toLocaleString()}₮.`;
      } else {
        headline += `Таны ${loan.loan_number} зээлд ${bal.toLocaleString()}₮ үлдэгдэлтэй байна.`;
      }

      return `${headline}

━━━━━━━━━━━━━━━━━━━━
📋 Дэлгэрэнгүй

👤 ${customer.name} ${classIcons[customer.classification] || '⚪'} (${customer.classification})
🔢 ${loan.loan_number}
${alert}
💰 Үндсэн: ${loan.amount.toLocaleString()}₮
✅ Төлсөн: ${loan.totalPaid.toLocaleString()}₮ (${loan.paid_months}/${loan.total_months} сар, ${progress}%)
💵 Үлдэгдэл: ${loan.remaining_balance.toLocaleString()}₮
📈 Энэ сарын хүү: ${loan.currentMonthInterest.toLocaleString()}₮
💳 Сарын төлбөр: ${loan.monthly_payment.toLocaleString()}₮
📅 Дараагийн төлбөр: ${formatDate(loan.next_payment_date)}

🏦 Төлөх данс:
   ${loan.payment_bank}: ${loan.payment_account}
   Гүйлгээний утга: ${loan.loan_number}

🎯 Бүгдийг хаахад: ${loan.totalToClose.toLocaleString()}₮
${advice}

💬 Дараагийн үйлдэл:
  • "Хаах" — бүрэн хаахад шаардагдах дүнг тооцно
  • "Сунгах" — сунгалтын нөхцөл, төлбөрийг харуулна
  • "Гэрээ" — гэрээ, эргэн төлөлтийн хуваарийг илгээнэ

Өөр асуулт байвал бичнэ үү.`;
    },

    closeInfo: (loan, customer) => {
      const closingEarly = loan.paid_months < loan.total_months - 1;
      let bonus = '';
      if (closingEarly && customer.classification !== 'A') {
        bonus = `\n🎉 Эрт хаах урамшуулал!\nАнгилал ${customer.classification} → ${String.fromCharCode(customer.classification.charCodeAt(0) - 1)} болж засагдана.\n`;
      }

      return `💳 ✅ Зээл хаах\n\n👤 ${customer.name}\n🔢 ${loan.loan_number}\n${bonus}
━━━━━━━━━━━━━━━━━━━━
💰 Үлдэгдэл: ${loan.remaining_balance.toLocaleString()}₮
📈 Хүү: ${loan.currentMonthInterest.toLocaleString()}₮
━━━━━━━━━━━━━━━━━━━━
🎯 НИЙТ ТӨЛӨХ: ${loan.totalToClose.toLocaleString()}₮

🏦 Дансны мэдээлэл:
   ${loan.payment_bank}: ${loan.payment_account}
   Гүйлгээний утга: ${loan.loan_number}

⏰ 24 цагт төлвөл өнөөдрийн хүүгээр.\n📞 Тодруулга: ${LOAN_KNOWLEDGE.phone}`;
    }
  },

  // 🆕 ЗЭЭЛ СУНГАХ ХАРИУЛТУУД (бүхэлдээ нэмэгдсэн)
  extension: {
    eligible: (loan) => {
      if (loan.overdue_days > EXTENSION_RULES.maxOverdueDays) {
        return {
          ok: false,
          reason: `Зээл ${loan.overdue_days} хоног хэтэрсэн (${EXTENSION_RULES.maxOverdueDays} хоногоос их). Сунгах боломжгүй.`
        };
      }
      return { ok: true };
    },

    askMonths: (loan, eligibleInfo) => {
      if (!eligibleInfo.ok) {
        return `❌ Сунгах боломжгүй\n\n⚠️ ${eligibleInfo.reason}\n\n📞 Тодруулга: ${LOAN_KNOWLEDGE.phone}`;
      }

      return `🔄 Зээл сунгах\n\n🔢 ${loan.loan_number}\n💵 Үлдэгдэл: ${loan.remaining_balance.toLocaleString()}₮\n📅 Дуусах огноо: ${formatDate(loan.due_date)}\n\n📋 Сунгах нөхцөл:
  • Сарын хүү: ${(EXTENSION_RULES.monthlyInterestRate * 100).toFixed(1)}% (үндсэн дүнгээс)
  • Үйлчилгээний хураамж: ${EXTENSION_RULES.serviceFee.toLocaleString()}₮
  • Хамгийн их: ${EXTENSION_RULES.maxExtensionMonths} сар

❓ Хэдэн сар сунгах вэ? (1-${EXTENSION_RULES.maxExtensionMonths}):`;
    },

    confirm: (data) => `📋 Сунгалтын мэдээлэл

🔢 Зээл: ${data.loan_number}
👤 Нэр: ${data.customer_name}
📅 Сунгах хугацаа: ${data.extension_months} сар

━━━━━━━━━━━━━━━━━━━━
💰 Сарын хүү: ${data.monthly_interest.toLocaleString()}₮
📈 Нийт хүү (${data.extension_months} сар): ${data.total_interest.toLocaleString()}₮
💼 Үйлчилгээний хураамж: ${data.service_fee.toLocaleString()}₮
━━━━━━━━━━━━━━━━━━━━
🎯 УРЬДЧИЛАН ТӨЛӨХ: ${data.upfront_payment.toLocaleString()}₮

📅 Хуучин дуусах огноо: ${data.original_due_date}

❓ Сунгалтыг баталгаажуулах уу? (Тийм / Үгүй)`,

    done: (data) => `✅ Сунгалтын хүсэлт амжилттай бүртгэгдлээ!

🔢 ${data.loan_number}
📅 ${data.extension_months} сар сунгасан
💰 Урьдчилан төлөх: ${data.upfront_payment.toLocaleString()}₮

📞 Бид удахгүй холбогдох болно.
🙏 Баярлалаа!`,

    cancelled: `❌ Сунгалтын хүсэлт цуцлагдлаа.\n\n💡 Өөр асуух зүйл байвал бичнэ үү.`
  },

  // 🆕 Бид олгодоггүй зээл асуухад — тодорхой санал болгох (бодит хүн шиг)
  // loanName = хэрэглэгчийн асуусан зээлийн нэр (жишээ: "малчны")
  offerAvailableLoans: (loanName) => {
    const list = LOAN_KNOWLEDGE.loanTypes.map((l, i) =>
      `${i + 1}. ${l.name}\n   💰 ${l.amount}\n   📅 ${l.duration}\n   📊 ${l.rate}`
    ).join('\n\n');
    const intro = loanName
      ? `🙏 Уучлаарай, манайд "${loanName}" гэсэн тусгай зээл одоогоор байхгүй байна.\n\n✅ Гэхдээ манайд дараах зээлүүд гарч байгаа:`
      : `✅ Манайд дараах зээлүүд гарч байна:`;
    return `${intro}\n\n${list}\n\n💡 Эдгээрийн аль нэг нь танд тохирох болов уу? Дэлгэрэнгүй мэдэхийг хүсвэл зээлийн нэрийг бичнэ үү.\n\n💬 Эсвэл "тооцоолуур" гэж бичвэл сарын төлбөрийг чинь урьдчилж бодоод үзүүлье.`;
  },

  // 🆕 Бараа бүтээгдэхүүний зээл (партнер дэлгүүртэй холбоотой)
  productLoan: () =>
    `🛍️ Бараа бүтээгдэхүүний зээл

Хэрэв та бараа бүтээгдэхүүний зээл авах хүсэлтэй бол:

1️⃣ Эхлээд манай вэб хуудсаар орно уу
2️⃣ Зээлийн мэдээллээ үнэн зөв бөглөж шалгуулна
3️⃣ Танд зээл авах боломжит мөнгөн дүн гарч ирнэ
4️⃣ Тэрхүү үнийн дүндээ тааруулан бараагаа сонгож зээлээр авах боломжтой!

✅ Ингэснээр таны зээлийн нөхцөл урьдчилан тодорхой болж, ямар үнийн дүнгийн бараа авах боломжтойгоо мэдэх давуу талтай.

📞 Дэлгэрэнгүй мэдээлэл: ${LOAN_KNOWLEDGE.phone}`,

  // 🆕 "Зээл сунгагдсан/хаагдсан уу?" гэх статус асуултад хариулах
  statusCheck: () =>
    `⏳ Та түр хүлээнэ үү.

Таны зээл амжилттай сунгагдсан эсвэл хаагдсан тохиолдолд, манай банкны үйл ажиллагаанаас хамаарч 10-15 минут хүлээх шаардлагатай.

✅ Та түр хүлээгээд дахин лавлаж болно.

💡 Зээлийнхээ одоогийн төлөвийг шалгахыг хүсвэл "Миний зээл" гэж бичээд утас/регистрээ оруулна уу — хамгийн сүүлийн мэдээлэл харагдана.`,

  // ⚠️ Өмнө нь энд 14 мөрт цэс + утасны дугаар байсан — жинхэнэ
  //    IVR робот шиг сонсогддог байв. Одоо: юу нь ойлгогдоогүйг хэлж,
  //    нэг тодорхой асуулт тавина. Хүн яг ингэж лавладаг.
  unknown: `Уучлаарай, асуултыг тань сайн ойлгосонгүй.\n\nНадад арай өөрөөр хэлээд өгөөч — юуны тухай асууж байна вэ?\n\n  • Зээл авах тухай юу? ("шинэ зээл" гэж бичээрэй)\n  • Өөрийн зээлийн тухай юу? ("миний зээл")\n  • Төлбөр, данс, хүүгийн тухай юу?\n\nЧөлөөтэй бичээрэй — заавал ойлгоё.`
};

// ═══════════════════════════════════════════════════
// 🧠 ЯРИАНЫ ТАРХИ — services/dialogue.js
// ═══════════════════════════════════════════════════
// Урсгалгүй (чөлөөт) яриаг бүхэлд нь энэ модуль удирдана:
// санах ой, дагалдах асуулт, тооцоо, зөвлөгөө, сэтгэл хөдлөл.
// RESPONSES-ийг түүнд өгснөөр topics.js доторх хариултууд ажиллана.
const dialogue = require('../services/dialogue');
dialogue.setResponses(RESPONSES);

// ── Facebook товчнуудад зориулж сүүлийн хариултын мета хадгална ──
// (facebook.js хариултын ТЕКСТЭЭС товчийг таамаглахаа больж,
//  тархины гаргасан тодорхой саналыг ашиглана)
const lastMeta = new Map();
const META_TTL_MS = 2 * 60 * 1000;

function setMeta(sessionId, meta) {
  lastMeta.set(sessionId, { ...meta, at: Date.now() });
  if (lastMeta.size > 5000) {
    const now = Date.now();
    for (const [k, v] of lastMeta) if (now - v.at > META_TTL_MS) lastMeta.delete(k);
  }
}

function getReplyMeta(sessionId) {
  const m = lastMeta.get(sessionId);
  if (!m || Date.now() - m.at > META_TTL_MS) return null;
  return m;
}

// ── Дүн таних функц (хүний бичсэн янз бүрийн хэлбэр) ──
function parseAmount(text) {
  if (!text) return null;
  let s = text.toLowerCase().trim();

  const sayaMatch = s.match(/(\d+[\.,]?\d*)\s*сая/);
  if (sayaMatch) {
    const num = parseFloat(sayaMatch[1].replace(',', '.'));
    return Math.round(num * 1000000);
  }

  const myangaMatch = s.match(/(\d+[\.,]?\d*)\s*мянг/);
  if (myangaMatch) {
    const num = parseFloat(myangaMatch[1].replace(',', '.'));
    return Math.round(num * 1000);
  }

  const cleaned = s.replace(/[^\d]/g, '');
  if (cleaned) {
    const num = parseInt(cleaned);
    return num > 0 ? num : null;
  }

  return null;
}

// ═══════════════════════════════════════════════════
// 📝 ХҮСЭЛТИЙН ТАЛБАР УХААЛГААР БӨГЛӨХ (slot filling)
// ═══════════════════════════════════════════════════
// Хүн бүх зүйлээ нэг мөрөнд бичих дуртай:
//   "Батболд УБ95011234 99112233 2 сая хэрэглээний зээл"
// Роботлог бот үүнийг "нэр" гэж хадгалаад 4 удаа дахин асуудаг.
// Энэ функц мессежээс олж болох бүхнийг барьж авна.

const APPLICATION_STEPS = ['name', 'register', 'phone', 'amount', 'purpose'];

// Нэр гэж андуурч болохгүй команд/туслах үгс
const COMMAND_WORDS = /^(хүсэлт|хүсэлтээ|зээл|зээлийн|зээлээ|авмаар|авъя|авах|өгөх|өгмөөр|нэр|нэрээ|миний|би|бол|утас|утасны|регистр|регистрийн|дугаар|дугаараа|сая|мянга|төгрөг|сар|тийм|үгүй|за|байна|гэдэг|гэж)$/i;

function absorbApplicationFields(data, rawMessage) {
  const e = nlu.analyze(rawMessage).entities;
  const filled = [];

  if (!data.register_number && e.register && isValidRegisterFormat(e.register)) {
    data.register_number = e.register.toUpperCase();
    filled.push('register');
  }
  if (!data.phone && e.phone) {
    data.phone = e.phone;
    filled.push('phone');
  }
  if (!data.amount && e.amount && e.amount >= 100000 && e.amount <= 50000000) {
    data.amount = e.amount;
    filled.push('amount');
  }
  // Нэр: дугаар/тооноос ӨМНӨХ хэсгээс команд үгсийг хасаад үлдсэнийг авна.
  //   "хүсэлт: Батболд УБ95011234 99112233 2 сая" → "Батболд"
  if (!data.name && (filled.includes('register') || filled.includes('phone'))) {
    const head = String(rawMessage).split(/[А-ЯӨҮЁа-яөүёA-Za-z]{2}\d{8}|\d/)[0] || '';
    const words = head
      .replace(/[^А-ЯӨҮЁа-яөүёA-Za-z\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .filter(w => !COMMAND_WORDS.test(w));
    // Нэр 1-3 үгээс тогтоно (овог+нэр); түүнээс урт бол өгүүлбэр гэж үзнэ
    if (words.length >= 1 && words.length <= 3 && words.every(w => w.length >= 2)) {
      data.name = words.join(' ');
      filled.push('name');
    }
  }
  return filled;
}

function nextApplicationStep(data) {
  if (!data.name) return 'name';
  if (!data.register_number) return 'register';
  if (!data.phone) return 'phone';
  if (!data.amount) return 'amount';
  return 'purpose';
}

// Алхам бүрийн асуулт — аль хэдийн мэдсэн зүйлээ давтаж асуухгүй
function askApplicationStep(step, data) {
  const known = [];
  if (data.name) known.push(`👤 ${data.name}`);
  if (data.register_number) known.push(`🆔 ${data.register_number}`);
  if (data.phone) known.push(`📞 ${data.phone}`);
  if (data.amount) known.push(`💰 ${Number(data.amount).toLocaleString()}₮`);

  // 2-оос дээш талбарыг нэг дор уншсан бол баталгаажуулж харуулна
  const ack = known.length >= 2
    ? `✅ Ойлголоо, тэмдэглэлээ:\n${known.map(k => '   ' + k).join('\n')}\n\n`
    : '';

  const prompts = {
    name: RESPONSES.application.start,
    register: data.name ? RESPONSES.application.askRegister(data.name) : 'Регистрийн дугаараа бичнэ үү:',
    phone: RESPONSES.application.askPhone,
    amount: RESPONSES.application.askAmount,
    purpose: RESPONSES.application.askPurpose
  };
  return ack + (prompts[step] || prompts.purpose);
}

// ── Хэрэглэгчийн оруулсан утга нь утас уу, регистр үү гэдгийг тогтоох ──
function detectIdentifierType(text) {
  const trimmed = text.trim();
  // 8 оронтой тоо — утас
  if (/^\d{8}$/.test(trimmed)) return 'phone';
  // 2 кирилл үсэг + 8 тоо — регистр
  if (isValidRegisterFormat(trimmed)) return 'register';
  // Бусад — мэдэгдэхгүй
  return 'unknown';
}

// ── Хэрэглэгчийн төлөв (5 минутын session) ──────
const userStates = new Map();
const SESSION_TIMEOUT_MS = 5 * 60 * 1000;  // 5 минут

// Төлөв авах — хэрэв 5 минут өнгөрсөн бол хуучирсан гэж үзэж устгана
function getState(sessionId) {
  const s = userStates.get(sessionId);
  if (!s) return null;
  if (Date.now() - (s.lastActivity || 0) > SESSION_TIMEOUT_MS) {
    userStates.delete(sessionId);  // хугацаа дууссан — шинэ яриа эхэлнэ
    return null;
  }
  return s;
}

// Төлөв хадгалах — идэвхийн хугацааг автоматаар тэмдэглэнэ
function saveState(sessionId, state) {
  state.lastActivity = Date.now();
  userStates.set(sessionId, state);
}

// Хугацаа дууссан session-уудыг тогтмол цэвэрлэх (санах ой чөлөөлөх)
setInterval(() => {
  const now = Date.now();
  for (const [sid, s] of userStates) {
    if (now - (s.lastActivity || 0) > SESSION_TIMEOUT_MS) {
      userStates.delete(sid);
    }
  }
}, 60 * 1000).unref?.();  // минут тутамд шалгана (процессыг барихгүй)

// ═══════════════════════════════════════════════════════════════
// 📷 ЗУРАГ ОЙЛГОХ — хэрэглэгчийн илгээсэн зураг/скриншотод хариулах
// ═══════════════════════════════════════════════════════════════
// Хамгийн түгээмэл: банкны "Гүйлгээ амжилттай" скриншот. Мөн зээлийн
// аппын дэлгэц, алдааны зураг, иргэний үнэмлэх ирдэг. OCR текстийг нь
// уншиж, дүн/данс/зээлийн дугаарыг сугалж, ХҮН ШИГ хариулна.
// Уншиж чадаагүй бол таамаглахгүй — юу болохыг нь тодруулж асууна.
async function handleImageMessage(sessionId, img, caption, platform, ctx) {
  const vision = require('../services/vision');
  const state = getState(sessionId);
  const result = await vision.analyzeImage(img.url);

  // Дараагийн мессежүүдэд зургийн контекст хэрэг болно (10 минут)
  const mem = dialogue.memoryOf(sessionId);
  mem.lastImage = { at: Date.now(), result, caption: caption || null };

  // ── Уншиж чадаагүй — ЗАГНАХГҮЙ, ТОДРУУЛНА ──
  if (!result.ok) {
    if (result.reason === 'unavailable') {
      return 'Зургийг хараад ойлгох боломж надад одоогоор алга. Дотор нь юу байгааг товчхон бичээд өгөөч — төлбөрийн баримт уу, аппын дэлгэц үү, өөр зүйл үү?';
    }
    // Гүйлгээний гомдолтой ирсэн хүний зураг уншигдахгүй бол —
    // "юуны зураг вэ" гэж дахин асуухгүй, шууд дүнг нь асууна
    if ((mem.case && mem.case.type === 'paymentIssue') ||
        (state && state.pendingAction === 'paymentCheck')) {
      return 'Зургийг тод уншиж чадсангүй — гэрэл, өнцгөөс шалтгаалж болно.\n\n' +
        'Шилжүүлсэн дүнгээ тоогоор бичээд өгөөрэй (жишээ: 142500) — ' +
        'бүртгэлтэй тулгаж шалгаад хэлье.';
    }
    return 'Зургийг тод уншиж чадсангүй — гэрэл, өнцгөөс шалтгаалж болно.\n\nЮуны зураг болохыг нэг өгүүлбэрээр хэлээд өгөөч:\n  • Төлбөрийн баримт уу? (шилжүүлсэн дүнгээ бичээрэй)\n  • Аппын алдаа юу? (ямар үйлдэл хийж байсан бэ?)\n  • Зээлийн мэдээлэл үү? ("миний зээл" гэж бичвэл шууд шалгая)';
  }

  const e = result.entities || {};
  const amountStr = e.amounts && e.amounts.length
    ? Math.max(...e.amounts).toLocaleString() + '₮' : null;

  // ── 💳 ТӨЛБӨРИЙН БАРИМТ ──
  // Баримтаас дүн/огноо/утгыг уншээд:
  //   • баталгаажсан хүнд → бүртгэлтэй нь ШУУД тулгаж хариу хэлнэ
  //   • баталгаажаагүй хүнд → уншсанаа хэлээд, баталгаажуулалт руу
  //     оруулна (дараа нь тулгалт автоматаар хийгдэнэ)
  if (result.kind === 'receipt') {
    let out = '🙏 Баярлалаа, төлбөрийн баримтыг уншлаа.\n\n';
    const seen = [];
    if (amountStr) seen.push(`💰 Дүн: ${amountStr}`);
    if (e.date) seen.push(`📅 Огноо: ${e.date}`);
    if (e.loanNumber) seen.push(`💳 Гүйлгээний утга: ${e.loanNumber}`);
    if (seen.length) out += seen.join('\n') + '\n\n';

    // Баримтаас уншсан баримт нотолгоог хадгална
    const proof = {};
    if (e.amounts && e.amounts.length) proof.amount = Math.max(...e.amounts);
    if (e.date) proof.date = e.date;
    if (e.loanNumber) proof.reference = e.loanNumber;

    if (state && state.loan) {
      // ✅ Баталгаажсан хэрэглэгч — бүртгэлтэй нь ШУУД тулгана
      const fresh = await fetchLoanDetail(state.loan.loan_number, ctx.tenant).catch(() => null);
      if (fresh) state.loan = fresh;
      state.paymentProof = { ...(state.paymentProof || {}), ...proof };
      saveState(sessionId, state);
      return await paymentCheckReply(sessionId, state, platform);
    }

    // Баталгаажаагүй — баталгаажуулалт руу оруулж, тулгалтыг дараа нь хийнэ
    const prevProof = (state && state.paymentProof) || {};
    saveState(sessionId, {
      flow: 'myLoan', step: 'identify',
      pendingAction: 'paymentCheck',
      paymentProof: { ...prevProof, ...proof }
    });
    out += 'Одоо энэ гүйлгээ таны зээлд бүртгэгдсэн эсэхийг шалгая.\n\n' +
      '📱 Бүртгэлтэй утасны дугаар эсвэл регистрийн дугаараа бичээрэй — ' +
      'тулгаж шалгаад шууд хариу хэлье:';
    return out;
  }

  // ── 📱 ЗЭЭЛИЙН ДЭЛГЭЦ ──
  if (result.kind === 'loan_screen') {
    let out = 'Зээлийн мэдээллийн дэлгэц илгээсэн байна.\n\n';
    if (e.loanNumber) out += `💳 Зээлийн дугаар: ${e.loanNumber}\n`;
    if (amountStr) out += `💰 Харагдаж буй дүн: ${amountStr}\n`;
    out += '\nЭнэ зээлтэй холбоотой юу мэдмээр байна вэ — үлдэгдэл, сунгалт, хаалт?\n\n"Миний зээл" гэж бичвэл бүртгэлээс чинь хамгийн сүүлийн үнэн зөв мэдээллийг харуулъя.';
    return out;
  }

  // ── ⚠️ АЛДААНЫ ДЭЛГЭЦ ──
  if (result.kind === 'error_screen') {
    let out = 'Алдааны мэдэгдэл харагдаж байна — хамтдаа шийдье.\n\n';
    // Алдааны гол мөрийг нь ишлээд өгнө (хүн ингэж лавладаг)
    const errLine = (result.text.split('\n').find(l =>
      /алдаа|амжилтгүй|error|failed|хүчингүй|боломжгүй/i.test(l)) || '').trim();
    if (errLine) out += `"${errLine.slice(0, 120)}"\n\n`;
    out += 'Ямар үйлдэл хийж байхад энэ гарсан бэ?\n  • Төлбөр шилжүүлж байхад уу?\n  • Апп руу нэвтэрч байхад уу?\n  • Өөр үйлдэл үү?\n\nТовчхон бичээд өгвөл яг юу болсныг тайлбарлаад, гарц олъё.';
    return out;
  }

  // ── 🆔 ИРГЭНИЙ ҮНЭМЛЭХ — нууцлалыг хамгаална ──
  if (result.kind === 'id_document') {
    return '⚠️ Иргэний үнэмлэхний зураг илгээсэн байна. Аюулгүй байдлын үүднээс бичиг баримтын зургийг чатаар илгээхгүй байхыг зөвлөе — би ч гэсэн үүнийг хадгалахгүй.\n\nЗээлээ шалгах бол зураг хэрэггүй: "миний зээл" гэж бичээд бүртгэлтэй утас/регистрээ бичихэд л болно.';
  }

  // ── Текст уншигдсан ч төрөл нь тодорхойгүй ──
  let out = 'Зургийг харлаа';
  if (amountStr) out += ` — дотор нь ${amountStr} гэсэн дүн харагдаж байна`;
  out += '.\n\nЭнэ юутай холбоотой вэ?\n  • Төлбөр төлсөн баримт уу?\n  • Зээлийн мэдээлэл үү?\n  • Асуудал гарсан дэлгэц үү?\n\nНэг өгүүлбэрээр хэлээд өгвөл яг хэрэгтэй хариултыг нь өгье.';
  return out;
}

// ═══════════════════════════════════════════════════════════════
// 💸 ТӨЛБӨР БҮРТГЭГДСЭН ЭСЭХИЙГ ТУЛГАЖ ШАЛГАХ
// ═══════════════════════════════════════════════════════════════
// "Төлсөн ч бүртгэгдээгүй / гүйлгээний утга буруу бичсэн" гэсэн
// гомдолтой хүнд: баримтаас нь уншсан дүнг (state.paymentProof)
// зээлийнх нь сүүлийн төлөлтүүдтэй ТУЛГАЖ, хариуг нь ШУУД хэлнэ.
// Олдоогүй бол залруулгын хүсэлтийг бүртгэж, хэзээ шийдэгдэхийг
// хэлнэ — оператор руу түлхэхгүй, асуудлыг нь эзэн нь болж хөөнө.
async function paymentCheckReply(sessionId, state, platform) {
  const loan = state.loan;
  const proof = state.paymentProof || {};
  const payments = Array.isArray(loan.recentPayments) ? loan.recentPayments : [];
  const bal = Number(loan.remaining_balance) || 0;

  let out = `За, ${state.customer && state.customer.name ? state.customer.name + ' ' : ''}мэдээлэл тань баталгаажлаа — төлбөрийг тань шалгая.\n\n`;

  // ⚖️ Баталгаажсаны дараа БОДИТ хэтрэлт харагдана — ноцтой бол
  //    албан мэдэгдлийг заавал хамт өгнө (зөөлөн хариу дангаараа
  //    байгууллагын эрх ашгийг зөрчинө)
  const overdueNow = Number(loan.overdue_days) || 0;
  const stanceNow = dialogue.collectionsStance(overdueNow);
  if (stanceNow.tier === 'severe') {
    out = dialogue.legalWarningText(overdueNow, stanceNow) + out;
  }
  out += `💳 Зээл: ${loan.loan_number}\n💰 Одоогийн үлдэгдэл: ${bal.toLocaleString()}₮\n`;
  if (loan.next_payment_date) out += `📅 Дараагийн төлбөр: ${formatDate(loan.next_payment_date)}\n`;

  if (proof.amount) {
    const hit = payments.find(pm =>
      Math.abs(Number(pm.paid_amount != null ? pm.paid_amount : pm.amount) - proof.amount) < 1);
    if (hit) {
      out += `\n✅ Сайн мэдээ — таны ${Number(proof.amount).toLocaleString()}₮-ийн төлөлт бүртгэлд ОРСОН байна` +
        (hit.payment_date ? ` (${formatDate(hit.payment_date)})` : '') +
        `. Санаа зовох зүйлгүй.\n\n💡 Өөр асуух зүйл байвал бичээрэй.`;
    } else {
      out += `\n🔎 Таны хэлсэн ${Number(proof.amount).toLocaleString()}₮-ийн гүйлгээ сүүлийн бүртгэлд хараахан харагдахгүй байна.\n\n` +
        `Гүйлгээний утга буруу бичигдсэн бол мөнгө тань алга болохгүй — ` +
        `ийм гүйлгээг дүнгээр нь тулгаж таны зээлд гараар бүртгэдэг журамтай. ` +
        `Би залруулгын хүсэлтийг тань зээлийн дугаар, дүнтэй нь хамт бүртгэчихлээ; ` +
        `ихэвчлэн ажлын нэг өдөрт багтаж ордог.\n\n` +
        `Маргааш "төлбөр орсон уу" гэж бичихэд дахин шалгаад хэлье.`;
      db.saveUnhandled(sessionId,
        `[ГҮЙЛГЭЭ ТУЛГАХ] Зээл: ${loan.loan_number}, Дүн: ${proof.amount}₮` +
        (proof.date ? `, Огноо: ${proof.date}` : '') +
        (proof.reference ? `, Утга: ${proof.reference}` : ''),
        `гүйлгээ тулгах ${loan.loan_number} ${proof.amount}`,
        platform).catch(() => {});
    }
  } else if (payments.length) {
    out += `\n📋 Сүүлийн бүртгэгдсэн төлөлтүүд:\n` +
      payments.slice(0, 3).map(pm =>
        `  • ${formatDate(pm.payment_date)} — ${Number(pm.paid_amount || pm.amount || 0).toLocaleString()}₮`).join('\n') +
      `\n\nТаны шилжүүлсэн дүн энд харагдахгүй бол шилжүүлсэн дүнгээ бичээрэй, эсвэл баримтын зургаа явуулаарай — тулгаж шалгаад хэлье.`;
  } else {
    out += `\nШилжүүлсэн дүнгээ бичээрэй, эсвэл гүйлгээний баримтныхаа зургийг явуулаарай — бүртгэлтэй тулгаж шалгаад хэлье.`;
  }
  return out;
}

// ── Баталгаажуулалт ДАВСНЫ дараах эхний хариу ─────────────────
// pendingAction: хэрэглэгч юуны ТӨЛӨӨ баталгаажуулснаа мартуулахгүй —
// шууд тэр ажлыг нь хийнэ (баримт өгөх / төлбөр тулгах / мэдээлэл).
async function afterVerification(sessionId, state, platform) {
  if (state.pendingAction === 'documents') {
    delete state.pendingAction;
    return await deliverDocuments(sessionId, state, platform);
  }
  if (state.pendingAction === 'paymentCheck') {
    delete state.pendingAction;
    return await paymentCheckReply(sessionId, state, platform);
  }
  return RESPONSES.myLoan.info(state.loan, state.customer);
}

// ── Урсгал дундуурх асуултыг таних туслахууд ──────────────────
// Мессеж асуулт мөн үү (асуултын үг эсвэл ? агуулсан)
function looksLikeQuestion(msg) {
  return /\?|(^|\s)(вэ|бэ|юу|уу|үү|хэд|хэдэн|яаж|хэрхэн|хэзээ|хаана|ямар|болдог)(\s|$)/i
    .test(String(msg).toLowerCase());
}

// Урсгалын хүлээж буй оролт мөн бол (дугаар, регистр, тийм/үгүй)
// сэдэв гэж андуурахгүй — урсгалдаа өгнө
function looksLikeFlowInput(msg) {
  const raw = String(msg).trim();
  if (/^\d[\d\s\-+]*$/.test(raw)) return true;                        // утас, тоо, сонголт
  if (/^[А-ЯЁӨҮа-яёөү]{2}\s*-?\s*\d{8}$/.test(raw)) return true;      // регистр
  if (/^\s*(тийм|үгүй|за|yes|no|ok)\s*[.!?]*\s*$/i.test(raw)) return true;
  return false;
}

// Урсгалын одоогийн алхмын асуултыг дахин тавих (inline хариултын ард)
function flowReprompt(state) {
  const f = state.flow, s = state.step;
  if (f === 'application') {
    const NEXT = {
      name: 'нэрээ', phone: 'утасны дугаараа', register: 'регистрийн дугаараа',
      amount: 'хүсэж буй дүнгээ', months: 'хугацаагаа (сараар)',
      income: 'сарын орлогоо', purpose: 'зээлийн зориулалтаа'
    };
    return `Одоо хүсэлтээ үргэлжлүүлье — ${NEXT[s] || 'мэдээллээ'} бичээрэй:`;
  }
  if (f === 'myLoan') {
    if (s === 'identify') return 'Одоо зээлээ шалгахын тулд утасны эсвэл регистрийн дугаараа бичээрэй:';
    if (s === 'verifyPhone') return 'Одоо баталгаажуулалтаа үргэлжлүүлье — утасны дугаараа бичээрэй:';
    if (s === 'verifyRegister') return 'Одоо баталгаажуулалтаа үргэлжлүүлье — регистрийн дугаараа бичээрэй:';
    if (s === 'select') return `Одоо аль зээлээ харахаа сонгоорой (1-${(state.loans && state.loans.length) || '?'} тоогоор):`;
    if (s === 'action') return 'Зээл дээрээ үйлдэл хийж болно: "Хаах" · "Сунгах" · "Гэрээ" · "Буцах"';
  }
  if (f === 'extension') {
    if (s === 'months') return 'Одоо сунгалтаа үргэлжлүүлье — хэдэн сар сунгахаа тоогоор бичээрэй:';
    if (s === 'confirm') return 'Сунгалтаа баталгаажуулах уу? ("Тийм" эсвэл "Үгүй")';
  }
  return 'Өмнөх асуултаа үргэлжлүүлье.';
}

// ── Ярианы дунд ШИНЭ сэдэв рүү шилжихийг таних ──
// Хэрэглэгч мэдээллээ авсны дараа огт өөр юм асуувал → урсгалыг цуцалж шинэ
// сэдэв рүү шилжүүлнэ. Зөвхөн ТОДОРХОЙ, эргэлзээгүй сэдвүүдийг л таьна
// (хүний нэр, зориулалт зэрэг чөлөөт текстийг андуурахгүй).
function isStrongNewIntent(text, userMessage) {
  // Цуцлах/буцах/гарах үгс — ямар ч үед ажиллана (topics.js-ийн CANCEL_WORDS)
  if (TOPICS.isCancelWord(text, userMessage)) return 'cancel';

  // strong: true гэж тэмдэглэсэн сэдэв таарвал → ярианы дундаас шилжинэ
  const topic = TOPICS.matchTopic(text, userMessage);
  if (topic && topic.strong) return 'topic';

  // Тодорхой зээлийн төрөл (малчин/оюутан/машин г.м) дурдвал → шилжинэ
  if (TOPICS.mentionsSpecificType(text, userMessage)) return 'topic';

  return null;
}

// ── 📄 Гэрээ, баримт хүргэгч ────────────────────
// Баталгаажуулалт ДАВСАН хэрэглэгчид зээлийн гэрээ/хуваарийг өгнө.
// FB: PDF-ийг чат руу файлаар илгээнэ. Web: 10 минутын signed холбоос.
async function deliverDocuments(sessionId, state, platform) {
  const loancorp = require('../services/loancorpClient');
  let docs = [];
  try {
    docs = await loancorp.getLoanDocuments(state.loan.loan_number);
  } catch (err) {
    console.error('⚠️ Баримтын жагсаалт алдаа:', err.message);
  }

  if (!docs.length) {
    return `📄 Уучлаарай, ${state.loan.loan_number} зээлийн гэрээний цахим хувь одоогоор бүртгэлд алга байна.\n\n📞 Гэрээний хуулбарыг ${LOAN_KNOWLEDGE.phone} дугаараар лавлаж авна уу.\n\n💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Буцах"`;
  }

  if (platform === 'facebook') {
    // FB: fire-and-forget — татаж илгээх хэдэн секунд болдог тул
    // хариултыг саатуулахгүй
    const loanNumber = state.loan.loan_number;
    (async () => {
      const fb = require('./facebook');
      for (const d of docs) {
        try {
          const buffer = await loancorp.downloadLoanDocument(loanNumber, d.type);
          await fb.sendFBDocument(sessionId, buffer, d.filename);
        } catch (err) {
          console.error(`⚠️ Баримт илгээх алдаа (${loanNumber}/${d.type}):`, err.message);
          fb.sendFBMessage(sessionId, `⚠️ "${d.name}" файлыг илгээж чадсангүй. Дахин "Гэрээ" гэж бичээд оролдоно уу.`);
        }
      }
    })().catch(err => console.error('⚠️ Баримт илгээлт:', err.message));

    return `📄 Таны баримтуудыг илгээж байна, түр хүлээнэ үү…\n\n${docs.map(d => `  • ${d.name}`).join('\n')}`;
  }

  // Web: түр signed холбоос
  const docTokens = require('../services/docTokens');
  const links = docs.map(d =>
    `📄 ${d.name}:\n/api/documents/${docTokens.createDocToken(state.loan.loan_number, d.type)}`
  ).join('\n\n');
  return `📄 Таны зээлийн баримтууд бэлэн боллоо.\n\n${links}\n\n🔐 Холбоос 10 минутын дараа хүчингүй болно (таны мэдээллийн аюулгүй байдлын үүднээс).\n\n💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Буцах"`;
}

// ── Үндсэн боловсруулагч ────────────────────────
// _redirected: дотоод чиглүүлэлт (жишээ нь урсгалгүй үед регистр бичихэд
// myLoan руу оруулах) — хэрэглэгчийн мессежийг давхар хадгалахгүй
// ⚠️ `ctx.tenant` — олон байгууллагын горимд ЯМАР байгууллагын
//    харилцагчтай ярьж байгааг заана. Түүгээр тухайн байгууллагын
//    ӨӨРИЙНХ нь LoanCorp сервер рүү хандана.
//    Ганц байгууллагын горимд ctx хоосон байна (хуучин зан үйл).
async function processMessage(sessionId, userMessage, platform = 'web', _redirected = false, ctx = {}) {
  // 📷 ЗУРАГ/СКРИНШОТ ИРСЭН ҮЕД — эхлээд түүнийг ойлгоно
  // Өмнө нь бүх суваг "зураг уншиж чаддаггүй" гэсэн хатуу хариу өгч,
  // зургийг ХАЯДАГ байсан. Одоо: OCR-оор уншиж, юу болохыг таньж
  // (төлбөрийн баримт / зээлийн дэлгэц / алдаа), яриаг үргэлжлүүлнэ.
  if (ctx.attachments && ctx.attachments.length && !_redirected) {
    const img = ctx.attachments.find(a => a.type === 'image' && a.url);
    if (img) {
      const label = userMessage && userMessage.trim()
        ? userMessage : '[зураг илгээв]';
      await db.saveMessage(sessionId, 'user', label, platform);
      const imgReply = await handleImageMessage(sessionId, img, userMessage, platform, ctx);
      await db.saveMessage(sessionId, 'assistant', imgReply, platform);
      return imgReply;
    }
  }

  if (!_redirected) await db.saveMessage(sessionId, 'user', userMessage, platform);

  const normalizedMessage = normalizeInput(userMessage);
  const text = normalizedMessage.toLowerCase().trim();

  if (userMessage !== normalizedMessage) {
    console.log(`🔄 Хөрвүүлэв: "${userMessage}" → "${normalizedMessage}"`);
  }
  let reply = '';

  let state = getState(sessionId);

  // ── Ярианы дунд ШИНЭ сэдэв асуувал урсгалыг цуцлах ──
  // Жишээ: зээлээ хараад дараа нь "хэрэглээний зээл" асуувал → шинэ сэдэв рүү
  if (state) {
    const newIntent = isStrongNewIntent(text, userMessage);

    // ⚠️ Чөлөөт текст хүлээж буй алхамд (нэр, зориулалт) мэдээллийн сэдэв
    // солихгүй — хэрэглэгчийн нэр/зориулалт түлхүүр үг агуулж магадгүй.
    // Гэхдээ цуцлах үг (болих/буцах) бол ямар ч үед ажиллана.
    const isFreeTextStep =
      (state.flow === 'application' && (state.step === 'name' || state.step === 'purpose'));

    // 🚫 Урсгал дундуур "төлөхгүй" гэж татгалзвал — баталгаажуулалт
    //    нэхэж давтахгүй, шууд албан хариу очно (жишээ: identify алхамд
    //    "tulku llr min" гэхэд өмнө нь дугаарын загварыг л давтдаг байв)
    // 💬 Урсгал дундуур "чат андуурчихжээ" гэвэл — баталгаажуулалт
    //    нэхэж зовоохгүй, урсгалыг хааж богино "Ойлголоо"
    if (nlu.wrongChat(normalizedMessage) || nlu.wrongChat(userMessage)) {
      userStates.delete(sessionId);
      reply = 'Ойлголоо. 🙂\n\nЗээлийн талаар асуух зүйл гарвал хэзээд бичээрэй.';
      setMeta(sessionId, { suggestions: [], kind: 'answer' });
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }

    {
      if (nlu.payRefusal(normalizedMessage) || nlu.payRefusal(userMessage)) {
        userStates.delete(sessionId);
        const mem = dialogue.memoryOf(sessionId);
        mem.sessionId = sessionId; // бүртгэлд хэрэгтэй (think() хараахан тавиагүй байж болно)
        const refusal = dialogue.buildRefusalReply(mem, nlu.analyze(normalizedMessage));
        reply = refusal.text;
        setMeta(sessionId, { suggestions: refusal.suggestions, kind: 'answer' });
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
    }

    // 👨‍👩‍👧 Урсгал дундуур ӨӨР ХҮНИЙ зээл рүү шилжвэл ("аавын зээл",
    //    "хүү маань цэрэгт...") — хуучин урсгалыг хааж, тархиар дахин
    //    бодуулна. Яриа хүний адил чиглэлээ солино.
    {
      const aFam = nlu.analyze(normalizedMessage);
      const famSwitch = aFam.onBehalfOf &&
        (aFam.onBehalfOf.genitive ||
         nlu.deceasedContext(aFam.text) || nlu.awayContext(aFam.text)) &&
        !/авч өг|гаргуул|гаргаж өг/.test(aFam.text);
      if (famSwitch) {
        userStates.delete(sessionId);
        const brain = dialogue.think(sessionId, normalizedMessage, { analysis: aFam });
        if (brain && brain.kind === 'flow' && brain.flow === 'myLoan') {
          saveState(sessionId, { flow: 'myLoan', step: 'identify' });
          reply = brain.ack || RESPONSES.myLoan.start;
        } else {
          reply = (brain && brain.text) || RESPONSES.myLoan.start;
        }
        setMeta(sessionId, { suggestions: (brain && brain.suggestions) || [], kind: 'answer' });
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
    }

    if (newIntent === 'cancel') {
      userStates.delete(sessionId);
      reply = '✅ Болилоо. Өөр асуух зүйл байвал бичээрэй 👇\n\n  • Зээлийн мэдээлэл\n  • Миний зээл\n  • Хүсэлт өгөх\n  • Холбоо барих';
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (newIntent === 'topic' && !isFreeTextStep) {
      // 💬 ⚠️ ЭНД ӨМНӨ НЬ УРСГАЛЫГ ШУУД ЦУЦАЛДАГ БАЙВ.
      //    "Сунгалт баталгаажуулах уу?" гэж хүлээж байхад "хүү нь хэд вэ?"
      //    гэвэл урсгал устаж, хариултын дараа "тийм" гэхэд юу ч болдоггүй
      //    байсан. Одоо: МЭДЭЭЛЛИЙН асуулт бол хариулаад урсгалаа хадгална;
      //    зөвхөн ЖИНХЭНЭ шинэ үйлдэл (өөр урсгал) л цуцална.
      //    (myLoan/action алхам өөрөө асуултуудыг зохицуулдаг тул алгасна.)
      const flowHandlesIt = state.flow === 'myLoan' && state.step === 'action';
      const matched = TOPICS.matchTopic(text, userMessage);
      const isActionTopic = !!(matched && matched.flow);

      if (!flowHandlesIt && !looksLikeFlowInput(userMessage)) {
        const inline = dialogue.answerInline(nlu.analyze(normalizedMessage));
        if (inline) {
          reply = inline.text + '\n\n➡️ ' + flowReprompt(state);
          await db.saveMessage(sessionId, 'assistant', reply, platform);
          return reply;
        }
      }
      // Зөвхөн ЖИНХЭНЭ үйлдлийн сэдэв (өөр урсгал эхлүүлэгч) л одоогийн
      // урсгалыг цуцална. Мэдээллийн сэдэв inline хариулж чадаагүй бол
      // урсгал ХЭВЭЭР — доорх алхам асуултыг эелдгээр зохицуулна.
      if (!flowHandlesIt && isActionTopic) {
        userStates.delete(sessionId);
        state = null;
      }
    }

    // 🆕 УРСГАЛ ХООРОНДЫН УХААЛАГ ШИЛЖИЛТ
    // Хэрэглэгч урсгалын дундаас огт өөр үйлдэл хүсвэл (жишээ: хүсэлтийн
    // нэрийн алхам дээр "миний зээл" гэвэл) хуучин шиг нэр гэж андуурахгүй —
    // урсгалаа зөөлөн зогсоож шинэ хүсэлтэд нь шилжинэ.
    if (state) {
      const switchTopic = TOPICS.matchTopic(text, userMessage);
      if (switchTopic && switchTopic.flow) {
        // Урсгалын "гэр бүл": хүсэлт өгөх нь тусдаа, бусад нь баталгаажуулалтын гэр бүл.
        // Нэг гэр бүл дотроо шилжихгүй (жишээ: зээл харж байгаад "сунгах" гэвэл
        // урсгал доторх үйлдэл тул тэр хэвээрээ зохицуулна).
        const FLOW_FAMILY = {
          apply: 'application',
          myLoan: 'verify', extend: 'verify', close: 'verify',
          contract: 'verify', paymentCheck: 'verify', paymentIssue: 'verify'
        };
        const stateFamily = state.flow === 'application' ? 'application' : 'verify';
        const differentFamily = FLOW_FAMILY[switchTopic.flow] !== stateFamily;
        // Чөлөөт текстийн алхамд зөвхөн богино, тодорхой команд байвал шилжинэ
        // (жишээ: "миний зээл" — шилжинэ; урт өгүүлбэрт зориулалт байж магадгүй)
        const shortCommand = userMessage.trim().length <= 40;

        if (differentFamily && (!isFreeTextStep || shortCommand)) {
          userStates.delete(sessionId);
          const inner = await processMessage(sessionId, userMessage, platform, true, ctx);
          return '🔄 За, өмнөх үйлдлээ түр зогсоолоо.\n\n' + inner;
        }
      }
    }

    // 💬 УРСГАЛ ДУНДУУР МЭДЭЭЛЛИЙН АСУУЛТ АСУУВАЛ — ШУУД ХАРИУЛНА
    // ⚠️ ЭНД ӨМНӨ НЬ ТОМ ЗАНГА БАЙВ: "утасны дугаараа бичнэ үү" гэж
    //    хүлээж байхад "зээлийн хүү хэд вэ?" гэвэл дугаар гэж андуурч,
    //    баталгаажуулалтын оролдлого шатааж, эсвэл асуултыг чимээгүй
    //    залгидаг байсан. Одоо: асуултад нь хариулаад, урсгалын
    //    асуултаа эелдгээр дахин тавина — хүн яг ингэдэг.
    if (state && looksLikeQuestion(userMessage) &&
        !looksLikeFlowInput(userMessage) &&
        // myLoan/action алхам асуултуудыг ӨӨРӨӨ зохицуулдаг
        // (төлбөр, гэрээ, төлчихсөн г.м. — хувийн мэдээлэлтэй нь хариулна)
        !(state.flow === 'myLoan' && state.step === 'action')) {
      const inline = dialogue.answerInline(nlu.analyze(normalizedMessage));
      if (inline) {
        reply = inline.text + '\n\n➡️ ' + flowReprompt(state);
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
    }

    // 🧠 ЕРӨНХИЙ ШИЛЖИЛТ — УРСГАЛ ДОТОР Ч БҮТЭН ТАРХИ АЖИЛЛАНА
    // Дээрх тусгай таслагчид (татгалзал, андуурал, гэр бүл) хурдан
    // зам нь; энд бол ЕРӨНХИЙ зарчим: урсгалын хүлээсэн оролт биш
    // ЯМАР Ч мессежийг тархи бүрэн ойлголтоор боловсруулж, итгэлтэй
    // чиглэл (шинэ урсгал, амлалт, тооцоо, хил...) заавал хуучин
    // урсгалыг орхиж ДАГАНА. Хүн яриагаа хаашаа ч эргүүлж болно —
    // бот гацахгүй дагадаг. Тодорхой чиглэл гарахгүй бол урсгалдаа
    // үлдэж асуултаа давтана (доорх алхмууд).
    if (state && !looksLikeFlowInput(userMessage) && !isFreeTextStep &&
        !(state.flow === 'myLoan' && state.step === 'action')) {
      const aFull = nlu.analyze(normalizedMessage);
      const brain = dialogue.think(sessionId, normalizedMessage, { analysis: aFull, inFlow: true });
      const intent = brain && brain.meta && brain.meta.intent;

      // Тархи баталгаажуулалтын ШИНЭ чиглэл заав (өөр хүний зээл г.м.)
      if (brain && brain.kind === 'flow' && brain.flow === 'myLoan' && brain.ack) {
        userStates.delete(sessionId);
        saveState(sessionId, { flow: 'myLoan', step: 'identify' });
        reply = brain.ack;
        setMeta(sessionId, { suggestions: brain.suggestions || [], kind: 'flow' });
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
      // Тархи ИТГЭЛТЭЙ дүгнэлт гаргав — урсгалаас чухал
      if (brain && brain.kind === 'answer' &&
          ['refusal', 'wrongChat', 'promiseRecorded', 'math'].includes(intent)) {
        userStates.delete(sessionId);
        reply = brain.text;
        setMeta(sessionId, { suggestions: brain.suggestions || [], kind: 'answer' });
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
    }
  }

  // ═══ ХҮСЭЛ ЗОРИЛГЫН ШИНЖИЛГЭЭ ════════════════
  // ⚠️ УСТГАСАН: энд өмнө нь "авмаар / хармаар / сунгамаар" гэсэн түүхий
  //    regex-үүд байсан бөгөөд ЭДГЭЭР нь тархиас ӨМНӨ ажилладаг байв.
  //    Үүнээс болж:
  //      • "би 17 настай зээл авмаар"     → шууд хүсэлтийн маягт нээдэг
  //        (17 настайд зээл олгохгүй гэдгийг хэлэлгүй!)
  //      • "зээлийнхээ хүүг мэдмээр"      → "мэдмээр" гэдгээс болж
  //        хүүгийн хариулт биш, баталгаажуулалт нэхдэг
  //    Одоо эдгээр хүслийг topics.js доторх сэдвүүд (apply/myLoan/extend)
  //    оноогоор нь таних бөгөөд dialogue.js хувь хүний нөхцөлийг
  //    (нас, орлого) харгалзан зөв салаа руу чиглүүлнэ.

  // ═══ ХҮСЭЛТ АВАХ ПРОЦЕСС ═══════════════════════
  if (state?.flow === 'application') {
    // 🆕 НЭГ ӨГҮҮЛБЭРЭЭС БҮХ ТАЛБАРЫГ УНШИХ
    // Хүн "Батболд, УБ95011234, 99112233, 2 сая" гэж нэг мөрөөр бичихэд
    // 4 удаа дахин асуух нь роботлог. Мессеж бүрээс олж болох бүхнийг
    // авч, ЗӨВХӨН дутуу зүйлээ асууна.
    const filled = absorbApplicationFields(state.data, userMessage);
    if (filled.length) {
      const next = nextApplicationStep(state.data);
      // Хэрэглэгчийн бичсэнээс шинэ талбар олдсон бөгөөд одоогийн
      // алхмын хариулт нь тэр талбар биш байвал шууд дараагийнх руу
      if (next !== state.step && !filled.includes(state.step)) {
        state.step = next;
      }
    }

    if (state.step === 'name') {
      // Нэр мөн эсэхийг зөөлөн шалгана — тоотой, хэт богино текстийг
      // нэр гэж хадгалахгүй ("миний зээл" гэх мэт командыг дээрх
      // урсгал-солилтын шалгалт аль хэдийн барьсан байгаа)
      const nm = userMessage.trim();
      const letters = nm.replace(/[^А-Яа-яӨөҮүЁёA-Za-z]/g, '');
      if (/\d/.test(nm) || letters.length < 2) {
        reply = '😊 Иргэний үнэмлэх дээрх нэрээ бичээрэй (жишээ: Батболд):\n\n💡 Болих бол "буцах" гэж бичээрэй.';
      } else {
        state.data.name = nm;
        state.step = nextApplicationStep(state.data);
        reply = askApplicationStep(state.step, state.data);
      }
    } else if (state.step === 'register') {
      const reg = normalizedMessage.trim().toUpperCase();
      if (!isValidRegisterFormat(reg)) {
        reply = '🤔 Регистрийн дугаар арай өөр харагдаж байна.\n\n📋 Зөв хэлбэр: 2 кирилл үсэг + 8 тоо\n   Жишээ: УБ95011234\n\nДахин бичээд үзээрэй:';
      } else {
        state.data.register_number = reg;
        state.step = nextApplicationStep(state.data);
        reply = askApplicationStep(state.step, state.data);
      }
    } else if (state.step === 'phone') {
      if (!/^\d{8}$/.test(userMessage.trim())) {
        reply = '🤔 Утасны дугаар 8 оронтой тоо байх ёстой (жишээ: 99112233).\n\nДахин бичээд үзээрэй:';
      } else {
        state.data.phone = userMessage.trim();
        state.step = nextApplicationStep(state.data);
        reply = askApplicationStep(state.step, state.data);
      }
    } else if (state.step === 'amount') {
      const amount = parseAmount(userMessage);
      if (!amount || amount < 100000) {
        reply = '🤔 Уучлаарай, дүнг сайн ойлгосонгүй.\n\n💡 Ингэж бичиж болно:\n  • "2 сая"\n  • "500 мянга"\n  • "2,000,000"\n\n(Хамгийн бага 100,000₮)\n\nДахин бичээд үзээрэй — болих бол "буцах":';
      } else if (amount > 50000000) {
        reply = '😅 Манай зээлийн дээд хэмжээ 50,000,000₮ юм.\n\nЭнэ хэмжээнд багтаан дахин бичээд үзээрэй:';
      } else {
        state.data.amount = amount;
        state.step = nextApplicationStep(state.data);
        reply = askApplicationStep(state.step, state.data);
      }
    } else if (state.step === 'purpose') {
      state.data.purpose = userMessage;

      // 1. Chatbot-ийн локал database-д хадгалах (admin dashboard, Excel-д)
      await db.saveLoanApplication({ sessionId, ...state.data });

      // 2. LoanCorp API руу мөн илгээх (зээлийн газрын систем хүсэлтийг харна)
      try {
        if (process.env.USE_REAL_API === 'true') {
          const loancorp = require('../services/loancorpClient');
          await loancorp.submitApplication({
            name: state.data.name,
            register_number: state.data.register_number,
            phone: state.data.phone,
            amount: state.data.amount,
            purpose: state.data.purpose
          });
          console.log('✅ Хүсэлт LoanCorp-д илгээгдлээ');
        }
      } catch (err) {
        // LoanCorp руу илгээх амжилтгүй болсон ч хэрэглэгчид амжилттай гэж хариулна
        // (локал database-д аль хэдийн хадгалагдсан тул мэдээлэл алдагдахгүй)
        console.error('⚠️ LoanCorp руу хүсэлт илгээх алдаа:', err.message);
      }

      reply = RESPONSES.application.done(state.data);
      userStates.delete(sessionId);
      console.log('✅ Шинэ хүсэлт:', state.data);
    }
  }

  // ═══ ЗЭЭЛИЙН МЭДЭЭЛЭЛ ХАРАХ ═══════════════════
  else if (state?.flow === 'myLoan') {

    // ── 1. ХЭРЭГЛЭГЧ ОЛОХ (утас эсвэл регистр) ──
    if (state.step === 'identify') {
      // 🔐 ЛАТИН РЕГИСТРИЙН ХАМГААЛАЛТ: түүхий (хөрвүүлээгүй) утга латин
      // регистр шиг харагдвал автоматаар кирилл рүү хөрвүүлж хайхгүй —
      // хэрэглэгчээс өөрөөс нь кириллээр бичихийг шаардана. Латин→кирилл
      // автомат хөрвүүлэлт нь баталгаажуулалтын утгыг сулруулдаг.
      const rawInput = userMessage.replace(/[?!.,\s]/g, '');

      // 💸 Гүйлгээ тулгах горимд дугаарын оронд ДҮНГЭЭ бичих нь элбэг
      //    ("142500 төгрөг шилжүүлсэн"). Түүнийг дугаар гэж загнахгүй —
      //    дүнг нь тэмдэглээд дугаарыг эелдэгээр дахин асууна.
      if (state.pendingAction === 'paymentCheck' &&
          !/^\d{8}$/.test(rawInput)) {
        const aAmt = nlu.analyze(normalizedMessage);
        if (aAmt.entities.amount && aAmt.entities.amount >= 1000) {
          state.paymentProof = state.paymentProof || {};
          state.paymentProof.amount = aAmt.entities.amount;
          reply = `За, ${aAmt.entities.amount.toLocaleString()}₮ гэж тэмдэглэлээ.\n\n` +
            '📱 Одоо таны зээлийг олохын тулд бүртгэлтэй утасны дугаар эсвэл ' +
            'регистрийн дугаараа бичээрэй — бүртгэгдсэн эсэхийг шууд шалгаад хэлье:';
          await db.saveMessage(sessionId, 'assistant', reply, platform);
          return reply;
        }
      }

      if (/^[A-Za-z]{2}\d{8}$/.test(rawInput)) {
        reply = RESPONSES.myLoan.latinRegisterIdentify;
      }
      // 🆕 Дугаар шиг харагдахгүй зүйл бичвэл — API хайлт хийлгүй, "та манай
      // харилцагч биш" гэж гомдоохгүй, эелдэгээр зөв хэлбэрийг нь заана.
      // (Өөр сэдэв/үйлдэл хүссэн бол дээрх урсгал-солилт аль хэдийн барьсан)
      else if (!/^\d{8}$/.test(rawInput) && !/^[А-ЯӨҮЁа-яөүё]{2}\d{8}$/.test(rawInput)) {
        // 🗣️ Хэрэглэгч дугаарын оронд тайлбар/шалтгаанаа бичих нь
        //    маш түгээмэл ("би үнэхээр бололцоо байсангүй"). Түүнийг
        //    үл тоомсорлож "дугаараа бич" гэж давтах нь сонсохгүй
        //    байгаа мэт мэдрэмж төрүүлнэ. Эхлээд хэлснийг нь хүлээн
        //    авч, дараа нь дугаарыг эелдэгээр дахин асууна.
        const a = nlu.analyze(userMessage);

        // 🔒 "АЛБАТАЙ ЮМ УУ? ЯАГААД ДУГААР ХЭРЭГТЭЙ ЮМ?" — эргэлзэж
        // буй хүнд загвар ДАВТАХГҮЙ, шалтгааныг нь хүнлэг тайлбарлана.
        // ⚠️ Хэтэрсэн өртэй, стресстэй хүнд "болих бол буцах" гэж гарц
        // санал болгох нь байгууллагад шууд алдагдал — оронд нь яагаад
        // аюулгүй болохыг тайлбарлаж, яриаг ДОТОР нь байлгана.
        const consentDoubt =
          /албатай|заавал юу|заавал юм уу|заавал уу|заавал өгөх/.test(a.text) ||
          (/утас|дугаар|регистр|мэдээлэл/.test(a.text) &&
           /яагаад|юунд|өгөхгүй|өгмөөргүй|хэлэхгүй|хэлмээргүй|болохгүй юу|чадахгу/.test(a.text)) ||
          (/чадахгу/.test(a.text) && /албат|заавал/.test(a.text)) ||
          // Дугаар хүлээж буй энэ алхамд "өгмөөргүй / өгөхгүй бол яах юм"
          // гэдэг нь ганцхан л утгатай — дугаараа өгөхөөс эргэлзэж байна
          /өгмөөргүй|өгөхгүй бол|хэлмээргүй|хэлж өгөхгүй/.test(a.text);
        if (consentDoubt) {
          reply = 'Ойлголоо — дугаараа өгөхөд эргэлзэж байгааг тань буруутгахгүй. ' +
            'Яагаад хэрэгтэйг нь тайлбарлая:\n\n' +
            '🔒 Таны зээлийн үлдэгдэл, гэрээ бол ТАНЫ хувийн мэдээлэл. Бид түүнийг ' +
            'зөвхөн бүртгэлтэй эзэнд нь л харуулдаг — энэ нь өөр хэн нэгэн таны ' +
            'нэрээр лавлахаас ТАНЫГ хамгаалж байгаа журам. Дугаар тань зөвхөн ' +
            'бүртгэл тулгахад ашиглагдана, өөр зорилгоор ашиглагдахгүй.\n\n' +
            'Дугааргүйгээр ч би танд ерөнхий зүйлсийг хэлж чадна:\n' +
            '  • "Сунгалт" — сунгалтын журам, нөхцөл\n' +
            '  • "Алданги" — хэтрэлтийн тооцоо яаж явдаг\n\n' +
            'Харин яг ТАНЫ дүн, хугацаа, сунгах боломжийг хэлэхийн тулд утас эсвэл ' +
            'регистр хэрэгтэй. Бэлэн болохоороо л бичээрэй — би энд байна. 🙂';
          await db.saveMessage(sessionId, 'assistant', reply, platform);
          return reply;
        }

        let ack = '';
        if (a.hardship || a.emotion.label === 'anxious') {
          ack = 'Ойлголоо. Ийм нөхцөл байдал бүрддэг.\n\n';
        } else if (a.emotion.label === 'angry' || a.vulgar) {
          ack = 'Ойлголоо.\n\n';
        }
        // ⚠️ Хэтэрсэн өртэй хүнд (collections) "болих бол буцах" гэсэн
        //    гарц САНАЛ БОЛГОХГҮЙ — тэр нь асуудлаа шийдэлгүй явахыг
        //    урьсантай адил. Энгийн лавлагаанд л гарцыг хэлнэ.
        const inCollections = !!(state && state.overdueCase) ||
          ['overdue', 'paymentIssue', 'promiseToPay', 'refusal'].includes(
            (dialogue.memoryOf(sessionId).case || {}).type);
        reply = ack +
          'Таны зээлийн мэдээллийг харахын тулд бүртгэлтэй дугаараар тань хайх шаардлагатай.\n\n' +
          '📝 Аль нэгийг нь бичнэ үү:\n' +
          '  • Утасны дугаар — 8 оронтой (жишээ: 99112233)\n' +
          '  • Регистрийн дугаар — кириллээр (жишээ: УБ95011234)' +
          (inCollections ? '' : '\n\nБолих бол "буцах" гэж бичнэ үү.');
      }
      // 🔐 BRUTE-FORCE ХАМГААЛАЛТ: 10 минутад 5-аас олон хайлт хийхийг хориглоно
      else if (!identifyAllowed(sessionId)) {
        reply = RESPONSES.myLoan.tooManyLookups;
        userStates.delete(sessionId);
      }
      else {
      const input = normalizedMessage.trim();
      const identifierType = detectIdentifierType(input);

      // 🆕 Гурван өөр үр дүнг ЯЛГАЖ хариулна:
      //    систем завгүй / бүртгэлгүй / бүртгэлтэй ч зээлгүй
      let lookup = null;
      let systemDown = false;
      try {
        lookup = await db.lookupCustomerLoans(input, ctx.tenant);
        console.log('🌐 LoanCorp API-аас өгөгдөл татав:', lookup.status);
      } catch (err) {
        // Холболтын алдаа: "харилцагч биш" гэж андуурч хэлэхгүй —
        // системийн саатал гэж үнэнээр нь хэлнэ
        console.error('❌ API алдаа:', err.code || '', err.message);
        systemDown = true;
      }

      const loans = lookup ? lookup.loans : [];

      if (systemDown) {
        reply = RESPONSES.myLoan.systemBusy;
        userStates.delete(sessionId);
      } else if (lookup.status === 'no_customer') {
        reply = RESPONSES.myLoan.notFound;
        userStates.delete(sessionId);
      } else if (lookup.status === 'no_loans') {
        // ⚠️ Бодит харилцагч — "та манай харилцагч биш" гэж
        //    гомдоохгүй. Зээлээ хаачихсан хүн ихэвчлэн ингэж ирдэг.
        reply = RESPONSES.myLoan.noActiveLoans(lookup.customer);
        userStates.delete(sessionId);
      } else {
        const customer = {
          name: loans[0].customer_name,
          register_number: loans[0].register_number,
          phone: loans[0].phone,
          classification: loans[0].classification || 'A'
        };

        state.loans = loans;
        state.customer = customer;

        // 🆕 ХЭРЭВ УТСААР ОЛДСОН БОЛ → регистрээр баталгаажуулах
        if (identifierType === 'phone') {
          state.step = 'verifyRegister';
          state.registerAttempts = 0;
          reply = RESPONSES.myLoan.askRegisterByPhone(customer.name);
        }
        // 🔐 ХЭРЭВ РЕГИСТРЭЭР ОЛДСОН БОЛ → бүртгэлтэй утсаар баталгаажуулна.
        // Өмнө нь шууд итгэдэг байсан нь бусдын регистрийг мэддэг хэн ч
        // зээлийн бүх мэдээллийг харах цоорхой байв.
        else {
          state.step = 'verifyPhone';
          state.phoneAttempts = 0;
          reply = RESPONSES.myLoan.askPhoneByRegister;
        }
      }
      }
    }

    // ── 1.б УТСААР БАТАЛГААЖУУЛАХ (регистрээр олдсон үед) ──
    else if (state.step === 'verifyPhone') {
      const inputPhone = userMessage.replace(/\D/g, '');

      // ⚠️ Асуулт/яриа оролдлого ШАТААХГҮЙ. Өмнө нь дугаар биш ямар ч
      //    мессеж (жишээ: "яагаад утас хэрэгтэй юм бэ?") бүтэлгүй
      //    оролдлого гэж тоологдож, 2 асуултын дараа түгжигддэг байв.
      //    Оролдлого гэж зөвхөн ДУГААР МЭТ бичсэн оролтыг л тоолно.
      if (!/\d{4}/.test(inputPhone)) {
        reply = 'Аюулгүй байдлын үүднээс бүртгэлтэй утасны дугаараар тань баталгаажуулах хэрэгтэй — өөр хүн таны зээлийн мэдээллийг харах ёсгүй шүү дээ.\n\n📱 8 оронтой утасны дугаараа бичээрэй (болих бол "буцах"):';
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }

      state.phoneAttempts = (state.phoneAttempts || 0) + 1;
      const attemptsLeft = REGISTER_VERIFICATION.maxAttempts - state.phoneAttempts;

      // Форматын шалгалт (8 оронтой)
      if (!/^\d{8}$/.test(inputPhone)) {
        if (attemptsLeft > 0) {
          reply = RESPONSES.myLoan.invalidPhoneFormat(attemptsLeft);
        } else {
          reply = RESPONSES.myLoan.tooManyAttempts;
          saveState(sessionId, { flow: 'myLoan', step: 'identify' });
        }
      }
      // Бүртгэлтэй утастай таарч байгаа эсэх
      else if (inputPhone === String(state.customer.phone || '').replace(/\D/g, '')) {
        // ✅ Таарлаа — үргэлжлүүлэх
        if (state.loans.length === 1) {
          const loanDetail = await fetchLoanDetail(state.loans[0].loan_number, ctx.tenant);
          state.loan = loanDetail || state.loans[0];
          state.step = 'action';
          reply = await afterVerification(sessionId, state, platform);
        } else {
          state.step = 'select';
          reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
        }
      }
      // Таарахгүй
      else {
        if (attemptsLeft > 0) {
          reply = RESPONSES.myLoan.wrongPhone(attemptsLeft);
        } else {
          reply = RESPONSES.myLoan.tooManyAttempts;
          saveState(sessionId, { flow: 'myLoan', step: 'identify' });
        }
      }
    }

    // ── 2. РЕГИСТРЭЭР БАТАЛГААЖУУЛАХ (утсаар олдсон үед) ──
    else if (state.step === 'verifyRegister') {
      // ⚠️ ЧУХАЛ: Энд хөрвүүлсэн (normalizedMessage) БИШ, түүхий (userMessage)
      // утгыг ашиглана. Учир нь бид тусгайлан КИРИЛЛ бичихийг шаардсан.
      // Хэрэв латинаар "UB95011234" гэж бичвэл автомат хөрвүүлэлт болоод
      // таарч өгвөл аюулгүй байдлын алдаа болно. Тиймээс түүхий утгыг шалгана.
      // Түүхий userMessage ашиглана (латин хөрвүүлэлтээс сэргийлэх), гэхдээ
      // цэг таслал, асуултын тэмдэг (??? !!! ...) болон зайг цэвэрлэнэ.
      // Жишээ: "УБ95011234???" → "УБ95011234", "уб 9501 1234" → "УБ95011234"
      const inputRegister = userMessage
        .replace(/[?!.,\s]/g, '')
        .toUpperCase();

      // ⚠️ Асуулт/яриа оролдлого ШАТААХГҮЙ (verifyPhone-той ижил зарчим).
      //    Регистр мэт оролдсон оролтыг л (үсэг+тоо холимог, богино)
      //    бүтэлгүй оролдлого гэж тоолно.
      if (!/\d{4}/.test(inputRegister) && userMessage.trim().length > 12) {
        reply = 'Аюулгүй байдлын үүднээс бүртгэлтэй регистрийн дугаараар тань баталгаажуулах хэрэгтэй.\n\n🆔 Регистрийн дугаараа КИРИЛЛ үсгээр бичээрэй (жишээ: УБ95011234). Болих бол "буцах":';
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }

      state.registerAttempts = (state.registerAttempts || 0) + 1;
      const attemptsLeft = REGISTER_VERIFICATION.maxAttempts - state.registerAttempts;

      // Эхлээд форматын шалгалт
      if (!isValidRegisterFormat(inputRegister)) {
        if (attemptsLeft > 0) {
          // Латин үсэг агуулсан эсэхийг шалгаж тусгай зөвлөгөө өгөх
          if (/[a-zA-Z]/.test(userMessage)) {
            reply = RESPONSES.myLoan.latinRegister(attemptsLeft);
          } else {
            reply = RESPONSES.myLoan.invalidRegisterFormat(attemptsLeft);
          }
        } else {
          reply = RESPONSES.myLoan.tooManyAttempts;
          saveState(sessionId, { flow: 'myLoan', step: 'identify' });
        }
      }
      // Формат зөв — таарч байгаа эсэхийг шалгах
      else if (inputRegister === state.customer.register_number.toUpperCase()) {
        // ✅ Таарлаа — үргэлжлүүлэх
        if (state.loans.length === 1) {
          const loanDetail = await fetchLoanDetail(state.loans[0].loan_number, ctx.tenant);
          state.loan = loanDetail || state.loans[0];
          state.step = 'action';
          reply = await afterVerification(sessionId, state, platform);
        } else {
          state.step = 'select';
          reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
        }
      }
      // Формат зөв боловч таарахгүй
      else {
        if (attemptsLeft > 0) {
          reply = RESPONSES.myLoan.wrongRegister(attemptsLeft);
        } else {
          // Бүх оролдлогыг ашигласан — эхнээс эхлүүлэх
          reply = RESPONSES.myLoan.tooManyAttempts;
          saveState(sessionId, { flow: 'myLoan', step: 'identify' });
        }
      }
    }

    // ── 3. ХЭДЭН ЗЭЭЛТЭЙ БОЛ СОНГОЛТ ──
    else if (state.step === 'select') {
      const choice = parseInt(userMessage.trim());
      if (!choice || choice < 1 || choice > state.loans.length) {
        reply = `❌ 1-${state.loans.length} хооронд тоо бичнэ үү.\n\n💡 Эсвэл "цэс" гэж бичээд буцаж болно:`;
      } else {
        const loanDetail = await fetchLoanDetail(state.loans[choice - 1].loan_number, ctx.tenant);
        state.loan = loanDetail || state.loans[choice - 1];
        state.step = 'action';
        reply = await afterVerification(sessionId, state, platform);
      }
    }

    // ── 4. ҮЙЛДЭЛ СОНГОХ (хаах/сунгах/буцах) ──
    else if (state.step === 'action') {
      // ⚠️ ЗӨВХӨН тодорхой ХААХ хүсэлтэд л хаалтын урсгал эхэлнэ.
      //    Өмнө нь /хаах|төлөх/ гэсэн шүүлтүүр "яаж ТӨЛӨХ вэ?",
      //    "хаана ТӨЛӨХ вэ?" гэсэн МЭДЭЭЛЛИЙН асуултыг зээл хаах
      //    хүсэлт гэж андуурч, бодит бүртгэл үүсгэдэг байсан —
      //    санхүүгийн ноцтой алдаа. Одоо "төлөх" гэсэн асуултад
      //    төлбөрийн мэдээллийг л өгнө (доор тусдаа салбар).
      if (text.match(/хаах|хаая|хаачих|хааж өг|бүрэн төл|close/) &&
          !text.match(/яаж|хаана|хэзээ|хэрхэн|яах|вэ\s*\?*\s*$/)) {
        reply = RESPONSES.myLoan.closeInfo(state.loan, state.customer);
        const closingEarly = state.loan.paid_months < state.loan.total_months - 1;

        // 1. Chatbot-ийн локал database-д хадгалах (admin dashboard, Excel-д)
        try {
          await db.saveClosedLoan({
            loan_number: state.loan.loan_number,
            customer_name: state.customer.name,
            register_number: state.customer.register_number,
            phone: state.customer.phone,
            original_amount: state.loan.amount,
            total_paid: state.loan.totalPaid,
            was_overdue: state.loan.overdue_days > 0,
            overdue_days_at_close: state.loan.overdue_days
          });
        } catch (err) {
          console.error('⚠️ Локал хаалт хадгалах алдаа:', err.message);
        }

        // 2. LoanCorp API руу мөн илгээх
        try {
          if (process.env.USE_REAL_API === 'true') {
            const loancorp = require('../services/loancorpClient');
            await loancorp.submitClosure({
              loan_number: state.loan.loan_number,
              closure_amount: state.loan.totalToClose,
              closed_early: closingEarly
            });
            console.log('✅ Хаалт LoanCorp-д бүртгэв');
          }
        } catch (err) {
          console.error('⚠️ LoanCorp хаалт алдаа:', err.message);
        }
        userStates.delete(sessionId);
      }
      // 💸 "Төлсөн ч бүртгэгдээгүй / утга буруу" — баталгаажсан хүнд
      //    ШУУД бүртгэлтэй нь тулгаж шалгана (робот цэс биш!)
      else if (text.match(/төлөгдөөгүй|төлөгдсөнгүй|орсонгүй|ороогүй|бүртгэгдээгүй|бүртгэгдсэнгүй|тусаагүй|тусахгүй|утга буруу|буруу утга|утга.{0,4}андуур|гүйлгээ буруу|мөнгө алга/)) {
        const fresh = await fetchLoanDetail(state.loan.loan_number, ctx.tenant);
        if (fresh) state.loan = fresh;
        const aPay = nlu.analyze(normalizedMessage);
        state.paymentProof = state.paymentProof || {};
        if (aPay.entities.amount) state.paymentProof.amount = aPay.entities.amount;
        reply = await paymentCheckReply(sessionId, state, platform);
      }
      // 💳 "Төлнө шүү дээ" (амлалт) — баталгаажсан хүнд БОДИТ хэтрэлтээр
      //    нь зэрэглэлтэй хариулна: ноцтой бол хуулийн шатны мэдэгдэл
      else if ((() => { const pt = nlu.payTense(text); return pt && pt.tense === 'future'; })()) {
        const fresh = await fetchLoanDetail(state.loan.loan_number, ctx.tenant);
        if (fresh) state.loan = fresh;
        const od = Number(state.loan.overdue_days) || 0;
        const st2 = dialogue.collectionsStance(od);
        const bal2 = Number(state.loan.remaining_balance) || 0;
        if (st2.tier === 'severe') {
          reply = dialogue.legalWarningText(od, st2) +
            `💰 Таны нийт үлдэгдэл: ${bal2.toLocaleString()}₮` +
            (state.loan.totalToClose ? ` (бүрэн хаавал: ${Number(state.loan.totalToClose).toLocaleString()}₮)` : '') +
            `

📅 Ойрын ${st2.deadlineDays} хоногийн ДОТОРХ яг аль өдөр төлөхөө бичнэ үү — албан ёсоор бүртгэе.`;
        } else {
          reply = `Төлнө гэдгийг тань тэмдэглэлээ.

💰 Одоогийн үлдэгдэл: ${bal2.toLocaleString()}₮` +
            (od > 0 ? `
⚠️ Хэтэрсэн: ${od} хоног — алданги өдөр бүр нэмэгдэж байгааг анхаараарай.` : '') +
            `

📅 Хэзээ төлөхөө бичээд өгвөл амлалтыг тань бүртгэе (жишээ: "маргааш").`;
        }
      }
      // 💰 "Үлдэгдэл хэд вэ" — өөрийнх нь зээлээс ШУУД хариулна.
      //    ⚠️ Өмнө нь баталгаажсан хүн үлдэгдлээ асуухад "юу хийхийг
      //    тань ойлгосонгүй" гэсэн робот цэс гардаг байв.
      else if (text.match(/үлдэгдэл|хэд үлдсэн|хэд байгаа|хэд төлөх|хэдийг төлөх|хэд болсон|өр хэд|balance/)) {
        const fresh = await fetchLoanDetail(state.loan.loan_number, ctx.tenant);
        if (fresh) state.loan = fresh;
        const l = state.loan;
        reply = `💳 ${l.loan_number}:\n` +
          `💰 Үлдэгдэл: ${(Number(l.remaining_balance) || 0).toLocaleString()}₮\n` +
          (l.monthly_payment ? `📆 Сарын төлбөр: ${Number(l.monthly_payment).toLocaleString()}₮\n` : '') +
          (l.next_payment_date ? `📅 Дараагийн төлбөр: ${formatDate(l.next_payment_date)}\n` : '') +
          (Number(l.overdue_days) > 0 ? `⚠️ Хугацаа хэтэрсэн: ${l.overdue_days} хоног\n` : '') +
          (l.totalToClose ? `🔒 Бүрэн хаавал: ${Number(l.totalToClose).toLocaleString()}₮\n` : '') +
          `\n💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Гэрээ" · "Буцах"`;
      }
      // 💳 "Яаж/хаана төлөх вэ" — баталгаажсан хэрэглэгчид ӨӨРИЙНХ нь
      //    зээлийн жинхэнэ дансыг хэлнэ (таамагласан данс ОГТ хэлэхгүй)
      else if (text.match(/төлөх|төлье|төлмөөр|шилжүүлэх|данс/)) {
        const l = state.loan;
        const monthly = Number(l.monthly_payment) || 0;
        reply = `💳 Төлбөрөө ингэж төлнө:\n\n` +
          (l.payment_bank || l.payment_account
            ? `🏦 ${l.payment_bank || 'Банк'}${l.payment_account ? ': ' + l.payment_account : ''}\n`
            : `🏦 Дансны мэдээллийг гэрээн дээрээс харна уу ("Гэрээ" гэж бичвэл илгээнэ).\n`) +
          (monthly ? `💰 Сарын төлбөр: ${monthly.toLocaleString()}₮\n` : '') +
          (l.next_payment_date ? `📅 Дараагийн төлбөр: ${formatDate(l.next_payment_date)}\n` : '') +
          `\n⚠️ Гүйлгээний утгад зээлийн дугаараа (${l.loan_number}) заавал бичээрэй.\n\n` +
          `💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Гэрээ" · "Буцах"`;
      }
      else if (text.match(/сунгах|extension/)) {
        saveState(sessionId, { flow: 'extension', step: 'months', loan: state.loan, customer: state.customer });
        const eligibleInfo = RESPONSES.extension.eligible(state.loan);
        reply = RESPONSES.extension.askMonths(state.loan, eligibleInfo);
      }
      // 📄 ГЭРЭЭНИЙ БАРИМТ АВАХ — зөвхөн баталгаажуулалт давсан
      // хэрэглэгч энэ алхамд хүрдэг тул нэмэлт шалгалт шаардлагагүй
      else if (text.match(/гэрээ|хувиар|хуваарь|баримт|хуулга|тайлан|лавлагаа|contract/)) {
        reply = await deliverDocuments(sessionId, state, platform);
      }
      // 🙏 "Төлчихсөн" гэж мэдэгдвэл — шинэ үлдэгдлийг нь татаж, хүн шиг хариулна
      else if (text.match(/төлчихсөн|төлчихлөө|төллөө|төлсөн|төлөлт|шилжүүлсэн|шилжүүлчихсэн|мөнгө орсон|төлбөр орсон|шалгаад өг/)) {
        const fresh = await fetchLoanDetail(state.loan.loan_number, ctx.tenant);
        if (fresh) state.loan = fresh;
        const bal = Number(state.loan.remaining_balance) || 0;
        reply = `🙏 Баярлалаа! Хамгийн сүүлийн байдлаар шалгалаа:\n\n💳 Зээл: ${state.loan.loan_number}\n💰 Одоогийн үлдэгдэл: ${bal.toLocaleString()}₮${state.loan.next_payment_date ? '\n📅 Дараагийн төлбөр: ' + formatDate(state.loan.next_payment_date) : ''}\n\nℹ️ Төлөлт ихэвчлэн хэдэн минутын дотор бүртгэгддэг. Хэрэв шилжүүлсэн дүн тань үлдэгдэлд хараахан тусаагүй бол 1-2 цагийн дараа "шалгаад өг" гэж бичээрэй — дахин шалгаад хэлье 😊\n\n💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Гэрээ" · "Буцах"`;
      }
      else if (text.match(/буцах|өөр|back/)) {
        if (state.loans && state.loans.length > 1) {
          state.step = 'select';
          reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
        } else {
          reply = '🤔 Танд зөвхөн нэг зээл байна.\n  • "Хаах"\n  • "Сунгах"\n  • "Гэрээ"';
        }
      }
      // 💸 Дан мөнгөн дүн бичвэл ("142500") — төлбөрөө шалгуулах гэж
      //    байна гэж ойлгоод бүртгэлтэй тулгана
      else if (/^\d[\d\s,\.]{3,}$/.test(userMessage.trim()) &&
               parseInt(userMessage.replace(/\D/g, ''), 10) >= 1000) {
        state.paymentProof = state.paymentProof || {};
        state.paymentProof.amount = parseInt(userMessage.replace(/\D/g, ''), 10);
        reply = await paymentCheckReply(sessionId, state, platform);
      }
      else {
        // ⚠️ ЭНД ӨМНӨ НЬ "юу хийхийг тань ойлгосонгүй + командын цэс"
        //    гардаг байв — баталгаажсан хүн "үлдэгдэл", "нөат" гэж
        //    асуухад ч робот цэс үзүүлдэг байсан. Одоо: эхлээд ТАРХИ
        //    мэдээллийн сэдэв мөн эсэхийг шалгаж хариулна; чадахгүй
        //    бол юуг нь ойлгоогүйгээ хэлж, тодруулж асууна.
        const inline = dialogue.answerInline(nlu.analyze(normalizedMessage));
        if (inline) {
          reply = inline.text +
            '\n\n💡 Зээл дээрээ үйлдэл хийх бол: "Хаах" · "Сунгах" · "Гэрээ" · "Буцах"';
        } else {
          reply = 'Уучлаарай, та яг юуг асуух гэснийг тань бүрэн ойлгосонгүй. ' +
            'Арай өөрөөр хэлээд өгөөч?\n\n' +
            'Жишээ нь: "үлдэгдэл хэд вэ", "төлбөр орсон уу", "хуулга авъя", ' +
            '"сунгамаар байна" гэх маягаар бичвэл заавал ойлгоод туслая.';
        }
      }
    }
  }

  // ═══ ЗЭЭЛ СУНГАХ ПРОЦЕСС ═══════════════════════
  else if (state?.flow === 'extension') {
    if (state.step === 'months') {
      // 📄 Баталгаажсан хэрэглэгч сунгалтын дундаас гэрээгээ асуувал
      // дахин баталгаажуулалт нэхэлгүй шууд өгөөд, сунгалтыг үргэлжлүүлнэ
      if (text.match(/гэрээ|хувиар|хуваарь|баримт/)) {
        reply = await deliverDocuments(sessionId, state, platform);
        reply += '\n\n🔄 Сунгалтаа үргэлжлүүлэх бол хэдэн сар сунгахаа бичээрэй (1-' + EXTENSION_RULES.maxExtensionMonths + '):';
      }
      else {
      const months = parseInt(userMessage);
      if (!months || months < 1 || months > EXTENSION_RULES.maxExtensionMonths) {
        reply = `🤔 Сунгах хугацаагаа 1-${EXTENSION_RULES.maxExtensionMonths} сарын хооронд тоогоор бичээрэй (жишээ: 3).\n\n💡 Болих бол "буцах" гэж бичээрэй:`;
      } else {
        const monthlyInterest = Math.round(state.loan.amount * EXTENSION_RULES.monthlyInterestRate);
        const totalInterest = monthlyInterest * months;
        const upfrontPayment = totalInterest + EXTENSION_RULES.serviceFee;

        // ✅ ЗАСВАР: state.formatDate(loan.due_date) → formatDate(state.loan.due_date)
        state.data = {
          loan_number: state.loan.loan_number,
          customer_name: state.loan.customer_name || state.customer?.name || '',
          register_number: state.loan.register_number || state.customer?.register_number || '',
          extension_months: months,
          monthly_payment: state.loan.monthly_payment,
          monthly_interest: monthlyInterest,
          total_interest: totalInterest,
          service_fee: EXTENSION_RULES.serviceFee,
          upfront_payment: upfrontPayment,
          original_due_date: formatDate(state.loan.due_date),
          fee: upfrontPayment
        };
        state.step = 'confirm';
        reply = RESPONSES.extension.confirm(state.data);
      }
      }
    } else if (state.step === 'confirm') {
      // ⚠️ Зөвшөөрлийг зөвхөн ДАНГААР бичсэн үед л хүлээн авна.
      //    Өмнө нь /за/ гэсэн шүүлтүүр "ЗА, гэхдээ хүү нь хэд вэ?",
      //    "ЗАрим зүйл асууя" гэх мэтийг зөвшөөрөл гэж андуурч,
      //    сунгалтын хүсэлтийг асуултын хариу авалгүйгээр бүртгэдэг
      //    байсан. Асуулт агуулсан мессежийг зөвшөөрөл гэж үзэхгүй.
      if (text.match(/^\s*(тийм|тиймээ|тиймэ+|за|заза|зөвшөөрч байна|зөвшөөрье|ok|okey|yes)\s*[.!👍]*\s*$/)) {
        const extensionData = {
          ...state.data,
          was_overdue: state.loan.overdue_days > 0,
          overdue_days_at_extension: state.loan.overdue_days
        };
        await db.saveExtensionRequest({ sessionId, ...extensionData });

        // LoanCorp API руу илгээх
        try {
          if (process.env.USE_REAL_API === 'true') {
            const loancorp = require('../services/loancorpClient');
            await loancorp.submitExtension({
              loan_number: extensionData.loan_number,
              extension_months: extensionData.extension_months,
              fee: extensionData.fee
            });
            console.log('✅ Сунгалт LoanCorp-д бүртгэв');
          }
        } catch (err) {
          console.error('Сунгалт алдаа:', err.message);
        }

        reply = RESPONSES.extension.done(state.data);
        console.log('✅ Шинэ сунгалтын хүсэлт:', extensionData);
        userStates.delete(sessionId);
      } else if (text.match(/үгүй|no|болих|цуцал/)) {
        reply = RESPONSES.extension.cancelled;
        userStates.delete(sessionId);
      } else {
        reply = '"Тийм" эсвэл "Үгүй" гэж бичнэ үү:';
      }
    }
  }

  // ═══ ЕРӨНХИЙ АСУУЛТУУД — 🧠 ТАРХИ ХАРИУЦНА ═══
  // Урсгалгүй үед dialogue.js бүх зүйлийг шийднэ:
  //   • сэдэв таних (оноогоор, үсгийн алдаа тэвчиж)
  //   • тооцоо бодох, зөвлөгөө өгөх
  //   • өмнөх ярианаа санах (дагалдах асуулт)
  //   • сэтгэл хөдлөлд тохирсон хариу өгөх
  //   • ойлгохгүй бол таамаглаж асуух, эцэст нь хүн рүү холбох
  else {
    const brain = dialogue.think(sessionId, userMessage, { analysis: nlu.analyze(userMessage) });

    // Тархи урсгал эхлүүлэхийг зөвлөвөл доорх хуучин логикт шилжинэ
    // (баталгаажуулалт, аюулгүй байдал бүхэлдээ энд хэвээр байна)
    const topic = brain.kind === 'flow'
      ? TOPICS.getTopic(brain.topicId)
      : null;

    // Тархи бэлэн хариулт өгсөн бол шууд хэрэглэнэ
    if (brain.kind !== 'flow' && brain.text) {
      setMeta(sessionId, { suggestions: brain.suggestions, kind: brain.kind });
      reply = brain.text;

      // Ойлгогдоогүй/тодруулга шаардсан мессежийг бүртгэнэ —
      // давтагдвал topics.js-д шинэ сэдэв нэмэх дохио болно
      if (brain.kind === 'clarify' || brain.kind === 'escalate') {
        db.saveUnhandled(sessionId, userMessage, text, platform)
          .catch(err => console.error('⚠️ Unhandled бүртгэл алдаа:', err.message));
      }

      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }

    // Урсгал эхлүүлэх сэдвүүд
    if (topic && topic.flow === 'myLoan') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      // 🗣️ Тархи нөхцөл байдалд тохирсон удиртгал өгсөн бол түүнийг
      //    ашиглана (жишээ: хугацаа хэтэрсэн кейст өөр эхлэл хэрэгтэй).
      //    Ингэснээр "юу болсныг ойлгосон" гэдгээ харуулж, дараа нь
      //    баталгаажуулалт руу шилжинэ.
      reply = brain.ack || RESPONSES.myLoan.start;
      // Хугацаа хэтэрсэн кейс бол баталгаажуулалтын дараа
      // тохирох үйлдлийг санал болгохын тулд тэмдэглэж авна
      if (brain.meta && brain.meta.case === 'overdue') {
        const st = userStates.get(sessionId);
        if (st) st.overdueCase = { days: brain.meta.days, canExtend: brain.meta.canExtend };
      }
    }
    else if (topic && topic.flow === 'extend') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🔄 За, ойлголоо. Зээлээ сунгах нөхцөл, төлөх дүнг тань тооцоод хэлье.\n\n📱 Эхлээд утасны дугаар эсвэл регистрийн дугаараа бичээрэй:';
    }
    else if (topic && topic.flow === 'close') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🔒 За, ойлголоо. Зээлээ хаахад яг хэдэн төгрөг хэрэгтэйг тооцоод хэлье.\n\n(Хүү өдөр бүр өөрчлөгддөг тул яг өнөөдрийн дүнг гаргана.)\n\n📱 Эхлээд утасны дугаар эсвэл регистрийн дугаараа бичээрэй:';
    }
    // 📄 Гэрээ, баримтаа алга болгосон/дахин авах хүсэлт
    else if (topic && topic.flow === 'contract') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify', pendingAction: 'documents' });
      reply = '📄 За, ойлголоо. Гэрээ, эргэн төлөлтийн хуваарийг тань цахимаар дахин илгээе.\n\n📱 Эхлээд утасны дугаар эсвэл регистрийн дугаараа бичээрэй:';
    }
    // 💸 "Төлсөн ч бүртгэгдээгүй / гүйлгээний утга буруу" — ГОМДОЛ.
    // ⚠️ Өмнө нь ийм мессеж бүтээгдэхүүний каталог руу очдог байв.
    //    Одоо: тайвшруулж, баримтын зураг эсвэл дүнг нь авч,
    //    баталгаажуулсны дараа бүртгэлтэй ШУУД тулгаж хариу хэлнэ.
    else if (topic && topic.flow === 'paymentIssue') {
      const a0 = nlu.analyze(normalizedMessage);
      const proof = {};
      if (a0.entities.amount) proof.amount = a0.entities.amount;
      dialogue.memoryOf(sessionId).case = { type: 'paymentIssue', at: Date.now() };
      saveState(sessionId, {
        flow: 'myLoan', step: 'identify',
        pendingAction: 'paymentCheck', paymentProof: proof
      });
      // Тархи ууртай хүнд зориулсан ЭЕЛДЭГ эхлэлийг өгсөн байж болно
      if (brain.ack) {
        reply = brain.ack;
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
      reply = 'За, ойлголоо — төлбөр шилжүүлсэн ч бүртгэлд тусаагүй юм шиг байна. ' +
        'Санаа зовох хэрэггүй: гүйлгээний утга буруу бичигдсэн ч мөнгө алга болдоггүй, ' +
        'ийм тохиолдлыг тулгаж засдаг.\n\n' +
        '📷 Гүйлгээний баримтныхаа зургийг (screenshot) энд шууд явуулаарай — ' +
        'дүнг нь уншиж, зээлийн бүртгэлтэй чинь тулгаж шалгана.\n\n' +
        '📱 Мөн таны зээлийг олохын тулд бүртгэлтэй утасны дугаар эсвэл ' +
        'регистрийн дугаараа бичээрэй:';
    }
    // 🙏 Төлбөрөө хийснээ мэдэгдсэн — бүртгэгдсэн эсэхийг шалгуулна
    else if (topic && topic.flow === 'paymentCheck') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🙏 Баярлалаа. Төлбөр тань бүртгэгдсэн эсэхийг шалгая.\n\n📱 Утасны дугаар эсвэл регистрийн дугаараа бичээрэй — үлдэгдэл, дараагийн төлбөр тань шинэчлэгдсэн эсэх шууд харагдана:';
    }
    else if (topic && topic.flow === 'apply') {
      const appData = {};
      absorbApplicationFields(appData, userMessage);
      const firstStep = nextApplicationStep(appData);
      saveState(sessionId, { flow: 'application', step: firstStep, data: appData });
      reply = askApplicationStep(firstStep, appData);
    }
    // ℹ️ Мэдээллийн сэдвүүдийг (topic.reply) тархи аль хэдийн
    //    хариулсан байдаг тул энд зөвхөн урсгал эхлүүлэгчид үлдэнэ.

    // 📱 Урсгалгүй байхад шууд утас/регистр бичвэл — зээлээ шалгах гэж
    // байна гэж ойлгоод myLoan урсгалд оруулна (бодит хэрэглэгчид ингэж
    // их бичдэг). Ердийн баталгаажуулалтын шат хэвээрээ үйлчилнэ.
    else if (/^\d{8}$/.test(userMessage.replace(/[?!.,\s-]/g, '')) ||
             /^[А-ЯӨҮЁа-яөүё]{2}\d{8}$/.test(userMessage.replace(/[?!.,\s-]/g, '')) ||
             /^[A-Za-z]{2}\d{8}$/.test(userMessage.replace(/[?!.,\s-]/g, ''))) {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      return await processMessage(sessionId, userMessage, platform, true, ctx);
    }
    // "Зээл" дурдсан ч ямар ч сэдэвт таараагүй → эхлээд AI-гаас асууна
    // (жишээ: "зээлээ шилжүүлж болох уу?" гэх мэт нарийн асуултад
    // бүтээгдэхүүний жагсаалт биш жинхэнэ хариулт өгнө). AI боломжгүй
    // бол манайд байгаа зээлүүдийг тодорхой санал болгоно.
    else if (text.match(/зээл|зээ|санхүүжилт|мөнгө хэрэгтэй|мөнгө авмаар|зээлмээр|зээлэх/) &&
             // 🤬 Уурласан/бүдүүлэг хүнд каталог ҮЗҮҮЛЭХГҮЙ (давхар хаалт —
             // тархины 2.05 хаалтыг ямар нэг зам тойрсон ч энд баригдана)
             !(nlu.analyze(normalizedMessage).vulgar ||
               nlu.analyze(normalizedMessage).emotion.label === 'angry')) {
      const aiFallback = require('../services/aiFallback');
      let aiReply = null;
      if (aiFallback.ENABLED) {
        try {
          const history = await db.getHistory(sessionId, 6);
          aiReply = await aiFallback.tryAnswer(userMessage, history);
        } catch (e) {
          console.error('⚠️ AI fallback:', e.message);
        }
      }
      if (aiReply) {
        reply = aiReply;
      } else {
        const loanName = TOPICS.findOfferTypeName(text, userMessage);
        reply = RESPONSES.offerAvailableLoans(loanName);
      }
    }
    else {
      // ═══ 🧠 AI FALLBACK — дүрэмд таараагүй асуултыг Claude ойлгоно ═══
      // Түлхүүр үгт сэдвүүд хурдан+үнэгүй тул эхний шүүлт хэвээрээ;
      // энд хүрсэн цоо шинэ асуултыг Claude мэдлэгийн сангийн хүрээнд
      // хариулна. AI амжилтгүй бол (түлхүүр байхгүй, timeout, алдаа)
      // хуучин "ойлгосонгүй" цэс рүү аюулгүй буцна.
      const aiFallback = require('../services/aiFallback');
      let aiReply = null;
      if (aiFallback.ENABLED) {
        try {
          const history = await db.getHistory(sessionId, 6);
          aiReply = await aiFallback.tryAnswer(userMessage, history);
        } catch (e) {
          console.error('⚠️ AI fallback:', e.message);
        }
      }

      reply = aiReply || RESPONSES.unknown;

      // ═══ ОЙЛГОГДООГҮЙ МЕССЕЖ БҮРТГЭХ ═══
      // AI хариулсан ч бүртгэнэ — олон давтагдвал topics.js-д нэмэх
      // сэдвийн санал хэвээр (AI-аас хурдан, үнэгүй болгох боломж).
      // Fire-and-forget: бүртгэл амжилтгүй болсон ч хэрэглэгчийн
      // хариултыг саатуулахгүй (await хийхгүй, алдааг зөвхөн log-лоно).
      db.saveUnhandled(sessionId, userMessage, text, platform)
        .catch(err => console.error('⚠️ Unhandled бүртгэл алдаа:', err.message));
    }
  }

  // ═══ SESSION ИДЭВХ ШИНЭЧЛЭХ (timeout bug засвар) ═══
  // Урсгалын алхмууд state объектыг шууд мутаци хийдэг тул saveState
  // дуудагддаггүй байсан → lastActivity шинэчлэгдэхгүй → хэрэглэгч
  // идэвхтэй бичиж байсан ч урсгал ЭХЭЛСНЭЭС хойш 5 минутын дараа
  // session устдаг байв. Одоо мессеж бүрийн дараа идэвхийг сэргээнэ.
  const activeState = userStates.get(sessionId);
  if (activeState) {
    activeState.lastActivity = Date.now();
  }

  await db.saveMessage(sessionId, 'assistant', reply, platform);
  return reply;
}

module.exports = {
  processMessage,
  // facebook.js товчоо энэ мэтээс авна (текстээс таамаглахаа больсон)
  getReplyMeta
};
