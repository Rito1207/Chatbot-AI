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
// 🧠 СЭДВИЙН САН — бүх түлхүүр үг, хариултууд knowledge/topics.js-д байна.
// Шинэ үг/сэдэв нэмэхдээ ЗӨВХӨН тэр файлыг засна!
const TOPICS = require('../knowledge/topics');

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

    // 🆕 Хайлтын эхний алхамд латинаар регистр бичсэн үед
    latinRegisterIdentify: `⚠️ Уучлаарай, регистрийн дугаараа зөвхөн КИРИЛЛ үсгээр бичнэ үү.

❌ Буруу: UB95011234 (латин U, B)
✅ Зөв:  УБ95011234 (кирилл У, Б)

💡 Гар дээрээ кирилл бичгийн горимыг асаагаад дахин бичнэ үү:`,

    // 🆕 Регистрээр олдсон үед утсаар баталгаажуулах
    askPhoneByRegister: `✅ Уг регистрээр бүртгэлтэй харилцагч олдлоо.

🔐 Аюулгүй байдлын үүднээс бүртгэлтэй **утасны дугаараа** баталгаажуулна уу:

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
  • "Гэрээ" — гэрээ, төлөлтийн хуваарь авах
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
    return `📄 Уучлаарай, ${state.loan.loan_number} зээлийн гэрээний цахим хувь одоогоор бүртгэлд алга байна.\n\n📞 Гэрээний хуулбарыг 7711-1234 дугаараар лавлаж авна уу.\n\n💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Буцах"`;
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
async function processMessage(sessionId, userMessage, platform = 'web', _redirected = false) {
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
          contract: 'verify', paymentCheck: 'verify'
        };
        const stateFamily = state.flow === 'application' ? 'application' : 'verify';
        const differentFamily = FLOW_FAMILY[switchTopic.flow] !== stateFamily;
        // Чөлөөт текстийн алхамд зөвхөн богино, тодорхой команд байвал шилжинэ
        // (жишээ: "миний зээл" — шилжинэ; урт өгүүлбэрт зориулалт байж магадгүй)
        const shortCommand = userMessage.trim().length <= 40;

        if (differentFamily && (!isFreeTextStep || shortCommand)) {
          userStates.delete(sessionId);
          const inner = await processMessage(sessionId, userMessage, platform, true);
          return '🔄 За, өмнөх үйлдлээ түр зогсоолоо.\n\n' + inner;
        }
      }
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

  if (text.includes('зээл') || TOPICS.matchesById('productLoan', text, userMessage)) {
    // 🛍️ Бараа бүтээгдэхүүний зээл — application flow руу орохоос ӨМНӨ таних
    // (түлхүүр үгс нь knowledge/topics.js доторх 'productLoan' сэдэвт байна)
    if (!state && TOPICS.matchesById('productLoan', text, userMessage)) {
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
      // Тодорхой зээлийн төрөл дурдсан бол хүсэлт рүү оруулахгүй
      // (жагсаалт нь knowledge/topics.js доторх SPECIFIC_TYPE-д байна)
      if (!TOPICS.mentionsSpecificType(text, userMessage)) {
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
      // Нэр мөн эсэхийг зөөлөн шалгана — тоотой, хэт богино текстийг
      // нэр гэж хадгалахгүй ("миний зээл" гэх мэт командыг дээрх
      // урсгал-солилтын шалгалт аль хэдийн барьсан байгаа)
      const nm = userMessage.trim();
      const letters = nm.replace(/[^А-Яа-яӨөҮүЁёA-Za-z]/g, '');
      if (/\d/.test(nm) || letters.length < 2) {
        reply = '😊 Иргэний үнэмлэх дээрх нэрээ бичээрэй (жишээ: Батболд):\n\n💡 Болих бол "буцах" гэж бичээрэй.';
      } else {
        state.data.name = nm;
        state.step = 'register';
        reply = RESPONSES.application.askRegister(nm);
      }
    } else if (state.step === 'register') {
      const reg = normalizedMessage.trim().toUpperCase();
      if (!isValidRegisterFormat(reg)) {
        reply = '🤔 Регистрийн дугаар арай өөр харагдаж байна.\n\n📋 Зөв хэлбэр: 2 кирилл үсэг + 8 тоо\n   Жишээ: УБ95011234\n\nДахин бичээд үзээрэй:';
      } else {
        state.data.register_number = reg;
        state.step = 'phone';
        reply = RESPONSES.application.askPhone;
      }
    } else if (state.step === 'phone') {
      if (!/^\d{8}$/.test(userMessage.trim())) {
        reply = '🤔 Утасны дугаар 8 оронтой тоо байх ёстой (жишээ: 99112233).\n\nДахин бичээд үзээрэй:';
      } else {
        state.data.phone = userMessage.trim();
        state.step = 'amount';
        reply = RESPONSES.application.askAmount;
      }
    } else if (state.step === 'amount') {
      const amount = parseAmount(userMessage);
      if (!amount || amount < 100000) {
        reply = '🤔 Уучлаарай, дүнг сайн ойлгосонгүй.\n\n💡 Ингэж бичиж болно:\n  • "2 сая"\n  • "500 мянга"\n  • "2,000,000"\n\n(Хамгийн бага 100,000₮)\n\nДахин бичээд үзээрэй — болих бол "буцах":';
      } else if (amount > 50000000) {
        reply = '😅 Манай зээлийн дээд хэмжээ 50,000,000₮ юм.\n\nЭнэ хэмжээнд багтаан дахин бичээд үзээрэй:';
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
      // 🔐 ЛАТИН РЕГИСТРИЙН ХАМГААЛАЛТ: түүхий (хөрвүүлээгүй) утга латин
      // регистр шиг харагдвал автоматаар кирилл рүү хөрвүүлж хайхгүй —
      // хэрэглэгчээс өөрөөс нь кириллээр бичихийг шаардана. Латин→кирилл
      // автомат хөрвүүлэлт нь баталгаажуулалтын утгыг сулруулдаг.
      const rawInput = userMessage.replace(/[?!.,\s]/g, '');
      if (/^[A-Za-z]{2}\d{8}$/.test(rawInput)) {
        reply = RESPONSES.myLoan.latinRegisterIdentify;
      }
      // 🆕 Дугаар шиг харагдахгүй зүйл бичвэл — API хайлт хийлгүй, "та манай
      // харилцагч биш" гэж гомдоохгүй, эелдэгээр зөв хэлбэрийг нь заана.
      // (Өөр сэдэв/үйлдэл хүссэн бол дээрх урсгал-солилт аль хэдийн барьсан)
      else if (!/^\d{8}$/.test(rawInput) && !/^[А-ЯӨҮЁа-яөүё]{2}\d{8}$/.test(rawInput)) {
        reply = '😊 Танд туслахын тулд бүртгэлтэй дугаараар тань хайх хэрэгтэй.\n\n📝 Аль нэгийг нь бичээрэй:\n  • Утасны дугаар — 8 оронтой (жишээ: 99112233)\n  • Регистрийн дугаар — кириллээр (жишээ: УБ95011234)\n\n💡 Болих бол "буцах" гэж бичээрэй.';
      }
      // 🔐 BRUTE-FORCE ХАМГААЛАЛТ: 10 минутад 5-аас олон хайлт хийхийг хориглоно
      else if (!identifyAllowed(sessionId)) {
        reply = RESPONSES.myLoan.tooManyLookups;
        userStates.delete(sessionId);
      }
      else {
      const input = normalizedMessage.trim();
      const identifierType = detectIdentifierType(input);

      let loans;
      let systemDown = false;
      try {
        loans = await db.findLoansByCustomerViaAPI(input);
        console.log('🌐 LoanCorp API-аас өгөгдөл татав');
      } catch (err) {
        // Холболтын алдаа: "харилцагч биш" гэж андуурч хэлэхгүй —
        // системийн саатал гэж үнэнээр нь хэлнэ
        console.error('❌ API алдаа:', err.message);
        systemDown = true;
        loans = [];
      }

      if (systemDown) {
        reply = RESPONSES.myLoan.systemBusy;
        userStates.delete(sessionId);
      } else if (!loans || loans.length === 0) {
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
          const loanDetail = await fetchLoanDetail(state.loans[0].loan_number);
          state.loan = loanDetail || state.loans[0];
          state.step = 'action';
          // 📄 "Гэрээгээ авах" гэж орж ирсэн бол шууд баримтыг нь өгнө
          if (state.pendingAction === 'documents') {
            delete state.pendingAction;
            reply = await deliverDocuments(sessionId, state, platform);
          } else {
            reply = RESPONSES.myLoan.info(state.loan, state.customer);
          }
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
          // 📄 "Гэрээгээ авах" гэж орж ирсэн бол шууд баримтыг нь өгнө
          if (state.pendingAction === 'documents') {
            delete state.pendingAction;
            reply = await deliverDocuments(sessionId, state, platform);
          } else {
            reply = RESPONSES.myLoan.info(state.loan, state.customer);
          }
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
        // 📄 "Гэрээгээ авах" гэж орж ирсэн бол шууд баримтыг нь өгнө
        if (state.pendingAction === 'documents') {
          delete state.pendingAction;
          reply = await deliverDocuments(sessionId, state, platform);
        } else {
          reply = RESPONSES.myLoan.info(state.loan, state.customer);
        }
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
      // 📄 ГЭРЭЭНИЙ БАРИМТ АВАХ — зөвхөн баталгаажуулалт давсан
      // хэрэглэгч энэ алхамд хүрдэг тул нэмэлт шалгалт шаардлагагүй
      else if (text.match(/гэрээ|хувиар|хуваарь|баримт|contract/)) {
        reply = await deliverDocuments(sessionId, state, platform);
      }
      // 🙏 "Төлчихсөн" гэж мэдэгдвэл — шинэ үлдэгдлийг нь татаж, хүн шиг хариулна
      else if (text.match(/төлчихсөн|төлчихлөө|төллөө|төлсөн|төлөлт|шилжүүлсэн|шилжүүлчихсэн|мөнгө орсон|төлбөр орсон|шалгаад өг/)) {
        const fresh = await fetchLoanDetail(state.loan.loan_number);
        if (fresh) state.loan = fresh;
        const bal = Number(state.loan.remaining_balance) || 0;
        reply = `🙏 Баярлалаа! Хамгийн сүүлийн байдлаар шалгалаа:\n\n💳 Зээл: ${state.loan.loan_number}\n💰 Одоогийн үлдэгдэл: ${bal.toLocaleString()}₮${state.loan.next_payment_date ? '\n📅 Дараагийн төлбөр: ' + formatDate(state.loan.next_payment_date) : ''}\n\nℹ️ Төлөлт ихэвчлэн хэдэн минутын дотор бүртгэгддэг. Хэрэв шилжүүлсэн дүн тань үлдэгдэлд хараахан тусаагүй бол 1-2 цагийн дараа дахин шалгаарай, эсвэл 7711-1234 дугаарт залгаж лавлана уу 😊\n\n💡 Өөр үйлдэл: "Хаах" · "Сунгах" · "Гэрээ" · "Буцах"`;
      }
      else if (text.match(/буцах|өөр|back/)) {
        if (state.loans && state.loans.length > 1) {
          state.step = 'select';
          reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
        } else {
          reply = '🤔 Танд зөвхөн нэг зээл байна.\n  • "Хаах"\n  • "Сунгах"\n  • "Гэрээ"';
        }
      }
      else {
        reply = '🤔 Уучлаарай, яг юу хийхийг тань сайн ойлгосонгүй 😅\n\nТа надад ингэж хэлж болно:\n  • "Хаах" — зээлээ бүрэн хаах\n  • "Сунгах" — хугацаа сунгах\n  • "Гэрээ" — гэрээ, хуваарь авах\n  • "Буцах" — гарах\n\nЭсвэл асуултаа чөлөөтэй бичээрэй — аль болох тусалъя!';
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

  // ═══ ЕРӨНХИЙ АСУУЛТУУД — knowledge/topics.js-ээс таьна ═══
  // ✨ Бүх түлхүүр үг, хариултууд knowledge/topics.js-д байгаа.
  //    Шинэ үг/сэдэв нэмэхдээ ТЭР файлыг л засна — энд гар хүрэхгүй!
  else {
    const topic = TOPICS.matchTopic(text, userMessage);

    // Урсгал эхлүүлэх сэдвүүд
    if (topic && topic.flow === 'myLoan') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = RESPONSES.myLoan.start;
    }
    else if (topic && topic.flow === 'extend') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🔄 Зээл сунгах\n\nЭхлээд таны мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
    }
    else if (topic && topic.flow === 'close') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🔒 Зээл хаах\n\nЭхлээд таны мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
    }
    // 📄 Гэрээ, баримтаа алга болгосон/дахин авах хүсэлт
    else if (topic && topic.flow === 'contract') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify', pendingAction: 'documents' });
      reply = '📄 Гэрээ, баримт дахин авах\n\nСанаа зовох хэрэггүй — таны зээлийн гэрээ, эргэн төлөлтийн хуваарийг цахимаар дахин илгээх боломжтой! 😊\n\n🔐 Эхлээд таны мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
    }
    // 🙏 Төлбөрөө хийснээ мэдэгдсэн — бүртгэгдсэн эсэхийг шалгуулна
    else if (topic && topic.flow === 'paymentCheck') {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🙏 Төлбөрөө хийсэнд баярлалаа!\n\nБүртгэгдсэн эсэхийг хамтдаа шалгачихъя — үлдэгдэл, дараагийн төлбөрийн мэдээлэл тань шинэчлэгдсэн эсэх шууд харагдана.\n\n🔐 Утасны дугаар эсвэл регистрийн дугаараа бичээрэй:';
    }
    else if (topic && topic.flow === 'apply') {
      saveState(sessionId, { flow: 'application', step: 'name', data: {} });
      reply = RESPONSES.application.start;
    }
    // Мэдээллийн сэдвүүд (хариулт нь topics.js-д)
    else if (topic && topic.reply) {
      reply = topic.reply(RESPONSES);
    }
    // "Зээл" дурдсан ч ямар ч сэдэвт таараагүй → эхлээд AI-гаас асууна
    // (жишээ: "зээлээ шилжүүлж болох уу?" гэх мэт нарийн асуултад
    // бүтээгдэхүүний жагсаалт биш жинхэнэ хариулт өгнө). AI боломжгүй
    // бол манайд байгаа зээлүүдийг тодорхой санал болгоно.
    else if (text.match(/зээл|зээ|санхүүжилт|мөнгө хэрэгтэй|мөнгө авмаар|зээлмээр|зээлэх/)) {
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
    // 📱 Урсгалгүй байхад шууд утас/регистр бичвэл — зээлээ шалгах гэж
    // байна гэж ойлгоод myLoan урсгалд оруулна (бодит хэрэглэгчид ингэж
    // их бичдэг). Ердийн баталгаажуулалтын шат хэвээрээ үйлчилнэ.
    else if (/^\d{8}$/.test(userMessage.replace(/[?!.,\s-]/g, '')) ||
             /^[А-ЯӨҮЁа-яөүё]{2}\d{8}$/.test(userMessage.replace(/[?!.,\s-]/g, '')) ||
             /^[A-Za-z]{2}\d{8}$/.test(userMessage.replace(/[?!.,\s-]/g, ''))) {
      saveState(sessionId, { flow: 'myLoan', step: 'identify' });
      return await processMessage(sessionId, userMessage, platform, true);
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

module.exports = { processMessage };
