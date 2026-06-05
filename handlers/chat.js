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

// Үгийн толь бичгийг тусдаа файлаас оруулах
const ENGLISH_TO_MONGOLIAN = require('../knowledge/dictionary');
const LATIN_TO_CYRILLIC = [
  // 3+ үсэгтэй (заавал эхэндээ)
  ['shch', 'щ'], ['SHCH', 'Щ'], ['Shch', 'Щ'],

  // Ө/Ү онцгой хослолууд (албан ёсны латин)
  ['oe', 'ө'], ['OE', 'Ө'], ['Oe', 'Ө'],
  ['ue', 'ү'], ['UE', 'Ү'], ['Ue', 'Ү'],
  ['eo', 'ө'], ['EO', 'Ө'], ['Eo', 'Ө'],

  // 2 үсэгтэй комбинацууд
  ['yo', 'ё'], ['YO', 'Ё'], ['Yo', 'Ё'],
  ['yu', 'ю'], ['YU', 'Ю'], ['Yu', 'Ю'],
  ['ya', 'я'], ['YA', 'Я'], ['Ya', 'Я'],
  ['ye', 'е'], ['YE', 'Е'], ['Ye', 'Е'],
  ['ts', 'ц'], ['TS', 'Ц'], ['Ts', 'Ц'],
  ['ch', 'ч'], ['CH', 'Ч'], ['Ch', 'Ч'],
  ['sh', 'ш'], ['SH', 'Ш'], ['Sh', 'Ш'],
  ['kh', 'х'], ['KH', 'Х'], ['Kh', 'Х'],
  ['zh', 'ж'], ['ZH', 'Ж'], ['Zh', 'Ж'],

  // Урт эгшгүүд
  ['oo', 'оо'], ['OO', 'ОО'], ['Oo', 'Оо'],
  ['uu', 'уу'], ['UU', 'УУ'], ['Uu', 'Уу'],
  ['ee', 'ээ'], ['EE', 'ЭЭ'], ['Ee', 'Ээ'],
  ['aa', 'аа'], ['AA', 'АА'], ['Aa', 'Аа'],
  ['ii', 'ий'], ['II', 'ИЙ'], ['Ii', 'Ий'],

  // 1 үсэгтэй
  ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'],
  ['e', 'э'], ['z', 'з'], ['i', 'и'], ['k', 'к'], ['l', 'л'],
  ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['r', 'р'],
  ['s', 'с'], ['t', 'т'], ['u', 'у'], ['f', 'ф'], ['h', 'х'],
  ['c', 'ц'], ['j', 'ж'], ['y', 'й'], ['w', 'в'], ['q', 'к'],
  ['x', 'х'],

  ['A', 'А'], ['B', 'Б'], ['V', 'В'], ['G', 'Г'], ['D', 'Д'],
  ['E', 'Э'], ['Z', 'З'], ['I', 'И'], ['K', 'К'], ['L', 'Л'],
  ['M', 'М'], ['N', 'Н'], ['O', 'О'], ['P', 'П'], ['R', 'Р'],
  ['S', 'С'], ['T', 'Т'], ['U', 'У'], ['F', 'Ф'], ['H', 'Х'],
  ['C', 'Ц'], ['J', 'Ж'], ['Y', 'Й'], ['W', 'В'], ['Q', 'К'],
  ['X', 'Х']
];

function shouldTransliterate(text) {
  if (!text) return false;
  if (/[а-яёөүА-ЯЁӨҮА]/.test(text)) return false;
  if (/^[\d\s,.\-+]+$/.test(text)) return false;
  if (/[a-zA-Z]/.test(text)) return true;
  return false;
}

function transliterate(text) {
  if (!shouldTransliterate(text)) return text;
  let result = text;
  for (const [latin, cyrillic] of LATIN_TO_CYRILLIC) {
    result = result.split(latin).join(cyrillic);
  }
  return result;
}

function translateEnglish(text) {
  if (!text) return text;
  let result = text;
  const sortedKeys = Object.keys(ENGLISH_TO_MONGOLIAN).sort((a, b) => b.length - a.length);
  for (const eng of sortedKeys) {
    const mn = ENGLISH_TO_MONGOLIAN[eng];
    const escaped = eng.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    result = result.replace(regex, mn);
  }
  return result;
}

