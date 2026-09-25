// ═══════════════════════════════════════════════════════════════
// 🌍 БОДИТ ХЭРЭГЛЭЭНИЙ ТЕСТ — "урсгал шилжиж чадах уу?"
// ═══════════════════════════════════════════════════════════════
//
// Энэ тест нэг л зорилготой: БОДИТ хүмүүс бодит амьдрал дээр
// хэрхэн бичдэгийг дуурайж, бот зөв салаа руу орж байгааг батлах.
//
// Нэг санааг 4-6 өөр хэлбэрээр бичиж туршина:
//   • кирилл / латин / товчилсон / алдаатай
//   • эелдэг / бүдүүлэг / богино / урт
//
// ⚠️ Энэ тест ЗӨВХӨН чиглүүлэлтийг шалгана (аль сэдэв рүү орох вэ),
//    хариултын үг үсгийг биш. Тиймээс хариултын текст өөрчлөгдөхөд
//    тест унахгүй — зөвхөн ЗАН ҮЙЛ эвдэрвэл л унана.
//
// Ажиллуулах:  node test/realworld.test.js
// ═══════════════════════════════════════════════════════════════

const nlu = require('../knowledge/nlu');
const TOPICS = require('../knowledge/topics');

let passed = 0, failed = 0;
const failures = [];

// Хүлээгдэж буй үр дүн: сэдвийн id эсвэл id-уудын массив
function expectTopic(input, expected, note) {
  const list = Array.isArray(expected) ? expected : [expected];
  const a = nlu.analyze(input);
  const r = TOPICS.resolve(a);
  const got = r.topic ? r.topic.id : '—';

  if (list.includes(got)) {
    passed++;
  } else {
    failed++;
    failures.push({
      input,
      expected: list.join(' | '),
      got,
      score: (r.score || 0).toFixed(1),
      normalized: a.text,
      note: note || ''
    });
  }
}

// Бүлгээр туршина
function group(title, cases) {
  const before = failed;
  for (const [input, expected, note] of cases) expectTopic(input, expected, note);
  const bad = failed - before;
  console.log(`  ${bad === 0 ? '✅' : '❌'} ${title} (${cases.length} хувилбар${bad ? `, ${bad} унасан` : ''})`);
}

console.log('\n═══ БОДИТ ХЭРЭГЛЭГЧИЙН БИЧЛЭГИЙН ХУВИЛБАРУУД ═══\n');

// ── 1. Өөрийн зээлээ харах ───────────────────────────────────
group('Өөрийн зээлээ харах', [
  ['миний зээл', 'myLoan'],
  ['зээлээ харах', 'myLoan'],
  ['зээлээ мэдэх хэрэгтэй байна', 'myLoan'],
  ['зээлээ шалгамаар байна', 'myLoan'],
  ['өөрийн зээлээ мэдмээр байна', 'myLoan'],
  ['үлдэгдэл хэд вэ', 'myLoan'],
  ['зээлийн үлдэгдлээ мэдмээр', 'myLoan'],
  ['zeelee medeh heregtei bn', 'myLoan'],
  ['minii zeel', 'myLoan'],
  ['uurin zeelee medey', 'myLoan'],
  ['zeelee harmaar bn', 'myLoan'],
  ['хэд үлдсэн бэ', 'myLoan']
]);

// ── 2. Бүтээгдэхүүний мэдээлэл (өөрийн зээл БИШ) ─────────────
group('Бүтээгдэхүүний мэдээлэл', [
  ['ямар зээлүүд байдаг вэ', 'loanInfo'],
  ['зээлийн мэдээлэл', 'loanInfo'],
  ['зээл байна уу', 'loanInfo'],
  ['зээл өгдөг үү', 'loanInfo'],
  ['ямар нөхцөлтэй вэ', 'loanInfo'],
  ['zeel bnu', 'loanInfo'],
  ['хэрэглээний зээл', 'consumer'],
  ['бизнесийн зээлийн нөхцөл', 'business'],
  ['цалингийн зээл авмаар', ['salary', 'apply']]
]);

// ── 3. Зээл сунгах ───────────────────────────────────────────
group('Зээл сунгах', [
  ['зээлээ сунгамаар байна', 'extend'],
  ['сунгах', 'extend'],
  ['хугацаагаа сунгах гэсэн юм', 'extend'],
  ['зээлээ сунгачихмаар байна', 'extend'],
  ['zeelee sungamaar bna', 'extend'],
  ['sungah', 'extend'],
  ['сунгалт хийлгэх', 'extend']
]);

