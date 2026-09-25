// ═══════════════════════════════════════════════════════════════
// 🎓 ЗЭЭЛИЙН ЗӨВЛӨХ — дүрэмд суурилсан шийдвэр гаргагч
// ═══════════════════════════════════════════════════════════════
//
// Жинхэнэ зээлийн мэргэжилтэн юу хийдэг вэ?
//   1. Хэрэглэгчийн нөхцөл байдлыг сонсоод ЦУГЛУУЛНА
//      (нас, орлого, ажил, барьцаа, зээлийн түүх)
//   2. Дутуу зүйлээ ЗӨВ ДАРААЛЛААР асууна
//      (хамгийн шийдвэрлэх зүйлээс эхэлнэ — насыг мэдэхгүй бол
//       бусдыг асуух нь утгагүй)
//   3. Дүгнэлт гаргаад ТОДОРХОЙ санал болгоно
//
// Энэ файл яг тэр гурвыг хийнэ. Chatbot-ыг "маягтын робот"-оос
// "зөвлөгч"-д хувиргах гол хэсэг.
//
// ⚠️ Бүх нөхцөл loan_info.js-ийн eligibility-ээс ирнэ — энд шинэ
//    дүрэм зохиохгүй, зөвхөн байгаа дүрмийг ХЭРЭГЛЭНЭ.
// ═══════════════════════════════════════════════════════════════

const { LOAN_KNOWLEDGE } = require('./loan_info');
const calc = require('./calculator');

const K = LOAN_KNOWLEDGE;
const E = K.eligibility;

// ═══════════════════════════════════════════════════════════════
// 1️⃣ ХЭРЭГЛЭГЧИЙН ЯРИАНААС ПРОФАЙЛ УНШИХ
// ═══════════════════════════════════════════════════════════════
// Хэрэглэгч "би оюутан, цалин 600 мянга, барьцаа байхгүй" гэж
// нэг өгүүлбэрээр хэлэхэд гурван талбарыг зэрэг уншина.

const SIGNALS = {
  employment: [
    { value: 'student', words: ['оюутан', 'оютан', 'сурагч', 'сурч байгаа', 'их сургууль', 'дээд сургууль', 'коллеж'] },
    { value: 'pensioner', words: ['тэтгэвэр', 'тэтгэвэрт', 'өндөр настан', 'ахмад настан'] },
    // ⚠️ "цалингүй" гэдгийг ЭНД БҮҮ нэм — оюутан "цалингүй" гэж хэлэхэд
    //    ажил эрхлэлт нь "оюутан"-аас "ажилгүй" болж хувирч, буруу
    //    татгалзал өгдөг байв. "Цалингүй" нь ОРЛОГЫН тухай мэдэгдэл,
    //    ажил эрхлэлтийн тухай биш. Доор `income: 0` болгож уншина.
    { value: 'unemployed', words: ['ажилгүй', 'ажил байхгүй', 'ажлаа алдсан', 'ажил хайж'] },
    { value: 'selfEmployed', words: ['хувиараа', 'өөрийн бизнес', 'бизнес эрхэл', 'жижиг бизнес', 'дэлгүүртэй', 'наймаа', 'фрилансер', 'хувийн бизнес'] },
    { value: 'salaried', words: ['ажилладаг', 'цалинтай', 'албан хаагч', 'байгууллагад ажил', 'тогтмол цалин', 'ажил хийдэг'] }
  ],
  insurance: [
    { value: false, words: ['даатгал төлдөггүй', 'даатгалгүй', 'нд төлдөггүй', 'нийгмийн даатгал байхгүй', 'даатгал төлөөгүй'] },
    { value: true, words: ['даатгал төлдөг', 'нд төлдөг', 'даатгалтай', 'нийгмийн даатгал төлж'] }
  ],
  collateral: [
    { value: false, words: ['барьцаагүй', 'барьцаа байхгүй', 'барьцаа алга', 'барьцаалах юм байхгүй'] },
    { value: true, words: ['барьцаатай', 'байртай', 'орон сууцтай', 'машинтай', 'газартай', 'барьцаа байгаа', 'хадгаламжтай'] }
  ],
  creditHistory: [
    { value: 'bad', words: ['муу түүх', 'хар жагсаалт', 'зээлээ төлөөгүй', 'хугацаа хэтэрсэн зээл', 'муу зээлийн түүх', 'банк татгалзсан', 'зээл гараагүй'] },
    { value: 'clean', words: ['цэвэр түүх', 'цэвэр байгаа', 'хугацаандаа төлсөн', 'муу түүхгүй', 'зээлээ хаасан'] }
  ],
  citizenship: [
    { value: 'foreign', words: ['гадаадын иргэн', 'гадаад иргэн', 'монгол иргэн биш', 'гадаад паспорт'] }
  ],
  coBorrower: [
    { value: true, words: ['батлан даагчтай', 'хамтран зээлдэгчтэй', 'эцэг эх батлах', 'ах эгч батлах', 'батлагчтай'] },
    { value: false, words: ['батлан даагчгүй', 'батлах хүнгүй', 'хамтран зээлдэгчгүй'] }
  ],
  hasOtherLoan: [
    { value: true, words: ['өөр зээлтэй', 'зээлтэй байгаа', 'банкны зээлтэй', 'хоёр зээлтэй', 'зээл дээрээ'] }
  ]
};

