if (!process.env.PORTABLE_DATA_DIR) require('dotenv').config();

const LOAN_KNOWLEDGE = {
  orgName: process.env.ORGANIZATION_NAME || 'Манай Зээлийн Газар',
  loanTypes: [
    {
      name: 'Хэрэглээний зээл',
      amount: '100,000 - 5,000,000 ₮',
      duration: '3 - 24 сар',
      rate: 'Сарын 2.5%',
      requirements: ['18 нас хүрсэн', 'Орлогын баримт', 'Иргэний үнэмлэх'],
      process: '1-3 ажлын өдөр'
    },
    {
      name: 'Бизнесийн зээл',
      amount: '1,000,000 - 50,000,000 ₮',
      duration: '6 - 60 сар',
      rate: 'Сарын 2%',
      requirements: ['Бизнесийн гэрчилгээ', '6 сарын данс', 'Барьцаа хөрөнгө'],
      process: '3-5 ажлын өдөр'
    },
    {
      name: 'Цалингийн зээл',
      amount: '100,000 - 3,000,000 ₮',
      duration: '1 - 12 сар',
      rate: 'Сарын 2%',
      requirements: ['Ажил олгогчийн тодорхойлолт', 'Цалингийн хуудас'],
      process: '1 ажлын өдөр'
    }
  ],
  workingHours: 'Даваа-Баасан: 09:00-18:00, Бямба: 10:00-15:00',
  phone: '7711-1234',
  address: 'Улаанбаатар хот, Сүхбаатар дүүрэг',

  // ── Тусгай шалгуур ────────────────────────────
  eligibility: {
    student: {
      eligible: true,
      conditions: 'Оюутан зээл авах боломжтой ч ЭЦЭГ ЭХ эсвэл АХ ЭГЧ батлан даагч болох шаардлагатай. Зээлийн дээд хэмжээ: 1,500,000₮',
      recommend: 'Хэрэглээний зээл'
    },
    noInsurance: {
      eligible: true,
      conditions: 'Нийгмийн даатгал төлөөгүй ч тогтмол орлоготой бол зээл авч болно. Орлогын эх үүсвэрээ нотлох баримт (банкны хуулга, гэрээ г.м.) шаардлагатай.',
      recommend: 'Хэрэглээний зээл'
    },
    selfEmployed: {
      eligible: true,
      conditions: 'Хувиараа бизнес эрхэлдэг бол сүүлийн 6 сарын банкны хуулга, татварын тайлан хэрэгтэй.',
      recommend: 'Бизнесийн зээл'
    },
    badCredit: {
      eligible: false,
      conditions: 'Идэвхтэй муу зээлийн түүхтэй бол шууд татгалзана. Хуучин зээлээ хааж, 6 сарын дараа дахин хүсэлт гаргах боломжтой.',
      recommend: null
    },
    underAge: {
      eligible: false,
      conditions: '18 нас хүрээгүй иргэн зээл авах боломжгүй.',
      recommend: null
    },
    pensioner: {
      eligible: true,
      conditions: 'Тэтгэвэр авагч ахмадууд хэрэглээний зээл авах боломжтой. Тэтгэврийн картаа хуулбарлаж, нас 70-аас доош байх шаардлагатай.',
      recommend: 'Хэрэглээний зээл'
    },
    foreignCitizen: {
      eligible: false,
      conditions: 'Гадаадын иргэн зээл авах боломжгүй. Зөвхөн Монгол улсын иргэн авах боломжтой.',
      recommend: null
    }
  }
};

function buildSystemPrompt() {
  return ''; // AI-гүй үед хэрэгцээгүй
}

// ═══════════════════════════════════════════════════
// 🔄 ЗЭЭЛ СУНГАХ БОДЛОГО
// ═══════════════════════════════════════════════════
//
// ⚠️⚠️ ХАМГИЙН ЧУХАЛ АНХААРУУЛГА ⚠️⚠️
//
// Зээлийн байгууллага бүр ӨӨР дүрэмтэй:
//   • Нэг нь 30 хоног хүртэл сунгадаг
//   • Нөгөө нь 15 хоног
//   • Гурав дахь нь хугацаа хэтэрсэн бол ОГТ сунгадаггүй
//   • Дөрөв дэх нь 90 хоног хүртэл зөвшөөрдөг
//
// Тиймээс доорх тоонууд бол ЗӨВХӨН ЖИШЭЭ УТГА (fallback).
// `configured: false` байвал chatbot эдгээрийг ХЭРЭГЛЭГЧИД
// БАТЛАН ХЭЛЭХГҮЙ — "гэрээний нөхцөлөөр шалгана" гэж хэлнэ.
//
// Бодит утга дараах гурван эх сурвалжаас ирнэ (эрэмбээр):
//   1. loans хүснэгтийн `extension_eligible` талбар (хамгийн үнэн зөв)
//   2. LoanCorp API-ийн /api/organization → policies (байгууллагын дүрэм)
//   3. chatbot-ийн .env (оператор гараар тохируулсан)
//
// Ямар ч эх сурвалжаас ирээгүй бол → "мэдэхгүй" гэж хүлээн зөвшөөрнө.
// Мэдэхгүй зүйлээ мэддэг мэт хэлэх нь хэрэглэгчийг хуурсан хэрэг.

