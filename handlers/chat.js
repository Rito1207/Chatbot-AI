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

// Урт өвөрмөц эгшгүүд (Ө, Ү)
['oo', 'оо'], // зөвхөн "оо" гэдэг тохиолдол байх
// "өө" нь зөвхөн үг түвшинд таних — учир нь "oo" нь "уу"-ийн вариант ч мөн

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

  // Урт үгсийг эхэнд (хосолсон үгсийн ачаар)
  const sortedKeys = Object.keys(ENGLISH_TO_MONGOLIAN).sort((a, b) => b.length - a.length);

  for (const eng of sortedKeys) {
    const mn = ENGLISH_TO_MONGOLIAN[eng];
    // Word boundary regex (case insensitive)
    const escaped = eng.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    result = result.replace(regex, mn);
  }

  return result;
}

function normalizeInput(text) {
  if (!text) return text;

  let normalized = translateEnglish(text);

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

  // 🆕 ШИНЭ: Регистр асуух
  askRegister: (customerName) => 
    `✅ Утсаар "${customerName}" гэдэг харилцагч олдлоо.

🔐 Аюулгүй байдлын үүднээс **регистрийн дугаараа** кирилл үсгээр бичиж баталгаажуулна уу:

📝 Жишээ: УБ95011234

⚠️ Заавал кирилл үсгээр бичих хэрэгтэй (UB95011234 биш)`,

  // 🆕 ШИНЭ: Регистр буруу
  wrongRegister: `❌ Регистрийн дугаар таарахгүй байна.

💡 Магадгүй дараах шалтгаантай байж болзошгүй:
  • Утсаа шинээр сольсон
  • Бичих үед алдаа гарсан
  • Кирилл биш латинаар бичсэн

🔄 Та утасны дугаар эсвэл регистрийн дугаараа бичиж зээлээ дахин шалгах боломжтой:`,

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

  unknown: `🤔 Уучлаарай, таны асуултыг ойлгож чадсангүй.\n\n💡 Та доорх сэдвүүдээс асууж болно:\n\n📋 Үндсэн үйлчилгээ:\n  • Зээлийн мэдээлэл\n  • Миний зээл\n  • Хүсэлт өгөх\n  • Холбоо барих\n\n💬 Бусад асуултууд:\n  • Бичиг баримт\n  • Барьцаа\n  • Кредит түүх\n  • Цалин, орлого\n  • Төлбөр төлөх арга\n  • Хугацаа хэтрэх\n\n📞 Эсвэл шууд ${LOAN_KNOWLEDGE.phone} дугаарт залгана уу.`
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

// ── Хэрэглэгчийн төлөв ──────────────────────────
const userStates = new Map();

// ── Үндсэн боловсруулагч ────────────────────────
async function processMessage(sessionId, userMessage, platform = 'web') {
  await db.saveMessage(sessionId, 'user', userMessage, platform);

  const normalizedMessage = normalizeInput(userMessage);
  const text = normalizedMessage.toLowerCase().trim();

  if (userMessage !== normalizedMessage) {
    console.log(`🔄 Хөрвүүлэв: "${userMessage}" → "${normalizedMessage}"`);
  }
  let reply = '';

  const state = userStates.get(sessionId);

  // ═══ ХҮСЭЛ ЗОРИЛГЫН ШИНЖИЛГЭЭ ════════════════
  // Хэрэглэгч юу хүсч байгааг үгийн дагавраас ойлгох
  const intentPatterns = {
    wantToSee: /хармаар|үзмээр|үзье|харъя|шалгая|мэдмээр/,  // "Харах" хүсэл
    wantToExtend: /сунгая|сунгамаар|сунгачих/,              // "Сунгах" хүсэл
    wantToApply: /авмаар|хүсье|авъя/,                      // "Авах" хүсэл
    wantToClose: /хаая|хаамаар|төгсгөя/,                    // "Хаах" хүсэл
    question: /уу\?|вэ\?|вэ$|уу$|болох уу/                  // Асуулт
  };

  const intent = {
    wantToSee: intentPatterns.wantToSee.test(text),
    wantToExtend: intentPatterns.wantToExtend.test(text),
    wantToApply: intentPatterns.wantToApply.test(text),
    wantToClose: intentPatterns.wantToClose.test(text),
    isQuestion: intentPatterns.question.test(text)
  };

  // Хэрэв "зээл" гэдэг үгтэй + хүсэл зорилго бол → шууд таних
  if (text.includes('зээл')) {
    if (intent.wantToSee && !state) {
      userStates.set(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = RESPONSES.myLoan.start;
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (intent.wantToExtend && !state) {
      userStates.set(sessionId, { flow: 'myLoan', step: 'identify' });
      reply = '🔄 Зээл сунгах\n\nЭхлээд танай мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
    }
    if (intent.wantToApply && !state) {
      userStates.set(sessionId, { flow: 'application', step: 'name', data: {} });
      reply = RESPONSES.application.start;
      await db.saveMessage(sessionId, 'assistant', reply, platform);
      return reply;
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
      if (!/^[А-ЯӨҮЁ]{2}\d{8}$/.test(reg)) {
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
      await db.saveLoanApplication({ sessionId, ...state.data });
      reply = RESPONSES.application.done(state.data);
      userStates.delete(sessionId);
      console.log('✅ Шинэ хүсэлт:', state.data);
    }
  }

  // ═══ ЗЭЭЛИЙН МЭДЭЭЛЭЛ ХАРАХ ═══════════════════
  else if (state?.flow === 'myLoan') {
    if (state.step === 'identify') {
      let loans;
      let customer;
      try {
        // Зээлийн мэдээллийг ЗӨВХӨН loanCorpAPI-аас авна
        // (Single Source of Truth — давхардал устгасан)
        loans = await db.findLoansByCustomerViaAPI(normalizedMessage.trim());
        console.log('🌐 LoanCorp API-аас өгөгдөл татав');
      } catch (err) {
        console.error('❌ API алдаа:', err.message);
        loans = [];
      }
      
      if (!loans || loans.length === 0) {
        reply = RESPONSES.myLoan.notFound;
        userStates.delete(sessionId);
      } else {
        // Бүх зээл нэг хүний учраас эхний нь дээрх мэдээллийг ашиглана
        customer = {
          name: loans[0].customer_name,
          register_number: loans[0].register_number,
          phone: loans[0].phone,
          classification: loans[0].classification || 'A'
        };
        
        state.loans = loans;
        state.customer = customer;
        state.step = 'verify';
        reply = RESPONSES.myLoan.confirmIdentity(customer);
      }
    } 
    else if (state.step === 'verify') {
      if (text.match(/тийм|yes|за|мөн|ok/)) {
        if (state.loans.length === 1) {
          // Бид API-аас дэлгэрэнгүй татах хэрэгтэй
          const loanDetail = await fetchLoanDetail(state.loans[0].loan_number);
          state.loan = loanDetail || state.loans[0];
          state.step = 'action';
          reply = RESPONSES.myLoan.info(state.loan, state.customer);
        } else {
          state.step = 'select';
          reply = RESPONSES.myLoan.loanList(state.loans, state.customer);
        }
      } else if (text.match(/үгүй|no|биш/)) {
        reply = RESPONSES.myLoan.identityRejected;
        userStates.delete(sessionId);
      } else {
        reply = '"Тийм" эсвэл "Үгүй" гэж тодорхой хариулна уу.';
      }
    }
    else if (state.step === 'select') {
      const choice = parseInt(userMessage.trim());
      if (!choice || choice < 1 || choice > state.loans.length) {
        reply = `❌ 1-${state.loans.length} хооронд тоо бичнэ үү:`;
      } else {
        const loanDetail = await fetchLoanDetail(state.loans[choice - 1].loan_number);
        state.loan = loanDetail || state.loans[choice - 1];
        state.step = 'action';
        reply = RESPONSES.myLoan.info(state.loan, state.customer);
      }
    }
    else if (state.step === 'action') {
      if (text.match(/хаах|төлөх|close/)) {
        reply = RESPONSES.myLoan.closeInfo(state.loan, state.customer);
        // LoanCorp API руу илгээх
        try {
          if (process.env.USE_REAL_API === 'true') {
            const loancorp = require('../services/loancorpClient');
            const closingEarly = state.loan.paid_months < state.loan.total_months - 1;
            await loancorp.submitClosure({
              loan_number: state.loan.loan_number,
              closure_amount: state.loan.totalToClose,
              closed_early: closingEarly
            });
            console.log('✅ Хаалт LoanCorp-д бүртгэв');
          }
        } catch (err) {
          console.error('Хаалт алдаа:', err.message);
        }
        userStates.delete(sessionId);
      } 
      else if (text.match(/сунгах|extension/)) {
        // (Хуучин сунгах логик ажиллана)
        userStates.set(sessionId, { flow: 'extension', step: 'months', loan: state.loan });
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
        reply = `❌ 1-${EXTENSION_RULES.maxExtensionMonths} сарын хооронд тоо бичнэ үү:`;
      } else {
        const monthlyInterest = Math.round(state.loan.amount * EXTENSION_RULES.monthlyInterestRate);
        const totalInterest = monthlyInterest * months;
        const upfrontPayment = totalInterest + EXTENSION_RULES.serviceFee;

        state.data = {
          loan_number: state.loan.loan_number,
          customer_name: state.loan.customer_name,
          register_number: state.loan.register_number,
          extension_months: months,
          monthly_payment: state.loan.monthly_payment,
          monthly_interest: monthlyInterest,
          total_interest: totalInterest,
          service_fee: EXTENSION_RULES.serviceFee,
          upfront_payment: upfrontPayment,
          original_due_date: state.formatDate(loan.due_date),
          fee: upfrontPayment
        };
        state.step = 'confirm';
        reply = RESPONSES.extension.confirm(state.data);
      }
    } else if (state.step === 'confirm') {
      if (text.match(/тийм|yes|зөвшөөр|ok|за/)) {
        // Хугацаа хэтэрсэн эсэх мэдээллийг нэмж хадгалах
        const extensionData = {
          ...state.data,
          was_overdue: state.loan.overdue_days > 0,
          overdue_days_at_extension: state.loan.overdue_days
        };
        await db.saveExtensionRequest({ sessionId, ...extensionData });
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
  else if (text.match(/миний зээл|өөрийн.*зээл|зээл.*харах|зээл.*үз|зээлээ.*хар|зээл.*хармаар|зээл.*үзмээр|үлдэгдэл|үлдэгдл|хэдэн төгрөг үлд|зээл.*шалга|зээлийн мэдээлэл харах/)) {
    userStates.set(sessionId, { flow: 'myLoan', step: 'identify' });
    reply = RESPONSES.myLoan.start;
  }
  else if (text.match(/зээл.*сунга|сунга.*зээл|сунгамаар|сунгая|сунгачих|сунгалт|хугацаа.*сунга|extension/)) {
    userStates.set(sessionId, { flow: 'myLoan', step: 'identify' });
    reply = '🔄 Зээл сунгах\n\nЭхлээд танай мэдээллийг шалгая.\nУтасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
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
  else if (text.match(/хүсэлт|зээл.*авах|зээл.*авмаар|шинэ зээл|зээл хүсэх|зээл авч.*бол|application|apply/)) {
    userStates.set(sessionId, { flow: 'application', step: 'name', data: {} });
    reply = RESPONSES.application.start;
  }
  else if (text.match(/холбоо|утасны.*дугаар|таны.*утас|хаяг|хаана.*бай|байршил|location|contact/)) {
    reply = RESPONSES.contact();
  }

  // ═══ ХЭРЭГЛЭГЧИЙН БОДИТ АСУУЛТУУД ═══════════════
  else if (text.match(/оюутан|оютан|сурагч|дээд сургууль|их сургууль|коллеж|student/)) {
    reply = `🎓 Оюутан зээлийн талаар:\n\n✅ Боломжтой нөхцөл:\n  • 18 нас хүрсэн байх\n  • Эцэг эх эсвэл асран хамгаалагч баталгаажуулж байгаа\n  • Цалинтай ажил эрхэлдэг (хагас цагаар ч болно)\n\n⚠️ Зөвхөн оюутан гэдэг тодорхойлолтоор дангаараа зээл олгохгүй. Орлогын баримт заавал шаардлагатай.\n\n💡 Хэрэв зөвхөн оюутан бол:\n  • Хамтран зээлдэгч хэрэгтэй\n  • Эсвэл цалингийн зээл авах боломжгүй\n  • Хэрэглээний жижиг зээл (100,000-500,000₮) боломжтой`;
  }
  else if (text.match(/нийгмийн даатгал|даатгал төлдөггүй|даатгалгүй|нд төлдөггүй/)) {
    reply = `📋 Нийгмийн даатгалын талаар:\n\n⚠️ Бизнесийн зээл авахад: 6 сарын данс хангалттай (нийгмийн даатгал заавал биш)\n\n✅ Нийгмийн даатгал ТӨЛДӨГГҮЙ ч зээл авч болно:\n  • Хэрэглээний зээл — орлогын бусад баримтаар\n  • Бизнесийн зээл — данс, гэрчилгээгээр\n  • Хувиараа хөдөлмөр эрхэлдэг бол — баталгаажуулсан орлого\n\n❌ Цалингийн зээлд нийгмийн даатгал ЗААВАЛ хэрэгтэй\n\n📞 Тодруулга: ${LOAN_KNOWLEDGE.phone}`;
  }
  else if (text.match(/машин|автомашин|тэрэг авах|унаа авах/)) {
    reply = `🚗 Машин худалдан авахад зориулсан зээл:\n\n💡 Хамгийн тохиромжтой: ХЭРЭГЛЭЭНИЙ ЗЭЭЛ\n\n📌 Нөхцөл:\n  💰 Дүн: 100,000 - 5,000,000₮\n  📅 Хугацаа: 3 - 24 сар\n  📊 Хүү: сарын 2.5%\n\n⚠️ Анхаарах:\n  • 5 сая төгрөгөөс дээш бол барьцаа шаардлагатай\n  • Машиныг өөрөө барьцаалж болно\n  • Орлогын баримт заавал хэрэгтэй`;
  }
  else if (text.match(/орон сууц|байр авах|гэр авах|байшин|орон сууцны зээл|ипотек/)) {
    reply = `🏠 Орон сууцны зээл:\n\n⚠️ Уучлаарай, бид одоогоор орон сууцны (ипотек) зээл олгохгүй байна.\n\n💡 Жижиг хэмжээний санхүүжилтэд:\n  • Бизнесийн зээл (50 саяд хүртэл)\n  • Засвар, тохижуулалтанд хэрэглээний зээл\n\n📞 Орон сууцны зээлийн талаар банктай холбоо барина уу.`;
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
3️⃣ Танай зээлийн бүх мэдээлэл харагдана:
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
  else {
    reply = RESPONSES.unknown;
  }

  await db.saveMessage(sessionId, 'assistant', reply, platform);
  return reply;
}

module.exports = { processMessage };