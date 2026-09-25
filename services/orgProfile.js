// ═══════════════════════════════════════════════════════════════
// 🏛️ ORG PROFILE — байгууллагын өгөгдлөөр ӨӨРИЙГӨӨ ТОХИРУУЛАХ
// ═══════════════════════════════════════════════════════════════
//
// АСУУДАЛ:
//   `knowledge/loan_info.js` дотор зээлийн бүтээгдэхүүн, хүү, хязгаар
//   ГАРААР бичигдсэн байдаг. Өөр байгууллагад залгах бүрд тэр файлыг
//   дахин бичих шаардлагатай болдог. Мөн бодит хүү өөрчлөгдөхөд
//   chatbot хуучин тоог хэлсээр байдаг — энэ нь хамгийн аюултай алдаа.
//
// ШИЙДЭЛ:
//   LoanCorp API-ийн `/api/organization` нь тухайн байгууллагын
//   БОДИТ гэрээнүүдээс бүтээгдэхүүн, хүү, дүн, хугацаа, дансыг
//   тооцоод өгдөг. Chatbot асахдаа түүнийг татаж аваад өөрийн
//   мэдлэгийн санг ШИНЭЧИЛНЭ.
//
//   Үр дүн: нэг chatbot-ыг ямар ч зээлийн байгууллагад залгахад
//   тэр байгууллагын тоо баримтаар ярьж эхэлнэ.
//
// ⚠️ АЮУЛГҮЙ БАЙДАЛ:
//   • API холбогдохгүй бол хуучин (үндсэн) мэдлэг хэвээр ажиллана
//   • Итгэл багатай өгөгдлийг (5-аас цөөн гэрээ) хэрэглэхгүй
//   • Утга буруу (хүү 0 эсвэл 50%) байвал алгасна
//   • Бүх өөрчлөлт логт бичигдэнэ — юу яагаад өөрчлөгдсөн нь ил
// ═══════════════════════════════════════════════════════════════

const { LOAN_KNOWLEDGE, EXTENSION_RULES } = require('../knowledge/loan_info');
const calc = require('../knowledge/calculator');
const policy = require('../knowledge/policy');

const REFRESH_MS = parseInt(process.env.ORG_REFRESH_MS) || 30 * 60 * 1000;  // 30 мин

// Анхны (хатуу кодтой) утгуудыг хадгална — API унтарвал буцаж болно
const DEFAULTS = JSON.parse(JSON.stringify({
  orgName: LOAN_KNOWLEDGE.orgName,
  phone: LOAN_KNOWLEDGE.phone,
  address: LOAN_KNOWLEDGE.address,
  workingHours: LOAN_KNOWLEDGE.workingHours,
  loanTypes: LOAN_KNOWLEDGE.loanTypes
}));

const state = {
  applied: false,
  lastSync: null,
  lastError: null,
  source: 'defaults',       // 'defaults' | 'loancorp'
  changes: [],              // юу өөрчлөгдсөн бэ (админд харуулна)
  raw: null                 // API-аас ирсэн бүтэн хариу
};

// ── Итгэж болох утга мөн эсэх ────────────────────────────────
// Бодит бус тоо мэдлэгийн санд орвол chatbot худал ярина.
function isSaneProduct(p) {
  if (!p || !p.name) return false;
  if (!p.amount || !(p.amount.max > 0)) return false;
  if (p.amount.min < 0 || p.amount.min > p.amount.max) return false;
  if (!p.duration || !(p.duration.max > 0) || p.duration.max > 360) return false;
  // Сарын хүү 0.1% — 10% хооронд байх нь бодитой
  if (!(p.monthlyRate > 0.001 && p.monthlyRate < 0.10)) return false;
  return true;
}

function fmtMoney(n) {
  return Number(n || 0).toLocaleString('en-US') + ' ₮';
}