// nlu.analyze()-ийн үр дүнгээс профайлын шинжийг уншина
function readProfileSignals(a) {
  const t = a.text;
  const found = {};

  for (const [slot, options] of Object.entries(SIGNALS)) {
    for (const opt of options) {
      if (opt.words.some(w => t.includes(w))) {
        found[slot] = opt.value;
        break;
      }
    }
  }

  // Тоон утгууд nlu-аас шууд ирнэ
  if (a.entities.age) found.age = a.entities.age;
  if (a.entities.income) found.income = a.entities.income;
  if (a.entities.amount) found.amount = a.entities.amount;
  if (a.entities.months) found.months = a.entities.months;

  // 💸 Орлогогүй гэдгийг тодорхой хэлсэн бол (ажил эрхлэлт нь хэвээр)
  if (/цалингүй|орлогогүй|орлого байхгүй|цалин байхгүй|мөнгө олдоггүй/.test(t)) {
    found.income = 0;
  }

  // 👨‍👩‍👧 Хэний тухай ярьж байна вэ? ("хүүдээ", "ээждээ" гэх мэт)
  //    Энэ нь асуултын ҮГИЙГ өөрчилнө: "Та хэдэн настай вэ?" биш
  //    "Хүү тань хэдэн настай вэ?" гэж асуух ёстой.
  if (a.onBehalfOf) found.subject = a.onBehalfOf;

  // 📜 Өмнө нь зээл авч байсан эсэх
  if (/өмнө нь зээл|зээл авч байсан|зээлтэй байсан|зээл авч үзсэн/.test(t)) {
    found.previousLoan = true;
  } else if (/зээл авч байгаагүй|анх удаа|анхны зээл|урьд нь аваагүй/.test(t)) {
    found.previousLoan = false;
    found.creditIssue = false;   // авч байгаагүй бол зөрчил ч байхгүй
  }

  // ⚠️ Зээлийн мэдээллийн сангийн зөрчил
  if (/зөрчилгүй|зөрчил байхгүй|цэвэр байгаа|асуудалгүй|хугацаа хэтрээгүй/.test(t)) {
    found.creditIssue = false;
  } else if (/зөрчилтэй|зөрчил байгаа|хугацаа хэтэрсэн|хар жагсаалт|төлөгдөөгүй зээл/.test(t)) {
    found.creditIssue = true;
    found.creditHistory = 'bad';
  }

  // Зорилго — юунд зарцуулах вэ
  const purposes = [
    { value: 'car', words: ['машин', 'автомашин', 'унаа'] },
    { value: 'housing', words: ['орон сууц', 'байр', 'байшин', 'гэр авах', 'ипотек'] },
    { value: 'business', words: ['бизнес', 'дэлгүүр нээх', 'үйлдвэр', 'бараа авах', 'эргэлтийн'] },
    { value: 'education', words: ['сургалт', 'төлбөр төлөх', 'сургуулийн'] },
    { value: 'medical', words: ['эмчилгээ', 'эмнэлэг', 'эрүүл мэнд', 'мэс засал'] },
    { value: 'repair', words: ['засвар', 'тохижилт', 'сэлбэг'] },
    { value: 'debt', words: ['зээл хаах', 'өр төлөх', 'зээл нэгтгэх'] }
  ];
  for (const p of purposes) {
    if (p.words.some(w => t.includes(w))) { found.purpose = p.value; break; }
  }

  return found;
}

