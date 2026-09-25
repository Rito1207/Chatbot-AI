// ═══════════════════════════════════════════════════════════════
// 📜 POLICY — БҮХ ДҮРЭМ ЖУРМЫН НЭГДСЭН САН
// ═══════════════════════════════════════════════════════════════
//
// ЗОРИЛГО:
//   Chatbot-ийн хэлдэг БҮХ тоо, нөхцөл, дүрэм энд төвлөрнө.
//   Ингэснээр loanCorpAPI байгууллагын бодит серверт холбогдоход
//   тэр байгууллагын журам ирж, chatbot-ийн БҮХ хариулт
//   автоматаар шинэчлэгдэнэ.
//
// ───────────────────────────────────────────────────────────────
// 🥇 ЭХ СУРВАЛЖИЙН ЭРЭМБЭ (дээрээс доош)
//
//   1. loan     — тухайн зээлийн бичилт дээрх утга (хамгийн үнэн)
//   2. org      — LoanCorp API-аас ирсэн байгууллагын журам
//   3. env      — оператор .env-д гараар тохируулсан
//   4. default  — жишээ/демо утга ⚠️ БАТЛАН ХЭЛЭХГҮЙ
//
// ⚠️ `default` эх сурвалжтай утгыг chatbot харилцагчид БАТЛАН
//    хэлэхгүй. Оронд нь "гэрээ/журмаас шалгана" гэж хариулна.
//    Учир нь зээлийн байгууллага бүр өөр журамтай — мэдэхгүй
//    зүйлээ мэддэг мэт хэлэх нь хэрэглэгчийг хуурсан хэрэг.
//
// ───────────────────────────────────────────────────────────────
// 💡 Демо утгууд ХЭВЭЭР үлдэнэ. Байгууллага холбогдоогүй үед
//    систем ажиллаж, тест давж байх ёстой. Ялгаа нь зөвхөн
//    "энэ утга баталгаатай юу?" гэдэгт л байна.
// ═══════════════════════════════════════════════════════════════

// ── Туслах: env-ээс унших ────────────────────────────────────
const envNum = (k) => {
  const v = parseFloat(process.env[k]);
  return Number.isFinite(v) ? v : undefined;
};
const envBool = (k) => {
  const v = process.env[k];
  if (v === undefined || v === '') return undefined;
  return v === 'true' || v === '1';
};
const envList = (k) => {
  const v = process.env[k];
  if (!v) return undefined;
  return v.split(/\s*[;,]\s*/).filter(Boolean);
};

// ═══════════════════════════════════════════════════════════════
// 📋 БОДЛОГЫН БҮРТГЭЛ
// ═══════════════════════════════════════════════════════════════
// Талбар бүр:
//   default   — демо утга (тест, танилцуулгад ажиллана)
//   env       — .env түлхүүр (байвал `env` эх сурвалж болно)
//   label     — админд харагдах нэр
//   critical  — буруу байвал хэрэглэгчид ХОР УЧРУУЛАХ эсэх

