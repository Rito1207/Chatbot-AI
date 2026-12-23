// ═══════════════════════════════════════════════════════════════
// 🧠💬 DIALOGUE — ЯРИА УДИРДАГЧ ("тархи")
// ═══════════════════════════════════════════════════════════════
//
// nlu.js = чих (юу гэж хэлснийг ойлгоно)
// topics.js = мэдлэг (ямар сэдэв вэ)
// calculator.js / advisor.js = бодох чадвар
// persona.js = дуу хоолой
// 👉 dialogue.js = ЭДГЭЭРИЙГ ЗОХИЦУУЛЖ ШИЙДВЭР ГАРГАНА
//
// Робот ба хүний ялгаа гол төлөв ЭНД шийдэгддэг:
//
//   ❌ Робот: асуулт бүрийг тусад нь, өмнөхийг мартаж хариулна
//   ✅ Хүн:   ярианы туршид цуглуулсан зүйлээ САНАЖ хариулна
//
//   ❌ Робот: ойлгохгүй бол "ойлгосонгүй" гэсэн ижил цэс
//   ✅ Хүн:   "Та үүнийг асуусан болов уу?" гэж ТААМАГЛАЖ асууна
//
//   ❌ Робот: 5 удаа ойлгохгүй ч ижилхэн зүтгэнэ
//   ✅ Хүн:   "Би үүнийг мэдэхгүй, мэддэг хүн рүү холбоё" гэдэг
//
// chat.js энэ модулийн `think()`-ийг дуудаж, шийдвэрийг нь дагана.
// ═══════════════════════════════════════════════════════════════

const nlu = require('../knowledge/nlu');
const learning = require('./learning');
const mathBrain = require('../knowledge/mathBrain');
const TOPICS = require('../knowledge/topics');
const calc = require('../knowledge/calculator');
const advisor = require('../knowledge/advisor');
const persona = require('../knowledge/persona');
const { LOAN_KNOWLEDGE } = require('../knowledge/loan_info');

const K = LOAN_KNOWLEDGE;

// ═══════════════════════════════════════════════════════════════
// 1️⃣ ЯРИАНЫ САНАХ ОЙ
// ═══════════════════════════════════════════════════════════════
// ⚠️ Урсгалын session (chat.js доторх 5 минут) ба ЯРИАНЫ санах ой
//    хоёр өөр зүйл. Хүн 10 минутын дараа "тэгээд хүү нь хэд гэсэн
//    билээ?" гэж асуухад санаж байх ёстой.

const MEMORY_TTL_MS = 30 * 60 * 1000;   // 30 минут
const memories = new Map();

function newMemory() {
  return {
    createdAt: Date.now(),
    lastAt: Date.now(),
    turns: 0,
    greeted: false,
    // Зээлийн зөвлөхийн цуглуулсан профайл (нас, орлого, ажил…)
    profile: {},
    // Наалдамхай entity: "тэгвэл 24 сараар бол?" гэхэд дүн санаанд байна
    sticky: {},
    topicHistory: [],
    lastTopicId: null,
    recentReplies: [],
    lastEmpathy: null,
    // Хүлээж буй хариулт: тодруулга эсвэл зөвлөхийн асуулт
    awaiting: null,
    // Дараалсан ойлгоогүй тоо → тодорхой хэмжээнд хүрвэл хүн рүү
    unknownStreak: 0,
    angerStreak: 0,
    // Ижил асуултыг хэдэн удаа асуусан (давтахгүйн тулд)
    askCounts: {}
  };
}

function getMemory(sessionId) {
  const m = memories.get(sessionId);
  if (!m) return null;
  if (Date.now() - m.lastAt > MEMORY_TTL_MS) {
    memories.delete(sessionId);
    return null;
  }
  return m;
}

function memoryOf(sessionId) {
  let m = getMemory(sessionId);
  if (!m) {
    m = newMemory();
    memories.set(sessionId, m);
  }
  return m;
}

// Хугацаа дууссан санах ойг цэвэрлэх
setInterval(() => {
  const now = Date.now();
  for (const [sid, m] of memories) {
    if (now - m.lastAt > MEMORY_TTL_MS) memories.delete(sid);
  }
}, 5 * 60 * 1000).unref?.();

// Гаднаас санах ой цэвэрлэх (жишээ: хэрэглэгч "буцах" гэвэл)
function forget(sessionId) {
  memories.delete(sessionId);
}

// ═══════════════════════════════════════════════════════════════
// 2️⃣ ДАВТАЛТ ТАНИХ
// ═══════════════════════════════════════════════════════════════
// Хүн ижил хариултыг үг үсэг алдалгүй давтдаггүй. Давтвал
// "Өөрөөр тайлбарлая:" гэж эхэлж, өөр өнцгөөс хэлнэ.

function isRepeat(mem, key) {
  return mem.recentReplies.includes(key);
}