// ═══════════════════════════════════════════════════════════════
// 2️⃣ ДҮРМҮҮД — дарааллаар нь шалгана
// ═══════════════════════════════════════════════════════════════
// severity: 'block'      → зээл огт олгохгүй
//           'condition'  → болно, гэхдээ нэмэлт нөхцөлтэй
//           'note'       → зүгээр л мэдэгдэх мэдээлэл

const RULES = [
  {
    id: 'underAge',
    when: p => p.age != null && p.age < 18,
    severity: 'block',
    message: () => `18 нас хүрээгүй иргэн зээл авах боломжгүй (хуулийн шаардлага).`,
    advice: () => `💡 18 нас хүрсний дараа, эсвэл эцэг эхийнхээ нэр дээр зээл авах боломжтой.`
  },
  {
    id: 'tooOld',
    when: p => p.age != null && p.age > 65,
    severity: 'condition',
    message: p => `Зээл дуусах үед 65 нас хэтрэхгүй байх шаардлагатай (та ${p.age} настай).`,
    advice: () => `💡 Богино хугацаатай (3-12 сар) зээл авах боломжтой. ${E.pensioner.conditions}`
  },
  {
    id: 'foreign',
    when: p => p.citizenship === 'foreign',
    severity: 'block',
    message: () => E.foreignCitizen.conditions,
    advice: () => `💡 Монгол улсын иргэн батлан даагчтай бол шийдэл олдож магадгүй — ${K.phone} дугаарт лавлана уу.`
  },
  {
    id: 'badCredit',
    when: p => p.creditHistory === 'bad',
    severity: 'block',
    message: () => E.badCredit.conditions,
    advice: () => `💡 Хуучин зээлээ хаачихвал 6 сарын дараа дахин хүсэлт гаргаж болно. Тэр хүртэл жижиг дүнтэй, барьцаатай зээлийг авч үзэж болно.`
  },
  {
    // 🤝 ХАМГИЙН ХҮНЛЭГ ДҮРЭМ:
    // Эцэг эх хүүхдийнхээ төлөө лавлаж байгаа бөгөөд тэр хүүхэд нь
    // орлогогүй бол — асууж байгаа ХҮН ӨӨРӨӨ шийдэл юм.
    // "Боломжгүй" гэж хаахын оронд бодит гарцыг зааж өгнө.
    id: 'relativeNeedsCoBorrower',
    when: p => p.subject && !p.income && p.coBorrower !== true,
    severity: 'condition',
    message: p => {
      const s = subjectWords(p);
      return `${s.who} өөрөө тогтмол орлогогүй тул дангаараа зээл авахад хүндрэлтэй.`;
    },
    advice: p => {
      const s = subjectWords(p);
      return `💡 Гэхдээ энгийн шийдэл бий: ТА ӨӨРӨӨ хамтран зээлдэгч буюу батлан даагч болох боломжтой.\n\n` +
        `Ингэвэл:\n` +
        `  • Зээл ${s.who.toLowerCase()} нэр дээр гарна\n` +
        `  • Төлбөрийн баталгааг та хариуцна\n` +
        `  • Таны орлогоор зээлийн дүн тооцогдоно\n\n` +
        `📋 Танаас шаардагдах: иргэний үнэмлэх, орлогын баримт (цалингийн хуудас эсвэл банкны хуулга)`;
    }
  },
  {
    id: 'unemployed',
    when: p => p.employment === 'unemployed' && !p.income && !p.subject,
    severity: 'block',
    message: () => `Тогтмол орлогогүй бол зээл олгох боломжгүй — эргэн төлөх эх үүсвэр шаардлагатай.`,
    advice: () => `💡 Дараах хувилбарууд бий:\n  • Орлоготой батлан даагч гаргах\n  • Барьцаа хөрөнгө тавих\n  • Түр зуурын орлогоо (түрээс, гэрээт ажил) нотлох`
  },
  {
    id: 'student',
    when: p => p.employment === 'student',
    severity: 'condition',
    message: () => E.student.conditions,
    advice: () => `💡 Хамгийн бодит зам: эцэг эх/ах эгчээ батлан даагчаар оруулах. Ингэвэл ${calc.mnt(1500000)} хүртэл боломжтой.`
  },
  {
    id: 'studentAmountCap',
    when: p => p.employment === 'student' && p.amount != null && p.amount > 1500000,
    severity: 'condition',
    message: p => `Оюутны зээлийн дээд хэмжээ ${calc.mnt(1500000)} — таны хүссэн ${calc.mnt(p.amount)} үүнээс их байна.`,
    advice: () => `💡 Дүнгээ ${calc.mnt(1500000)} болгож багасгах, эсвэл тогтмол цалинтай батлан даагч оруулбал дүн нэмэгдэх боломжтой.`
  },
  {
    id: 'noIncomeProof',
    when: p => p.employment === 'selfEmployed',
    severity: 'condition',
    message: () => E.selfEmployed.conditions,
    advice: () => `💡 Сүүлийн 6 сарын банкны хуулгаа бэлдээрэй — энэ л таны орлогын гол баталгаа болно.`
  },
  {
    id: 'noInsurance',
    when: p => p.insurance === false,
    severity: 'note',
    message: () => E.noInsurance.conditions,
    advice: () => `⚠️ Гэхдээ ЦАЛИНГИЙН зээлд нийгмийн даатгал заавал шаардлагатай — Хэрэглээний зээл рүү чиглүүлье.`,
    excludeProducts: ['Цалингийн зээл']
  },
  {
    id: 'collateralNeeded',
    when: p => p.amount != null && p.amount > 5000000 && p.collateral === false,
    severity: 'condition',
    message: p => `${calc.mnt(p.amount)} дүн барьцаагүйгээр олгогдохгүй (5 сая хүртэл барьцаагүй).`,
    advice: () => `💡 Сонголтууд:\n  • Дүнгээ 5 саяас доош болгох\n  • Орон сууц, машин, хадгаламжаа барьцаалах\n  • Барьцаатай хамтран зээлдэгч оруулах`
  },
  {
    id: 'pensioner',
    when: p => p.employment === 'pensioner',
    severity: 'condition',
    message: () => E.pensioner.conditions,
    advice: () => `💡 Тэтгэврийн картаа авчрахаа мартуузай.`
  },
  {
    id: 'dtiTooHigh',
    when: p => {
      if (!p.income || !p.amount) return false;
      const months = p.months || 12;
      const aff = calc.affordability(p.income, months);
      return p.amount > aff.maxLoanDeclining * 1.05;
    },
    severity: 'condition',
    message: p => {
      const aff = calc.affordability(p.income, p.months || 12);
      return `${calc.mnt(p.income)} орлоготой бол ${p.months || 12} сарын хугацаанд ойролцоогоор ${calc.mnt(aff.recommended)} хүртэл л дааж чадна (таны хүссэн ${calc.mnt(p.amount)} биш).`;
    },
    advice: p => {
      const aff = calc.affordability(p.income, p.months || 12);
      return `💡 Гурван шийдэл:\n  • Дүнгээ ${calc.mnt(aff.recommended)} болгож багасгах\n  • Хугацаагаа сунгаж сарын төлбөрөө бууруулах\n  • Хамтран зээлдэгч оруулж нийт орлогоо нэмэх`;
    }
  },
  {
    id: 'creditIssueFound',
    when: p => p.creditIssue === true,
    severity: 'block',
    message: p => {
      const s = subjectWords(p);
      const who = s.isSelf ? 'Танд' : `${s.who}-д`;
      return `${who} зээлийн мэдээллийн санд зөрчил байгаа тул одоогоор шинэ зээл олгох боломжгүй.`;
    },
    advice: () => `💡 Гарц бий:\n  • Хугацаа хэтэрсэн зээлээ бүрэн хааж, зөрчлөө арилгах\n  • Зөрчил арилснаас хойш 6 сарын дараа дахин хүсэлт гаргах\n  • Зөрчилгүй хүнийг зээлдэгчээр гаргаж, өөрөө батлан даагч болох\n\n📌 Зээлийн мэдээллийн сангийн лавлагааг Монголбанкны цахим хуудсаар үнэгүй шалгаж болно.`
  },
  {
    id: 'firstTimeBorrower',
    when: p => p.previousLoan === false,
    severity: 'note',
    message: () => `Анх удаа зээл авч байгаа тохиолдолд эхний зээлийн дүн бага байх нь түгээмэл.`,
    advice: () => `💡 Эхний зээлээ хугацаанд нь төлж дуусгавал дараагийн зээлийн дүн, нөхцөл мэдэгдэхүйц сайжирна.`
  },
  {
    id: 'hasOtherLoan',
    when: p => p.hasOtherLoan === true,
    severity: 'note',
    message: () => `Танд идэвхтэй зээл байгаа тул шинэ зээлийн дүн багасах магадлалтай.`,
    advice: () => `💡 Зээлээ нэгтгэх сонголтыг авч үзэж болно — "зээл нэгтгэх" гэж бичээрэй.`
  }
];

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ДҮГНЭЛТ ГАРГАХ
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// 👤 ХЭНИЙ ТУХАЙ ЯРЬЖ БАЙНА ВЭ?
// ═══════════════════════════════════════════════════════════════
// Хүн өөрийнхөө төлөө ч, ойрын хүнийхээ төлөө ч лавладаг.
//   "Би зээл авмаар"          → "Та хэдэн настай вэ?"
//   "Хүүдээ зээл гаргуулах уу" → "Хүү тань хэдэн настай вэ?"
// Асуултын үг буруу байвал шууд робот шиг сонсогдоно.