const REGISTRY = {
  // ── 💳 ТӨЛБӨР ХҮЛЭЭН АВАХ ДАНС ──
  // ⚠️⚠️ ХАМГИЙН АЮУЛТАЙ ТАЛБАР: буруу данс заавал хэрэглэгч
  //      мөнгөө өөр хүн рүү шилжүүлнэ. Байгууллагаас ирээгүй бол
  //      chatbot данс ОГТ хэлэхгүй.
  'payment.accounts': {
    default: null,          // ⚠️ Демо данс ЗОРИУДААР байхгүй
    env: 'PAYMENT_ACCOUNTS', // "Хаан банк:5012345678; Голомт:1234567890"
    label: 'Төлбөрийн данс',
    critical: true
  },
  'payment.methods': {
    default: ['Дансаар шилжүүлэх', 'Биеэр ирж төлөх', 'Мобайл банк'],
    label: 'Төлбөрийн аргууд'
  },

  // ── 📊 ХҮҮ ──
  'interest.monthlyRate': {
    default: 0.025, env: 'INTEREST_MONTHLY_RATE',
    label: 'Сарын хүү', critical: true
  },
  'interest.loyaltyDiscounts': {
    default: null,          // ⚠️ Хөнгөлөлт бол байгууллагын шийдвэр
    label: 'Үнэнч харилцагчийн хөнгөлөлт', critical: true
  },

  // ── ⚠️ АЛДАНГИ ──
  'penalty.graceDays': {
    default: null,          // ⚠️ "Эхний 7 хоног үнэгүй" гэж ЗОХИОХГҮЙ
    env: 'PENALTY_GRACE_DAYS',
    label: 'Алданги эхлэхээс өмнөх хоног', critical: true
  },
  'penalty.dailyRate': {
    default: null, env: 'PENALTY_DAILY_RATE',
    label: 'Өдрийн алданги', critical: true
  },
  'penalty.tiers': {
    default: null,
    label: 'Алдангийн шатлал', critical: true
  },

  // ── ⚖️ ХУУЛИЙН ШАТ (ноцтой хэтрэлт) ──
  // Хэдэн хоногоос хэтэрсэн зээлийг дараагийн шат (хуулийн
  // байгууллага, шүүх) руу шилжүүлдэг вэ. Бүртгэлгүй үед ч ноцтой
  // хэтрэлтэд ГЭРЭЭНИЙ ЭРХ гэдэг хэлбэрээр хатуу мэдэгддэг;
  // бүртгэлтэй бол яг журмын дагуу заналхийлэлгүй, тодорхой хэлнэ.
  'legal.actionAfterDays': {
    default: null, env: 'LEGAL_ACTION_AFTER_DAYS',
    label: 'Хуулийн шатанд шилжүүлэх хэтрэлтийн хоног', critical: true
  },
  'legal.warningDeadlineDays': {
    default: 7, env: 'LEGAL_WARNING_DEADLINE_DAYS',
    label: 'Шийдвэрлэх эцсийн хугацаа (хоног)'
  },
  'legal.note': {
    default: null, env: 'LEGAL_NOTE',
    label: 'Хуулийн мэдэгдлийн нэмэлт тайлбар'
  },

  // ── 🧾 НӨАТ / И-БАРИМТ ──
  // Монголд бүх худалдан авалт ebarimt.mn-ээр НӨАТ-ын баримт авдаг.
  // Харин ЗЭЭЛИЙН үйлчилгээ и-баримт олгодог эсэх нь байгууллага
  // бүрд өөр (санхүүгийн үйлчилгээ ихэвчлэн НӨАТ-аас чөлөөлөгддөг) —
  // тиймээс ЗОХИОЖ хариулахгүй, байгууллагын журмаас л хэлнэ.
  'tax.ebarimtOffered': {
    default: null, env: 'TAX_EBARIMT_OFFERED',
    label: 'И-баримт (НӨАТ) олгодог эсэх', critical: true
  },
  'tax.ebarimtNote': {
    default: null, env: 'TAX_EBARIMT_NOTE',
    label: 'И-баримтын тайлбар (хэрхэн авах)', critical: true
  },

  // ── 🔄 СУНГАЛТ ──
  'extension.allowedWhenOverdue': {
    default: null, env: 'EXTENSION_ALLOWED_WHEN_OVERDUE',
    label: 'Хэтэрсэн зээлийг сунгадаг эсэх', critical: true
  },
  'extension.maxOverdueDays': {
    default: null, env: 'EXTENSION_MAX_OVERDUE_DAYS',
    label: 'Сунгах боломжит хэтрэлтийн дээд хоног', critical: true
  },
  'extension.maxMonths': {
    default: 6, env: 'EXTENSION_MAX_MONTHS',
    label: 'Сунгах дээд хугацаа (сар)'
  },
  'extension.serviceFee': {
    default: 5000, env: 'EXTENSION_SERVICE_FEE',
    label: 'Сунгалтын үйлчилгээний хураамж', critical: true
  },

  // ── ⚡ ЭРТ ХААХ ──
  'earlyPayoff.penaltyFree': {
    default: null, env: 'EARLY_PAYOFF_PENALTY_FREE',
    label: 'Эрт хаахад торгуульгүй эсэх', critical: true
  },

  // ── 👤 НАСНЫ ШААРДЛАГА ──
  'age.min': { default: 18, env: 'AGE_MIN', label: 'Хамгийн бага нас' },
  'age.max': { default: 65, env: 'AGE_MAX', label: 'Хамгийн их нас (зээл дуусах үед)' },

  // ── 💰 ОРЛОГЫН ШААРДЛАГА ──
  'income.minimum': {
    default: null, env: 'INCOME_MINIMUM',
    label: 'Хамгийн бага сарын орлого', critical: true
  },
  'income.dtiRatio': {
    default: 0.5, env: 'INCOME_DTI_RATIO',
    label: 'Сарын төлбөр/орлогын дээд харьцаа'
  },

  // ── 🏘️ БАРЬЦАА ──
  'collateral.threshold': {
    default: null, env: 'COLLATERAL_THRESHOLD',
    label: 'Барьцаа шаардах дүнгийн босго', critical: true
  },
  'collateral.accepted': {
    default: null,
    label: 'Хүлээн авах барьцааны төрөл'
  },

  // ── 🤝 БАТЛАН ДААГЧ ──
  'coBorrower.ageMin': { default: 21, env: 'COBORROWER_AGE_MIN', label: 'Батлан даагчийн доод нас' },
  'coBorrower.ageMax': { default: 60, env: 'COBORROWER_AGE_MAX', label: 'Батлан даагчийн дээд нас' },
  'coBorrower.minIncome': {
    default: null, env: 'COBORROWER_MIN_INCOME',
    label: 'Батлан даагчийн доод орлого', critical: true
  },

  // ── 🎓 ОЮУТАН ──
  'student.maxAmount': {
    default: null, env: 'STUDENT_MAX_AMOUNT',
    label: 'Оюутны зээлийн дээд дүн', critical: true
  },

  // ── 📋 БИЧИГ БАРИМТ ──
  'documents.required': {
    default: ['Иргэний үнэмлэх', 'Орлогын баримт'],
    label: 'Шаардагдах бичиг баримт'
  },

  // ── 🏠 БҮТЭЭГДЭХҮҮНИЙ ХҮРЭЭ ──
  'products.housingOffered': {
    default: null, env: 'HOUSING_LOAN_OFFERED',
    label: 'Орон сууцны зээл олгодог эсэх', critical: true
  },

  // ── ⏱️ ШИЙДВЭРЛЭХ ХУГАЦАА ──
  'processing.days': {
    default: '1-3 ажлын өдөр', env: 'PROCESSING_DAYS',
    label: 'Хүсэлт шийдвэрлэх хугацаа'
  },

  // ── 📊 КРЕДИТ ТҮҮХ ──
  'credit.badHistoryWaitMonths': {
    default: null, env: 'BAD_CREDIT_WAIT_MONTHS',
    label: 'Муу түүхийн дараа хүлээх сар', critical: true
  }
};