// ── Давтагдсан тэмдэг, илүүдэл зайг цэвэрлэх ──────
// Жишээ: "зээл??????!!!" → "зээл?!", "миний   зээл..." → "миний зээл."
// Энэ нь хэрэглэгч уураар/сэтгэл хөдлөлөөр олон тэмдэг тавихад
// бүх шалгуур найдвартай ажиллахад тусална.
function cleanRepeats(text) {
  if (!text) return text;
  return text
    // Давтагдсан цэг таслал (?!.,) — 2-оос дээшийг 1 болгох
    .replace(/([?!.,])\1{1,}/g, '$1')
    // Олон төрлийн тэмдэг хольсон (?!?!?!) — эхнийхээр нь үлдээх
    .replace(/[?!]{2,}/g, m => m[0])
    // Олон зай — нэг болгох
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function normalizeInput(text) {
  if (!text) return text;
  let normalized = cleanRepeats(text);       // эхлээд давталт цэвэрлэх
  normalized = translateEnglish(normalized);
  if (shouldTransliterate(normalized)) {
    normalized = transliterate(normalized);
  }
  return normalized;
}

const db = require('../database/db');

// LoanCorp API-аас зээлийн дэлгэрэнгүй татах
async function fetchLoanDetail(loanNumber) {
  if (process.env.USE_REAL_API !== 'true') return null;
  try {
    const loancorp = require('../services/loancorpClient');
    const loan = await loancorp.getLoanDetails(loanNumber);
    return loan;
  } catch (err) {
    console.error('LoanCorp алдаа:', err.message);
    return null;
  }
}

const { LOAN_KNOWLEDGE } = require('../knowledge/loan_info');

// ── Зээл сунгах дүрэм ───────────────────────────
const EXTENSION_RULES = {
  maxOverdueDays: 30,
  minDaysBeforeDue: 5,
  monthlyInterestRate: 0.02,
  maxExtensionMonths: 6,
  serviceFee: 5000
};

// ── Регистр баталгаажуулалтын дүрэм ────────────
const REGISTER_VERIFICATION = {
  maxAttempts: 2  // 2 удаа дахин оролдох эрх
};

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
    start: `🔍 Зээлийн мэдээлэл харахын тулд

📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:`,

    // 🆕 Утсаар олдсон үед регистр асуух
    askRegisterByPhone: (customerName) =>
      `✅ Уг утсаар бүртгэлтэй харилцагч олдлоо.

🔐 Аюулгүй байдлын үүднээс **регистрийн дугаараа** баталгаажуулна уу:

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

    notFound: `❌ Уучлаарай, та манай харилцагч биш байна.

💡 Бид зөвхөн бүртгэлтэй харилцагчдын мэдээллийг өгөх боломжтой.

📝 Зээлийн хүсэлт өгөхийг хүсвэл "хүсэлт" гэж бичнэ үү.`,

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

      // Хугацаа хэтрэлт
      if (loan.overdue_days > 0) {
        alert += `\n🚨 ${loan.overdue_days} хоног хэтэрсэн! Яаралтай төлбөр хийнэ үү.\n`;
        if (customer.classification !== 'D' && customer.classification !== 'E') {
          advice += `\n💡 Зөвлөгөө: 30 хоногоос хэтрэхгүй төлвөл ангилал хадгалагдана.`;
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

      return `📋 Зээлийн дэлгэрэнгүй

👤 ${customer.name} ${classIcons[customer.classification] || '⚪'} (${customer.classification})
🔢 ${loan.loan_number}
${alert}
━━━━━━━━━━━━━━━━━━━━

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

💡 Та юу хиймээр байна?
  • "Хаах" — зээлээ бүрэн хаах
  • "Сунгах" — хугацаа сунгах
  • "Буцах" — өөр зээл харах`;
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

⏰ 24 цагт төлвөл өнөөдрийн хүүгээр.\n📞 Тодруулга: 7711-1234`;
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
    return `${intro}\n\n${list}\n\n💡 Эдгээрийн аль нэг нь танд тохирох болов уу? Дэлгэрэнгүй мэдэхийг хүсвэл зээлийн нэрийг бичнэ үү.\n\n📞 Эсвэл ${LOAN_KNOWLEDGE.phone} дугаарт залгаж тодруулна уу.`;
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

💡 Зээлийнхээ одоогийн төлөвийг шалгахыг хүсвэл "Миний зээл" гэж бичээд утас/регистрээ оруулна уу — хамгийн сүүлийн мэдээлэл харагдана.

📞 Яаралтай бол ${LOAN_KNOWLEDGE.phone} дугаарт залгана уу.`,

  unknown: `🤔 Уучлаарай, таны асуултыг ойлгож чадсангүй.\n\n💡 Та доорх сэдвүүдээс асууж болно:\n\n📋 Үндсэн үйлчилгээ:\n  • Зээлийн мэдээлэл\n  • Миний зээл\n  • Хүсэлт өгөх\n  • Холбоо барих\n\n💬 Бусад асуултууд:\n  • Бараа бүтээгдэхүүний зээл\n  • Бичиг баримт\n  • Барьцаа\n  • Кредит түүх\n  • Цалин, орлого\n  • Төлбөр төлөх арга\n  • Хугацаа хэтрэх\n\n📞 Эсвэл шууд ${LOAN_KNOWLEDGE.phone} дугаарт залгана уу.`
};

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
}, 60 * 1000);  // минут тутамд шалгана

// ── Ярианы дунд ШИНЭ сэдэв рүү шилжихийг таних ──
// Хэрэглэгч мэдээллээ авсны дараа огт өөр юм асуувал → урсгалыг цуцалж шинэ
// сэдэв рүү шилжүүлнэ. Зөвхөн ТОДОРХОЙ, эргэлзээгүй сэдвүүдийг л таьна
// (хүний нэр, зориулалт зэрэг чөлөөт текстийг андуурахгүй).
function isStrongNewIntent(text, userMessage) {
  const raw = userMessage.toLowerCase();
  // Цуцлах/буцах/гарах үгс — ямар ч үед ажиллана
  if (/^(цуц|болио|болих|болилоо|хэрэггүй|зогс|гарах|гараад|буцах|буцъя|буцаад|өмнөх|цэс|эхнээс|menu|менү|cancel|stop|back)/.test(text.trim()) ||
      /^(butsah|butsya|tsэс|tsuts|bolih|bolio|cancel|stop|back|menu)/.test(raw.trim())) {
    return 'cancel';
  }
  // Тодорхой цэсийн сэдвүүд (эргэлзээгүй)
  if (/^(сайн байна уу|сайн уу|hi|hello|өглөөний мэнд|менд)/.test(text.trim())) return 'topic';
  if (/хэрэглээний зээл|бизнесийн зээл|цалингийн зээл|зээлийн төрөл|ямар зээл байдаг|ямар зээлүүд|ямар зээл гар/.test(text)) return 'topic';
  if (/бараа.*зээл|бүтээгдэхүүн.*зээл|барааны зээл/.test(text) ||
      /baraa|buteegd|butee/i.test(raw)) return 'topic';
  // Тодорхой зээлийн төрлийн асуултууд (оюутан/малчин/машин гэх мэт)
  if (/оюутан|оютан|сурагч|малчин|малчны|машин|автомашин|орон сууц|байр авах|тэтгэвэр|ипотек/.test(text) ||
      /oyutan|oyuutan|suragch|student|malch|mashin/i.test(raw)) return 'topic';
  if (/холбоо барих|хаяг хаана|таны хаяг|байршил|ажлын цаг/.test(text)) return 'topic';
  if (/хүү хэд|хүү яаж|сарын хүү|жилийн хүү/.test(text)) return 'topic';
  if (/бичиг баримт|шаардлагатай бичиг|ямар материал/.test(text)) return 'topic';
  if (/зээл сунгагдсан уу|хаагдсан уу|баталгаажсан уу|болсон болов уу/.test(text)) return 'topic';
  return null;
}

// ── Үндсэн боловсруулагч ────────────────────────
async function processMessage(sessionId, userMessage, platform = 'web') {
  await db.saveMessage(sessionId, 'user', userMessage, platform);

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

    // ⚠️ Чөлөөт текст хүлээж буй алхамд (нэр, зориулалт) топик солихгүй —
    // учир нь хэрэглэгчийн нэр/зориулалт түлхүүр үг агуулж магадгүй.
    // Гэхдээ цуцлах үг (болих/буцах) бол ямар ч үед ажиллана.
    const isFreeTextStep =
      (state.flow === 'application' && (state.step === 'name' || state.step === 'purpose'));

    if (newIntent === 'cancel') {
      userStates.delete(sessionId);
      reply = '✅ Болилоо. Өөр асуух зүйл байвал бичээрэй 👇\n\n  • Зээлийн мэдээлэл\n  • Миний зээл\n  • Хүсэлт өгөх\n  • Холбоо барих';
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (newIntent === 'topic' && !isFreeTextStep) {
      // Урсгалыг цуцалж, доорх ерөнхий асуултын блок руу шилжүүлнэ
      userStates.delete(sessionId);
      state = null;
    }
  }

  // ═══ ХҮСЭЛ ЗОРИЛГЫН ШИНЖИЛГЭЭ ════════════════
  const intentPatterns = {
    wantToSee: /хармаар|үзмээр|үзье|харъя|шалгая|мэдмээр/,
    wantToExtend: /сунгая|сунгамаар|сунгачих/,
    wantToApply: /авмаар|хүсье|авъя/,
    wantToClose: /хаая|хаамаар|төгсгөя/,
    question: /уу\?|вэ\?|вэ$|уу$|болох уу/
  };

  const intent = {
    wantToSee: intentPatterns.wantToSee.test(text),
    wantToExtend: intentPatterns.wantToExtend.test(text),
    wantToApply: intentPatterns.wantToApply.test(text),
    wantToClose: intentPatterns.wantToClose.test(text),
    isQuestion: intentPatterns.question.test(text)
  };

  if (text.includes('зээл') || /baraa|bara|buteegd|butee|bvtee|baraanii/i.test(userMessage)) {
    // 🆕 Бараа бүтээгдэхүүний зээл — application flow руу орохоос ӨМНӨ таних
    // Монгол кирилл, латин болон phonetic хувилбаруудыг бүгдийг таних
    if (
      !state && (
        text.match(/бараа|бүтээгдэхүүн|бутээгд|бүтээгд|дэлгүүр|худалдан авал/) ||
        userMessage.toLowerCase().match(/baraa|bara |buteegd|butee|bvtee|baraanii|delguur|delgvvr/)
      )
    ) {
      reply = RESPONSES.productLoan();
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (intent.wantToSee && !state) {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = RESPONSES.myLoan.start;
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (intent.wantToExtend && !state) {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🔄 Зээл сунгах\n\nЭхлээд таны мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (intent.wantToApply && !state) {
      // ⚠️ Хэрэв тодорхой зээлийн ТӨРӨЛ дурдсан бол (оюутан/машин г.м)
      // хүсэлт биш, тэр төрлийн мэдээлэл өгөх тул доорх блок руу унагаана.
      const mentionsSpecificType =
        text.match(/оюутан|оютан|сурагч|машин|автомашин|орон сууц|байр авах|малчин|тэтгэвэр/) ||
        /oyutan|student|mashin/i.test(userMessage);
      if (!mentionsSpecificType) {
        saveState(sessionId, { flow: 'application', step: 'name', data: {} });
        reply = RESPONSES.application.start;
        await db.saveMessage(sessionId, 'assistant', reply, platform);
        return reply;
      }
    }
  }

  // ═══ ХҮСЭЛТ АВАХ ПРОЦЕСС ═══════════════════════
  if (state?.flow === 'application') {
    if (state.step === 'name') {
      state.data.name = userMessage;
      state.step = 'register';
      reply = RESPONSES.application.askRegister(userMessage);
    } else if (state.step === 'register') {
      const reg = normalizedMessage.trim().toUpperCase();
      if (!isValidRegisterFormat(reg)) {
        reply = '❌ Регистрийн дугаар буруу байна.\n\nЗөв формат: 2 үсэг + 8 тоо\n';
      } else {
        state.data.register_number = reg;
        state.step = 'phone';
        reply = RESPONSES.application.askPhone;
      }
    } else if (state.step === 'phone') {
      if (!/^\d{8}$/.test(userMessage.trim())) {
        reply = '❌ Утасны дугаар буруу байна. 8 оронтой дугаар бичнэ үү:';
      } else {
        state.data.phone = userMessage.trim();
        state.step = 'amount';
        reply = RESPONSES.application.askAmount;
      }
    } else if (state.step === 'amount') {
      const amount = parseAmount(userMessage);
      if (!amount || amount < 100000) {
        reply = '❌ Дүн буруу байна. Хамгийн багадаа 100,000₮ бичнэ үү.\n\nЖишээ: "2 сая", "2,000,000", "500 мянга":';
      } else if (amount > 50000000) {
        reply = '❌ Хамгийн их дүн 50,000,000₮ байна. Дахин бичнэ үү:';
      } else {
        state.data.amount = amount;
        state.step = 'purpose';
        reply = RESPONSES.application.askPurpose;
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
      const input = normalizedMessage.trim();
      const identifierType = detectIdentifierType(input);

      let loans;
      try {
        loans = await db.findLoansByCustomerViaAPI(input);
        console.log('🌐 LoanCorp API-аас өгөгдөл татав');
      } catch (err) {
        console.error('❌ API алдаа:', err.message);
        loans = [];
      }

      if (!loans || loans.length === 0) {
        reply = RESPONSES.myLoan.notFound;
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
        // ХЭРЭВ РЕГИСТРЭЭР ОЛДСОН БОЛ → шууд итгэх (регистр өөрөө л хувийн ID)
        else {
          if (state.loans.length === 1) {
            const loanDetail = await fetchLoanDetail(state.loans[0].loan_number);
            state.loan = loanDetail || state.loans[0];
            state.step = 'action';
            reply = RESPONSES.myLoan.info(state.loan, state.customer);
          } else {
            state.step = 'select';
            reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
          }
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
          const loanDetail = await fetchLoanDetail(state.loans[0].loan_number);
          state.loan = loanDetail || state.loans[0];
          state.step = 'action';
          reply = RESPONSES.myLoan.info(state.loan, state.customer);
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
        const loanDetail = await fetchLoanDetail(state.loans[choice - 1].loan_number);
        state.loan = loanDetail || state.loans[choice - 1];
        state.step = 'action';
        reply = RESPONSES.myLoan.info(state.loan, state.customer);
      }
    }

    // ── 4. ҮЙЛДЭЛ СОНГОХ (хаах/сунгах/буцах) ──
    else if (state.step === 'action') {
      if (text.match(/хаах|төлөх|close/)) {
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
      else if (text.match(/сунгах|extension/)) {
        saveState(sessionId, { flow: 'extension', step: 'months', loan: state.loan, customer: state.customer });
        const eligibleInfo = RESPONSES.extension.eligible(state.loan);
        reply = RESPONSES.extension.askMonths(state.loan, eligibleInfo);
      }
      else if (text.match(/буцах|өөр|back/)) {
        if (state.loans && state.loans.length > 1) {
          state.step = 'select';
          reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
        } else {
          reply = '🤔 Танд зөвхөн нэг зээл байна.\n  • "Хаах"\n  • "Сунгах"';
        }
      }
      else {
        reply = '🤔 Сонголтуудаас сонгоно уу:\n  • "Хаах"\n  • "Сунгах"\n  • "Буцах"';
      }
    }
  }

  // ═══ ЗЭЭЛ СУНГАХ ПРОЦЕСС ═══════════════════════
  else if (state?.flow === 'extension') {
    if (state.step === 'months') {
      const months = parseInt(userMessage);
      if (!months || months < 1 || months > EXTENSION_RULES.maxExtensionMonths) {
        reply = `❌ 1-${EXTENSION_RULES.maxExtensionMonths} сарын хооронд тоо бичнэ үү.\n\n💡 Эсвэл "цэс" гэж бичээд буцаж болно:`;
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
    } else if (state.step === 'confirm') {
      if (text.match(/тийм|yes|зөвшөөр|ok|за/)) {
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

  // ═══ ЕРӨНХИЙ АСУУЛТУУД ═════════════════════════
  else if (text.match(/сайн байна|hi|hello|сайн уу|менд/)) {
    reply = RESPONSES.greeting;
  }
  // 🆕 Статус шалгах: "зээл сунгагдсан уу?", "хаагдсан уу?", "болсон уу?"
  // ⚠️ "миний зээл" болон "сунга" шалгуураас ӨМНӨ байх ёстой
  else if (
    text.match(/сунгагдсан уу|сунгагдсан болов|сунгагдчихсан|хаагдсан уу|хаагдсан болов|хаагдчихсан|баталгаажсан уу|болчихсон уу|бэлэн болсон уу|шинэчлэгдсэн үү|болсон болов|орчихсон уу|амжсан уу/) ||
    text.match(/сунга.*болов уу|хаа.*болов уу|сунгасан.*мөн үү|хаасан.*мөн үү/)
  ) {
    reply = RESPONSES.statusCheck();
  }
  // 🆕 Бараа бүтээгдэхүүний зээл (Монгол + Англи)
  // ⚠️ Англи keyword-ийг ТҮҮХИЙ userMessage дээр шалгана — учир нь латин→кирилл
  //    хөрвүүлэгч "product loan"-г "продуцт лоан" болгож эвддэг.
  else if (
    text.match(/бараа.*зээл|бүтээгдэхүүн.*зээл|зээл.*бараа|зээл.*бүтээгдэхүүн|барааны зээл|худалдан авалтын зээл|дэлгүүр.*зээл|зээл.*дэлгүүр|зээлээр.*авах.*бараа|бараа.*зээлээр|дэлгүүр.*зээлээр|зээлээр.*юм авах|зээлээр.*худалдан/) ||
    userMessage.toLowerCase().match(/product loan|goods loan|buy on credit|on credit|installment|purchase.*loan|loan.*product|loan.*goods|credit purchase/)
  ) {
    reply = RESPONSES.productLoan();
  }
  else if (text.match(/миний зээл|өөрийн.*зээл|зээл.*харах|зээл.*үз|зээлээ.*хар|зээл.*хармаар|зээл.*үзмээр|үлдэгдэл|үлдэгдл|хэдэн төгрөг үлд|зээл.*шалга|зээлийн мэдээлэл харах/)) {
    saveState(sessionId, { flow: 'myLoan', step: 'identify' });
    reply = RESPONSES.myLoan.start;
  }
  // 🆕 Сунгах intent — олон хэлбэрийг таних:
  //   • "зээл сунгах", "сунгая", "сунгамаар", "сунгах гэсэн" (кирилл)
  //   • "zeel sunga", "sungah", "sungakh" (латин)
  //   • Дан "сунгах" гэж бичсэн ч таьна
  else if (
    text.match(/зээл.*сунга|сунга.*зээл|сунгамаар|сунгая|сунгая.*гэсэн|сунгачих|сунгалт|сунгах|сунгая.*юм|хугацаа.*сунга|extension|extend/) ||
    /sunga|sungah|sungakh|sungaya|sungamaar/i.test(userMessage)
  ) {
    saveState(sessionId, { flow: 'myLoan', step: 'identify' });
    reply = '🔄 Зээл сунгах\n\nЭхлээд таны мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
  }
  // 🆕 Хаах intent — top-level (адил олон хэлбэр):
  else if (
    text.match(/зээл.*хаа|хаа.*зээл|хаамаар|хаая|хаачих|төгсгөе|төгсгөмөөр|зээлээ.*хаа|зээл хаах|closure|close.*loan/) ||
    /zeel.*haa|haah|haaya|haamaar|togsgoye/i.test(userMessage)
  ) {
    saveState(sessionId, { flow: 'myLoan', step: 'identify' });
    reply = '🔒 Зээл хаах\n\nЭхлээд таны мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
  }
  else if (text.match(/зээлийн мэдээлэл|зээл.*мэдээлэл|төрөл|ямар зээл/)) {
    reply = RESPONSES.loanInfo();
  }
  else if (text.match(/хэрэглээ/)) {
    reply = RESPONSES.loanDetail('хэрэглээ');
  }
  else if (text.match(/бизнес/)) {
    reply = RESPONSES.loanDetail('бизнес');
  }
  else if (text.match(/цалин/) && !text.match(/хэдэн төгрөгөөс|хамгийн бага|хамгийн их|орлого/)) {
    reply = RESPONSES.loanDetail('цалин');
  }
  // ═══ ТОДОРХОЙ ЗЭЭЛИЙН ТӨРЛИЙН АСУУЛТУУД ══════════
  // ⚠️ Эдгээрийг "хүсэлт өгөх" шалгуураас ӨМНӨ шалгана. Учир нь
  // "оюутан зээл авч болох уу?" гэдэг нь АСУУЛТ (хүсэлт өгөх биш).
  // Латин keyword-ийг ч таниулна (oyutan, student гэх мэт).
  else if (text.match(/оюутан|оютан|сурагч|дээд сургууль|их сургууль|коллеж|student/) ||
           /oyutan|oyuutan|suragch|student/i.test(userMessage)) {
    reply = `🎓 Оюутан зээлийн талаар:\n\n✅ Боломжтой нөхцөл:\n  • 18 нас хүрсэн байх\n  • Эцэг эх эсвэл асран хамгаалагч баталгаажуулж байгаа\n  • Цалинтай ажил эрхэлдэг (хагас цагаар ч болно)\n\n⚠️ Зөвхөн оюутан гэдэг тодорхойлолтоор дангаараа зээл олгохгүй. Орлогын баримт заавал шаардлагатай.\n\n💡 Хэрэв зөвхөн оюутан бол:\n  • Хамтран зээлдэгч хэрэгтэй\n  • Эсвэл цалингийн зээл авах боломжгүй\n  • Хэрэглээний жижиг зээл (100,000-500,000₮) боломжтой`;
  }
  else if (text.match(/машин|автомашин|тэрэг авах|унаа авах/) ||
           /mashin|avtomashin/i.test(userMessage)) {
    reply = `🚗 Машин худалдан авахад зориулсан зээл:\n\n💡 Хамгийн тохиромжтой: ХЭРЭГЛЭЭНИЙ ЗЭЭЛ\n\n📌 Нөхцөл:\n  💰 Дүн: 100,000 - 5,000,000₮\n  📅 Хугацаа: 3 - 24 сар\n  📊 Хүү: сарын 2.5%\n\n⚠️ Анхаарах:\n  • 5 сая төгрөгөөс дээш бол барьцаа шаардлагатай\n  • Машиныг өөрөө барьцаалж болно\n  • Орлогын баримт заавал хэрэгтэй`;
  }
  else if (text.match(/орон сууц|байр авах|гэр авах|байшин|орон сууцны зээл|ипотек/)) {
    reply = `🏠 Орон сууцны зээл:\n\n⚠️ Уучлаарай, бид одоогоор орон сууцны (ипотек) зээл олгохгүй байна.\n\n💡 Жижиг хэмжээний санхүүжилтэд:\n  • Бизнесийн зээл (50 саяд хүртэл)\n  • Засвар, тохижуулалтанд хэрэглээний зээл\n\n📞 Орон сууцны зээлийн талаар банктай холбоо барина уу.`;
  }
  else if (text.match(/хүсэлт|зээл.*авмаар|шинэ зээл авъя|шинэ зээл авмаар|зээл хүсэх|application|apply/)) {
    saveState(sessionId, { flow: 'application', step: 'name', data: {} });
    reply = RESPONSES.application.start;
  }
  else if (text.match(/холбоо|утасны.*дугаар|таны.*утас|хаяг|хаана.*бай|байршил|location|contact/)) {
    reply = RESPONSES.contact();
  }

  // ═══ ХЭРЭГЛЭГЧИЙН БОДИТ АСУУЛТУУД ═══════════════
  else if (text.match(/нийгмийн даатгал|даатгал төлдөггүй|даатгалгүй|нд төлдөггүй/)) {
    reply = `📋 Нийгмийн даатгалын талаар:\n\n⚠️ Бизнесийн зээл авахад: 6 сарын данс хангалттай (нийгмийн даатгал заавал биш)\n\n✅ Нийгмийн даатгал ТӨЛДӨГГҮЙ ч зээл авч болно:\n  • Хэрэглээний зээл — орлогын бусад баримтаар\n  • Бизнесийн зээл — данс, гэрчилгээгээр\n  • Хувиараа хөдөлмөр эрхэлдэг бол — баталгаажуулсан орлого\n\n❌ Цалингийн зээлд нийгмийн даатгал ЗААВАЛ хэрэгтэй\n\n📞 Тодруулга: ${LOAN_KNOWLEDGE.phone}`;
  }
  else if (text.match(/хэдэн нас|насны хязгаар|насанд хүрэх|залуу|өндөр настан|тэтгэвэр/)) {
    reply = `👤 Зээлийн насны хязгаар:\n\n✅ Хамгийн бага: 18 нас\n✅ Хамгийн их: 65 нас (зээл дуусах үед)\n\n📌 Жишээ:\n  • 25 настай → бүх төрлийн зээл\n  • 60 настай → 5 хүртэлх жилийн хугацаатай\n  • 65 настай → зөвхөн богино хугацаат`;
  }
  else if (text.match(/барьцаа/)) {
    reply = `🏘️ Барьцааны мэдээлэл:\n\n✅ БАРЬЦАА ШААРДЛАГАГҮЙ зээл:\n  • Хэрэглээний зээл (5 саяас доош)\n  • Цалингийн зээл (3 саяас доош)\n\n📌 БАРЬЦАА ШААРДЛАГАТАЙ:\n  • Бизнесийн зээл (заавал)\n  • Хэрэглээний зээл 5 саяас дээш\n\n💎 Хүлээн авах барьцаа:\n  • Орон сууц, газар\n  • Машин (3 жилээс доош)\n  • Зоосон алт\n  • Хадгаламжийн дэвтэр`;
  }
  else if (text.match(/хэр хурдан|хэр удаан|хэдэн өдөр|шууд авах|яаралтай/)) {
    reply = `⏱️ Зээл олголтын хугацаа:\n\n⚡ Цалингийн зээл — 1 ажлын өдөр\n📋 Хэрэглээний зээл — 1-3 ажлын өдөр\n🏢 Бизнесийн зээл — 3-5 ажлын өдөр\n\n💡 Хурдан зээл авах нөхцөл:\n  • Бичиг баримт бүрэн\n  • Кредит түүх цэвэр\n  • Хүсэлтийг өглөө өгөх\n\n🏃 Яаралтай хэрэгцээтэй бол ${LOAN_KNOWLEDGE.phone} рүү залгана уу.`;
  }
  else if (text.match(/хэрхэн төл|төлбөр төл|данс|гүйлгээ|хаана төл|төлөх арга/)) {
    reply = `💳 Төлбөр төлөх арга:\n\n1️⃣ Дансаар шилжүүлэх:\n   Хаан банк: 5012345678\n   Голомт банк: 1234567890\n\n2️⃣ Биеэр ирж төлөх:\n   ${LOAN_KNOWLEDGE.address}\n   ${LOAN_KNOWLEDGE.workingHours}\n\n3️⃣ Mobile банк:\n   • SocialPay\n   • Khanbank app\n   • Most Money\n\n⚠️ Гүйлгээний утгад зээлийн дугаар заавал бичнэ үү!\n\n📞 Асуудал: ${LOAN_KNOWLEDGE.phone}`;
  }
  else if (text.match(/кредит түүх|зээлийн түүх|муу түүх|хар жагсаалт|зээл авч чадахгүй/)) {
    reply = `📊 Кредит түүхийн талаар:\n\n✅ Цэвэр кредиттэй бол:\n  • Бүх төрлийн зээл боломжтой\n  • Илүү таатай нөхцөл\n\n⚠️ Муу түүхтэй бол:\n  • Жижиг дүнтэй зээл боломжтой\n  • Барьцаа эсвэл хамтран зээлдэгч хэрэгтэй\n  • Хүү өндөр байж магадгүй`;
  }
  // ═══ ХҮҮГИЙН АСУУЛТУУД ═════════════════════════
  else if (text.match(/хүү.*хэд|хэдэн.*хүү|сарын хүү|жилийн хүү|хүү яаж|хүүгээ.*мэд|хүү тооцох|сардаа хүү/)) {
    reply = `💯 Хүүгийн талаар:

📊 Сарын хүү: 2.5%
📊 Жилийн хүү: 30%

💡 Тооцоо хэрхэн хийгддэг вэ?
   Сарын хүү = Үлдэгдэл × 2.5%

📌 Жишээ:
   Үлдэгдэл: 1,500,000₮
   Сарын хүү: 1,500,000 × 2.5% = 37,500₮

⚠️ Хүү бууруулах боломж:
   • 2 удаа цаг тухайд нь төлсөн → 0.3% хямдрал
   • 5+ зээл амжилттай хаасан → 0.5% хямдрал

📞 Дэлгэрэнгүй: ${LOAN_KNOWLEDGE.phone}`;
  }

  // ═══ ЗЭЭЛИЙН ДУУСАХ ХУГАЦАА ════════════════════
  else if (text.match(/зээл.*хэзээ.*дуус|хэзээ.*зээл.*дуус|зээл.*дуус.*хэзээ|хэзээ.*төгс|тухайн зээл хэдийг тулсан/)) {
    reply = `📅 Зээл дуусах хугацааг мэдэхийн тулд:

1️⃣ "Миний зээл" цэс рүү орно уу
2️⃣ Утасны эсвэл регистрийн дугаараа оруулна
3️⃣ Таны зээлийн бүх мэдээлэл харагдана:
   • Үндсэн дүн
   • Үлдэгдэл
   • Сарын төлбөр
   • Дуусах огноо
   • Үлдсэн төлбөрийн тоо

💡 Эсвэл хүсэлт өгөхөд "миний зээл" гэж бичнэ үү.`;
  }
  else if (text.match(/орлого|хэдэн төгрөгөөс|хамгийн бага.*цалин|цалин.*хамгийн бага/)) {
    reply = `💰 Цалин болон орлогын шаардлага:\n\n📌 Хамгийн бага цалин:\n  • Хэрэглээний зээлд: 500,000₮\n  • Бизнесийн зээлд: данс/орлогоор тооцно\n  • Цалингийн зээлд: 800,000₮\n\n💡 Зээлийн дүн = Сарын цалингийн ~50%-иас хэтрэхгүй`;
  }
  else if (text.match(/бичиг баримт|документ|шаардлагатай.*баримт|юу авч очих|юу хэрэгтэй/)) {
    reply = `📋 Бүх төрлийн зээлд хэрэгтэй:\n\n✅ Үндсэн бичиг баримт:\n  • Иргэний үнэмлэх (хуулбар)\n  • Оршин суугаа газрын тодорхойлолт\n  • Гэрлэлтийн гэрчилгээ (гэрлэсэн бол)\n\n💼 Цалингийн зээлд НЭМЭЛТ:\n  • Цалингийн хуудас (3 сарын)\n  • Ажлын газрын тодорхойлолт\n  • НД-ийн дэвтрийн хуулбар`;
  }
  else if (text.match(/хямдрал|хямд|урамшуулал|акц|хямдруулах|хүү бууруулах/)) {
    reply = `🎉 Хямдрал, урамшуулал:\n\n💎 Үнэнч харилцагчийн хөнгөлөлт:\n  • 2 удаа цаг тухайд нь төлсөн → хүүгээс 0.3% хямдрал\n  • 5 ба түүнээс дээш зээл авсан → 0.5% хямдрал\n\n🎁 Шинэ харилцагчид:\n  • Эхний зээлд үйлчилгээний хураамжгүй`;
  }
  else if (text.match(/хоцорч|торгууль|алданги|хугацаа хэтэр|төлж чадахгүй/)) {
    reply = `⚠️ Хугацаа хэтрэл:\n\n📊 Алданги тооцоо:\n  • 1-7 хоног: алданги байхгүй\n  • 8-30 хоног: 0.5%/өдөр (төлбөрийн дүн)\n  • 31+ хоног: 1%/өдөр + хуулийн арга\n\n💡 Хэрэв төлж чадахгүй бол:\n  ✅ Бидэнтэй УРЬДЧИЛАН ярилц!\n  ✅ Зээл сунгах хүсэлт өгөх\n\n📞 Яаралтай: ${LOAN_KNOWLEDGE.phone}`;
  }
  else if (text.match(/илүү авах|нэмж авах|дүн нэмэгдүүлэх|хэдэн төгрөг хүртэл/)) {
    reply = `💰 Зээлийн дүнгийн талаар:\n\n📊 Хамгийн их зээлийн дүн:\n  • Цалингийн зээл: 3,000,000₮\n  • Хэрэглээний зээл: 5,000,000₮\n  • Бизнесийн зээл: 50,000,000₮\n\n💡 Илүү дүн авахын тулд:\n  ✅ Орлогоо нэмэгдүүлэх\n  ✅ Барьцаа өгөх (5 саяас дээш)\n  ✅ Хамтран зээлдэгчтэй болох`;
  }
  else if (text.match(/баярла|thanks/)) {
    reply = '🙏 Танд баярлалаа! Өөр асуух зүйл байвал бичээрэй.';
  }
  else if (text.match(/баяртай|bye/)) {
    reply = '👋 Баяртай! Сайхан өдөр өнгөрүүлээрэй!';
  }
  // 🆕 "Зээл" гэсэн үг агуулсан асуулт — "ойлгосонгүй" гэхгүй, тодорхой санал болгох
  // Жишээ: "малчны зээл", "ХАА зээл", "газар тариалангийн зээл", "ипотек" гэх мэт
  else if (text.match(/зээл|зээ|санхүүжилт|мөнгө хэрэгтэй|мөнгө авмаар|зээлмээр|зээлэх/)) {
    // Хэрэглэгчийн асуусан зээлийн төрлийн нэрийг ялгаж авах оролдлого
    let loanName = '';
    const knownTypes = [
      { kw: /малчин|малчны|мал аж|малчид|malch|мал сүрэг/, name: 'малчны' },
      { kw: /хаа|газар тариалан|тариалан|фермер|тариаланч|ферм/, name: 'хөдөө аж ахуйн' },
      { kw: /оюутан|сурагч|сургалт|student/, name: 'оюутны' },
      { kw: /орон сууц|ипотек|байр авах/, name: 'орон сууцны' },
      { kw: /авто|машин|тэрэг|car/, name: 'автомашины' },
      { kw: /барьцаагүй|барьцаа.*үгүй/, name: 'барьцаагүй' },
      { kw: /цэрэг|алба хаагч/, name: 'цэргийн' },
      { kw: /тэтгэвэр|өндөр настан/, name: 'тэтгэврийн' }
    ];
    for (const t of knownTypes) {
      if (t.kw.test(text)) { loanName = t.name; break; }
    }
    reply = RESPONSES.offerAvailableLoans(loanName);
  }
  else {
    reply = RESPONSES.unknown;
  }

  await db.saveMessage(sessionId, 'assistant', reply, platform);
  return reply;
}

module.exports = { processMessage };