function subjectWords(profile) {
  const rel = profile && profile.subject;
  if (!rel) {
    return { who: 'Та', whoPossessive: 'Таны', verb: 'вэ', isSelf: true };
  }
  return {
    who: rel.label.charAt(0).toUpperCase() + rel.label.slice(1),  // "Хүү тань"
    whoPossessive: rel.possessive,                                 // "хүүгийн тань"
    verb: 'вэ',
    isSelf: false
  };
}

// Асуултын дараалал — хамгийн шийдвэрлэх зүйлээс эхэлнэ.
// (Насыг мэдэхгүй байж барьцаа асуух нь утгагүй)
const SLOT_PRIORITY = [
  {
    slot: 'age',
    question: p => {
      const s = subjectWords(p);
      return s.isSelf
        ? '🎂 Та хэдэн настай вэ? (Зээлийн насны шаардлага 18-65)'
        : `🎂 ${s.who} хэдэн настай вэ? (Зээлийн насны шаардлага 18-65)`;
    },
    needed: p => p.age == null
  },
  {
    slot: 'employment',
    question: p => {
      const s = subjectWords(p);
      const head = s.isSelf ? '💼 Та одоо юу хийдэг вэ?' : `💼 ${s.who} одоо юу хийдэг вэ?`;
      return head + '\n  • Цалинтай ажилтай\n  • Хувиараа бизнес эрхэлдэг\n  • Оюутан\n  • Тэтгэвэрт\n  • Одоогоор ажилгүй';
    },
    needed: p => !p.employment
  },
  {
    slot: 'income',
    question: p => {
      const s = subjectWords(p);
      return s.isSelf
        ? '💰 Сарын орлого тань ойролцоогоор хэд вэ? (Жишээ: "800 мянга")'
        : `💰 ${s.who} сард ойролцоогоор хэдэн төгрөгийн орлоготой вэ? (Жишээ: "800 мянга")`;
    },
    needed: p => p.income == null && p.employment !== 'unemployed'
  },
  // 🆕 ЗЭЭЛИЙН ТҮҮХ — жинхэнэ зээлийн ажилтны заавал асуудаг хоёр асуулт.
  //    Эдгээрийг мэдэхгүйгээр "болно" гэж амлах нь буруу.
  {
    slot: 'previousLoan',
    question: p => {
      const s = subjectWords(p);
      return s.isSelf
        ? '📜 Та өмнө нь зээл авч байсан уу? (банк, ББСБ аль нь ч болно)'
        : `📜 ${s.who} өмнө нь зээл авч байсан уу? (банк, ББСБ аль нь ч болно)`;
    },
    needed: p => p.previousLoan == null
  },
  {
    slot: 'creditIssue',
    question: p => {
      const s = subjectWords(p);
      // ⚠️ "Хүү тань-д" гэж бичих нь хэл зүйн алдаа. Тийн ялгалыг
      //    үгэнд наахын оронд өгүүлбэрийн бүтцийг өөрчилнө.
      const head = s.isSelf
        ? '⚠️ Зээлийн мэдээллийн санд тань зөрчил байгаа юу?'
        : `⚠️ ${s.who} зээлийн мэдээллийн санд зөрчилтэй юу?`;
      return head + '\n  (хугацаа хэтэрсэн, төлөгдөөгүй зээл, хар жагсаалт)\n\n' +
             '💡 Мэдэхгүй бол "мэдэхгүй" гэж бичээрэй — шалгах арга зам бий.';
    },
    // Зөвхөн өмнө нь зээл авч байсан бол асуух нь логиктой
    needed: p => p.previousLoan === true && p.creditIssue == null
  },
  {
    slot: 'amount',
    question: p => '🎯 Хэдэн төгрөгийн зээл авахаар төлөвлөж байна вэ? (Жишээ: "3 сая")',
    needed: p => p.amount == null
  },
  {
    slot: 'months',
    question: p => '📅 Хэдэн сарын хугацаатай авбал тохиромжтой вэ? (Жишээ: "12 сар")',
    needed: p => p.months == null
  },
  {
    slot: 'collateral',
    question: p => '🏘️ Барьцаа тавих боломжтой хөрөнгө байгаа юу? (орон сууц, машин, хадгаламж)',
    // Зөвхөн 5 саяас дээш дүн хүсвэл л асуух нь зөв
    needed: p => p.collateral == null && p.amount != null && p.amount > 5000000
  }
];