// ═══════════════════════════════════════════════════════════════
// 🗄️ ОДООГИЙН УТГУУД
// ═══════════════════════════════════════════════════════════════
const store = new Map();   // key → { value, source }

function initFromDefaults() {
  store.clear();
  for (const [key, def] of Object.entries(REGISTRY)) {
    // 1) env байвал түүнийг авна (оператор зориудаар тохируулсан)
    let value, source = 'default';
    if (def.env) {
      const raw = process.env[def.env];
      if (raw !== undefined && raw !== '') {
        // Төрлийг default-аас таамаглана
        if (typeof def.default === 'number' || def.default === null) {
          const n = envNum(def.env);
          const b = envBool(def.env);
          const l = envList(def.env);
          value = (n !== undefined) ? n
                : (raw === 'true' || raw === 'false') ? b
                : (raw.includes(',') || raw.includes(';')) ? l
                : raw;
        } else if (typeof def.default === 'boolean') {
          value = envBool(def.env);
        } else if (Array.isArray(def.default)) {
          value = envList(def.env);
        } else {
          value = raw;
        }
        source = 'env';
      }
    }
    if (value === undefined) value = def.default;
    store.set(key, { value, source });
  }
}
initFromDefaults();

// ═══════════════════════════════════════════════════════════════
// 📖 УНШИХ
// ═══════════════════════════════════════════════════════════════
//
// Буцаах утга: { value, known, source }
//   known = true  → байгууллага/оператор баталгаажуулсан → батлан хэлж болно
//   known = false → демо утга эсвэл огт байхгүй → БАТЛАН ХЭЛЭХГҮЙ
//
function get(key) {
  const rec = store.get(key);
  if (!rec) return { value: undefined, known: false, source: 'missing' };
  const known = rec.value !== null && rec.value !== undefined &&
                (rec.source === 'org' || rec.source === 'env' || rec.source === 'loan');
  return { value: rec.value, known, source: rec.source };
}

// Утгыг шууд авах (демо утга ч байсан хамаагүй — тооцоололд хэрэглэнэ)
function value(key, fallback) {
  const r = get(key);
  return (r.value === null || r.value === undefined) ? fallback : r.value;
}

// Батлагдсан эсэх
function known(key) {
  return get(key).known;
}