// ── 4. Зээл хаах ─────────────────────────────────────────────
group('Зээл хаах', [
  ['зээлээ хаамаар байна', 'close'],
  ['зээлээ бүрэн хаая', 'close'],
  ['зээл хаах', 'close'],
  ['zeelee haamaar bna', 'close'],
  ['зээлээ төгсгөмөөр байна', 'close']
]);

// ── 5. Гэрээ, баримт ─────────────────────────────────────────
group('Гэрээ, баримт авах', [
  ['гэрээгээ авмаар байна', 'contract'],
  ['гэрээгээ алга болгочихлоо', 'contract'],
  ['эргэн төлөлтийн хуваарь', 'contract'],
  ['геree avmaar', 'contract'],
  ['баримтаа дахин авч болох уу', 'contract']
]);

// ── 6. Хүсэлт гаргах ─────────────────────────────────────────
group('Шинэ зээлийн хүсэлт', [
  ['зээлийн хүсэлт өгмөөр байна', 'apply'],
  ['хүсэлт', 'apply'],
  ['шинэ зээл авмаар байна', 'apply'],
  ['би зээл авмаар байна', 'apply'],
  ['huselt ugmuur bn', 'apply']
]);

// ── 7. Тооцоо ────────────────────────────────────────────────
group('Тооцоолол', [
  ['3 сая 12 сараар авбал сард хэд төлөх вэ', 'calculate'],
  ['сард хэд төлөх вэ', 'calculate'],
  ['тооцоо хийж өгөөч', 'calculate'],
  ['5 сая 24 сар тооцоод өгөөч', 'calculate'],
  ['tootsoo hiij uguuch', 'calculate']
]);

// ── 8. Төлбөр төлөх арга ─────────────────────────────────────
group('Төлбөр төлөх арга', [
  ['яаж төлөх вэ', 'payment'],
  ['данс хэлээч', 'payment'],
  ['хаана төлөх вэ', 'payment'],
  ['төлбөр төлөх арга', 'payment'],
  ['zeel yaaj tuluh ve', 'payment']
]);

// ── 9. Хугацаа хэтэрсэн / төлж чадахгүй ──────────────────────
group('Хугацаа хэтрэл, хүндрэл', [
  ['зээлээ төлж чадахгүй байна', 'overdue'],
  ['хугацаа хэтэрчихлээ', 'overdue'],
  ['алданги хэд вэ', 'overdue'],
  ['торгууль тооцох уу', 'overdue'],
  ['мөнгөгүй байна яах вэ', ['overdue', 'humanAgent', 'contact']]
]);

// ── 10. Хүнтэй ярих ──────────────────────────────────────────
group('Хүнтэй холбогдох', [
  ['хүнтэй ярьмаар байна', ['contact', 'humanAgent']],
  ['оператор', ['contact', 'humanAgent']],
  ['утасны дугаараа өгөөч', 'contact'],
  ['хаана байрладаг вэ', 'contact'],
  ['ажлын цаг хэд вэ', 'contact'],
  ['jinhene huntei yarimaar', ['contact', 'humanAgent']]
]);

// ── 11. Барьцаа, шаардлага ───────────────────────────────────
group('Нөхцөл, шаардлага', [
  ['барьцаа хэрэгтэй юу', 'collateral'],
  ['баригцаа шаардлагатай юу', 'collateral'],
  ['барьцаагүй зээл байна уу', 'collateral'],
  ['ямар бичиг баримт хэрэгтэй вэ', 'documents'],
  ['юу авч очих вэ', 'documents'],
  ['хэдэн настай байх ёстой вэ', 'age'],
  ['цалин хэдэн төгрөгөөс байх ёстой вэ', 'income']
]);

// ── 12. Хүү ──────────────────────────────────────────────────
group('Хүүгийн асуулт', [
  ['хүү хэд вэ', 'interest'],
  ['сарын хүү хэдэн хувь вэ', 'interest'],
  ['жилийн хүү', 'interest'],
  ['хүү яаж тооцогддог вэ', 'interest'],
  ['huu hed ve', 'interest']
]);

// ── 13. Мэндчилгээ, талархал ─────────────────────────────────
group('Мэндчилгээ, талархал', [
  ['сайн байна уу', 'greeting'],
  ['сайн уу', 'greeting'],
  ['sain bnu', 'greeting'],
  ['sn bnuu', 'greeting'],
  ['hi', 'greeting'],
  ['өглөөний мэнд', 'greeting'],
  ['баярлалаа', 'thanks'],
  ['bayarlalaa', 'thanks'],
  ['баяртай', 'goodbye']
]);

