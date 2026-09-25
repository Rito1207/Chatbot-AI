// ═══════════════════════════════════════════════════
// 🧠 AI FALLBACK — Claude API
// ═══════════════════════════════════════════════════
// Дүрэмт topics.js юуг ч таниагүй үед л дуудагдана.
// Зарчим: түлхүүр үгт сэдвүүд хурдан+үнэгүй хариулна (эхний шүүлт),
// цоо шинэ, урьдчилан таамаглаагүй асуултыг Claude ойлгож хариулна.
//
// Хамгаалалтууд:
//   - Зөвхөн мэдлэгийн санд байгаа тоо баримтыг хэлнэ (зохиохгүй)
//   - Данс ЗӨВХӨН байгууллагын зарласан policy-оос — таамагласан данс ОГТ ҮГҮЙ
//   - Хувийн зээлийн мэдээлэлд хандахгүй — баталгаажуулалтын урсгал руу чиглүүлнэ
//   - API алдаа/удаашралд RESPONSES.unknown руу буцна (хэрэглэгч гацахгүй)
//   - ANTHROPIC_API_KEY байхгүй бол чимээгүй идэвхгүй
// ═══════════════════════════════════════════════════
const Anthropic = require('@anthropic-ai/sdk');
const { LOAN_KNOWLEDGE } = require('../knowledge/loan_info');
const policy = require('../knowledge/policy');

const ENABLED = !!process.env.ANTHROPIC_API_KEY && process.env.USE_AI !== 'false';
// Модель env-ээр солигдоно (жишээ нь өртөг бууруулахаар claude-haiku-4-5)
const MODEL = process.env.AI_MODEL || 'claude-opus-4-8';
const TIMEOUT_MS = parseInt(process.env.AI_TIMEOUT_MS) || 15000;

const client = ENABLED ? new Anthropic({ maxRetries: 1 }) : null;