// API-ийн бүтээгдэхүүнийг loan_info.js-ийн хэлбэрт хөрвүүлнэ
function toKnowledgeProduct(p, existing) {
  // Шаардлагыг API мэдэхгүй тул хуучин тодорхойлолтоос авна.
  // Нэрээр нь тааруулж хайна (жишээ: "Хэрэглээний зээл")
  const match = existing.find(e =>
    e.name.toLowerCase().includes(String(p.name).toLowerCase().split(' ')[0]) ||
    String(p.name).toLowerCase().includes(e.name.toLowerCase().split(' ')[0])
  );

  // ⚠️ ХЭТ ЕРӨНХИЙЛӨХӨӨС СЭРГИЙЛЭХ:
  //    Хэрэв бүх гэрээ ЯГ ижил хугацаатай бол (жишээ: бүгд 12 сар),
  //    энэ нь "бид зөвхөн 12 сарын зээл олгодог" гэсэн БОДЛОГО биш,
  //    зүгээр л одоогийн өгөгдөл ийм байгаа гэсэн үг. Ганц ажигласан
  //    утгыг хязгаар болгон зарлавал chatbot худал хязгаарлалт хэлнэ.
  //    Ийм тохиолдолд хуучин (гараар тодорхойлсон) мужийг хадгална.
  const uniformDuration = p.duration.min === p.duration.max;
  const uniformAmount = p.amount.min === p.amount.max;

  return {
    name: p.name,
    amount: uniformAmount && match
      ? match.amount
      : `${fmtMoney(p.amount.min)} - ${fmtMoney(p.amount.max)}`,
    duration: uniformDuration && match
      ? match.duration
      : `${p.duration.min} - ${p.duration.max} сар`,
    rate: `Сарын ${(p.monthlyRate * 100).toFixed(1)}%`,
    requirements: (match && match.requirements) || ['Иргэний үнэмлэх', 'Орлогын баримт'],
    process: (match && match.process) || '1-3 ажлын өдөр',
    // Энэ бүтээгдэхүүн хэдэн бодит гэрээнээс гарсан бэ
    _contracts: p.contracts,
    _confidence: p.confidence
  };
}