// ═══════════════════════════════════════════════════════════════
// ✍️ ХАРИУЛТАД ОРУУЛАХ
// ═══════════════════════════════════════════════════════════════
//
// Батлагдсан бол утгыг, эс бөгөөс "шалгах хэрэгтэй" гэсэн
// шударга хэллэгийг буцаана.
//
//   describe('age.min', v => `${v} нас`)
//     → "18 нас"                         (батлагдсан)
//     → "гэрээ, журмаас шалгана"         (батлагдаагүй)
//
const UNKNOWN_PHRASE = 'гэрээ, журмаас тодруулна';

function describe(key, formatter, unknownText) {
  const r = get(key);
  if (r.known && r.value !== null && r.value !== undefined) {
    return typeof formatter === 'function' ? formatter(r.value) : String(r.value);
  }
  return unknownText || UNKNOWN_PHRASE;
}

// Мөр бүхэлд нь оруулах эсэхийг шийднэ.
// Батлагдаагүй бол тэр мөрийг ОГТ гаргахгүй — худал баримт
// харуулахаас дуугүй байх нь дээр.
function lineIfKnown(key, formatter) {
  const r = get(key);
  if (!r.known || r.value === null || r.value === undefined) return null;
  return typeof formatter === 'function' ? formatter(r.value) : String(r.value);
}

// Олон мөрийг цуглуулж, хоосныг нь шүүнэ
function lines(...items) {
  return items.filter(Boolean).join('\n');
}

// ═══════════════════════════════════════════════════════════════
// 🔄 БАЙГУУЛЛАГЫН ЖУРМЫГ ХЭРЭГЛЭХ
// ═══════════════════════════════════════════════════════════════
// LoanCorp API-аас ирсэн `policies` объектыг store руу буулгана.
// Дэмжих хэлбэр:
//   { "penalty.dailyRate": 0.005, "age.min": 18, ... }        — хавтгай
//   { penalty: { dailyRate: 0.005 }, age: { min: 18 } }       — үүрлэсэн
function applyOrgPolicies(policies) {
  if (!policies || typeof policies !== 'object') return [];
  const applied = [];

  const setIf = (key, val) => {
    if (val === undefined || val === null) return;
    if (!REGISTRY[key]) return;             // мэдэхгүй түлхүүр — алгасна
    const before = store.get(key);
    store.set(key, { value: val, source: 'org' });
    applied.push({
      key,
      label: REGISTRY[key].label,
      from: before ? before.value : undefined,
      to: val
    });
  };

  // Хавтгай хэлбэр
  for (const [k, v] of Object.entries(policies)) {
    if (k.includes('.')) { setIf(k, v); continue; }
    // Үүрлэсэн хэлбэр
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v)) setIf(`${k}.${k2}`, v2);
    }
  }
  return applied;
}

// Зээлийн бичилт дээрх утга — хамгийн дээд эрэмбэ (түр зуурын)
function withLoan(loan, key, loanField) {
  if (loan && loan[loanField] !== undefined && loan[loanField] !== null) {
    return { value: loan[loanField], known: true, source: 'loan' };
  }
  return get(key);
}

// ═══════════════════════════════════════════════════════════════
// 🔍 АУДИТ — юу батлагдсан, юу таамаг вэ
// ═══════════════════════════════════════════════════════════════
// Админ энэ жагсаалтыг хараад ямар журмыг тохируулах ёстойгоо мэднэ.
function audit() {
  const rows = [];
  for (const [key, def] of Object.entries(REGISTRY)) {
    const r = get(key);
    rows.push({
      key,
      label: def.label,
      critical: !!def.critical,
      value: r.value,
      source: r.source,
      known: r.known
    });
  }
  const criticalUnknown = rows.filter(r => r.critical && !r.known);
  return {
    total: rows.length,
    configured: rows.filter(r => r.known).length,
    unknown: rows.filter(r => !r.known).length,
    criticalUnknown: criticalUnknown.length,
    // Эдгээрийг тохируулах хүртэл chatbot тэр сэдвээр тоо хэлэхгүй
    needsAttention: criticalUnknown.map(r => ({
      key: r.key, label: r.label, env: REGISTRY[r.key].env || null
    })),
    rows
  };
}

function reset() { initFromDefaults(); }

module.exports = {
  get, value, known, describe, lineIfKnown, lines,
  applyOrgPolicies, withLoan, audit, reset,
  REGISTRY, UNKNOWN_PHRASE
};
