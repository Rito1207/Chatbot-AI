// ═══════════════════════════════════════════════════════════════
// 🧮 ЗЭЭЛИЙН ТООЦООЛУУР
// ═══════════════════════════════════════════════════════════════
//
// Chatbot-ийг "бодож чаддаг" болгодог хэсэг. Хэрэглэгч:
//   "3 сая 12 сараар авбал сард хэд төлөх вэ?"
// гэж асуухад бодит тоо гаргаж, ойлгомжтой тайлбарлана.
//
// 📐 Тооцооны арга:
//   Байгууллагын дүрэм: "Сарын хүү = Үлдэгдэл × хүү"
//   → Энэ нь БУУРАХ ҮЛДЭГДЛИЙН арга (equal principal).
//     Үндсэн төлбөр тогтмол, хүү сар бүр буурна.
//   Харьцуулалтад ТЭНЦҮҮ ТӨЛБӨРИЙН (annuity) аргыг мөн тооцно.
//
// ⚠️ Тоог ЗОХИОХГҮЙ. Бүх хүү, хязгаар нь loan_info.js-ээс ирнэ.
// ═══════════════════════════════════════════════════════════════

const { LOAN_KNOWLEDGE } = require('./loan_info');

// ── Туслах: мөнгө форматлах ──────────────────────────────────
function mnt(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US') + '₮';
}