// ═══════════════════════════════════════════════════════════════
// МЭДЛЭГИЙН САНГ ШИНЭЧЛЭХ
// ═══════════════════════════════════════════════════════════════
// ⚠️ LOAN_KNOWLEDGE объектыг ОРЛУУЛАХГҮЙ, дотоод талбарыг нь
//    мутаци хийнэ. Учир нь бусад модулиуд түүнийг require-ээр
//    аваад лавлагаагаа хадгалсан байдаг.
function applyProfile(profile) {
  const changes = [];

  // ── 1. Байгууллагын үндсэн мэдээлэл ──
  const org = profile.organization || {};
  for (const [apiKey, ourKey, label] of [
    ['name', 'orgName', 'Нэр'],
    ['phone', 'phone', 'Утас'],
    ['address', 'address', 'Хаяг'],
    ['workingHours', 'workingHours', 'Ажлын цаг']
  ]) {
    if (org[apiKey] && org[apiKey] !== LOAN_KNOWLEDGE[ourKey]) {
      changes.push(`${label}: "${LOAN_KNOWLEDGE[ourKey]}" → "${org[apiKey]}"`);
      LOAN_KNOWLEDGE[ourKey] = org[apiKey];
    }
  }

  // ── 2. Зээлийн бүтээгдэхүүнүүд ──
  // Итгэл багатай (цөөн гэрээтэй) бүтээгдэхүүнийг оруулахгүй —
  // нэг санамсаргүй гэрээнээс болж бүх хариулт гажихаас сэргийлнэ.
  const usable = (profile.products || [])
    .filter(p => p.confidence !== 'low')
    .filter(isSaneProduct);

  const rejected = (profile.products || []).length - usable.length;

  if (usable.length) {
    const before = LOAN_KNOWLEDGE.loanTypes.map(l => `${l.name} (${l.rate})`).join(', ');
    LOAN_KNOWLEDGE.loanTypes = usable.map(p => toKnowledgeProduct(p, DEFAULTS.loanTypes));
    const after = LOAN_KNOWLEDGE.loanTypes.map(l => `${l.name} (${l.rate})`).join(', ');
    if (before !== after) {
      changes.push(`Бүтээгдэхүүн: ${usable.length}ш шинэчлэгдэв\n     өмнө: ${before}\n     одоо: ${after}`);
    }
    // Тооцоолуур бүтээгдэхүүний хүснэгтээ ачаалалтдаа бэлдсэн байдаг
    // тул дахин угсрахыг хэлнэ
    if (typeof calc.rebuild === 'function') calc.rebuild();
  }

  // ── 3. Аль банкуудаар төлбөр хүлээж авдаг вэ ──
  // ⚠️ ЗӨВХӨН банкны НЭР. Дансны дугаар нь зээл тус бүрд өөр тул
  //    хэрэглэгч өөрийгөө баталгаажуулсны дараа л ӨӨРИЙНХӨӨ зээлээс
  //    харна. Ерөнхий хариултад данс бичих нь бусдын данс руу
  //    төлбөр хийлгэх аюултай.
  if (profile.banks && profile.banks.length) {
    const banks = profile.banks.map(b => b.bank).filter(Boolean);
    if (banks.length) {
      LOAN_KNOWLEDGE.paymentBanks = banks;
      changes.push(`Төлбөр хүлээн авдаг банк: ${banks.join(', ')}`);
    }
  }

  // ── 3.4 📜 БАЙГУУЛЛАГЫН БҮХ ДҮРЭМ ЖУРАМ ──
  // 🔑 ЭНЭ БОЛ ХАМГИЙН ЧУХАЛ ХЭСЭГ:
  //    LoanCorp-оос ирсэн `rules` объект нь тухайн байгууллагын
  //    БОДИТ журам. Түүнийг policy сан руу буулгаснаар chatbot-ийн
  //    БҮХ хариулт (данс, хүү, алданги, нас, орлого, барьцаа…)
  //    тэр байгууллагын дүрмээр шинэчлэгдэнэ.
  //
  //    Бүртгэгдээгүй дүрмүүд `default` хэвээр үлдэж, chatbot
  //    тэдгээрийг БАТЛАН ХЭЛЭХГҮЙ — "гэрээ, журмаас тодруулна" гэнэ.
  // ⚠️ Зам: policies.rules (organization.js доторх derivePolicies-ийн үр дүн
  //    `policies` талбар дор орно). Хавтгай `profile.rules`-ийг ч дэмжинэ.
  const orgRules = (profile.policies && profile.policies.rules) || profile.rules;
  if (orgRules && Object.keys(orgRules).length) {
    const appliedRules = policy.applyOrgPolicies(orgRules);
    if (appliedRules.length) {
      const detail = appliedRules
        .map(r => '     ' + r.label + ' = ' + JSON.stringify(r.to))
        .join('\n');
      changes.push('Байгууллагын журам: ' + appliedRules.length + ' дүрэм хэрэгжив\n' + detail);
    }
  }
  const rulesMeta = (profile.policies && profile.policies.rulesMeta) || profile.rulesMeta;
  if (rulesMeta) {
    const m = rulesMeta;
    const missing = (m.available || 0) - (m.configured || 0);
    if (missing > 0) {
      changes.push(`ℹ️ ${missing}/${m.available} дүрэм бүртгэгдээгүй — chatbot тэдгээрийг таамаглахгүй`);
    }
  }

  // ── 3.5 📜 БАЙГУУЛЛАГЫН ДҮРЭМ (сунгалт) ──
  // ⚠️ Энэ бол хамгийн эмзэг хэсэг: "сунгах боломжтой юу?" гэсэн
  //    асуултад буруу хариулах нь хэрэглэгчийн бодит боломжийг
  //    алдуулж болзошгүй. Тиймээс ЗӨВХӨН байгууллага тодорхой
  //    тохируулсан үед л батлан хэлнэ.
  const pol = profile.policies && profile.policies.extension;
  if (pol && pol.configured) {
    const before = EXTENSION_RULES.maxOverdueDays;
    if (pol.maxOverdueDays != null) EXTENSION_RULES.maxOverdueDays = pol.maxOverdueDays;
    if (pol.maxMonths != null) EXTENSION_RULES.maxExtensionMonths = pol.maxMonths;
    if (pol.monthlyRate != null) EXTENSION_RULES.monthlyInterestRate = pol.monthlyRate;
    if (pol.serviceFee != null) EXTENSION_RULES.serviceFee = pol.serviceFee;
    // Хугацаа хэтэрсэн үед огт сунгадаггүй байгууллага бол 0 хоног
    if (pol.allowedWhenOverdue === false) EXTENSION_RULES.maxOverdueDays = 0;

    EXTENSION_RULES.configured = true;
    EXTENSION_RULES.source = 'organization';
    changes.push(`Сунгалтын дүрэм: хэтэрсэн зээлийг ${EXTENSION_RULES.maxOverdueDays} хоног хүртэл сунгана` +
      (before !== EXTENSION_RULES.maxOverdueDays ? ` (өмнө ${before})` : ''));
  } else if (pol) {
    // Байгууллага тохируулаагүй → БАТЛАН ХЭЛЭХГҮЙ горимд үлдэнэ
    EXTENSION_RULES.configured = false;
    EXTENSION_RULES.source = 'unknown';
    changes.push('⚠️ Сунгалтын дүрэм тохируулагдаагүй — chatbot "гэрээний нөхцөлөөр шалгана" гэж хариулна');
  }

  // ── 4. Хэмжээ, эрсдэлийн зураглал ──
  if (profile.stats) LOAN_KNOWLEDGE.orgStats = profile.stats;
  if (profile.capabilities) LOAN_KNOWLEDGE.capabilities = profile.capabilities;
  if (profile.branches && profile.branches.length) {
    LOAN_KNOWLEDGE.branches = profile.branches;
  }

  state.applied = true;
  state.lastSync = new Date().toISOString();
  state.source = 'loancorp';
  state.changes = changes;
  state.raw = profile;

  console.log('🏛️  Байгууллагын мэдээллээр тохируулагдлаа' +
    (rejected ? ` (${rejected} бүтээгдэхүүн итгэл багатай тул алгаслаа)` : ''));
  if (changes.length) {
    for (const c of changes) console.log('   • ' + c);
  } else {
    console.log('   • Өөрчлөлт алга — одоогийн тохиргоо бодит өгөгдөлтэй таарч байна');
  }

  return changes;
}