// ── 14. Төлбөрөө хийсэн гэж мэдэгдэх ─────────────────────────
group('Төлбөр хийснээ мэдэгдэх', [
  ['зээлээ төлчихсөн шалгаад өгөөч', 'paymentDone'],
  ['төлбөрөө хийчихсэн', 'paymentDone'],
  ['мөнгө шилжүүлчихсэн', 'paymentDone'],
  ['tolboroo hiisen', 'paymentDone']
]);

console.log('\n═══ 👨‍👩‍👧 ӨӨР ХҮНИЙ ӨМНӨӨС АСУУХ ═══\n');

// Гуравдагч этгээдийг таних (сэдэв биш, ТАНИЛТ шалгана)
const relationCases = [
  ['оюутан хүүдээ зээл гаргуулж болох уу', 'хүү тань'],
  ['oyutan huude zeel garguulj bolhu', 'хүү тань'],
  ['охиндоо зээл авч өгмөөр байна', 'охин тань'],
  ['ээждээ зээл гаргуулж болох уу', 'ээж тань'],
  ['аавдаа зээл авч өгье гэсэн юм', 'аав тань'],
  ['нөхөртөө зээл гаргуулах гэсэн', 'нөхөр тань'],
  ['эхнэртээ зээл авч өгч болох уу', 'эхнэр тань'],
  ['эгчдээ зээл гаргуулах уу', 'эгч тань'],
  ['дүүдээ зээл авч өгмөөр', 'дүү тань'],
  ['өвөөдөө зээл гаргуулж болох уу', 'өвөө тань'],
  ['миний хүү зээл авмаар байна', 'хүү тань'],
  ['манай охин зээл хүсч байна', 'охин тань']
];
{
  let bad = 0;
  for (const [input, expectedLabel] of relationCases) {
    const a = nlu.analyze(input);
    const got = a.onBehalfOf ? a.onBehalfOf.label : '—';
    if (got !== expectedLabel) {
      bad++; failed++;
      failures.push({ input, expected: expectedLabel, got, normalized: a.text, note: 'хамаатан таних' });
    } else passed++;
  }
  console.log(`  ${bad === 0 ? '✅' : '❌'} Хамаатан садныг таних (${relationCases.length} хувилбар${bad ? `, ${bad} унасан` : ''})`);
}

// Омонимийн шалгалт: "хүү" = хүүхэд бас хүүгийн хувь
{
  const cases = [
    ['оюутан хүүдээ зээл гаргуулж болох уу', false, 'хүүхдийн тухай — хүүгийн хариулт өгөх ЁСГҮЙ'],
    ['хүү хэд вэ', true, 'хүүгийн хувь асууж байна'],
    ['сарын хүү хэдэн хувь вэ', true, 'хүүгийн хувь асууж байна']
  ];
  let bad = 0;
  for (const [input, shouldBeInterest, note] of cases) {
    const a = nlu.analyze(input);
    const r = TOPICS.resolve(a);
    const isInterest = r.topic && r.topic.id === 'interest';
    if (isInterest !== shouldBeInterest) {
      bad++; failed++;
      failures.push({ input, expected: shouldBeInterest ? 'interest' : 'interest БИШ',
                      got: r.topic ? r.topic.id : '—', normalized: a.text, note });
    } else passed++;
  }
  console.log(`  ${bad === 0 ? '✅' : '❌'} "хүү" омонимийг ялгах (${cases.length} хувилбар${bad ? `, ${bad} унасан` : ''})`);
}

// ── Дүн ──────────────────────────────────────────────────────
console.log('\n' + '═'.repeat(58));
console.log(`  ✅ Тэнцсэн: ${passed}    ❌ Унасан: ${failed}`);
console.log('═'.repeat(58));

if (failures.length) {
  console.log('\n📋 УНАСАН ХУВИЛБАРУУД:\n');
  for (const f of failures) {
    console.log(`❌ "${f.input}"`);
    console.log(`   хүлээсэн: ${f.expected}   ·   гарсан: ${f.got}${f.score ? ' (оноо ' + f.score + ')' : ''}`);
    console.log(`   хөрвүүлсэн: "${f.normalized}"${f.note ? '   · ' + f.note : ''}\n`);
  }
  process.exitCode = 1;
}