// "100,000 - 5,000,000 ₮" → { min: 100000, max: 5000000 }
function parseRange(str) {
  const nums = String(str).match(/[\d,]+/g) || [];
  const vals = nums.map(s => parseInt(s.replace(/,/g, ''), 10)).filter(n => n > 0);
  if (vals.length < 2) return { min: vals[0] || 0, max: vals[0] || 0 };
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

// "Сарын 2.5%" → 0.025
function parseRate(str) {
  const m = String(str).match(/(\d+[.,]?\d*)\s*%/);
  if (!m) return 0.025;
  const pct = parseFloat(m[1].replace(',', '.'));
  return /жил/i.test(str) ? pct / 100 / 12 : pct / 100;
}

// "3 - 24 сар" → { min: 3, max: 24 }
function parseDuration(str) {
  const nums = (String(str).match(/\d+/g) || []).map(Number);
  if (!nums.length) return { min: 1, max: 24 };
  if (nums.length === 1) return { min: 1, max: nums[0] };
  const scale = /жил/i.test(str) ? 12 : 1;
  return { min: Math.min(...nums) * scale, max: Math.max(...nums) * scale };
}

// ── Бүтээгдэхүүнийг бэлэн бүтэц болгож задлах ────────────────
// ⚠️ Энэ хүснэгт LOAN_KNOWLEDGE-ээс УРЬДЧИЛАН тооцоологддог тул
//    байгууллагын бодит өгөгдөл ирж мэдлэгийн сан шинэчлэгдэхэд
//    ЗААВАЛ дахин угсрах ёстой (services/orgProfile.js дуудна).
//    Эс бөгөөс chatbot хуучин хүүгээр тооцоо хийсээр байна.
const PRODUCTS = [];

function rebuild() {
  PRODUCTS.length = 0;
  for (const l of LOAN_KNOWLEDGE.loanTypes) {
    PRODUCTS.push({
      name: l.name,
      amount: parseRange(l.amount),
      duration: parseDuration(l.duration),
      monthlyRate: parseRate(l.rate),
      rateLabel: l.rate,
      requirements: l.requirements,
      process: l.process
    });
  }
  return PRODUCTS;
}
rebuild();

// Нэр эсвэл түлхүүр үгээр бүтээгдэхүүн олох
function findProduct(hint) {
  if (!hint) return null;
  const h = String(hint).toLowerCase();
  return PRODUCTS.find(p => {
    const n = p.name.toLowerCase();
    return n.includes(h) || h.includes(n.split(' ')[0]);
  }) || null;
}

// Дүн + хугацаанд ТААРАХ бүтээгдэхүүнийг сонгох.
// Хэрэглэгч төрлөө хэлээгүй үед "аль нь тохирох вэ" гэдгийг бид бодно.
function pickProduct(amount, months, hint) {
  const hinted = findProduct(hint);
  if (hinted) return hinted;

  const fits = PRODUCTS.filter(p =>
    (!amount || (amount >= p.amount.min && amount <= p.amount.max)) &&
    (!months || (months >= p.duration.min && months <= p.duration.max))
  );
  // ⚠️ Хамгийн хямд хүүтэйг сонговол Бизнесийн зээл (барьцаа+гэрчилгээ
  //    шаарддаг) байнга ялдаг байв. Хэрэглэгч төрлөө хэлээгүй үед
  //    loan_info.js доторх ДАРААЛЛААР нь буюу хамгийн хүртээмжтэйг
  //    (Хэрэглээний зээл) сонгоно. Хямд хувилбарыг тусад нь дурдана.
  if (fits.length) return fits[0];
  // Юу ч таарахгүй бол дүнд хамгийн ойрыг нь
  if (amount) {
    return PRODUCTS.reduce((best, p) => {
      const d = amount > p.amount.max ? amount - p.amount.max : p.amount.min - amount;
      const bd = amount > best.amount.max ? amount - best.amount.max : best.amount.min - amount;
      return d < bd ? p : best;
    });
  }
  return PRODUCTS[0];
}

// ═══════════════════════════════════════════════════════════════
// 📐 ТООЦООНЫ ЦӨМ
// ═══════════════════════════════════════════════════════════════

// Буурах үлдэгдлийн арга (байгууллагын үндсэн арга)
//   Үндсэн төлбөр = дүн / сар (тогтмол)
//   Сарын хүү     = тухайн сарын үлдэгдэл × хүү (буурна)
function equalPrincipal(amount, months, monthlyRate) {
  const principalPart = amount / months;
  const schedule = [];
  let balance = amount;
  let totalInterest = 0;

  for (let m = 1; m <= months; m++) {
    const interest = balance * monthlyRate;
    totalInterest += interest;
    schedule.push({
      month: m,
      principal: principalPart,
      interest,
      payment: principalPart + interest,
      balanceAfter: balance - principalPart
    });
    balance -= principalPart;
  }

  return {
    method: 'equalPrincipal',
    firstPayment: schedule[0].payment,
    lastPayment: schedule[schedule.length - 1].payment,
    averagePayment: (amount + totalInterest) / months,
    totalInterest,
    totalPayment: amount + totalInterest,
    schedule
  };
}

// Тэнцүү төлбөрийн арга (annuity) — сар бүр ижил дүн
//   PMT = P × i / (1 − (1+i)^(−n))
function annuity(amount, months, monthlyRate) {
  let payment;
  if (monthlyRate === 0) {
    payment = amount / months;
  } else {
    payment = (amount * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
  }
  const totalPayment = payment * months;
  return {
    method: 'annuity',
    payment,
    firstPayment: payment,
    lastPayment: payment,
    averagePayment: payment,
    totalInterest: totalPayment - amount,
    totalPayment
  };
}

// ── Үндсэн тооцоо: хоёр аргаар зэрэг ─────────────────────────
function calculate(amount, months, opts = {}) {
  const product = opts.product || pickProduct(amount, months, opts.hint);
  const rate = opts.monthlyRate != null ? opts.monthlyRate : product.monthlyRate;

  const warnings = [];
  if (amount < product.amount.min) {
    warnings.push(`${product.name}-ийн доод хэмжээ ${mnt(product.amount.min)} тул тооцоог ойролцоогоор гаргалаа.`);
  }
  if (amount > product.amount.max) {
    warnings.push(`${product.name}-ийн дээд хэмжээ ${mnt(product.amount.max)}. Илүү их дүн авахад барьцаа эсвэл өөр бүтээгдэхүүн шаардлагатай.`);
  }
  if (months > product.duration.max) {
    warnings.push(`${product.name}-ийн дээд хугацаа ${product.duration.max} сар.`);
  }
  if (months < product.duration.min) {
    warnings.push(`${product.name}-ийн доод хугацаа ${product.duration.min} сар.`);
  }

  // Илүү хямд хүүтэй, мөн тохирох өөр бүтээгдэхүүн байвал дурдана
  const cheaper = PRODUCTS.filter(p =>
    p !== product &&
    p.monthlyRate < product.monthlyRate &&
    (!amount || (amount >= p.amount.min && amount <= p.amount.max)) &&
    (!months || (months >= p.duration.min && months <= p.duration.max))
  );

  return {
    amount,
    months,
    product,
    cheaper,
    monthlyRate: rate,
    ratePercent: (rate * 100).toFixed(1),
    declining: equalPrincipal(amount, months, rate),
    equal: annuity(amount, months, rate),
    warnings
  };
}

// ── Төлөх чадвар: цалингаас хамаарч хэдэн төгрөг авч болох вэ ──
// Дүрэм: сарын төлбөр цалингийн 50%-иас хэтрэхгүй
const DTI_RATIO = 0.5;

function affordability(income, months = 12, opts = {}) {
  const maxPayment = income * DTI_RATIO;
  const product = opts.product || pickProduct(null, months, opts.hint);
  const rate = product.monthlyRate;

  // Буурах үлдэгдлийн эхний төлбөр хамгийн өндөр байдаг тул
  // түүгээр хязгаарыг тодорхойлно:  P/n + P×i ≤ maxPayment
  const maxByDeclining = maxPayment / (1 / months + rate);
  // Annuity-гаар:  P = PMT × (1 − (1+i)^−n) / i
  const maxByAnnuity = rate === 0
    ? maxPayment * months
    : maxPayment * (1 - Math.pow(1 + rate, -months)) / rate;

  const cap = Math.min(product.amount.max, Math.floor(maxByDeclining / 10000) * 10000);

  return {
    income,
    months,
    maxMonthlyPayment: maxPayment,
    maxLoanDeclining: maxByDeclining,
    maxLoanAnnuity: maxByAnnuity,
    recommended: Math.max(0, cap),
    product,
    limitedByProduct: maxByDeclining > product.amount.max
  };
}

// ── Эрт хаахад хэр хэмнэх вэ ─────────────────────────────────
function earlyPayoffSaving(balance, remainingMonths, monthlyRate) {
  // Хэвийн үргэлжилбэл төлөх байсан хүү
  const asPlanned = equalPrincipal(balance, remainingMonths, monthlyRate).totalInterest;
  // Өнөөдөр хаавал зөвхөн энэ сарын хүү
  const ifClosedNow = balance * monthlyRate;
  return {
    balance,
    remainingMonths,
    interestIfContinue: asPlanned,
    interestIfCloseNow: ifClosedNow,
    saving: Math.max(0, asPlanned - ifClosedNow),
    totalToClose: balance + ifClosedNow
  };
}

// ── Алданги — ЗӨВХӨН байгууллагын бүртгэсэн дүрмээс ───────────
// ⚠️ ЭНД ӨМНӨ НЬ ХАТУУ БИЧСЭН ШАТЛАЛ БАЙВ:
//    "1-7 хоног алдангигүй, 8-30: 0.5%/өдөр, 31+: 1%/өдөр"
//    Энэ бол яг л эзний шүүмжилсэн "эхний 7 хоногт алданги
//    тооцогддоггүй" гэсэн ЗОХИОМОЛ дүрэм — Монголын бүх зээлийн
//    газарт үнэн БИШ. Одоо: байгууллага penalty.dailyRate дүрмээ
//    бүртгэсэн үед л тооцно; үгүй бол known:false — таамаглахгүй.
//    (LoanCorp API мөн loan.penalty талбараар бэлэн тооцоог өгдөг
//    болсон — тэр нь хамгийн найдвартай эх сурвалж.)
function penalty(overdueDays, baseAmount) {
  const policy = require('./policy');
  const rate = policy.get('penalty.dailyRate');
  const grace = policy.get('penalty.graceDays');

  if (!rate.known || rate.value == null) {
    return {
      known: false,
      overdueDays,
      total: null,
      parts: [],
      note: 'Алдангийн хувь байгууллагын дүрэмд бүртгэгдээгүй — гэрээнээс шалгана'
    };
  }

  const graceDays = grace.known && grace.value != null ? Number(grace.value) : 0;
  const chargeDays = Math.max(0, overdueDays - graceDays);
  const total = Math.round(baseAmount * Number(rate.value) * chargeDays);

  return {
    known: true,
    overdueDays,
    graceDays,
    chargeDays,
    dailyRate: Number(rate.value),
    baseAmount,
    total,
    parts: chargeDays > 0
      ? [{ days: chargeDays, rule: (Number(rate.value) * 100) + '%/өдөр', amount: total }]
      : []
  };
}

// ── Сунгалтын өртөг ──────────────────────────────────────────
function extensionCost(principal, months, rules) {
  const r = rules || { monthlyInterestRate: 0.02, serviceFee: 5000 };
  const monthlyInterest = Math.round(principal * r.monthlyInterestRate);
  const totalInterest = monthlyInterest * months;
  return {
    months,
    monthlyInterest,
    totalInterest,
    serviceFee: r.serviceFee,
    upfront: totalInterest + r.serviceFee
  };
}

// ═══════════════════════════════════════════════════════════════
// 💬 ХАРИУЛТ ЗОХИОХ — хүн шиг тайлбарлана
// ═══════════════════════════════════════════════════════════════

function explainCalculation(calc) {
  const { amount, months, product, declining, equal, ratePercent, warnings } = calc;

  let out = `🧮 ${mnt(amount)} зээлийг ${months} сараар авбал:\n\n`;
  out += `📦 Тохирох бүтээгдэхүүн: ${product.name} (сарын ${ratePercent}%)\n`;
  out += `━━━━━━━━━━━━━━━━━━━━\n\n`;

  out += `📉 Буурах үлдэгдлийн аргаар (манай үндсэн арга):\n`;
  out += `   • 1-р сар: ${mnt(declining.firstPayment)}\n`;
  out += `   • Сүүлийн сар: ${mnt(declining.lastPayment)}\n`;
  out += `   • Дунджаар: ${mnt(declining.averagePayment)}/сар\n`;
  out += `   • Нийт хүү: ${mnt(declining.totalInterest)}\n`;
  out += `   • Нийт төлөх: ${mnt(declining.totalPayment)}\n\n`;

  out += `📊 Тэнцүү төлбөрийн аргаар (сонголтоор):\n`;
  out += `   • Сар бүр: ${mnt(equal.payment)}\n`;
  out += `   • Нийт хүү: ${mnt(equal.totalInterest)}\n`;
  out += `   • Нийт төлөх: ${mnt(equal.totalPayment)}\n\n`;

  out += `💡 Товчхондоо: ${mnt(amount)} авахад нийтдээ ойролцоогоор `;
  out += `${mnt(declining.totalInterest)} хүү төлнө гэсэн үг.\n`;

  if (calc.cheaper && calc.cheaper.length) {
    const c = calc.cheaper[0];
    const alt = calculate(amount, months, { product: c });
    out += `\n💵 Хэрэв та ${c.name}-ийн шаардлагыг (${c.requirements.join(', ')}) хангадаг бол `;
    out += `хүү нь сарын ${(c.monthlyRate * 100).toFixed(1)}% — нийт хүү ${mnt(alt.declining.totalInterest)} болж `;
    out += `${mnt(declining.totalInterest - alt.declining.totalInterest)} хэмнэнэ.\n`;
  }

  if (warnings.length) {
    out += `\n⚠️ Анхаарах:\n${warnings.map(w => `  • ${w}`).join('\n')}\n`;
  }

  out += `\n📌 Энэ бол урьдчилсан тооцоо. Эцсийн нөхцөл таны орлого, зээлийн түүхээс хамаарна.`;
  return out;
}

function explainAffordability(aff) {
  let out = `💰 ${mnt(aff.income)} сарын орлоготой бол:\n\n`;
  out += `📊 Сарын төлбөрийн дээд хэмжээ: ${mnt(aff.maxMonthlyPayment)}\n`;
  out += `   (Орлогын 50%-иас хэтрэхгүй байх нь эрүүл зарчим)\n\n`;
  out += `✅ ${aff.months} сарын хугацаатай бол ойролцоогоор `;
  out += `${mnt(aff.recommended)} хүртэлх зээл авах боломжтой.\n\n`;
  out += `📦 Тохирох бүтээгдэхүүн: ${aff.product.name} (сарын ${(aff.product.monthlyRate * 100).toFixed(1)}%)\n`;

  if (aff.limitedByProduct) {
    out += `\n💡 Таны орлого үүнээс их дүнг ч даах чадвартай — гэхдээ ${aff.product.name}-ийн дээд хязгаар ${mnt(aff.product.amount.max)} юм.\n`;
  }
  out += `\n📌 Энэ бол урьдчилсан тооцоо. Одоо байгаа өр төлбөр байвал дүн багасна.`;
  return out;
}

function explainPenalty(p) {
  if (p.overdueDays <= 7) {
    return `✅ ${p.overdueDays} хоногийн хоцролт — эхний 7 хоногт алданги тооцогдохгүй.\n\n💡 Яг одоо төлчихвөл ямар ч нэмэлт зардалгүй өнгөрнө.`;
  }
  let out = `⚠️ ${p.overdueDays} хоног хэтэрсэн тохиолдолд:\n\n`;
  for (const part of p.parts) {
    out += `  • ${part.days} хоног × ${part.rule} = ${mnt(part.amount)}\n`;
  }
  out += `\n🎯 Нийт алданги: ${mnt(p.total)}\n`;
  out += `   (${mnt(p.paymentAmount)} төлбөрөөс тооцсон)\n\n`;
  out += `💡 Алданги өдөр бүр өснө. Бүтэн төлж чадахгүй байсан ч ХЭСЭГЧЛЭН төлөх нь алдангийг багасгана.`;
  return out;
}

module.exports = {
  PRODUCTS, DTI_RATIO, rebuild,
  mnt, findProduct, pickProduct,
  equalPrincipal, annuity, calculate,
  affordability, earlyPayoffSaving, penalty, extensionCost,
  explainCalculation, explainAffordability, explainPenalty
};