const envNum = (key) => {
  const v = parseInt(process.env[key], 10);
  return Number.isFinite(v) ? v : null;
};
const envFloat = (key) => {
  const v = parseFloat(process.env[key]);
  return Number.isFinite(v) ? v : null;
};

// Оператор .env-д тохируулсан бол тэр нь БАТАЛГААЖСАН гэж үзнэ
const envMaxOverdue = envNum('EXTENSION_MAX_OVERDUE_DAYS');

const EXTENSION_RULES = {
  // 🔑 Энэ бодлого БАТАЛГААЖСАН эсэх.
  //    false = таамаг утга, хэрэглэгчид батлан хэлж БОЛОХГҮЙ
  configured: envMaxOverdue != null,
  source: envMaxOverdue != null ? 'env' : 'default',

  maxOverdueDays: envMaxOverdue != null ? envMaxOverdue : 30,
  minDaysBeforeDue: envNum('EXTENSION_MIN_DAYS_BEFORE_DUE') ?? 5,
  monthlyInterestRate: envFloat('EXTENSION_MONTHLY_RATE') ?? 0.02,
  maxExtensionMonths: envNum('EXTENSION_MAX_MONTHS') ?? 6,
  serviceFee: envNum('EXTENSION_SERVICE_FEE') ?? 5000
};

// ═══════════════════════════════════════════════════
// 🧭 СУНГАХ БОЛОМЖТОЙ ЭСЭХИЙГ ШИЙДЭХ
// ═══════════════════════════════════════════════════
// Гурван төлөв буцаана:
//   'yes'     — сунгаж болно (баталгаатай)
//   'no'      — сунгах боломжгүй (баталгаатай)
//   'unknown' — бид ЭНЭ БАЙГУУЛЛАГЫН дүрмийг мэдэхгүй
//
// loan объект дээр `extension_eligible` талбар байвал түүнийг
// хамгийн дээд эрэмбээр авна (тухайн зээлийн бодит төлөв).
function extensionEligibility(loan, overdueDays) {
  // 1️⃣ Зээл дээрээ шууд заасан бол маргаангүй
  if (loan && typeof loan.extension_eligible === 'boolean') {
    return { status: loan.extension_eligible ? 'yes' : 'no', source: 'loan' };
  }

  const days = overdueDays != null
    ? overdueDays
    : (loan && Number(loan.overdue_days)) || 0;

  // 2️⃣ БАЙГУУЛЛАГЫН БҮРТГЭСЭН ЖУРАМ (loan_policies хүснэгт)
  //    Энэ бол хамгийн зөв эх сурвалж — байгууллага өөрөө бүртгэсэн.
  const policy = require('./policy');
  const allowed = policy.get('extension.allowedWhenOverdue');
  const maxDays = policy.get('extension.maxOverdueDays');

  // "Хугацаа хэтэрсэн бол ОГТ сунгадаггүй" гэсэн журамтай газар
  if (allowed.known && allowed.value === false && days > 0) {
    return { status: 'no', source: 'org', reason: 'overdueNotAllowed' };
  }
  if (maxDays.known) {
    return {
      status: days <= maxDays.value ? 'yes' : 'no',
      source: 'org',
      maxOverdueDays: maxDays.value
    };
  }
  if (allowed.known && allowed.value === true && days === 0) {
    return { status: 'yes', source: 'org' };
  }

  // 3️⃣ .env-ээр тохируулсан бол
  if (EXTENSION_RULES.configured) {
    return {
      status: days <= EXTENSION_RULES.maxOverdueDays ? 'yes' : 'no',
      source: EXTENSION_RULES.source,
      maxOverdueDays: EXTENSION_RULES.maxOverdueDays
    };
  }

  // 4️⃣ Дүрэм тодорхойгүй → ТААМАГЛАХГҮЙ
  return { status: 'unknown', source: 'none' };
}

// Мессежэд бичих "дээд хоног" — бодлогоос эсвэл .env-ээс
function extensionMaxOverdueDays() {
  const policy = require('./policy');
  const p = policy.get('extension.maxOverdueDays');
  if (p.known) return p.value;
  return EXTENSION_RULES.configured ? EXTENSION_RULES.maxOverdueDays : null;
}

module.exports = {
  LOAN_KNOWLEDGE,
  buildSystemPrompt,
  EXTENSION_RULES,
  extensionEligibility,
  extensionMaxOverdueDays
};