function remember(mem, key) {
  mem.recentReplies.push(key);
  if (mem.recentReplies.length > 6) mem.recentReplies.shift();
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ТУСГАЙ ЧАДВАРУУД (intent handlers)
// ═══════════════════════════════════════════════════════════════

// ── 🧮 ТООЦОО ХИЙХ ──────────────────────────────────────────
// "3 сая 12 сараар авбал сард хэд төлөх вэ?"
// Дутуу мэдээллийг эелдэгээр асууж, өмнө хэлснийг САНАНА.
function handleCalculate(mem, a) {
  const e = a.entities;
  // Шинэ утга ирвэл шинэчилнэ, ирээгүй бол хуучныг хэрэглэнэ
  if (e.amount) mem.sticky.amount = e.amount;
  if (e.months) mem.sticky.months = e.months;
  if (mem.profile.amount && !mem.sticky.amount) mem.sticky.amount = mem.profile.amount;
  if (mem.profile.months && !mem.sticky.months) mem.sticky.months = mem.profile.months;

  const amount = mem.sticky.amount;
  const months = mem.sticky.months;

  if (!amount) {
    mem.awaiting = { type: 'calc', need: 'amount' };
    return {
      kind: 'answer',
      text: `🧮 Тооцоог яг гаргая!\n\n💰 Хэдэн төгрөгийн зээл авах бодолтой байна вэ?\n\nЖишээ: "3 сая", "500 мянга"`,
      suggestions: ['1 сая', '3 сая', '5 сая']
    };
  }
  if (!months) {
    mem.awaiting = { type: 'calc', need: 'months' };
    return {
      kind: 'answer',
      text: `👌 ${calc.mnt(amount)} гэж тэмдэглэлээ.\n\n📅 Хэдэн сарын хугацаатай авбал таатай вэ?\n\nЖишээ: "12 сар", "2 жил"`,
      suggestions: ['6 сар', '12 сар', '24 сар']
    };
  }

  mem.awaiting = null;
  const hint = mem.profile.purpose === 'business' ? 'бизнес' : null;
  const c = calc.calculate(amount, months, { hint });
  let text = calc.explainCalculation(c);

  // 🔗 Ярианы туршид мэдсэн зүйлээ ХОЛБОЖ хэлнэ.
  // Оюутан гэдгийг нь мэдэж байгаад 5 саяын тооцоог дэмий гаргах нь
  // хүн шиг биш. Хязгаарыг нь эндээ сануулна.
  const merged = { ...mem.profile, amount, months };
  if (merged.age != null || merged.employment || merged.income != null) {
    const as = advisor.assess(merged);
    const flags = [...as.blockers, ...as.conditions];
    if (flags.length) {
      const lines = flags.slice(0, 2).map(f =>
        `  • ${typeof f.message === 'function' ? f.message(merged) : f.message}`
      );
      text += `\n\n⚠️ Таны хэлсэн нөхцөлд анхаарах зүйл:\n${lines.join('\n')}`;
      text += `\n\n💬 Дэлгэрэнгүй үзэх бол "тэнцэх үү" гэж бичээрэй.`;
    }
  }

  return {
    kind: 'answer',
    text,
    suggestions: persona.SUGGESTIONS.afterCalc,
    meta: { intent: 'calculate', amount, months }
  };
}

// ── ✅ ЗЭЭЛД ТЭНЦЭХ ЭСЭХ (зөвлөх горим) ─────────────────────
// Хүн шиг: нэг дор бүх асуултаа асуухгүй, нэг нэгээр нь.
// 🗣️ Дөнгөж мэдсэн зүйлээ ХҮН ШИГ давтаж баталгаажуулна.
// ❌ "👌 Тэмдэглэлээ (19 настай)." — ээлж бүрт давтагдаж робот сонсогдоно
// ✅ "19 настай гэж." — зөвхөн ШИНЭ зүйлээ, богинохон
function ackNewInfo(before, after) {
  const parts = [];
  if (before.age !== after.age && after.age != null) {
    parts.push(`${after.age} настай гэж`);
  }
  if (before.income !== after.income && after.income != null) {
    parts.push(after.income === 0
      ? 'тогтмол орлогогүй гэж'
      : `сарын орлого ${calc.mnt(after.income)} гэж`);
  }
  if (before.employment !== after.employment && after.employment) {
    const label = {
      student: 'оюутан', salaried: 'цалинтай ажилтай',
      selfEmployed: 'хувиараа бизнес эрхэлдэг', pensioner: 'тэтгэвэрт',
      unemployed: 'одоогоор ажилгүй'
    }[after.employment];
    if (label) parts.push(label + ' гэж');
  }
  if (before.previousLoan !== after.previousLoan && after.previousLoan != null) {
    parts.push(after.previousLoan ? 'өмнө нь зээл авч байсан гэж' : 'анх удаа зээл авч байгаа гэж');
  }
  if (!parts.length) return '';
  return parts.join(', ').replace(/^./, c => c.toUpperCase()) + '. ';
}

function handleEligibility(mem, a) {
  // Ярианы туршид цугласан профайлыг баяжуулна
  const before = { ...mem.profile };
  Object.assign(mem.profile, advisor.readProfileSignals(a));
  const ackText = ackNewInfo(before, mem.profile);

  const assessment = advisor.assess(mem.profile, { skip: mem.skipped });

  // Хангалттай мэдээлэлгүй бол ДАРААГИЙН нэг асуултыг тавина
  if (assessment.verdict === 'unknown' && assessment.nextQuestion) {
    const slot = assessment.nextQuestion.slot;
    mem.awaiting = { type: 'advisor', need: slot };

    // Ижил зүйлийг 2 дахь удаагаа асуухгүй — алгасаж дараагийнх руу
    mem.askCounts[slot] = (mem.askCounts[slot] || 0) + 1;
    if (mem.askCounts[slot] > 2) {
      const alt = assessment.missing.find(s => (mem.askCounts[s.slot] || 0) < 2);
      if (alt) {
        mem.awaiting = { type: 'advisor', need: alt.slot };
        return { kind: 'answer', text: advisor.slotQuestion(alt, mem.profile), suggestions: null };
      }
      // Бүгдийг асуучихсан — байгаа мэдээллээр нь дүгнэнэ
      mem.awaiting = null;
      return {
        kind: 'answer',
        text: advisor.explainAssessment({ ...assessment, verdict: assessment.blockers.length ? 'ineligible' : 'conditional' }),
        suggestions: persona.SUGGESTIONS.afterAdvice
      };
    }

    const ack = ackText ? ackText + '\n\n' : '';

    return {
      kind: 'answer',
      text: ack + advisor.slotQuestion(assessment.nextQuestion, mem.profile),
      suggestions: slot === 'employment'
        ? ['Цалинтай ажилтай', 'Хувиараа бизнес', 'Оюутан', 'Тэтгэвэрт']
        : slot === 'previousLoan'
        ? ['Тийм, авч байсан', 'Үгүй, анх удаа']
        : null
    };
  }

  mem.awaiting = null;
  return {
    kind: 'answer',
    text: advisor.explainAssessment(assessment),
    suggestions: assessment.verdict === 'ineligible'
      ? persona.SUGGESTIONS.escalate
      : persona.SUGGESTIONS.afterAdvice,
    meta: { intent: 'eligibility', verdict: assessment.verdict }
  };
}

// ═══════════════════════════════════════════════════════════════
// 🆘 ХУГАЦАА ХЭТЭРСЭН — АСУУДЛЫГ ӨӨРӨӨ ШИЙДНЭ
// ═══════════════════════════════════════════════════════════════
//
// 🔴 ХАМГИЙН ЧУХАЛ ЗАРЧИМ:
//    Хүнийг оператор руу ЧИГЛҮҮЛЭХ нь шийдэл БИШ. Хэрэв бот
//    "7711-1234 руу залгаарай" гэж хэлээд өнгөрдөг бол тэр бот
//    оператортой ажлын байрны хувьд ямар ч ялгаагүй — зүгээр л
//    нэг нэмэлт саад.
//
//    Жинхэнэ туслах ажилтан юу хийдэг вэ?
//      1. Бухимдлыг нь тайвшруулж, асуудлыг ЯГ тодруулна
//      2. Хэдэн хоног хэтэрснийг асууна
//      3. Тэр хоногт ЯГ ЮУ БОЛОХЫГ тодорхой хэлнэ (алданги, статус)
//      4. Сунгах боломжтой юу гэдгийг ШУУД шийдэж хэлнэ
//      5. Боломжгүй бол ҮНЭНИЙГ хэлнэ: "бүрэн хааж байж шийдэгдэнэ"
//
//    Оператор руу зөвхөн хэрэглэгч ӨӨРӨӨ хүсвэл л холбоно.

const { EXTENSION_RULES: EXT, extensionEligibility, extensionMaxOverdueDays } = require('../knowledge/loan_info');

// Хэтэрсэн хоногт тохирсон ТОДОРХОЙ дүгнэлт
// ⚠️ ЭНД ӨМНӨ НЬ ЗОХИОСОН ТОО БАЙВ.
//    "Эхний 7 хоногт алданги тооцогддоггүй" гэж батлан хэлдэг байсан
//    нь Монголын нөхцөлд ҮНЭН БИШ — гэрээ бүрд өөр байдаг.
//    Санхүүгийн системд байхгүй хөнгөлөлтийг амлах нь:
//      • хэрэглэгчийг хуурсан хэрэг
//      • байгууллагад хууль зүйн эрсдэл
//      • дараа нь бодит тоог хараад итгэл алдагдана
//
//    ЗАРЧИМ: Тодорхой хувь, дүнг ЗӨВХӨН тухайн зээлийн бодит
//    өгөгдлөөс (LoanCorp) харуулна. Баталгаажуулалтаас өмнө
//    ямар ч тоо хэлэхгүй — "гэрээнд заасны дагуу" гэж хэлээд
//    хэрэглэгчийг мэдээллээ баталгаажуулах руу чиглүүлнэ.

// ⚠️⚠️ БАЙГУУЛЛАГА БҮР ӨӨР ДҮРЭМТЭЙ ⚠️⚠️
//
// "30 хоногоос хэтэрсэн тул сунгах боломжгүй" гэж БАТЛАН хэлэх нь
// зөвхөн тухайн байгууллагын дүрмийг МЭДЭЖ байгаа үед л зөв.
// Мэдэхгүй байж ингэж хэлбэл:
//   • Сунгах БОЛОМЖТОЙ хүнийг буруу мэдээллээр буцаана
//   • Хүн боломжоо алдаж, зээл нь улам хүндэрнэ
//
// Тиймээс гурван төлөвтэй ажиллана: yes / no / unknown

function handleHardship(mem, a) {
  mem.case = mem.case || { type: 'overdue' };
  if (a.overdueDays != null) mem.case.days = a.overdueDays;

  // 'unknown' нь дотоод тэмдэг — хэрэглэгчид "unknown хоног" гэж
  // хэвлэгдэж болохгүй, тоогүйтэй адил үзнэ
  const days = mem.case.days === 'unknown' ? null : mem.case.days;

  // ── Хоног мэдэгдэхгүй бол товч тодруулна ──
  if (days == null) {
    // "мэдэхгүй" болон "албатай юм уу / заавал юу / хэлж чадахгүй"
    // гэсэн эргэлзэл хоёулаа НЭГ л утгатай: яг хоногоо хэлж чадахгүй.
    // Шаардаж зовоохгүй — системээс шалгах зам руу шууд оруулна.
    if (/мэдэхгүй|санахгүй|тодорхойгүй|албатай|заавал юу|заавал юм уу|заавал уу|хэлж чадахгу|чадахгу.{0,8}албат/.test(a.text)) {
      mem.case.days = 'unknown';
      mem.awaiting = null;   // хоногийн асуулт хаагдлаа — дахин барихгүй
      return {
        kind: 'flow',
        flow: 'myLoan',
        topicId: 'myLoan',
        // ⚠️ `ack` нь урсгалын үндсэн мессежийг ОРЛУУЛДАГ тул дугаар
        //    асуух хэсгийг заавал өөрөө агуулсан байх ёстой.
        ack: 'Ойлголоо. Хэдэн хоног хэтэрсэн, төлөх дүн хэд болсныг системээс шалгаж харуулъя.\n\n' +
             '📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:'
      };
    }

    mem.awaiting = { type: 'overdue', need: 'days' };
    return {
      kind: 'answer',
      text: 'Ойлголоо. Зээлийн хугацаа хэтэрсэн байна.\n\n' +
        'Хэдэн хоног хэтэрснийг хэлж өгнө үү? Хугацаанаас хамаарч ' +
        'нэмэгдэх дүн, сунгах боломж хоёулаа өөр байдаг.\n\n' +
        '(жишээ: "1 хоног", "өчигдөр", "2 долоо хоног", "сар болсон")\n\n' +
        'Тодорхой мэдэхгүй бол "мэдэхгүй" гэж бичнэ үү — системээс шалгана.',
      suggestions: ['1 хоног', 'долоо хоног', 'сар болсон', 'мэдэхгүй']
    };
  }

  const elig = extensionEligibility(null, days);
  const canExtend = elig.status === 'yes';
  const policyKnown = elig.status !== 'unknown';
  const dayLabel = days === 0 ? 'өнөөдөр' : days + ' хоног';

  // ── Аль хэдийн тайлбарласан бол давтахгүй, богино хариулна ──
  if (mem.case.explained === days) {
    return {
      kind: 'answer',
      text: 'Ойлголоо.\n\n' + (
        !policyKnown
          ? 'Сунгах боломжтой эсэхийг гэрээний тань нөхцөлөөр шалгана. ' +
            'Мэдээллээ баталгаажуулснаар одоогийн дүн, боломжит үйлдлүүд харагдана.\n\n' +
            '📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:'
        : canExtend
          ? 'Одоогийн байдлаар сунгах боломж хэвээр байна. ' +
            'Мэдээллээ баталгаажуулснаар яг ямар дүн болсныг харуулна.\n\n' +
            '📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:'
          : 'Манай журмаар хугацаа ' + (extensionMaxOverdueDays() ?? EXT.maxOverdueDays) + ' хоногоос хэтэрсэн зээлийг сунгадаггүй. ' +
            'Зээлийг бүрэн хааж барагдуулах шаардлагатай.\n\n' +
            'Хаахад шаардагдах дүнг гаргая — мэдээллээ баталгаажуулна уу.\n\n' +
            '📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:'),
      suggestions: null,
      meta: { case: 'overdue', days, repeat: true }
    };
  }
  mem.case.explained = days;

  // ── ГОЛ ХАРИУЛТ ──
  // Тоо зохиохгүй. Гэрээний дагуу гэдгийг хэлээд, бодит тоог
  // баталгаажуулалтын дараа харуулна.
  // ⚖️ Ноцтой хэтрэлтэд (90+ хоног / журмын босго) өнгө аяс ХАТУУРНА —
  //    "ойлголоо, сонголтууд байна" биш, албан мэдэгдэл + эцсийн хугацаа.
  const stance = collectionsStance(days);
  let text;
  if (stance.tier === 'severe') {
    text = legalWarningText(days, stance) +
      'Одоо хийх ёстой зүйл маш тодорхой:\n' +
      '  1️⃣ Мэдээллээ баталгаажуулж, нийт төлөх дүнгээ (алдангитай нь) харна\n' +
      `  2️⃣ Ойрын ${stance.deadlineDays} хоногт багтааж төлөлт хийнэ, эсвэл\n` +
      '  3️⃣ Боломжгүй бол ЯГ ОДОО хэлээрэй — журмын хүрээнд өөр гарц байгаа ' +
      'эсэхийг шалгая\n\n' +
      '📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';
    mem.lastTopicId = 'overdue';
    mem.awaiting = null;
    return {
      kind: 'flow',
      flow: 'myLoan',
      topicId: 'myLoan',
      ack: text,
      meta: { case: 'overdue', days, tier: 'severe' }
    };
  }
  text = 'Ойлголоо. Зээлийн хугацаа ' + dayLabel + ' хэтэрсэн байна.\n\n';
  text += 'Хугацаа хэтэрсэн өдрүүдэд гэрээнд заасны дагуу нэмэлт хүү бодогдож, ' +
          'таны төлөх дүн өөрчлөгдсөн байгаа.\n\n';

  if (!policyKnown) {
    // 🔑 ДҮРМИЙГ МЭДЭХГҮЙ — таамаглахгүй, шалгана гэж хэлнэ
    text += 'Танд дараах сонголтууд байж болно:\n' +
            '  • Төлбөрөө хийж хэвийн байдалд оруулах\n' +
            '  • Зээлээ сунгах — сунгах боломжтой эсэхийг ГЭРЭЭНИЙ ТАНЬ НӨХЦӨЛӨӨР шалгана\n\n';
  } else if (canExtend) {
    text += 'Одоогийн байдлаар танд хоёр сонголт бий:\n' +
            '  • Төлбөрөө хийж хэвийн байдалд оруулах\n' +
            '  • Зээлээ сунгах (манай журмаар ' + EXT.maxOverdueDays + ' хоногт багтаж байгаа тул боломжтой)\n\n';
  } else {
    text += 'Манай журмаар хугацаа ' + (extensionMaxOverdueDays() ?? EXT.maxOverdueDays) + ' хоногоос хэтэрсэн зээлийг сунгадаггүй. ' +
            'Энэ тохиолдолд зээлийг бүрэн хааж барагдуулах шаардлагатай.\n\n';
  }

  text += 'Аль сонголтыг ч хийхийн тулд эхлээд мэдээллээ баталгаажуулна уу — ' +
          'ингэснээр таны зээлийн одоогийн ЯГ дүн, хэтэрсэн хоног, ' +
          'нэмэгдсэн хүү бүгд харагдана.\n\n' +
          '📱 Утасны дугаар эсвэл регистрийн дугаараа бичнэ үү:';

  mem.lastTopicId = 'overdue';
  mem.awaiting = null;

  // Баталгаажуулалтын урсгалыг ЭНД эхлүүлнэ — хэрэглэгч дугаараа
  // бичихэд шууд хайлт хийгдэнэ.
  return {
    kind: 'flow',
    flow: 'myLoan',
    topicId: 'myLoan',
    ack: text,
    meta: { case: 'overdue', days, canExtend }
  };
}

// ── 👨‍👩‍👧 ӨӨР ХҮНИЙ ӨМНӨӨС АСУУСАН ҮЕД ────────────────────────
// Хүн ингэж хариулдаг:
//   1. Эхлээд ТОДОРХОЙ хариу өгнө: "Мэдээж болно"
//   2. Гол нөхцөлийг шууд хэлнэ (хоосон найдвар төрүүлэхгүй)
//   3. Дараа нь ТЭР ХҮНИЙ тухай нэг нэгээр нь лавшруулж асууна
function handleThirdParty(mem, a) {
  const rel = a.onBehalfOf;
  Object.assign(mem.profile, advisor.readProfileSignals(a));
  mem.profile.subject = rel;

  const assessment = advisor.assess(mem.profile, { skip: mem.skipped });
  const who = rel.label;   // "хүү тань", "ээж тань"…

  // Аль хэдийн саад илэрсэн бол шууд үнэнийг хэлнэ
  if (assessment.blockers.length) {
    mem.awaiting = null;
    return {
      kind: 'answer',
      text: advisor.explainAssessment(assessment),
      suggestions: persona.SUGGESTIONS.escalate
    };
  }

  // Анх удаа энэ сэдвээр ярьж байгаа бол товч ТИЙМ хариулт + нөхцөл
  const first = !mem.thirdPartyGreeted;
  mem.thirdPartyGreeted = true;

  let intro = '';
  if (first) {
    intro = `Тийм ээ, ${who} нэр дээр зээл гаргах боломжтой.\n\n` +
      `Гол нөхцөл нь:\n` +
      `  • 18-65 насны Монгол улсын иргэн байх\n` +
      `  • Тогтмол орлоготой байх (эсвэл орлоготой батлан даагчтай)\n` +
      `  • Зээлийн мэдээллийн санд зөрчилгүй байх\n\n` +
      `Тохирох эсэхийг нь тодруулъя — хэдхэн зүйл асууя.\n\n`;
  }

  if (assessment.nextQuestion) {
    mem.awaiting = { type: 'advisor', need: assessment.nextQuestion.slot };
    return {
      kind: 'answer',
      text: intro + advisor.slotQuestion(assessment.nextQuestion, mem.profile),
      suggestions: assessment.nextQuestion.slot === 'previousLoan'
        ? ['Тийм, авч байсан', 'Үгүй, анх удаа']
        : null
    };
  }

  mem.awaiting = null;
  return {
    kind: 'answer',
    text: intro + advisor.explainAssessment(assessment),
    suggestions: persona.SUGGESTIONS.afterAdvice
  };
}

// ── Хүлээж буй хариултыг барих ───────────────────────────────
// "12 сар" гэсэн ганц хариултыг контекстгүйгээр ойлгох боломжгүй —
// бид юу асуусанаа санаж байгаа учраас ойлгоно.
// ═══════════════════════════════════════════════════════════════
// 💳 "ТӨЛНӨ ШҮҮ ДЭЭ" — АМЛАЛТЫН ГОРИМ
// ═══════════════════════════════════════════════════════════════
// Хугацаа хэтрүүлээд шаардуулж байгаа хүн "төлнө л дөө!" гэж
// бухимдан хариулах нь маш түгээмэл. Энэ үед:
//   • Зөөлөн өрөвдөөд өнгөрөх нь БУРУУ (байгууллагын эрх ашиг)
//   • Загнах нь ч БУРУУ (харилцагчаа алдана)
// Зөв нь: амлалтыг нь хүлээж аваад, байгууллагын ШААРДЛАГЫГ
// (алданги өдөр бүр өсч буйг — журамд бүртгэлтэй бол яг хувиар нь)
// тодорхой хэлж, амлалтын ОГНООГ нь авч бүртгэнэ. Ингэснээр
// яриа "маргаана" биш "гэрээ хэлцэл" болж хувирна.
// ═══════════════════════════════════════════════════════════════
// 🚫 "ТӨЛӨХГҮЙ" — ТАТГАЛЗАЛД ШУУД АРГА ХЭМЖЭЭНИЙ ХАРИУ
// ═══════════════════════════════════════════════════════════════
// "Төлж чадахгүй" (боломжгүй → өрөвдөж, гарц хайна) ба "төлөхГҮЙ"
// (татгалзаж байна) хоёр өөр. Татгалзалд зөөлөн хандах нь
// байгууллагын эрх ашгийг шууд зөрчинө: албан ёсны, тодорхой,
// үр дагаврыг нь бүрэн хэлсэн хариу очно. Татгалзал нь мөн
// АДМИНД БҮРТГЭГДЭНЭ — дараагийн шатны шийдвэрт нотолгоо болно.
function policyMod() { return require('../knowledge/policy'); }

function buildRefusalReply(mem, a) {
  const policy = require('../knowledge/policy');
  mem.unknownStreak = 0;
  mem.case = { type: 'refusal', at: Date.now() };

  // Татгалзлыг албан ёсоор бүртгэнэ
  try {
    const db = require('../database/db');
    db.saveUnhandled(mem.sessionId,
      `[ТӨЛӨХӨӨС ТАТГАЛЗСАН] "${String(a.raw).slice(0, 200)}"`,
      'төлөхөөс татгалзсан', 'web').catch(() => {});
  } catch (e) { /* бүртгэл амжилтгүй ч хариу явна */ }

  const legalAfter = policy.get('legal.actionAfterDays');
  const stanceLine = (legalAfter.known && legalAfter.value != null)
    ? `Манай байгууллагын журмаар ийм тохиолдолд шат дараалсан арга хэмжээ ШУУД эхэлдэг бөгөөд `
    : `Гэрээ болон холбогдох хуулийн дагуу байгууллага шат дараалсан арга хэмжээг ШУУД эхлүүлэх эрхтэй бөгөөд `;

  return {
    kind: 'answer',
    text: '⚠️ Таны "төлөхгүй" гэсэн хариултыг албан ёсоор тэмдэглэж авлаа.\n\n' +
      'Нэг зүйлийг маш тодорхой хэлье: зээл бол гэрээгээр хүлээсэн ХУУЛИЙН үүрэг. ' +
      stanceLine +
      'энэ нь хуулийн байгууллага, ШҮҮХЭД албан ёсоор шилжүүлэх хүртэл үргэлжилнэ гэдгийг ' +
      'маш сайн ойлгоорой.\n\n' +
      'Шүүхийн шатанд очвол үндсэн зээл дээр алданги, шүүхийн зардал нэмэгдэж, ' +
      'зээлийн мэдээллийн санд муу түүх үлддэг тул цаашид хаанаас ч зээл авахад ' +
      'хүндрэлтэй болдог — энэ нь таны л алдагдал.\n\n' +
      'Энэ замаар явахгүй байх ганц арга бол ОДОО шийдэх:\n' +
      '  • "Төлье" гэвэл — нийт дүнг тань яг одоо гаргаж өгье\n' +
      '  • Төлөх боломжгүй ХҮНДРЭЛТЭЙ байгаа бол шалтгаанаа хэлээрэй — ' +
      'журмын хүрээнд гарц хайя\n\n' +
      'Сонголт таных. Дуугүй өнгөрөөх, татгалзах хоёр л таны байдлыг дордуулна.',
    suggestions: ['Төлье', 'Хүндрэлтэй байна', 'Дүнгээ шалгуулъя'],
    meta: { intent: 'refusal' }
  };
}

// ═══════════════════════════════════════════════════════════════
// ⚖️ ХЭТРЭЛТИЙН ЗЭРЭГЛЭЛ — өнгө аяс хэтрэлтээс хамаарч ХАТУУРНА
// ═══════════════════════════════════════════════════════════════
// 6 сар, 1 жил хэтэрсэн, дайрч давшилсан хүнд "маргааш ингээрэй"
// гэх нь байгууллагын эрх ашгийг зөрчинө. Зэрэглэл:
//   mild   (< 30 хоног)  — эелдэг, шийдэл санал болгоно
//   firm   (30-89)        — тодорхой шаардлага + алданги
//   severe (90+ эсвэл журмын legal.actionAfterDays-ээс дээш)
//          — хуулийн шатны албан мэдэгдэл, эцсийн хугацаатай
function collectionsStance(overdueDays) {
  const policy = require('../knowledge/policy');
  const legalAfter = policy.get('legal.actionAfterDays');
  const deadline = policy.get('legal.warningDeadlineDays');
  const deadlineDays = (deadline.known && deadline.value != null)
    ? Number(deadline.value) : 7;
  const threshold = (legalAfter.known && legalAfter.value != null)
    ? Number(legalAfter.value) : 90;

  if (overdueDays == null) return { tier: 'unknown', deadlineDays, threshold };
  if (overdueDays >= threshold) {
    return { tier: 'severe', deadlineDays, threshold,
             configured: legalAfter.known && legalAfter.value != null };
  }
  if (overdueDays >= 30) return { tier: 'firm', deadlineDays, threshold };
  return { tier: 'mild', deadlineDays, threshold };
}

// Ноцтой хэтрэлтийн АЛБАН МЭДЭГДЭЛ — хатуу, тодорхой, гэхдээ
// гарцыг нь хамт зааж өгнө (заналхийлэл биш, албан шаардлага).
function legalWarningText(days, stance) {
  const policy = require('../knowledge/policy');
  const note = policy.get('legal.note');
  const dayLabel = days >= 365
    ? Math.floor(days / 365) + ' жил гаруй (' + days + ' хоног)'
    : days + ' хоног';

  let t = '⚠️ БАЙГУУЛЛАГЫН АЛБАН МЭДЭГДЭЛ\n\n' +
    `Таны зээлийн хугацаа ${dayLabel} хэтэрсэн байна. Энэ бол энгийн ` +
    'сануулгын шат аль хэдийн ӨНГӨРСӨН, маш ноцтой түвшний хэтрэлт.\n\n';

  if (stance.configured) {
    t += `Манай байгууллагын журмаар ${stance.threshold} хоногоос хэтэрсэн ` +
      'зээлийг дараагийн шат руу шилжүүлдэг бөгөөд үүнд хуулийн байгууллага, ' +
      'ШҮҮХЭД албан ёсоор шилжүүлэх арга хэмжээ багтдаг гэдгийг маш сайн ойлгоорой.\n\n';
  } else {
    t += 'Гэрээ болон холбогдох хуулийн дагуу байгууллага дараагийн шатны ' +
      'арга хэмжээ авах бүрэн эрхтэй бөгөөд үүнд хуулийн байгууллага, ШҮҮХЭД ' +
      'албан ёсоор шилжүүлэх арга хэмжээ багтдаг гэдгийг маш сайн ойлгоорой.\n\n';
  }

  t += `Ойрын ${stance.deadlineDays} хоногт багтааж энэ асуудлаа шийдвэрлэхгүй бол ` +
    'таны хэргийг хуулийн дагуу албан ёсоор шилжүүлэх болно.\n\n';

  if (note.known && note.value) t += String(note.value) + '\n\n';
  return t;
}

function buildPromiseReply(mem, a, opts = {}) {
  const policy = require('../knowledge/policy');
  const prevDays = (mem.case && mem.case.days != null) ? mem.case.days : null;
  mem.case = { type: 'promiseToPay', at: Date.now() };
  mem.unknownStreak = 0;

  // ⚖️ Хэтрэлт хэр ноцтойг мэдэж байвал (мессежээс нь эсвэл өмнөх
  //    ярианаас) — зэрэглэлээр өнгө аяс шийднэ
  const knownDays = a.overdueDays != null ? a.overdueDays : prevDays;
  if (knownDays != null) mem.case.days = knownDays;
  const stance = collectionsStance(knownDays);

  if (stance.tier === 'severe') {
    // "Маргааш ингээрэй" гэх зөөлөн хүлээлт ЭНД БАЙХГҮЙ.
    mem.awaiting = { type: 'promiseDate' };
    return {
      kind: 'answer',
      text: legalWarningText(knownDays, stance) +
        'Төлнө гэж хэлж байгааг тань бүртгэж авъя — гэхдээ энэ удаад ' +
        'ТОДОРХОЙ ОГНОО хэрэгтэй:\n\n' +
        `📅 Ойрын ${stance.deadlineDays} хоногийн ДОТОРХ яг аль өдөр төлөхөө бичнэ үү.\n` +
        '💳 Нийт төлөх дүнгээ (алдангитай нь) яг одоо мэдье гэвэл утас/регистрээ бичээрэй.\n' +
        '🔄 Нэг дор төлөх боломжгүй бол мөн шууд хэлээрэй — байгууллагын журмын ' +
        'хүрээнд ямар гарц байгааг хамт шалгая. Дуугүй өнгөрөөх нь л хамгийн муу сонголт.',
      suggestions: ['Маргааш төлнө', 'Энэ долоо хоногт', 'Дүнгээ шалгуулъя', 'Нэг дор төлж чадахгүй'],
      meta: { intent: 'promiseToPay', tier: 'severe' }
    };
  }

  // Хугацаа нь мессежинд аль хэдийн байвал ("цалин ороод төлчихнө",
  // "маргааш төлнө") — дахин асууж ярвиглахгүй, шууд бүртгэнэ
  const already = parsePromiseDate(a.text) || parsePromiseDate(a.raw);
  if (already) {
    mem.case.promiseDate = already.iso;
    mem.case.promiseLabel = already.label;
    try {
      const db = require('../database/db');
      db.saveUnhandled(mem.sessionId,
        `[ТӨЛӨХ АМЛАЛТ] ${already.label}${already.iso ? ' (' + already.iso + ')' : ''} — "${a.raw}"`,
        'төлөх амлалт ' + (already.iso || already.label), 'web').catch(() => {});
    } catch (e) { /* бүртгэл амжилтгүй ч яриа зогсохгүй */ }

    const daily0 = policy.get('penalty.dailyRate');
    const penLine = (daily0.known && daily0.value != null)
      ? `өдөр бүр үлдэгдлээс ${(Number(daily0.value) * 100).toFixed(1).replace(/\.0$/, '')}% алданги нэмэгдсээр байгаа`
      : 'гэрээнд заасан алданги өдөр бүр нэмэгдсээр байгаа';

    return {
      kind: 'answer',
      text: (opts.angry
          ? 'Ойлголоо — дахин дахин шаардуулах таатай биш гэдгийг мэдэж байна.\n\n'
          : '') +
        `"${already.label}" төлнө гэдгийг тань албан ёсоор тэмдэглэлээ. ` +
        `Үгэндээ хүрнэ гэдэгт итгэж байна.\n\n` +
        `⚠️ Байгууллагын зүгээс үнэнчээр сануулахад: төлөлт бүртгэгдэх хүртэл ${penLine} ` +
        `тул амласан хугацаандаа багтаах нь таны ашигт нийцнэ.\n\n` +
        `💳 Яг төлөх дүнгээ (алдангитай нь) мэдье гэвэл утас/регистрээ бичээрэй.\n` +
        `🔄 Хүндхэн байвал "сунгах" гэж бичээрэй — журмын дагуу боломжийг шалгая.`,
      suggestions: ['Дүнгээ шалгуулъя', 'Сунгах', 'Төлчихсөн'],
      meta: { intent: 'promiseRecorded' }
    };
  }

  mem.awaiting = { type: 'promiseDate' };

  // Алдангийн мэдээлэл — ЗӨВХӨН байгууллагын журмаас, зохиохгүй
  const daily = policy.get('penalty.dailyRate');
  let penaltyLine;
  if (daily.known && daily.value != null) {
    const pct = (Number(daily.value) * 100).toFixed(1).replace(/\.0$/, '');
    penaltyLine = `хугацаа хэтэрсэн өдөр бүр үлдэгдэл дүнгээс ${pct}% алданги нэмэгдэж байгаа`;
  } else {
    penaltyLine = 'гэрээнд заасан алданги өдөр бүр нэмэгдсээр байгаа';
  }

  const opener = opts.angry
    ? 'Ойлголоо — дахин дахин шаардуулах таатай биш гэдгийг мэдэж байна.\n\n'
    : '';

  return {
    kind: 'answer',
    text: opener +
      'Төлнө гэдгийг тань хүлээж авлаа. Гэхдээ байгууллагын зүгээс нэг зүйлийг ' +
      `үнэнчээр хэлэх үүрэгтэй: ${penaltyLine} тул хойшлох тусам төлөх дүн тань өссөөр байна.\n\n` +
      '📅 Хэзээ төлөхөө хэлж өгөөч (жишээ: "маргааш", "10 сарын 1", "цалин ороход") — ' +
      'амлалтыг тань албан ёсоор бүртгэе. Бүртгэлтэй амлалт бол таны талд ажилладаг баримт.\n\n' +
      '💳 Яг өнөөдрийн төлөх дүнг (алдангитай нь) мэдье гэвэл бүртгэлтэй утас эсвэл ' +
      'регистрээ бичээрэй.\n' +
      '🔄 Нэг дор төлөхөд хүндхэн байвал "сунгах" гэж бичээрэй — байгууллагын ' +
      'журмын дагуу сунгах боломжийг тань шалгая.',
    suggestions: ['Маргааш төлнө', 'Цалин ороход', 'Дүнгээ шалгуулъя', 'Сунгах'],
    meta: { intent: 'promiseToPay' }
  };
}

// Амлалтын огноог уншина: "маргааш", "нөгөөдөр", "3 хоногийн дараа",
// "10 сарын 1", "2026-10-01", "цалин ороход"
function parsePromiseDate(raw) {
  const t = String(raw || '').toLowerCase();
  const today = new Date();
  const mk = d => {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
    // ⚠️ toISOString() UTC руу шилждэг тул Монголын цагаар "маргааш"
    //    нь өмнөх өдөр болж бичигддэг байв — локал бүрэлдэхүүнээр угсарна
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return dt.getFullYear() + '-' + mm + '-' + dd;
  };
  // Цалин болон "дараа сар"-ын амлалт "маргааш"-аас түрүүнд —
  // "маргааш цалин авна, дараа сард төлнө" гэвэл төлөх нь сүүлийнх
  if (/цалин.{0,14}(оро|ирэ|гар|буу|ав)|цалингаа авмагц|цалинтай болмогц/.test(t)) {
    return { iso: null, label: 'цалин орохоор' };
  }
  const nextMonthDay = t.match(/дараа сарын\s*(\d{1,2})/);
  if (nextMonthDay) {
    const d1 = new Date(today.getFullYear(), today.getMonth() + 1, parseInt(nextMonthDay[1], 10));
    const mm1 = String(d1.getMonth() + 1).padStart(2, '0');
    return { iso: d1.getFullYear() + '-' + mm1 + '-' + String(d1.getDate()).padStart(2, '0'),
             label: 'дараа сарын ' + nextMonthDay[1] };
  }
  if (/дараа сард|ирэх сард|дараа сар багтаа/.test(t)) return { iso: null, label: 'дараа сард' };
  const thisMonthDay = t.match(/(?:энэ )?сарын\s*(\d{1,2})\s*нд/);
  if (thisMonthDay) {
    const dayN = parseInt(thisMonthDay[1], 10);
    const passed = dayN <= today.getDate();
    const d2 = new Date(today.getFullYear(), today.getMonth() + (passed ? 1 : 0), dayN);
    const mm2 = String(d2.getMonth() + 1).padStart(2, '0');
    return { iso: d2.getFullYear() + '-' + mm2 + '-' + String(d2.getDate()).padStart(2, '0'),
             label: 'сарын ' + dayN + '-нд' };
  }
  if (/маргааш|margaash/.test(t)) return { iso: mk(1), label: 'маргааш' };
  if (/нөгөөдөр|нэгээдэр/.test(t)) return { iso: mk(2), label: 'нөгөөдөр' };
  const nDays = t.match(/(\d{1,2})\s*хоног/);
  if (nDays) return { iso: mk(parseInt(nDays[1], 10)), label: nDays[1] + ' хоногийн дараа' };
  if (/энэ долоо хоног|долоо хоногт багтаа/.test(t)) return { iso: mk(7), label: 'энэ долоо хоногт' };
  const d = mathBrain.parseDate(t);
  if (d) return { iso: d.toISOString().slice(0, 10), label: d.toISOString().slice(0, 10) };
  return null;
}

function handleAwaiting(mem, a) {
  const w = mem.awaiting;
  if (!w) return null;
  const e = a.entities;

  // 🚧 "Манайх зөвхөн зээлийн мэдээлэл өгдөг" гэж хэлсний ДАРААХ хариу
  if (w.type === 'scopeProbe') {
    mem.awaiting = null;
    if (mem.inFlow) return null;   // урсгал доторх яриа — хил хамаагүй
    // "Зээл БИШ ээ, энийг хэлээд өг" — зөрүүдэлж байна → цэвэрхэн хаана
    // ⚠️ Зөвхөн "зээл БИШ" гэсэн шууд үгүйсгэл — "мөнгө алга" мэт
    //    хүндрэлийн үг энд орж болохгүй (тэр нь зээлийн яриа мөн)
    const denies = /зээл\s*(?:биш|бишэ)|биш\s*ээ?,?\s*зээл/.test(a.text);
    // Бүдүүлэг + зээлийн ямар ч сэжимгүй ("хэнд ч хамаагүй писда минь
    // ххахах") → хараалын үг санамсаргүй сэдэвтэй таарсан ч хамаагүй,
    // ЦЭВЭРХЭН хаана
    if (a.vulgar && !isLoanish(a) && !a.hardship && !nlu.payTense(a.text)) {
      return buildScopeGoodbye(mem);
    }
    if (!denies) {
      // Зээлийн яриа руу эргэж орвол — хэвийн зам үргэлжилнэ
      const r0 = TOPICS.resolve(a);
      const backOnTopic =
        (r0.topic && r0.confidence !== 'none' && r0.confidence !== 'low') ||
        isLoanish(a) || a.hardship || a.overdueDays != null ||
        !!nlu.payTense(a.text);
      if (backOnTopic) return null;
    }
    // Дахиад л хамаагүй зүйл / бүдүүлэг / "зээл биш" → баяртай
    return buildScopeGoodbye(mem);
  }

  if (w.type === 'calc') {
    if (w.need === 'amount' && e.amount) return handleCalculate(mem, a);
    if (w.need === 'months' && e.months) return handleCalculate(mem, a);
    // Ганц тоо бичсэн бол ("12") хүлээж буй талбар гэж үзнэ
    const bare = a.text.match(/^\s*(\d+)\s*$/);
    if (bare) {
      const n = parseInt(bare[1], 10);
      if (w.need === 'months' && n >= 1 && n <= 120) {
        mem.sticky.months = n;
        return handleCalculate(mem, a);
      }
      if (w.need === 'amount' && n >= 100000) {
        mem.sticky.amount = n;
        return handleCalculate(mem, a);
      }
      // "3" гэвэл 3 сая гэсэн үг байх магадлалтай
      if (w.need === 'amount' && n > 0 && n <= 50) {
        mem.sticky.amount = n * 1000000;
        return handleCalculate(mem, a);
      }
    }
    return null;
  }

  if (w.type === 'advisor') {
    const before = JSON.stringify(mem.profile);
    Object.assign(mem.profile, advisor.readProfileSignals(a));

    // Ажил эрхлэлтийн богино хариултыг тусад нь барина
    if (w.need === 'employment' && !mem.profile.employment) {
      const t = a.text;
      if (/цалин|ажилтай|ажилладаг|албан/.test(t)) mem.profile.employment = 'salaried';
      else if (/хувиараа|бизнес|наймаа/.test(t)) mem.profile.employment = 'selfEmployed';
      else if (/оюутан|сурагч|сурдаг/.test(t)) mem.profile.employment = 'student';
      else if (/тэтгэвэр|ахмад/.test(t)) mem.profile.employment = 'pensioner';
      else if (/ажилгүй|байхгүй/.test(t)) mem.profile.employment = 'unemployed';
    }
    // Ганц тоо: асууж байсан талбар руу ононо
    const bare = a.text.match(/^\s*(\d+)\s*$/);
    if (bare) {
      const n = parseInt(bare[1], 10);
      if (w.need === 'age' && n >= 10 && n <= 99) mem.profile.age = n;
      if (w.need === 'months' && n >= 1 && n <= 120) mem.profile.months = n;
      if (w.need === 'income' && n >= 1000) mem.profile.income = n;
      else if (w.need === 'income' && n > 0 && n < 100) mem.profile.income = n * 100000;
    }
    // Тийм/үгүй хэлбэрийн хариулт (барьцаа гэх мэт)
    if (w.need === 'collateral' && mem.profile.collateral == null) {
      if (/^(тийм|байгаа|бий|байна|за)/.test(a.text)) mem.profile.collateral = true;
      else if (/^(үгүй|байхгүй|алга|үгүйээ)/.test(a.text)) mem.profile.collateral = false;
    }

    // 📜 "Өмнө нь зээл авч байсан уу?" гэсэн асуултын товч хариулт
    if (w.need === 'previousLoan' && mem.profile.previousLoan == null) {
      if (/^(тийм|авч байсан|байсан|бий|за тийм|авсан)/.test(a.text)) {
        mem.profile.previousLoan = true;
      } else if (/^(үгүй|аваагүй|байхгүй|анх|анхны|үгүй ээ)/.test(a.text)) {
        mem.profile.previousLoan = false;
        mem.profile.creditIssue = false;
      }
    }

    // ⚠️ "Зээлийн санд зөрчил байгаа юу?" — "мэдэхгүй" гэдэг нь бодит
    //    бөгөөд түгээмэл хариулт. Гэм биш — шалгах замыг нь зааж өгнө.
    if (w.need === 'creditIssue' && mem.profile.creditIssue == null) {
      if (/^(үгүй|байхгүй|алга|цэвэр|зөрчилгүй|үгүй ээ)/.test(a.text)) {
        mem.profile.creditIssue = false;
      } else if (/^(тийм|байгаа|бий|зөрчилтэй|хэтэрсэн)/.test(a.text)) {
        mem.profile.creditIssue = true;
        mem.profile.creditHistory = 'bad';
      } else if (/мэдэхгүй|мэдэхгvй|сайн мэдэхгүй|мэдэхгүй ээ/.test(a.text)) {
        mem.profile.creditIssue = 'unknown';
        mem.awaiting = null;
        const s = advisor.subjectWords(mem.profile);
        const who = s.isSelf ? 'та' : s.who.toLowerCase();
        return {
          kind: 'answer',
          text: `Зүгээр ээ, ихэнх хүн мэддэггүй.\n\n` +
            `📌 Хоёр аргаар шалгаж болно:\n` +
            `  1. Монголбанкны зээлийн мэдээллийн сангаас ${who} өөрөө үнэгүй лавлагаа авах\n` +
            `  2. Бидэнд хүсэлт гаргахад бид шалгаад хэлнэ (нэмэлт төлбөргүй)\n\n` +
            `💡 Зөрчил байсан ч гарц байдаг — хугацаа хэтэрсэн зээлээ хаачихвал асуудал шийдэгддэг.\n\n` +
            `Үргэлжлүүлье — хүсэлт гаргах бол "хүсэлт" гэж бичээрэй. Өөр асуух зүйл байвал чөлөөтэй бичээрэй.`,
          suggestions: ['Хүсэлт өгөх', 'Холбоо барих', 'Тооцоо хийх']
        };
      }
    }

    // 🔢 Тоог ХҮЛЭЭЖ БУЙ талбарт нь оноох
    // "600 мянга" гэсэн хариулт нь зээлийн дүн биш, ОРЛОГО гэсэн үг —
    // учир нь бид яг одоо орлогыг нь асуусан.
    if (w.need === 'income' && mem.profile.income == null && a.entities.amount) {
      mem.profile.income = a.entities.amount;
      delete mem.profile.amount;
    }
    if (w.need === 'amount' && mem.profile.amount == null && a.entities.amount) {
      mem.profile.amount = a.entities.amount;
    }

    if (JSON.stringify(mem.profile) !== before) return handleEligibility(mem, a);

    // ⚠️ ХАРИУЛТЫГ ТАНИЖ ЧАДСАНГҮЙ — ГЭХДЭЭ УРСГАЛАА ОРХИХГҮЙ
    //
    // Өмнө нь энд `return null` хийдэг байсан нь ноцтой алдаа байв:
    // хэрэглэгч бидний аль хэдийн мэддэг зүйлээр хариулахад
    // (жишээ: "юу хийдэг вэ?" гэхэд "оюутан" гэвэл, оюутан гэдгийг
    // нь эхний мессежээс мэдчихсэн байсан тул "өөрчлөлт алга" болж)
    // зөвлөх яриа тасарч, бүтээгдэхүүний танилцуулга руу унадаг байв.
    //
    // Одоо: хэрэглэгч ҮНЭХЭЭР өөр үйлдэл хүсээгүй л бол тухайн
    // асуултыг алгасаад ЯРИАГАА ҮРГЭЛЖЛҮҮЛНЭ.
    const other = TOPICS.resolve(a);
    const wantsSomethingElse = other.topic &&
      (other.topic.flow || other.topic.intent === 'calculate');
    if (wantsSomethingElse) return null;   // жинхэнэ сэдэв солив — гарна

    mem.skipped = mem.skipped || {};
    mem.skipped[w.need] = true;
    return handleEligibility(mem, a);
  }

  // 💳 Төлөх амлалтын огноог хүлээж байна
  if (w.type === 'promiseDate') {
    const promised = parsePromiseDate(a.raw);
    if (promised) {
      mem.awaiting = null;
      if (mem.case && mem.case.type === 'promiseToPay') {
        mem.case.promiseDate = promised.iso;
        mem.case.promiseLabel = promised.label;
      }
      // Амлалтыг админд харагдахаар бүртгэнэ (ажилтан мөрдөж болно)
      try {
        const db = require('../database/db');
        db.saveUnhandled(mem.sessionId,
          `[ТӨЛӨХ АМЛАЛТ] ${promised.label}${promised.iso ? ' (' + promised.iso + ')' : ''} — "${a.raw}"`,
          'төлөх амлалт ' + (promised.iso || promised.label), 'web').catch(() => {});
      } catch (e) { /* бүртгэл амжилтгүй ч яриа зогсохгүй */ }

      return {
        kind: 'answer',
        text: `За, "${promised.label}" гэж албан ёсоор тэмдэглэлээ. Үгэндээ хүрнэ гэдэгт итгэж байна.\n\n` +
          `⚠️ Нэг зүйлийг л сануулъя: төлөлт бүртгэгдэх хүртэл алданги журмын дагуу ` +
          `тоологдсоор байгаа тул амласан өдрөө төлөх нь таны ашигт нийцнэ.\n\n` +
          `💡 Төлснийхөө дараа "төлчихсөн" гэж бичээрэй — шууд шалгаад баталгаажуулж өгье. ` +
          `Яг төлөх дүнгээ (алдангитай нь) мэдье гэвэл утас/регистрээ бичээрэй.`,
        suggestions: ['Дүнгээ шалгуулъя', 'Сунгах', 'Үндсэн цэс'],
        meta: { intent: 'promiseRecorded' }
      };
    }
    // Огноо биш өөр зүйл бичсэн — амлалтын горимоос гаргаж, ердийн
    // замаар боловсруулна (хүнийг хүчлэхгүй)
    mem.awaiting = null;
    return null;
  }

  // 💳 "Төлчихсөн үү, төлөх гэж байна уу" тодруулгын хариу
  if (w.type === 'payClarify') {
    mem.awaiting = null;
    if (/хийчихсэн|төлчихсөн|толчихсон|төлсөн|орсон|орчихсон|шилжүүлсэн/.test(a.text)) {
      mem.case = { type: 'paymentIssue', at: Date.now() };
      return {
        kind: 'flow', flow: 'paymentIssue', topicId: 'paymentIssue',
        ack: 'За, төлчихсөн юм байна — тэгвэл бүртгэгдсэн эсэхийг нь шууд шалгаад өгье.\n\n' +
          '📱 Бүртгэлтэй утасны дугаар эсвэл регистрийн дугаараа бичээрэй. ' +
          '📷 Баримтын зураг байвал шууд явуулж болно.'
      };
    }
    if (/төлнө|толно|тулно|төлье|амлая|маргааш|болно|орохоор/.test(a.text)) {
      return buildPromiseReply(mem, a);
    }
    return null;   // өөр зүйл — ердийн зам
  }

  if (w.type === 'clarify') {
    // Аль сонголтыг хэлснийг таана: "1"/"2" дугаар ч бай,
    // "сунгалт", "шинэ зээлийн тухай" гэж ҮГЭЭР ч бай.
    // (Өмнө нь зөвхөн "1"/"2"-ыг л ойлгодог байсан — үгээр
    //  хариулсан хүний тодруулга хаягдаж, дахин эхнээс таамагладаг байв.)
    let chosen = null;
    const num = a.text.match(/^\s*([12])\s*$/);
    if (num) {
      chosen = w.options[parseInt(num[1], 10) - 1] || null;
    } else {
      // Богино хариултыг сонголтуудтай тааруулна
      for (const opt of w.options) {
        if (opt && TOPICS.topicMatches(opt, a.text, a.raw)) { chosen = opt; break; }
      }
    }

    if (chosen) {
      mem.awaiting = null;
      // 🎓 ХАМГИЙН ҮНЭТЭЙ СУРГАЛТЫН ЖИШЭЭ
      // Хэрэглэгч ӨӨРӨӨ "энэ мөн" гэж заасан тул алдаагүй шошго.
      learning.learnFromClarify(mem.sessionId, w.source, chosen.id);
      // Анхны асуултын дүн/хугацаа зэрэг мэдээллийг хадгална —
      // хариулт тэдгээрийг ашиглаж чадна
      if (w.source && w.source.entities) {
        if (w.source.entities.amount) mem.sticky.amount = w.source.entities.amount;
        if (w.source.entities.months) mem.sticky.months = w.source.entities.months;
      }
      return answerTopic(mem, a, chosen);
    }

    // Сонголттой таарахгүй ШИНЭ асуулт байна — тодруулгыг орхиж,
    // шинэ асуултыг нь ердийн замаар боловсруулна
    mem.awaiting = null;
    return null;
  }

  return null;
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ СЭДВЭЭР ХАРИУЛАХ
// ═══════════════════════════════════════════════════════════════

// chat.js-ийн RESPONSES-ийг топикт дамжуулах шаардлагатай тул
// гаднаас тохируулна (тойрог хамаарал үүсгэхгүйн тулд)
let RESPONSES_REF = null;
function setResponses(R) { RESPONSES_REF = R; }

function answerTopic(mem, a, topic) {
  // Урсгал эхлүүлэх сэдэв — chat.js өөрөө барина (аюулгүй байдлын логик тэнд)
  if (topic.flow) {
    // 🚧 ХУДАЛ НАЙДВАР ТӨРҮҮЛЭХГҮЙ
    // "Би 17 настай, зээл авмаар" гэсэн хүнд маягт нээж, 5 асуулт асуугаад
    // эцэст нь татгалзах нь хамгийн муу туршлага. Жинхэнэ зээлийн ажилтан
    // эхний өгүүлбэрээс нь ойлгоод шууд хэлдэг. Тиймээс хүсэлт эхлүүлэхийн
    // өмнө мэдэгдэж буй нөхцөлд саад байгаа эсэхийг шалгана.
    if (topic.flow === 'apply' && Object.keys(mem.profile).length) {
      const as = advisor.assess(mem.profile);
      if (as.blockers.length) {
        return {
          kind: 'answer',
          text: advisor.explainAssessment(as),
          suggestions: persona.SUGGESTIONS.escalate,
          meta: { intent: 'eligibility', blocked: as.blockers.map(b => b.id) }
        };
      }
    }
    return { kind: 'flow', flow: topic.flow, topicId: topic.id };
  }

  // Тусгай чадварууд
  if (topic.intent === 'calculate') return handleCalculate(mem, a);
  if (topic.intent === 'eligibility') return handleEligibility(mem, a);
  // 💳 Уургүй ч "маргааш төлнө өө" гэвэл мөн амлалтын горимоор
  if (topic.id === 'paymentPromise') return buildPromiseReply(mem, a);

  if (typeof topic.reply === 'function') {
    let text = topic.reply(RESPONSES_REF);
    const key = 'topic:' + topic.id;

    // Ижил хариултыг дахин өгөх гэж байвал өөр эхлэлтэй болгоно
    if (isRepeat(mem, key)) {
      text = `${persona.pick(persona.CONNECTORS.repeat)}\n\n${text}`;
    }
    remember(mem, key);

    return {
      kind: 'answer',
      text,
      suggestions: suggestionsFor(topic.id),
      meta: { topicId: topic.id }
    };
  }

  return null;
}

function suggestionsFor(topicId) {
  const map = {
    greeting: persona.SUGGESTIONS.main,
    loanInfo: persona.SUGGESTIONS.afterInfo,
    consumer: persona.SUGGESTIONS.afterInfo,
    business: persona.SUGGESTIONS.afterInfo,
    salary: persona.SUGGESTIONS.afterInfo,
    interest: persona.SUGGESTIONS.afterCalc,
    documents: persona.SUGGESTIONS.afterInfo,
    collateral: persona.SUGGESTIONS.afterInfo,
    income: persona.SUGGESTIONS.afterCalc,
    complaint: persona.SUGGESTIONS.escalate,
    humanAgent: persona.SUGGESTIONS.escalate,
    smalltalk: persona.SUGGESTIONS.main
  };
  return map[topicId] || null;
}

// ═══════════════════════════════════════════════════════════════
// 4.5️⃣ 🗣️ ТОДРУУЛЖ АСУУХ — хүн шиг зан чанарын ГОЛ хэсэг
// ═══════════════════════════════════════════════════════════════
//
// Робот ба хүний хамгийн том ялгаа:
//
//   ❌ Робот: "зээл" гэсэн үг сонсонгуут БҮХ бүтээгдэхүүнээ асгана
//   ✅ Хүн:   "Тодруулъя — та шинэ зээл сонирхож байна уу, эсвэл
//              өөрийнхөө зээлийн мэдээлэл авах гэсэн үү?"
//
// Монгол хэлэнд олон үг ХОЁР УТГАТАЙ:
//
//   "хүү"     → ерөнхий хүүгийн хувь уу, МИНИЙ зээлийн хүү юу?
//   "төлбөр"  → яаж төлөх вэ, эсвэл МИНИЙ төлбөр хэд вэ?
//   "хугацаа" → нөхцөлийн хугацаа уу, МИНИЙ зээл хэзээ дуусах уу?
//
// Таамаглаж буруу хариулахаас АСУУХ нь үргэлж дээр. Нэг нэмэлт
// асуулт нь буруу хариултын араас 3 мессеж залруулахаас хамаагүй
// хурдан.
//
// 💡 Нэмэлт ашиг: хэрэглэгч сонголт хийхэд тэр нь суралцах давхаргад
//    ЦЭВЭР сургалтын жишээ болж, дараа удаа асуухаа болино.

const AMBIGUOUS_CONCEPTS = [
  {
    id: 'loan-generic',
    // Зүгээр л "зээл" гэсэн богино асуулт
    // ⚠️ "Зээлийн мэдээлэл" гэдгийг энд БҮҮ оруул — энэ нь үндсэн цэсний
    //    ТОВЧНЫ нэр. Товч дарсан хүнээс "юу гэсэн үг вэ?" гэж асуух нь
    //    хамгийн бухимдмаар зүйл. Зөвхөн зүгээр л "зээл" гэсэн богино,
    //    үнэхээр хоёрдмол асуултыг л тодруулна.
    test: a => /^(зээл|зээлийн|зээлүүд|зээл ээ)\s*\??$/.test(a.text.trim()),
    intro: '😊 Тодруулж асууя — ингэвэл яг хэрэгтэй мэдээллийг тань шууд өгье.',
    options: [
      { label: '📋 Шинэ зээлийн нөхцөл (хүү, дүн, хугацаа)', topic: 'loanInfo' },
      { label: '💼 Өөрийн зээлийн үлдэгдэл, төлбөр', topic: 'myLoan' }
    ]
  },
  {
    id: 'interest-generic',
    test: a => /^(хүү|хүүгийн|хүү нь|хүү хэд|хүүний)\s*\??$/.test(a.text.trim()),
    intro: '💯 Хүүгийн талаар асууж байна гэж ойлголоо.',
    options: [
      { label: '📊 Манай зээлийн хүүгийн ерөнхий нөхцөл', topic: 'interest' },
      { label: '💼 Миний зээлийн хүү хэд болж байгаа', topic: 'myLoan' }
    ]
  },
  {
    id: 'payment-generic',
    test: a => /^(төлбөр|төлөлт|төлөх|төлбөрийн|төлбөр төлөх)\s*\??$/.test(a.text.trim()),
    intro: '💳 Төлбөрийн талаар тодруулъя.',
    options: [
      { label: '🏦 Хаана, яаж төлөх вэ (данс, арга)', topic: 'payment' },
      { label: '💼 Миний төлбөр хэд, хэзээ вэ', topic: 'myLoan' }
    ]
  },
  {
    id: 'duration-generic',
    test: a => /^(хугацаа|хугацааны|хэдэн сар|хэзээ)\s*\??$/.test(a.text.trim()),
    intro: '📅 Хугацааны талаар тодруулъя.',
    options: [
      { label: '📋 Зээлийн хугацааны нөхцөл (хэдэн сараар өгдөг)', topic: 'loanInfo' },
      { label: '💼 Миний зээл хэзээ дуусах вэ', topic: 'myLoan' }
    ]
  },
  {
    id: 'documents-generic',
    test: a => /^(баримт|бичиг|бичиг баримт|материал|документ)\s*\??$/.test(a.text.trim()),
    intro: '📄 Ямар баримтын тухай вэ?',
    options: [
      { label: '📋 Зээл авахад бүрдүүлэх бичиг баримт', topic: 'documents' },
      { label: '📑 Өөрийн гэрээ, төлөлтийн хуваарь авах', topic: 'contract' }
    ]
  }
];

// Тодруулах шаардлагатай эсэх — ЗӨВХӨН үнэхээр хоёрдмол утгатай үед.
// Хэрэглэгч "зээлЭЭ" гэж хэлсэн бол аль хэдийн тодорхой тул асуухгүй.
function findAmbiguity(a) {
  if (a.aboutSelf) return null;          // "өөрийн" гэдэг нь тодорхой
  if (a.entities.amount || a.entities.months) return null;  // тооцоо хүсэж байна
  if (a.wordCount > 4) return null;      // урт өгүүлбэрт хангалттай мэдээлэл бий

  return AMBIGUOUS_CONCEPTS.find(c => c.test(a)) || null;
}

function askClarification(mem, a, concept) {
  const topics = concept.options
    .map(o => TOPICS.getTopic(o.topic))
    .filter(Boolean);

  // Хариултыг барихад бэлдэнэ (сонголтыг нь суралцах давхарга сурна)
  mem.awaiting = { type: 'clarify', options: topics, source: a };

  const list = concept.options
    .map((o, i) => `  ${i + 1}️⃣ ${o.label}`)
    .join('\n');

  return {
    kind: 'clarify',
    text: `${concept.intro}\n\n${list}\n\n💬 Дугаараар нь бичээрэй (1 эсвэл 2), эсвэл өөрөөр тайлбарлаад бичсэн ч болно.`,
    suggestions: concept.options.map(o => o.label.replace(/^[^\s]+\s/, '').slice(0, 20)),
    meta: { clarify: concept.id }
  };
}

// ═══════════════════════════════════════════════════════════════
// 5️⃣ ДАГАЛДАХ АСУУЛТ (follow-up)
// ═══════════════════════════════════════════════════════════════
// "Хэрэглээний зээл" → "хүү нь хэд вэ?" → "тэгвэл 2 сая бол?"
// Эдгээр богино асуултууд ДАНГААРАА утгагүй. Өмнөх сэдэвтэй
// хамт үзэж байж л ойлгогдоно.

// Хэрэглэгч ӨӨРИЙНХӨӨ нөхцөл байдлыг ярьж байна уу, эсвэл бүтээгдэхүүний
// ерөнхий мэдээлэл асууж байна уу гэдгийг ялгана.
//   "оюутан зээл байдаг уу?"  → бүтээгдэхүүний асуулт (танилцуулга өгнө)
//   "би оюутан, зээл авмаар"  → хувийн нөхцөл (зөвлөгөө өгнө)
const PERSONAL_SLOTS = ['employment', 'age', 'income', 'collateral', 'creditHistory', 'citizenship', 'coBorrower'];

function looksPersonal(a, signals) {
  const has = PERSONAL_SLOTS.filter(k => signals[k] !== undefined);
  if (!has.length) return false;
  // Тоон баримт (нас/орлого) хэлсэн бол эргэлзээгүй хувийн мэдээлэл
  if (signals.age != null || signals.income != null) return true;
  // Нэгдүгээр биеэр ярьж байгаа эсэх
  if (/(^|\s)(би|миний|минь|надад|намайг|надтай)(\s|$)/.test(a.text)) return true;
  // Хоёр ба түүнээс дээш шинж зэрэг илэрвэл (жишээ: "ажилгүй, барьцаагүй")
  return has.length >= 2;
}

const FOLLOWUP_MARKERS = /^(тэгвэл|тэгээд|за тэгвэл|тэр|түүнийг|энэ|үүнийг|тэгэхээр|бас|нэмээд|тэгвэ)/;

function isFollowUp(a) {
  if (FOLLOWUP_MARKERS.test(a.text)) return true;
  // Богино асуулт + өөрөө утга агуулаагүй
  if (a.wordCount <= 4 && a.act.isQuestion) return true;
  // Зөвхөн тоо + нэгж ("24 сараар бол?")
  if (a.wordCount <= 3 && (a.entities.amount || a.entities.months)) return true;
  return false;
}

function handleFollowUp(mem, a) {
  if (!mem.lastTopicId) return null;
  const last = TOPICS.getTopic(mem.lastTopicId);
  if (!last) return null;

  // Өмнөх сэдэв тооцоо байсан бол шинэ тоогоор дахин бодно
  if (last.intent === 'calculate' || mem.sticky.amount || mem.sticky.months) {
    if (a.entities.amount || a.entities.months) {
      return handleCalculate(mem, a);
    }
  }

  // Өмнөх сэдэв зөвлөх байсан бол профайлыг баяжуулж үргэлжлүүлнэ
  if (last.intent === 'eligibility') {
    return handleEligibility(mem, a);
  }

  // Бусад тохиолдолд өмнөх сэдвийн түлхүүр үгсийг нэмж дахин таана
  const enriched = nlu.analyze(a.raw + ' ' + (last.keywords || []).slice(0, 2).join(' '));
  const r = TOPICS.resolve(enriched);
  if (r.topic && r.topic.id !== mem.lastTopicId && r.confidence === 'high') {
    return answerTopic(mem, a, r.topic);
  }

  // Эцэст нь өмнөх сэдвээ өөр өнцгөөс дахин тайлбарлана
  const res = answerTopic(mem, a, last);
  if (res && res.kind === 'answer') {
    res.text = `${persona.pick(persona.CONNECTORS.followUp)} ${res.text}`;
  }
  return res;
}

// ═══════════════════════════════════════════════════════════════
// 6️⃣ ОЙЛГОГДООГҮЙ ҮЕД — таамаглаж асууна
// ═══════════════════════════════════════════════════════════════
// Хуучин зан: "Ойлгосонгүй" + хатуу цэс (хэрэглэгч гацна).
// Шинэ зан: ойролцоо сэдвүүдийг санал болгоно — хүн яг ингэдэг.

// ═══════════════════════════════════════════════════════════════
// 🚧 СЭДВИЙН ХИЛ — "манайх зөвхөн зээлийн мэдээлэл өгдөг"
// ═══════════════════════════════════════════════════════════════
// Бодит хэрэг (2026-09): "чи хэний? 1950 мөн үү? тэр газар хаана
// байдаг юм бэ? зүгээр хэлээд өг" гэх мэт зээлтэй ОГТ хамаагүй
// асуултаар цаг нөхцөөх хүмүүс олширсон. Дүрэм:
//   1) Зээлийн ямар ч сэдэв орж ирээгүй бол → "Уучлаарай, танд яг
//      ямар асуудал байна вэ? Манайх зөвхөн зээлийн мэдээлэл өгдөг"
//   2) Үүний дараа ч бүдүүлэг эсвэл "зээл биш ээ, энийг хэлээд өг"
//      гэж шаавал → МАШ ЦЭВЭРХЭН өнгөөр "манайх ийм үйлчилгээ
//      үзүүлдэггүй. Баярлалаа, баяртай" гээд хаана (уухайлахгүй,
//      сургамжлахгүй). Зээлийн асуулт ирвэл хэзээд эргэж үйлчилнэ.
const LOANISH_RE = /зээл|төлб|төлө|төлч|төлц|хүү|данс|гэрээ|сунга|барьцаа|хугацаа|үлдэгдэл|шимтгэл|урьдчилгаа|хуулга|баталгаа|регистр|нөат|баримт|алданги|хэтэр|хоцор|банк|мөнгө|төгрөг|хаах|хүсэлт|zeel|tulbur|huu\b|dans/i;

function isLoanish(a) {
  return LOANISH_RE.test(a.text) || LOANISH_RE.test(String(a.raw || '').toLowerCase());
}

function buildScopeProbe(mem) {
  mem.awaiting = { type: 'scopeProbe' };
  mem.unknownStreak = 0;
  return {
    kind: 'answer',
    text: 'Уучлаарай, танд яг ямар асуудал тулгараад байна вэ? 🤔\n\n' +
      'Манайх зөвхөн ЗЭЭЛИЙН талаарх мэдээлэл, үйлчилгээ өгдөг тул ' +
      'өөр сэдвээр туслах боломжгүй.\n\n' +
      'Зээлтэй холбоотой асуулт байвал бичээрэй:\n' +
      '  • Зээлийн нөхцөл, хүү\n' +
      '  • Миний зээл (үлдэгдэл, хуваарь)\n' +
      '  • Төлбөр, сунгалт',
    suggestions: ['Зээлийн мэдээлэл', 'Миний зээл', 'Төлбөр', 'Асуух зүйл алга'],
    meta: { intent: 'scopeProbe', plain: true }
  };
}

function buildScopeGoodbye(mem, opts = {}) {
  mem.unknownStreak = 0;
  mem.awaiting = null;
  mem.scopeClosed = true;
  return {
    kind: 'answer',
    // Бүдүүлэг ирсэн ч ЦЭВЭРХЭН, тайван өнгө — маргалдахгүй, хаана
    text: opts.short
      ? 'Баяртай! Зээлийн талаар асуух зүйл гарвал хэзээд бичээрэй. 🙏'
      : 'Уучлаарай, манайх ийм үйлчилгээ үзүүлдэггүй ээ.\n\n' +
        'Зээлийн талаар асуух зүйл гарвал хэзээд бичээрэй. ' +
        'Баярлалаа, баяртай! 🙏',
    suggestions: [],
    meta: { intent: 'scopeGoodbye', plain: true }
  };
}

// Жинхэнэ үгтэй, ойлгомжтой өгүүлбэр мөн үү? Утгагүй дараалалд
// ("здфкйцв") сэдвийн хил биш, "ойлгосонгүй" зам нь ажиллах ёстой.
function isCoherent(a) {
  const lexicon = require('../knowledge/lexicon');
  const words = String(a.text || '').split(/[^а-яөүёa-z]+/i).filter(w => w.length >= 2);
  if (words.length < 2) return false;
  const known = words.filter(w => lexicon.isKnown(w)).length;
  return known / words.length >= 0.6;
}

// Байгууллагаас ҮЙЛЧИЛГЭЭ/БОЛОМЖ асууж буй хэлбэр — зээлийн үг
// ороогүй ч зээлтэй холбоотой байж магадгүй ("ачааллаа хөнгөвчлөх
// боломж байгаа юу") тул хил биш, тодруулах/сургалтын зам ажиллана
const SERVICE_RE = /боломж|болох уу|болдог уу|яаж|хэрхэн|хүсэлт|авмаар|авъя|авах гэс|асуудал|тусла|хөнгөл|чөлөөл/;

function handleUnknown(mem, a) {
  mem.unknownStreak++;

  // 🚧 Зээлийн ямар ч сэжим алга → сэдвийн хилийн зам
  const nearTopics = TOPICS.rankTopics(a, 3).filter(r => r.score >= 3);
  if (!mem.inFlow && !nearTopics.length && !isLoanish(a) && isCoherent(a) &&
      !SERVICE_RE.test(a.text)) {
    // Аль хэдийн баяртай гэсэн бол — богино, эелдэг давталт
    if (mem.scopeClosed) return buildScopeGoodbye(mem, { short: true });
    return buildScopeProbe(mem);
  }

  // 😠 Бухимдсан/сандарсан хүнийг оператор руу ТҮЛХЭХГҮЙ.
  //    Оронд нь ЮУ БОЛСНЫГ асууна — жинхэнэ ажилтан ингэдэг.
  if (a.emotion.label === 'angry' || a.emotion.label === 'anxious' || a.vulgar) {
    mem.awaiting = { type: 'whatHappened' };
    return {
      kind: 'answer',
      text: `Уучлаарай. Асуудлыг тодруулж шийдье.\n\n` +
        `Юу болсныг товчхон хэлж өгнө үү:\n\n` +
        `  • Зээлийн хугацаа хэтэрсэн үү?\n` +
        `  • Төлбөрөө хийж амжаагүй юу?\n` +
        `  • Сунгах гэсэн боловч болоогүй юу?\n` +
        `  • Эсвэл өөр асуудал уу?\n\n` +
        `Тодорхой болмогц яг юу хийхийг хэлье.`,
      suggestions: ['Хугацаа хэтэрсэн', 'Төлж амжаагүй', 'Сунгах гэсэн', 'Өөр асуудал']
    };
  }

  // ⚠️ ЭНД ӨМНӨ НЬ 3 УДАА ОЙЛГОХГҮЙ БОЛ ОПЕРАТОР РУУ ШИЛЖҮҮЛДЭГ БАЙВ.
  //    Хэрэглэгч хүн ХҮСЭЭГҮЙ байхад "ажилтантай холбогдоно уу" гэх нь
  //    ботын гол зорилгыг алдагдуулна. Одоо: аль хэсэг нь ойлгогдохгүй
  //    байгааг ХЭЛЖ, нэг үгээр тодруулахыг хүснэ — яриа тасрахгүй.
  //    (Оператор руу зөвхөн хэрэглэгч ӨӨРӨӨ хүсвэл humanAgent сэдэв очно.)
  if (mem.unknownStreak >= 3) {
    mem.unknownStreak = 0;
    mem.awaiting = { type: 'whatHappened' };
    return {
      kind: 'answer',
      text: `Уучлаарай, би таны хэлэх гээд байгааг барьж чадахгүй байна.\n\n` +
        `Нэг л үгээр хэлээд өгөөч — юуны талаар ярьж байна вэ?\n\n` +
        `  • "Хүү" — зээлийн хүүгийн тухай\n` +
        `  • "Төлбөр" — төлөх, данс, хуваарийн тухай\n` +
        `  • "Сунгалт" — хугацаа сунгах тухай\n` +
        `  • "Миний зээл" — өөрийн зээлээ шалгах\n` +
        `  • "Шинэ зээл" — зээл авах тухай\n\n` +
        `Эсвэл асуудлаа өөр үгээр тайлбарлаад бичээрэй — заавал ойлгоё.`,
      suggestions: ['Хүү', 'Төлбөр', 'Сунгалт', 'Миний зээл', 'Шинэ зээл']
    };
  }

  // Оноо багатай ч ямар нэг сэдэв дөхөж байвал таамаглана
  const ranked = TOPICS.rankTopics(a, 3).filter(r => r.score >= 3);
  if (ranked.length) {
    const names = ranked.slice(0, 3).map(r => r.topic.нэр || r.topic.id);
    // ⚠️ Анхны шинжилгээг ХАДГАЛНА: хэрэглэгч дугаараа сонгоход энэ нь
    //    "ийм өгүүлбэр = ийм сэдэв" гэсэн ЦЭВЭР сургалтын жишээ болно
    mem.awaiting = { type: 'clarify', options: ranked.slice(0, 2).map(r => r.topic), source: a };
    return {
      kind: 'clarify',
      text: `🤔 Асуултыг тань бүрэн ойлгосонгүй. Магадгүй эдгээрийн аль нэгийг асуусан болов уу?\n\n${names.map((n, i) => `  ${i + 1}️⃣ ${n}`).join('\n')}\n\n💡 Дугаараар нь бичээд ч болно, эсвэл өөрөөр тайлбарлаад бичээрэй.`,
      suggestions: names.slice(0, 3)
    };
  }

  return { kind: 'unknown', text: null, suggestions: persona.SUGGESTIONS.main };
}

// ═══════════════════════════════════════════════════════════════
// 7️⃣ ҮНДСЭН ФУНКЦ — think()
// ═══════════════════════════════════════════════════════════════
//
// Буцаах утга:
//   { kind: 'answer',   text, suggestions }     → шууд хариулна
//   { kind: 'flow',     flow: 'myLoan' }        → chat.js урсгал эхлүүлнэ
//   { kind: 'clarify',  text }                  → тодруулах асуулт
//   { kind: 'escalate', text }                  → хүн рүү чиглүүлэв
//   { kind: 'unknown',  text: null }            → AI fallback руу шилжинэ
//
function think(sessionId, rawMessage, opts = {}) {
  const mem = memoryOf(sessionId);
  const a = opts.analysis || nlu.analyze(rawMessage);

  mem.lastAt = Date.now();
  mem.turns++;
  mem.sessionId = sessionId;   // сургалтын давхаргад хэрэгтэй
  // Баталгаажуулалтын урсгал ДОТРООС дуудагдсан бол — хүн угаасаа
  // зээлийн яриан дотор байгаа тул сэдвийн хил энд ажиллахгүй
  mem.inFlow = !!opts.inFlow;

  // ── Профайл, entity-г ярианы туршид хуримтлуулна ──
  const signals = advisor.readProfileSignals(a);
  Object.assign(mem.profile, signals);
  if (a.entities.amount) mem.sticky.amount = a.entities.amount;
  if (a.entities.months) mem.sticky.months = a.entities.months;

  // ── Сэтгэл хөдлөл ──
  const emo = a.emotion.label;
  if (emo === 'angry') mem.angerStreak++; else if (emo !== 'neutral') mem.angerStreak = 0;

  // ⚠️ ЭНД ӨМНӨ НЬ БУРУУ ЗАН ҮЙЛ БАЙВ:
  //    Хоёр удаа уурласан хүнийг ШУУД оператор руу шилжүүлдэг байсан.
  //    Энэ нь хамгийн муу шийдэл — учир нь:
  //      • Хүн асуудлаа шийдүүлэхээр ирсэн, дугаар авахаар биш
  //      • Бухимдсан хүнийг өөр газар руу түлхэх нь бухимдлыг НЭМНЭ
  //      • Бот оператороос ялгарах утгаа алдана
  //
  //    Одоо: уур бол зөвхөн АЯ-г зөөлрүүлэх дохио. Асуудлыг нь
  //    үргэлжлүүлж шийднэ. Оператор руу зөвхөн хэрэглэгч ӨӨРӨӨ
  //    хүсвэл (humanAgent/contact сэдэв) эсвэл бид үнэхээр
  //    хийж чадахгүй зүйл байвал л холбоно.
  if (mem.angerStreak >= 2) mem.angerStreak = 0;

  // ── 0.9 💬 "ЧАТ АНДУУРЧИХЛАА" — андуурлаа хүлээсэн хүнийг чөлөөлнө ──
  // Буруу чат руу бичснээ өөрөө хэлж байгаа хүнд тайлбар, цэс,
  // "үйлчилгээ үзүүлдэггүй" гэх юм нуршилгүй — богино "Ойлголоо"
  // гээд орхино. Дараа нь яаж эргэж орж ирэх нь тэр хүний л хэрэг.
  if (nlu.wrongChat(a.text) || nlu.wrongChat(a.raw)) {
    mem.awaiting = null;
    mem.unknownStreak = 0;
    return {
      kind: 'answer',
      text: 'Ойлголоо. 🙂\n\nЗээлийн талаар асуух зүйл гарвал хэзээд бичээрэй.',
      suggestions: [],
      meta: { intent: 'wrongChat', plain: true }
    };
  }

  // ── 1. Хүлээж байсан хариулт байвал эхлээд түүнийг барина ──
  const awaited = handleAwaiting(mem, a);
  if (awaited) {
    mem.unknownStreak = 0;
    return decorate(mem, a, awaited);
  }

  // ── 1.35 🚫 "ТӨЛӨХГҮЙ" — ТАТГАЛЗАЛ ──
  // "Чадахгүй" биш "төлөхГҮЙ" гэж ЗОРИУД татгалзаж буй хүнд
  // өрөвдөх биш, албан арга хэмжээний хариу очно (ямар ч сэтгэл
  // хөдлөлтэй бичсэн бай).
  if (nlu.payRefusal(a.raw) || nlu.payRefusal(a.text)) {
    return buildRefusalReply(mem, a);
  }

  // ── 1.37 🚧 ХААСНЫ ДАРААХ ХАМААГҮЙ ЯРИА ──
  // Аль хэдийн "манайх ийм үйлчилгээ үзүүлдэггүй, баяртай" гэж
  // хаасан хүн дахиад л зээлтэй хамаагүй зүйл асуувал — яриаг дахин
  // дэлгэхгүй, богино эелдэг баяртай. ("тэгээд..." гэж эхэлбэл
  // үргэлжлэлийн зам өмнөх сэдвээ дахин тайлбарладаг байсныг хаана.)
  // Зээлийн бодит асуулт ирвэл доорх хэвийн зам ажиллаж эргэж үйлчилнэ.
  if (!mem.inFlow && mem.scopeClosed && !isLoanish(a) && !a.hardship && !nlu.payTense(a.text)) {
    const rScope = TOPICS.resolve(a);
    if (!rScope.topic || rScope.confidence === 'none' || rScope.confidence === 'low') {
      return buildScopeGoodbye(mem, { short: true });
    }
  }

  // ── 1.4 🆘 ХУГАЦАА ХЭТЭРСЭН / ТӨЛЖ АМЖААГҮЙ ──
  // Хамгийн эмзэг, хамгийн чухал тохиолдол. Хараал, бухимдал
  // байсан ч ХАМААГҮЙ — цаана нь байгаа асуудлыг шийднэ.
  // ⚠️ Гурав дахь нөхцөлд ӨМНӨ НЬ агуулгын шалгалт байгаагүй —
  //    "хэдэн хоног хэтэрсэн" гэж хүлээж байхад ЯМАР Ч мессеж
  //    (жишээ: "зээлийн хүү хэд вэ?") хэтрэлтийн урсгалд баригдаж,
  //    мөнхийн давталтад ордог байв. Одоо зөвхөн хэтрэлттэй
  //    ХОЛБООТОЙ хариу (хоног, тоо, "мэдэхгүй") л үргэлжлүүлнэ.
  const overdueFollowup =
    mem.case && mem.case.type === 'overdue' &&
    mem.awaiting && mem.awaiting.type === 'overdue' &&
    (a.overdueDays != null || a.entities.months != null ||
     /^\s*\d+\s*(хоног|өдөр|сар)?\s*$/.test(a.text) ||
     /хэтэр|хоцор|мэдэхгүй|мэдкү|санахгүй|төл|сунга|албат|заавал|чадахгу/.test(a.text));

  // "Цалин аваагүй, ДАРАА САРД төлчихнө" — хэтэрсэн гэж хэлээгүй,
  // харин хэзээ төлөхөө амлаж буй хүнийг "өнөөдөр хэтэрсэн" гэж
  // андуурахгүй: тодорхой огноотой ирээдүйн амлалт нь хэтрэлтийн
  // тухай ганц ч үг байхгүй үед амлалтын замаар (1.47) явна.
  const futurePromiseNoOverdue = (() => {
    if (/хэтэр|хоцор/.test(a.text)) return false;
    const pf = nlu.payTense(a.text);
    return !!(pf && pf.tense === 'future' &&
      (parsePromiseDate(a.text) || parsePromiseDate(a.raw)));
  })();

  if (!futurePromiseNoOverdue &&
      (a.hardship || (a.overdueDays != null && /хэтэр|хоцор|төл|сунга/.test(a.text)) ||
      overdueFollowup)) {
    mem.unknownStreak = 0;
    const res = handleHardship(mem, a);
    if (res.kind === 'flow') {
      // "мэдэхгүй" гэсэн үед баталгаажуулалт руу оруулна
      return res;
    }
    return decorate(mem, a, res);
  }

  // ── 1.45 👨‍👩‍👧 ГЭР БҮЛИЙН ГИШҮҮНИЙ ӨМНӨӨС ЗЭЭЛ ЛАВЛАХ ──
  // "Манай хүү өөд болчихжээ, үлдэгдлийг нь мэдэж болох уу",
  // "хүү маань цэрэгт явчихсан, би өмнөөс нь төлье" — асууж буй хүн
  // нь зээлдэгч ӨӨРӨӨ БИШ. Ийм үед зээл олгох нөхцөл ярих нь утгагүй
  // бөгөөд нас барсан тохиолдолд бүр хэрцгий сонсогдоно. Эмгэнэл/
  // байдлыг нь хүлээн зөвшөөрч, ТУХАЙН ХҮНИЙ мэдээллээр (регистр,
  // бүртгэлтэй утас) баталгаажуулах урсгал руу оруулна.
  {
    const behalf = a.onBehalfOf;
    const died = nlu.deceasedContext(a.text) || nlu.deceasedContext(a.raw);
    const away = nlu.awayContext(a.text);
    // Одоо БАЙГАА зээлийн тухай (үлдэгдэл/төлөлт/данс) ярьж байгаа
    // эсэх — "хүүдээ зээл АВЧ өгье" бол өөр (нөхцөлийн) асуулт
    const existingLoan =
      /үлдэгдэл|улдэгдэл|төлөлт|хуулга|данс|гүйлгээ|хаах|хэтэр|хоцор|төлж өг|төлөөд өг|өмнөөс нь төл|зээлтэй|хэр их зээл|ямар зээлтэй|зээл(?:үүд|нүүд)? б(?:ай|га)гаа|зээл бий|зээл хэд|зээлүүд/.test(a.text);
    const newLoanAsk = /авч өг|авъя|авах уу|гаргуул|гаргаж өг|зээл олго|хүсэлт гарга/.test(a.text);

    if ((died && (behalf || existingLoan || /зээл|өр(?:[^гөл]|$)/.test(a.text))) ||
        (away && (behalf || existingLoan) && !newLoanAsk) ||
        (behalf && existingLoan && !newLoanAsk) ||
        // "ААВЫН зээл" — харьяалах хэлбэр нь өөрөө БАЙГАА зээлийг заана
        // ("аавдаа зээл авч өгье" гэж хэн ч "аавын зээл" гэж хэлдэггүй)
        (behalf && behalf.genitive && !newLoanAsk)) {
      mem.unknownStreak = 0;
      const who = behalf ? behalf.label : 'тэр хүн';
      const whose = behalf ? behalf.possessive : 'тухайн хүний';

      // Данс журамд бүртгэлтэй бол хэлнэ, үгүй бол ЗОХИОХГҮЙ
      const accounts = policyMod().get('payment.accounts');
      let accLine;
      if (accounts.known && accounts.value) {
        const list = Array.isArray(accounts.value)
          ? accounts.value.map(x => typeof x === 'string' ? x : `${x.bank}: ${x.account}`)
          : [String(accounts.value)];
        accLine = `💳 Төлбөрийг дараах дансанд хийж болно:\n${list.map(x => '   ' + x).join('\n')}\n   Гүйлгээний утгад зээлдэгчийн регистр эсвэл зээлийн дугаарыг бичээрэй.`;
      } else {
        accLine = `💳 Төлбөрийн данс, гүйлгээний утга зээл тус бүрд өөр байдаг тул баталгаажуулалтын дараа яг тохирох данс, утгыг нь хамт хэлж өгье.`;
      }

      let text;
      if (died) {
        mem.case = { type: 'familyDeceased', at: Date.now() };
        text = `Гүн эмгэнэл илэрхийлье. 🕯 Ийм хүнд үед танд аль болох тусалъя.\n\n` +
          `${whose} зээлийн үлдэгдэл, гэрээний мэдээллийг бүртгэлээр нь шалгаж хэлье — ` +
          `түүний РЕГИСТРИЙН ДУГААР эсвэл бүртгэлтэй УТАСНЫ ДУГААРЫГ бичээрэй.\n\n` +
          `Нас барсан зээлдэгчийн гэрээний асуудлыг гэрээ болон холбогдох хуулийн дагуу ` +
          `гэр бүл, өв залгамжлагчтай хамтран шийдвэрлэдэг тул баталгаажуулсны дараа ` +
          `хийх алхмуудыг тодорхой хэлж өгье.\n\n` + accLine;
      } else if (away) {
        mem.case = { type: 'familyAway', at: Date.now() };
        text = `Ойлголоо — ${who} ${away.split(' ')[0]} байгаа юм байна. ` +
          `Та өмнөөс нь үлдэгдлийг лавлах, төлөлт хийх бүрэн боломжтой. 👍\n\n` +
          `${whose} РЕГИСТРИЙН ДУГААР эсвэл бүртгэлтэй УТАСНЫ ДУГААРЫГ бичээрэй — ` +
          `зээлийн үлдэгдэл, хуваарийг нь харуулъя.\n\n` + accLine;
      } else {
        text = `Ойлголоо — та ${whose} зээлийн мэдээллийг лавлах гэж байна.\n\n` +
          `${whose} РЕГИСТРИЙН ДУГААР эсвэл бүртгэлтэй УТАСНЫ ДУГААРЫГ бичээрэй — ` +
          `үлдэгдэл, төлөх хуваарийг нь харуулъя.\n\n` + accLine;
      }
      return { kind: 'flow', flow: 'myLoan', topicId: 'myLoan', ack: text };
    }
  }

  // ── 1.47 🗓 ОГНООТОЙ ТӨЛӨХ АМЛАЛТ ──
  // "дараа сарын 5нд төлье болох уу", "сарын 25нд төлчихнө" —
  // огноо нь хамт ирсэн ирээдүйн амлалтыг сэдвүүд булаахаас өмнө
  // амлалтын горимоор бүртгэнэ.
  {
    const ptF = nlu.payTense(a.text);
    if (ptF && ptF.tense === 'future' &&
        (parsePromiseDate(a.text) || parsePromiseDate(a.raw))) {
      mem.unknownStreak = 0;
      return buildPromiseReply(mem, a, {});
    }
  }

  // ── 1.5 🗣️ ХОЁРДМОЛ УТГАТАЙ АСУУЛТ БОЛ ТОДРУУЛЖ АСУУНА ──
  // Таамаглаж буруу хариулахаас асуух нь дээр. Жишээ: зүгээр л
  // "хүү" гэсэн хүн ерөнхий хувийг ч, өөрийн зээлийнхээ хүүг ч
  // асууж байж болно — хоёулаа өөр хариулт шаардана.
  const ambiguity = findAmbiguity(a);
  if (ambiguity) {
    return decorate(mem, a, askClarification(mem, a, ambiguity));
  }

  // ── 1.6 🧮 ТООЦООЛЛЫН АСУУЛТ — томъёо болгож бодно ──
  // "3 саяын 15 хувь", "45 хоногийн дараа", "25000*12", "сард 200
  // мянга хадгалвал"... mathBrain өөрөө КОНСЕРВАТИВ: итгэлтэй
  // бодож чадсан үедээ л хариулна, эс бөгөөс null (сэдвийн танилт
  // хэвийн үргэлжилнэ). Зээлийн тооцоо (дүн+хугацаа) энд орохгүй —
  // тэр нь calculate topic-оор нарийн боддог.
  const mathRes = mathBrain.answer(a.text);
  if (mathRes) {
    mem.unknownStreak = 0;
    return decorate(mem, a, {
      kind: 'answer',
      text: mathRes.text,
      suggestions: ['Өөр тооцоо', 'Зээлийн тооцоолуур', 'Үндсэн цэс'],
      meta: { intent: 'math', solver: mathRes.solver }
    });
  }

  // ── 2. Сэдэв тодорхойлох ──
  let r = TOPICS.resolve(a);

  // ── 2.05 🤬 УУРТАЙ/БҮДҮҮЛЭГ МЕССЕЖ — КАТАЛОГ ХОРИОТОЙ ──
  // Бодит хэрэг: "pezda tanaih ymar laitai ulsuud be zeele tulchinshde"
  // (= танайх ямар лайтай улсууд вэ, зээлээ ТӨЛЧИХСӨН шүү дээ).
  // Өмнө нь "зээл" гэдэг үг орсон болохоор бүтээгдэхүүний КАТАЛОГ
  // гарч ирдэг байв — уурласан хүнд каталог үзүүлэх нь гал дээр
  // тос нэмэхтэй адил. Одоо:
  //   • "төлч/төлс" ишний сэжим байвал → төлбөр тулгах урсгал
  //     (хүн ЗЭЭЛЭЭ ТӨЛЧИХСӨН гэж хэлж байна — шалгаад ӨГНӨ)
  //   • эс бөгөөс → юу болсныг нь сонсох тодруулга
  // Зөвхөн ТОДОРХОЙ асуулт (ямар зээл байдаг г.м) л хэвийн замаараа.
  // ⚠️ ТОМ ҮСГЭЭР бичих нь дангаараа "уур" биш (intensity 1) —
  //    түүгээр энгийн асуултыг гомдол руу оруулбал эсрэгээрээ
  //    буруу болно. Зөвхөн хараалтай эсвэл ХҮЧТЭЙ уурын үгстэй
  //    (intensity>=2) үед л энэ хаалт ажиллана.
  const upset = a.vulgar ||
    (a.emotion.label === 'angry' && a.emotion.intensity >= 2);
  if (upset) {
    const clearProductQuestion =
      /ямар зээл|зээл байдаг|ямар үйлчилгээ|хүү хэд|нөхцөл юу|юу байдаг/.test(a.text);
    const CATALOG_TOPICS = new Set(['loanInfo', 'productLoan', 'greeting', 'smalltalk']);
    // ИТГЭЛТЭЙ танигдсан сэдэв ууртай ч гэсэн ХАРИУЛАГДАНА (decorate
    // аяыг зөөлрүүлдэг). Зөвхөн сул/ерөнхий танилт л гомдлын зам руу.
    const wouldCatalog = !r.topic ||
      r.confidence === 'none' || r.confidence === 'low' ||
      (r.confidence === 'medium' && CATALOG_TOPICS.has(r.topic.id));

    // 💳 "Төл-" ишийг олоод ЦАГИЙГ нь өөрөө задлана:
    //   өнгөрсөн (төлчихсөн)  → бүртгэлтэй тулгах зам
    //   ирээдүй (төлчихнө шдэ) → амлалтын горим (байгууллагын шаардлага)
    //   тодорхойгүй            → НЭГ асуултаар тодруулна
    const frame = nlu.payTense(a.text);
    if (frame) {
      mem.unknownStreak = 0;
      if (frame.tense === 'past') {
        mem.case = { type: 'paymentIssue', at: Date.now() };
        return {
          kind: 'flow',
          flow: 'paymentIssue',
          topicId: 'paymentIssue',
          ack: 'Уучлаарай — таныг бухимдуулсан байдалд хүргэсэн бол харамсаж байна.\n\n' +
            'Та зээлээ ТӨЛЧИХСӨН гэж ойлголоо. Тэгвэл хамгийн зөв нь одоо шууд ' +
            'бүртгэлээс шалгаад баталгаажуулж өгье:\n\n' +
            '📱 Бүртгэлтэй утасны дугаар эсвэл регистрийн дугаараа бичээрэй.\n' +
            '📷 Төлсөн баримтын зураг байвал шууд явуулсан ч болно — дүнг нь ' +
            'тулгаж шалгана.'
        };
      }
      if (frame.tense === 'future') {
        return buildPromiseReply(mem, a, { angry: true });
      }
      if (frame.tense === 'refuse') {
        return buildRefusalReply(mem, a);
      }
      if (frame.tense === 'unknown') {
        mem.awaiting = { type: 'payClarify' };
        return {
          kind: 'answer',
          text: 'Төлбөртэй холбоотой асуудал байна гэж ойлголоо. Нэг зүйлийг л ' +
            'тодруулъя — та:\n\n' +
            '  1️⃣ Төлбөрөө ХИЙЧИХСЭН үү (бүртгэгдсэн эсэхийг шалгуулах)?\n' +
            '  2️⃣ Эсвэл ТӨЛӨХ гэж байгаа юу (хэзээ төлөхөө хэлэх)?\n\n' +
            'Аль нь болохыг бичээд өгөөч — шууд шийдье.',
          suggestions: ['Төлчихсөн', 'Төлнө', 'Өөр асуудал']
        };
      }
      // cant → доорх 1.4 hardship зам аль хэдийн зохицуулна
    }

    if (wouldCatalog && !clearProductQuestion) {
      mem.unknownStreak = 0;
      mem.awaiting = { type: 'whatHappened' };
      // decorate ашиглахгүй — текст өөрөө "Уучлаарай"-гаар эхэлдэг тул
      // сэтгэл хөдлөлийн угтвар давхардуулахгүй
      return ({
        kind: 'answer',
        text: 'Уучлаарай. Ямар нэг зүйл таныг бухимдуулсан байна — ' +
          'түүнийг чинь шийдэж өгье.\n\n' +
          'Юу болсныг товчхон хэлээд өгөөч:\n\n' +
          '  • Төлбөр төлсөн ч бүртгэгдээгүй юу?\n' +
          '  • Зээлтэй холбоотой шаардлага/мессеж ирсээр байгаа юу?\n' +
          '  • Хугацаа, дүн дээр зөрүү гарсан уу?\n' +
          '  • Эсвэл өөр асуудал уу?\n\n' +
          'Тодорхой болмогц би шууд шалгаад хариу хэлье.',
        suggestions: ['Төлчихсөн шүү', 'Хугацаа хэтэрсэн', 'Дүн зөрүүтэй', 'Өөр асуудал']
      });
    }
  }

  // ── 2.0 🎓 СУРАЛЦСАН ЗАГВАРЫГ ХЭРЭГЛЭХ ──
  // Дүрэм таниагүй эсвэл эргэлзэж байгаа үед л сурсан загвараас асууна.
  // Дүрэм итгэлтэй байвал ДҮРЭМ ЯЛНА — учир нь дүрмийг хүн бичсэн,
  // загвар нь статистик. Ингэснээр буруу сурсан зүйл гол урсгалыг
  // эвдэх боломжгүй болно.
  // ── 2.-1 🔧 АЛДААТАЙ БИЧИГЛЭЛИЙГ ЗАСААД ДАХИН ТАНИХ ──
  // Дүрэм танихгүй байгаагийн шалтгаан нь ихэвчлэн бичиглэлийн
  // алдаа: "зэлээ сунгамар" (үсэг дутуу), "pttk" (гарын байрлал),
  // "зeeл" (холимог үсэг), "мэдкү" (товчлол). Лексикон засаад
  // ИТГЭЛ ДЭЭШИЛБЭЛ л засварыг хэрэглэнэ — өөрийгөө шалгадаг тул
  // буруу засвар ярианы чиглэлийг өөрчилж чадахгүй.
  if (r.confidence === 'none' || r.confidence === 'low') {
    try {
      const fixed = nlu.correctText(a.raw);
      if (fixed.changed) {
        const a2 = nlu.analyze(fixed.text);
        const r2 = TOPICS.resolve(a2);
        const rank = { none: 0, low: 1, medium: 2, high: 3 };
        if (rank[r2.confidence] > rank[r.confidence]) {
          console.log(`🔧 Бичиглэл засав: "${a.raw}" → "${fixed.text}" (${fixed.notes.join(',')})`);
          // Засварласан шинжилгээгээр үргэлжлүүлнэ (сэтгэл хөдлөл,
          // entity-г мөн шинэчилнэ)
          Object.assign(a, a2, { raw: a.raw });
          r = r2;
        }
      }
    } catch (e) { /* засвар амжилтгүй бол хуучин замаар */ }
  }

  if (r.confidence === 'none' || r.confidence === 'low') {
    const guess = learning.predict(a);
    if (guess) {
      const lt = TOPICS.getTopic(guess.topicId);
      if (lt) {
        r = {
          topic: lt,
          score: 0,
          confidence: 'high',
          needsClarify: false,
          alternatives: [],
          learned: true,
          learnedSource: guess.source
        };
      }
    }
  }

  // 🎓 Өмнөх ээлжийн үр дүнг дүгнэж, шинэ ээлжийг тэмдэглэнэ
  // (хэрэглэгч дахин бичсэн бол тэрийг залруулга гэж сурна)
  learning.observe(sessionId, a, r);

  // ── 2.а(1) 👨‍👩‍👧 ӨӨР ХҮНИЙ ӨМНӨӨС АСУУЖ БАЙВАЛ → зөвлөх горим ──
  // "Оюутан хүүдээ зээл гаргуулж болох уу?" гэсэн асуултад
  // оюутны зээлийн ТАНИЛЦУУЛГА уншуулах нь хүн шиг биш.
  // Жинхэнэ ажилтан "Мэдээж болно" гээд ТЭР ХҮНИЙ тухай
  // лавшруулж асуудаг: хэдэн настай вэ, орлоготой юу,
  // өмнө нь зээл авч байсан уу, зээлийн түүхэнд зөрчил байгаа юу.
  if (a.onBehalfOf && !r.topic?.flow && /зээл|санхүүжилт|мөнгө/.test(a.text)) {
    mem.unknownStreak = 0;
    mem.lastTopicId = 'eligibility';
    return decorate(mem, a, handleThirdParty(mem, a));
  }

  // ── 2.а ӨӨРИЙНХӨӨ ТУХАЙ ЯРЬЖ БАЙВАЛ → зөвлөх горим ──
  // "би 19 настай оюутан" гэдэг нь оюутны зээлийн ТАНИЛЦУУЛГА хүсэж
  // байгаа хэрэг биш — ӨӨРТ НЬ тохирох эсэхийг мэдэхийг хүсэж байна.
  // Ерөнхий танилцуулга уншуулах нь хүнлэг бус, ашиггүй.
  if (looksPersonal(a, signals) && r.topic?.intent !== 'calculate' && !r.topic?.flow) {
    mem.unknownStreak = 0;
    mem.lastTopicId = 'eligibility';
    return decorate(mem, a, handleEligibility(mem, a));
  }

  // Хоёр сэдэв ойролцоо оноотой бол таамаглахаас асуух нь дээр
  if (r.needsClarify && r.confidence !== 'high') {
    mem.awaiting = { type: 'clarify', options: [r.topic, r.alternatives[0]], source: a };
    return decorate(mem, a, {
      kind: 'clarify',
      text: persona.clarifyQuestion([
        r.topic.нэр || r.topic.id,
        r.alternatives[0].нэр || r.alternatives[0].id
      ]),
      suggestions: [r.topic.нэр || r.topic.id, r.alternatives[0].нэр || r.alternatives[0].id]
    });
  }

  if (r.topic && r.confidence !== 'low') {
    mem.unknownStreak = 0;
    mem.lastTopicId = r.topic.id;
    mem.topicHistory.push(r.topic.id);
    if (mem.topicHistory.length > 10) mem.topicHistory.shift();

    const res = answerTopic(mem, a, r.topic);
    if (res) return decorate(mem, a, res);
  }

  // ── 3. Дагалдах асуулт уу? ──
  if (isFollowUp(a)) {
    const fu = handleFollowUp(mem, a);
    if (fu) {
      mem.unknownStreak = 0;
      return decorate(mem, a, fu);
    }
  }

  // ── 4. Оноо бага ч сэдэв байвал болгоомжтой хариулна ──
  if (r.topic && r.confidence === 'low' && r.score >= 4) {
    mem.lastTopicId = r.topic.id;
    const res = answerTopic(mem, a, r.topic);
    if (res && res.kind === 'answer') {
      res.text = `🤔 Таныг ${r.topic.нэр || 'энэ'}-ийн талаар асууж байна гэж ойлголоо.\n\n${res.text}\n\n💡 Өөр зүйл асуусан бол дэлгэрэнгүй бичээрэй — дахин тусалъя.`;
      return decorate(mem, a, res);
    }
    if (res) return decorate(mem, a, res);
  }

  // ── 4.5 ЗӨВЛӨХИЙН ЯРИА ҮРГЭЛЖИЛЖ БАЙНА УУ? ──
  // Дүгнэлт гаргасны дараа ч хүн нэмэлт мэдээлэл өгсөөр байдаг:
  //   "…тэгээд тэр өмнө нь зээл авч байсан юм билээ"
  // Үүнийг "ойлгосонгүй" гэж хаях нь яриаг тасалдаг.
  if (mem.lastTopicId === 'eligibility' || mem.profile.subject) {
    const fresh = advisor.readProfileSignals(a);
    const isNew = Object.keys(fresh).some(k =>
      JSON.stringify(mem.profile[k]) !== JSON.stringify(fresh[k]));
    // Товч "тийм/үгүй" хариултыг ч барина
    const yesNo = /^(тийм|үгүй|байгаа|байхгүй|авч байсан|аваагүй|мэдэхгүй)/.test(a.text);
    if (isNew || yesNo) {
      mem.unknownStreak = 0;
      return decorate(mem, a, handleEligibility(mem, a));
    }
  }

  // ── 5. Ойлгосонгүй ──
  return decorate(mem, a, handleUnknown(mem, a));
}

// ── Хариултыг "хүн шиг" болгож чимэглэх ──────────────────────
function decorate(mem, a, res, opts = {}) {
  if (!res || !res.text) return res;
  // Сэдвийн хилийн хариунууд ЦЭВЭРХЭН явна — бүдүүлэг мессежийн
  // хариуд "Уучлаарай, бухимдуулсан..." гэх өрөвдөл зохимжгүй
  if (res.meta && res.meta.plain) return res;

  const emo = a.emotion.label;
  let empathy = '';

  // Өрөвдөх үг — зөвхөн шаардлагатай үед, давтахгүйгээр.
  // ⚠️ Уурын intensity 1 (жишээ нь зүгээр л ТОМ ҮСГЭЭР бичсэн) үед
  //    "Уучлаарай, асуудлыг шийдье" гэх нь хачирхалтай — энгийн
  //    асуултын өмнө уучлал гуйсан мэт болдог. Зөвхөн ЖИНХЭНЭ
  //    (intensity>=2) сэтгэл хөдлөлд л өрөвдөх өгүүлбэр нэмнэ.
  const strongEnough = emo !== 'angry' || a.emotion.intensity >= 2 || a.vulgar;
  if (!opts.skipEmpathy && emo !== 'neutral' && emo !== 'happy' && strongEnough) {
    empathy = persona.empathyLine(emo, mem.lastEmpathy);
    if (empathy) mem.lastEmpathy = empathy;
  }

  // Анхны мэндчилгээ — ярианы эхэнд нэг л удаа
  let opener = '';
  if (!mem.greeted && mem.turns <= 1 && res.kind === 'answer' && !/сайн байна уу/i.test(res.text)) {
    mem.greeted = true;
  }

  if (empathy || opener) {
    res.text = persona.compose({ empathy: empathy || opener, body: res.text });
  }

  res.meta = Object.assign({
    emotion: emo,
    urgent: a.urgent,
    turns: mem.turns,
    profile: mem.profile,
    lastTopicId: mem.lastTopicId
  }, res.meta || {});

  return res;
}

// ═══════════════════════════════════════════════════════════════
// 💬 УРСГАЛ ДУНДУУРХ АСУУЛТАД ШУУД ХАРИУЛАХ
// ═══════════════════════════════════════════════════════════════
// "Утасны дугаараа бичнэ үү" гэж хүлээж байх үед хэрэглэгч
// "зээлийн хүү хэд вэ?" гэвэл өмнө нь дугаар гэж андуурч гацдаг байв.
// Энэ функц зөвхөн МЭДЭЭЛЛИЙН сэдвийг (урсгал эхлүүлдэггүй,
// бэлэн хариулттай) итгэлтэй таньсан үед хариултыг нь буцаана —
// chat.js түүний ард урсгалын асуултаа дахин тавьдаг.
function answerInline(a) {
  if (!RESPONSES_REF) return null;
  const r = TOPICS.resolve(a);
  if (!r.topic || r.confidence === 'none' || r.confidence === 'low') return null;
  if (r.topic.flow) return null;                    // урсгал руу оруулахгүй
  if (r.topic.intent === 'calculate' || r.topic.intent === 'eligibility') return null;
  if (r.topic.id === 'greeting' || r.topic.id === 'smalltalk') return null;
  if (typeof r.topic.reply !== 'function') return null;
  try {
    return { text: r.topic.reply(RESPONSES_REF), topicId: r.topic.id };
  } catch (err) {
    return null;
  }
}

module.exports = {
  think,
  setResponses,
  forget,
  getMemory,
  memoryOf,
  answerInline,
  collectionsStance,
  legalWarningText,
  buildRefusalReply,
  // тестэд
  handleCalculate, handleEligibility, MEMORY_TTL_MS
};