// ═══════════════════════════════════════════════════════════════
// ТАТАХ
// ═══════════════════════════════════════════════════════════════
async function sync() {
  // API-гүй горимд ажиллаж байвал оролдох шаардлагагүй
  if (process.env.USE_REAL_API !== 'true') {
    state.source = 'defaults';
    return { ok: false, reason: 'USE_REAL_API идэвхгүй' };
  }

  try {
    const loancorp = require('./loancorpClient');
    const profile = await loancorp.getOrganizationProfile();
    if (!profile) {
      state.lastError = 'Хоосон хариу';
      return { ok: false, reason: 'Хоосон хариу' };
    }
    // ⚠️ ЭВДЭРСЭН профайлыг ХЭРЭГЛЭХГҮЙ. LoanCorp-ийн DB түр доголдоход
    //    profile.degraded=true, products=[] ирдэг — үүнийг хэрэглэвэл
    //    бот өөрийн мэддэг бүтээгдэхүүнээ "байхгүй" гэж мартаж,
    //    харилцагчид худал ярина. Хуучин (сүүлийн бүтэн) мэдээллээрээ
    //    үргэлжилж, дараагийн sync-д дахин оролдоно.
    if (profile.degraded) {
      state.lastError = 'Эх сурвалж дутуу (degraded): ' +
        (profile.degradedSections || []).join(', ');
      console.warn('⚠️ Байгууллагын профайл дутуу ирлээ — хуучин мэдээллээ хадгалав:',
        state.lastError);
      return { ok: false, reason: 'degraded' };
    }
    const changes = applyProfile(profile);
    state.lastError = null;
    return { ok: true, changes };
  } catch (err) {
    // ⚠️ Алдаа гарсан ч chatbot ажиллана — үндсэн мэдлэгээрээ
    state.lastError = err.message;
    console.error('⚠️ Байгууллагын мэдээлэл татаж чадсангүй (үндсэн тохиргоогоор үргэлжилнэ):', err.message);
    return { ok: false, reason: err.message };
  }
}

let timer = null;

async function start() {
  await sync();
  if (!timer && process.env.USE_REAL_API === 'true') {
    timer = setInterval(() => sync().catch(() => {}), REFRESH_MS);
    if (timer.unref) timer.unref();
  }
}

// Үндсэн тохиргоо руу буцаах (тестэд, эсвэл буруу өгөгдөл ирвэл)
function resetToDefaults() {
  LOAN_KNOWLEDGE.orgName = DEFAULTS.orgName;
  LOAN_KNOWLEDGE.phone = DEFAULTS.phone;
  LOAN_KNOWLEDGE.address = DEFAULTS.address;
  LOAN_KNOWLEDGE.workingHours = DEFAULTS.workingHours;
  LOAN_KNOWLEDGE.loanTypes = JSON.parse(JSON.stringify(DEFAULTS.loanTypes));
  delete LOAN_KNOWLEDGE.paymentBanks;
  delete LOAN_KNOWLEDGE.orgStats;
  delete LOAN_KNOWLEDGE.capabilities;
  delete LOAN_KNOWLEDGE.branches;
  if (typeof calc.rebuild === 'function') calc.rebuild();
  policy.reset();
  state.applied = false;
  state.source = 'defaults';
  state.changes = [];
}

function status() {
  return {
    source: state.source,
    applied: state.applied,
    lastSync: state.lastSync,
    lastError: state.lastError,
    changes: state.changes,
    products: LOAN_KNOWLEDGE.loanTypes.map(l => ({
      name: l.name, amount: l.amount, duration: l.duration, rate: l.rate,
      contracts: l._contracts, confidence: l._confidence
    })),
    organization: {
      name: LOAN_KNOWLEDGE.orgName,
      phone: LOAN_KNOWLEDGE.phone,
      address: LOAN_KNOWLEDGE.address,
      workingHours: LOAN_KNOWLEDGE.workingHours
    },
    stats: LOAN_KNOWLEDGE.orgStats || null,
    capabilities: LOAN_KNOWLEDGE.capabilities || null
  };
}

module.exports = { start, sync, applyProfile, resetToDefaults, status, DEFAULTS, isSaneProduct };