// Асуултын текстийг гаргах (функц ч, мөр ч байж болно)
function slotQuestion(slot, profile) {
  return typeof slot.question === 'function' ? slot.question(profile) : slot.question;
}

// opts.skip — хэрэглэгч хариулаагүй/алгассан талбарууд.
// Ижил асуултыг дахин дахин асуухаас сэргийлнэ (хамгийн бухимдмаар зан).
function assess(profile, opts) {
  const p = profile || {};
  const skip = (opts && opts.skip) || {};
  const fired = RULES.filter(r => {
    try { return r.when(p); } catch { return false; }
  });

  const blockers = fired.filter(r => r.severity === 'block');
  const conditions = fired.filter(r => r.severity === 'condition');
  const notes = fired.filter(r => r.severity === 'note');

  // Ямар бүтээгдэхүүн тохирох вэ
  const excluded = new Set(fired.flatMap(r => r.excludeProducts || []));
  let candidates = calc.PRODUCTS.filter(pr => !excluded.has(pr.name));

  // Ажил эрхлэлтээс хамаарсан шүүлт
  if (p.employment === 'selfEmployed') {
    candidates = candidates.filter(pr => !/цалин/i.test(pr.name));
  }
  if (p.employment === 'student' || p.employment === 'pensioner') {
    candidates = candidates.filter(pr => /хэрэглээ/i.test(pr.name));
  }
  if (p.insurance === false) {
    candidates = candidates.filter(pr => !/цалин/i.test(pr.name));
  }
  if (p.purpose === 'business' && candidates.some(pr => /бизнес/i.test(pr.name))) {
    candidates = candidates.filter(pr => /бизнес/i.test(pr.name));
  }
  if (!candidates.length) candidates = calc.PRODUCTS.slice(0, 1);

  // Дүн/хугацаанд таарахыг эрэмбэлнэ
  const recommended = p.amount
    ? (candidates.find(pr => p.amount >= pr.amount.min && p.amount <= pr.amount.max) || candidates[0])
    : candidates[0];

  // Хэр их авч чадах вэ
  let affordable = null;
  if (p.income) affordable = calc.affordability(p.income, p.months || 12, { product: recommended });

  // Дутуу мэдээлэл — дарааллаар нь (алгассаныг дахин асуухгүй)
  const missing = SLOT_PRIORITY.filter(s => s.needed(p) && !skip[s.slot]);

  let verdict;
  if (blockers.length) verdict = 'ineligible';
  else if (missing.length >= 3) verdict = 'unknown';
  else if (conditions.length) verdict = 'conditional';
  else verdict = 'eligible';

  return {
    profile: p,
    verdict,
    blockers, conditions, notes,
    recommended,
    candidates,
    affordable,
    missing,
    nextQuestion: missing.length ? missing[0] : null,
    // Хангалттай мэдээлэл цуглаад дүгнэлт өгөхөд бэлэн үү
    ready: !missing.length || (p.age != null && p.employment && p.income != null)
  };
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ ХАРИУЛТ ЗОХИОХ
// ═══════════════════════════════════════════════════════════════

function explainAssessment(as) {
  const p = as.profile;
  let out = '';

  // ── Татгалзсан тохиолдол — үнэнээ хэлж, гарц зааж өгнө ──
  if (as.verdict === 'ineligible') {
    out += `😔 Уучлаарай, одоогийн нөхцөлд зээл олгох боломжгүй байна.\n\n`;
    for (const b of as.blockers) {
      out += `❌ ${typeof b.message === 'function' ? b.message(p) : b.message}\n`;
      const adv = typeof b.advice === 'function' ? b.advice(p) : b.advice;
      if (adv) out += `${adv}\n`;
      out += '\n';
    }
    out += `📞 Онцгой тохиолдлыг манай мэргэжилтэн хувь тусад нь үзэж болно: ${K.phone}`;
    return out.trim();
  }

  // ── Мэдээлэл дутуу — дараагийн асуултаа тавина ──
  if (as.verdict === 'unknown') {
    out += `😊 Танд яг тохирох хариултыг өгөхийн тулд хэдэн зүйл тодруулъя.\n\n`;
    out += slotQuestion(as.nextQuestion, p);
    return out;
  }

  // ── Боломжтой ──
  const summary = [];
  if (p.age) summary.push(`${p.age} настай`);
  if (p.employment) {
    const label = {
      student: 'оюутан', salaried: 'цалинтай ажилтай', selfEmployed: 'хувиараа бизнес эрхэлдэг',
      pensioner: 'тэтгэвэрт', unemployed: 'одоогоор ажилгүй'
    }[p.employment];
    if (label) summary.push(label);
  }
  if (p.income) summary.push(`сарын орлого ${calc.mnt(p.income)}`);

  if (summary.length) out += `📋 Таны нөхцөл: ${summary.join(', ')}\n\n`;

  if (as.verdict === 'eligible') {
    out += `✅ Сайн мэдээ — та зээл авах боломжтой байна!\n\n`;
  } else {
    out += `✅ Зээл авах боломжтой, гэхдээ хэдэн нөхцөл байна:\n\n`;
    for (const c of as.conditions) {
      out += `⚠️ ${typeof c.message === 'function' ? c.message(p) : c.message}\n`;
      const adv = typeof c.advice === 'function' ? c.advice(p) : c.advice;
      if (adv) out += `${adv}\n`;
      out += '\n';
    }
  }

  for (const n of as.notes) {
    out += `ℹ️ ${typeof n.message === 'function' ? n.message(p) : n.message}\n`;
    const adv = typeof n.advice === 'function' ? n.advice(p) : n.advice;
    if (adv) out += `${adv}\n`;
    out += '\n';
  }

  // Санал болгож буй бүтээгдэхүүн
  const r = as.recommended;
  out += `📦 Танд санал болгох нь: ${r.name}\n`;
  out += `   💰 ${calc.mnt(r.amount.min)} - ${calc.mnt(r.amount.max)}\n`;
  out += `   📅 ${r.duration.min}-${r.duration.max} сар\n`;
  out += `   📊 Сарын ${(r.monthlyRate * 100).toFixed(1)}%\n`;
  out += `   ⏱️ Шийдвэрлэх: ${r.process}\n\n`;

  // Тооцоо гаргаж болох бол шууд гаргана
  if (p.amount && p.months) {
    const c = calc.calculate(p.amount, p.months, { product: r });
    out += `🧮 ${calc.mnt(p.amount)} / ${p.months} сар бол:\n`;
    out += `   • Эхний сар: ${calc.mnt(c.declining.firstPayment)}\n`;
    out += `   • Дунджаар: ${calc.mnt(c.declining.averagePayment)}/сар\n`;
    out += `   • Нийт хүү: ${calc.mnt(c.declining.totalInterest)}\n\n`;
  } else if (as.affordable) {
    out += `💡 Таны орлогоор ойролcoогоор ${calc.mnt(as.affordable.recommended)} хүртэл зээл дааж чадна.\n\n`;
  }

  out += `📋 Бэлдэх бичиг баримт:\n${r.requirements.map(x => `  • ${x}`).join('\n')}\n\n`;

  if (as.nextQuestion) {
    // Асуулт өөрөө emoji-тэй тул давхар тэмдэг тавихгүй
    out += slotQuestion(as.nextQuestion, p);
  } else {
    out += `📝 Хүсэлт гаргахад бэлэн бол "хүсэлт" гэж бичээрэй — 2 минутад бүртгэчихье.`;
  }

  return out.trim();
}

module.exports = {
  SIGNALS, RULES, SLOT_PRIORITY,
  readProfileSignals,
  assess,
  explainAssessment,
  slotQuestion,
  subjectWords
};