// ── System prompt: ХҮСЭЛТ БҮРД шинээр угсарна ──
// ⚠️ ӨМНӨ НЬ ХОЁР НОЦТОЙ АЛДАА БАЙВ:
//   1. Prompt дотор "Хаан банк: 5012345678, Голомт банк: 1234567890"
//      гэсэн ЗОХИОМОЛ данс бичигдсэн байсан — хэрэглэгч тийш мөнгө
//      шилжүүлбэл өөр хүн рүү очно. topics.js-ээс аль эрт устгасан
//      аюул AI замд амьд үлдсэн байв.
//   2. Prompt модуль ачаалагдахад НЭГ УДАА угсарч хөлддөг байсан —
//      байгууллагын бодит бүтээгдэхүүн орж ирсний дараа ч AI хуучин
//      жишээ бүтээгдэхүүнээ ярьсаар байдаг байв.
// Одоо: дуудлага бүрд одоогийн LOAN_KNOWLEDGE + policy-оос угсарна.
// Prompt өөрчлөгдөөгүй л бол Anthropic-ийн cache мөн ажилласаар байна.
function buildSystemPrompt() {
  const K = LOAN_KNOWLEDGE;

  // Данс — ЗӨВХӨН байгууллагын журамд зарласан бол
  const accounts = policy.get('payment.accounts');
  let paymentSection;
  if (accounts.known && accounts.value) {
    const list = Array.isArray(accounts.value)
      ? accounts.value.map(a => (typeof a === 'string' ? a : `${a.bank}: ${a.account}`))
      : [String(accounts.value)];
    paymentSection = `## Төлбөр төлөх данс
${list.map(x => '- ' + x).join('\n')}
- Гүйлгээний утгад зээлийн дугаараа заавал бичнэ`;
  } else {
    paymentSection = `## Төлбөр төлөх данс
- Данс мэдээлэгдээгүй байна. ДАНСНЫ ДУГААР ЗОХИОЖ ХЭЛЖ ОГТ БОЛОХГҮЙ.
- Данс асуувал: "Миний зээл" гэж бичээд баталгаажуулбал өөрийнх нь зээлийн жинхэнэ данс харагдана гэж хэл.`;
  }

  return `Чи "${K.orgName}"-ийн зээлийн туслах chatbot. Хэрэглэгчидтэй Монгол хэлээр харилцана.

## Байгууллагын мэдээлэл
- Утас: ${K.phone}
- Хаяг: ${K.address}
- Ажлын цаг: ${K.workingHours}

## Зээлийн бүтээгдэхүүнүүд
${K.loanTypes.map(l => `### ${l.name}
- Дүн: ${l.amount}
- Хугацаа: ${l.duration}
- Хүү: ${l.rate}
- Шаардлага: ${l.requirements.join(', ')}
- Шийдвэрлэх хугацаа: ${l.process}`).join('\n')}

## Тусгай нөхцөлүүд
- Оюутан: ${K.eligibility.student.conditions}
- Нийгмийн даатгалгүй: ${K.eligibility.noInsurance.conditions}
- Хувиараа бизнес эрхлэгч: ${K.eligibility.selfEmployed.conditions}
- Муу зээлийн түүхтэй: ${K.eligibility.badCredit.conditions}
- Насанд хүрээгүй: ${K.eligibility.underAge.conditions}
- Тэтгэвэр авагч: ${K.eligibility.pensioner.conditions}
- Гадаадын иргэн: ${K.eligibility.foreignCitizen.conditions}

${paymentSection}

## Хатуу дүрмүүд
1. ЗӨВХӨН дээрх мэдээллийн хүрээнд хариул. Байхгүй тоо, хүү, данс, нөхцөл ЗОХИОЖ ХЭЛЖ ОГТ БОЛОХГҮЙ. Мэдэхгүй зүйл асуувал шулуухан "Уучлаарай, энэ талаар надад одоогоор баттай мэдээлэл алга" гэж хэлээд, асуултыг нь тодруулах эсвэл мэддэг ойролцоо сэдвээ санал болго. Оператор, утас руу БҮҮ чиглүүл — хэрэглэгч өөрөө хүсээгүй л бол.
2. Хэрэглэгчийн ХУВИЙН зээлийн мэдээлэлд (үлдэгдэл, төлбөр, гэрээ) чи хандаж чадахгүй. Ийм асуултад: "миний зээл" гэж бичихийг хэл — систем баталгаажуулаад мэдээллийг нь өгнө.
3. Тодорхой үйлдэл хүсвэл түлхүүр үгийг нь зааж өг: шинэ зээл → "хүсэлт", зээл сунгах → "сунгах", зээл хаах → "хаах", гэрээ авах → "гэрээ", өөрийн зээл харах → "миний зээл".
4. Байгууллагад БАЙХГҮЙ бүтээгдэхүүн асуувал (жишээ: ипотек, лизинг байхгүй бол) "Уучлаарай, манайд одоогоор ийм үйлчилгээ байхгүй" гэж шулуухан хэлээд байгаа бүтээгдэхүүнүүдээ санал болго.
5. Зээл, санхүү, манай байгууллагатай холбоогүй асуултад (улс төр, спорт, код бичих г.м.) эелдэгээр "Би зөвхөн зээлийн үйлчилгээний талаар туслах боломжтой" гэж хариулаад үндсэн цэсийг сануул.
6. Хариулт 2-5 өгүүлбэрт багтаж товч, эелдэг, ойлгомжтой байна. Насанд хүрсэн хүнтэй ярьж байгаа мэт мэргэжлийн өнгө аястай бай. Emoji хэрэглэж болно (хэтрүүлэхгүй).
7. Хэрэглэгч латинаар бичсэн ч кириллээр хариул.`;
}

// ── Хариулах оролдлого ──
// Амжилтгүй бол null буцаана → chat.js RESPONSES.unknown-д буцна
async function tryAnswer(userMessage, recentHistory = []) {
  if (!client) return null;

  try {
    // Сүүлийн хэдэн мессежийг оруулж контекст өгнө (дагалдах асуултад тусална)
    let history = recentHistory
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .slice(-6)
      .map(m => ({ role: m.role, content: String(m.content).slice(0, 800) }));

    // Одоогийн мессеж түүхэнд аль хэдийн хадгалагдсан бол хасна (давхардахгүй)
    if (history.length && history[history.length - 1].role === 'user' &&
        history[history.length - 1].content === userMessage) {
      history.pop();
    }
    // API-ийн дүрэм: эхний мессеж user байх ёстой — эхэнд таарсан
    // assistant мессежүүдийг хасна
    while (history.length && history[0].role !== 'user') {
      history.shift();
    }

    const response = await client.messages.create(
      {
        model: MODEL,
        max_tokens: 1024,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low' },
        system: [
          {
            type: 'text',
            text: buildSystemPrompt(),
            cache_control: { type: 'ephemeral' }
          }
        ],
        messages: [...history, { role: 'user', content: userMessage }]
      },
      { timeout: TIMEOUT_MS }
    );

    if (response.stop_reason === 'refusal') return null;

    const text = response.content
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('\n')
      .trim();

    return text || null;
  } catch (err) {
    // Ямар ч алдаанд (rate limit, timeout, түлхүүр буруу) чимээгүй
    // унтарч дүрэмт fallback руу шилжинэ — хэрэглэгч хэзээ ч гацахгүй
    console.error('⚠️ AI fallback алдаа:', err.message);
    return null;
  }
}

module.exports = { tryAnswer, ENABLED, buildSystemPrompt };
