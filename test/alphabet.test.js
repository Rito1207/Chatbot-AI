// ═══════════════════════════════════════════════════════════════
// 🧪 МОНГОЛ ЦАГААН ТОЛГОЙН ТЕСТ — 35 үсэг, дүрэм, алдаа засалт
// ═══════════════════════════════════════════════════════════════
// Монгол хэлний цагаан толгой ЯГ 35 үсэгтэй (12 эгшиг + 20
// гийгүүлэгч + й + ь, ъ). Үсэг бүр үгийн санд өөрийн файлтай,
// үсгийн дүрмээр (и↔й, ы↔ий, щ→ш, ь/ъ гээгдэл, о↔ө, у↔ү)
// алдаатай бичиглэлийг засдаг байх ёстой.
//
// Ажиллуулах:  node test/alphabet.test.js
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
const failures = [];
function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail === undefined ? '' : String(detail) });
    console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + String(detail).slice(0, 160) : ''));
  }
}

const alphabet = require('../knowledge/alphabet');
const lexicon = require('../knowledge/lexicon');
const nlu = require('../knowledge/nlu');

(async function run() {
  console.log('\n═══ 1. 🔤 Цагаан толгой 35 үсэгтэй ═══');
  {
    ok('нийт ЯГ 35 үсэг', alphabet.stats.нийт === 35, alphabet.stats.нийт);
    ok('12 эгшиг', alphabet.stats.эгшиг === 12, alphabet.stats.эгшиг);
    ok('20 гийгүүлэгч', alphabet.stats.гийгүүлэгч === 20, alphabet.stats.гийгүүлэгч);
    ok('й — хагас эгшиг', alphabet.stats.хагас === 1);
    ok('ь, ъ — 2 тэмдэг үсэг', alphabet.stats.тэмдэг === 2);

    const all = 'абвгдеёжзийклмноөпрстуүфхцчшщъыьэюя'.split('');
    ok('35 үсэг бүр мэдээлэлтэй', all.every(ch => alphabet.info(ch)),
       all.filter(ch => !alphabet.info(ch)).join(','));
    ok('үсэг бүр жишээ үгтэй',
       alphabet.LETTERS.every(l => l.жишээ && l.жишээ.length >= 1));
    ok('эр эгшиг зөв (а)', alphabet.info('а').хүйс === 'эр');
    ok('эм эгшиг зөв (ө)', alphabet.info('ө').хүйс === 'эм');
    ok('и — саармаг', alphabet.info('и').хүйс === 'саармаг');
  }

  console.log('\n═══ 2. 📁 Үсэг бүр үгийн сангийн файлтай ═══');
  {
    const dir = path.join(__dirname, '..', 'knowledge', 'lexicon', 'words');
    const all = 'абвгдеёжзийклмноөпрстуүфхцчшщъыьэюя'.split('');
    const missing = all.filter(ch => !fs.existsSync(path.join(dir, `kirill-${ch}.js`)));
    ok('35 үсэг БҮГД kirill-<үсэг>.js файлтай', missing.length === 0,
       'дутуу: ' + missing.join(','));
    const kirillCount = fs.readdirSync(dir).filter(f => f.startsWith('kirill-')).length;
    ok('кирилл файл яг 35 ширхэг', kirillCount === 35, kirillCount);

    // Үг эхэлдэггүй үсгийн файл дүрмээ толгойдоо тайлбарласан байх
    const jFile = fs.readFileSync(path.join(dir, 'kirill-й.js'), 'utf8');
    ok('"й" файл дүрмээ тайлбарласан', /ЭХЭНД ХЭЗЭЭ Ч ОРДОГГҮЙ/.test(jFile.slice(0, 500)));
  }

  console.log('\n═══ 3. 📚 Үгийн сан томорсон ═══');
  {
    const s = lexicon.stats();
    ok('нийт 130,000+ үг', s.total >= 130000, s.total);
    ok('үндэс 2,400+', s.roots >= 2400, s.roots);
    // Шинэ сангийн үгс амьд эсэх
    ok('газрын нэр: улаанбаатарт', lexicon.isKnown('улаанбаатарт'));
    ok('газрын нэр: дарханаас', lexicon.isKnown('дарханаас'));
    ok('гараг: даваа', lexicon.isKnown('даваа'));
    ok('цаг: маргааш', lexicon.isKnown('маргааш'));
    ok('тоо: гурван', lexicon.isKnown('гурван'));
    ok('өдөр тутам: машинтай', lexicon.isKnown('машинтай'));
    ok('өдөр тутам: сургалтын', lexicon.isKnown('сургалтын'));
  }

  console.log('\n═══ 4. 🩹 Цагаан толгойн дүрмээр алдаа засах ═══');
  {
    const cases = [
      ['саин', 'сайн', 'и↔й андуурал'],
      ['зээлын', 'зээлийн', 'ы↔ий (эр/эм харьяалах)'],
      ['сургуул', 'сургууль', 'ь гээгдэл'],
      ['щалгах', 'шалгах', 'щ→ш (монгол үгэнд щ байхгүй)'],
      ['толбор', 'төлбөр', 'о↔ө'],
      ['тулбур', 'төлбөр', 'у↔ү давхар'],
      ['байына', 'байна', 'илүү үсэг'],
      ['улаанбатар', 'улаанбаатар', 'урт эгшиг дутуу']
    ];
    for (const [wrong, right, rule] of cases) {
      const got = lexicon.correctWord(wrong);
      ok(`"${wrong}" → "${right}" (${rule})`, got === right, got);
    }
    // Зөв үгийг "засахгүй"
    ok('зөв үгэнд халдахгүй (сайн)', lexicon.correctWord('сайн') === null);
    ok('зөв үгэнд халдахгүй (зээлийн)', lexicon.correctWord('зээлийн') === null);
  }

  console.log('\n═══ 5. 📏 Бичиглэлийн дүрэм мэддэг ═══');
  {
    ok('"ы"-ээр үг эхэлдэггүйг мэднэ',
       alphabet.spellingIssues('ыг').length > 0);
    ok('"й"-ээр үг эхэлдэггүйг мэднэ',
       alphabet.spellingIssues('йим').length > 0);
    ok('щ монгол үгэнд ордоггүйг мэднэ',
       alphabet.spellingIssues('щалгах').some(x => /щ/.test(x)));
    ok('зөв үгэнд асуудал олохгүй',
       alphabet.spellingIssues('зээл').length === 0);
    ok('эгшиг зохицол: төлбөр = эм үг', alphabet.wordGender('төлбөр') === 'эм');
    ok('эгшиг зохицол: ажил = эр үг', alphabet.wordGender('ажил') === 'эр');
  }

  console.log('\n═══ 6. 🔗 NLU-тэй бүрэн холбогдсон ═══');
  {
    // Алдаатай өгүүлбэр nlu-ээр дамжихад засагдана
    const a1 = nlu.analyze('саин байна уу');
    ok('"саин байна уу" → "сайн" болж хөрвөнө', /сайн/.test(a1.text), a1.text);
    const a2 = nlu.analyze('зээлын улдэгдэл щалгах');
    ok('"зээлын улдэгдэл щалгах" бүрэн ойлгогдоно',
       /зээлийн/.test(a2.text) && /үлдэгдэл/.test(a2.text) && /шалгах/.test(a2.text), a2.text);
    const a3 = nlu.analyze('дарханаас бичиж байна машины зээл авмаар байна');
    ok('газрын нэр + зээлийн хүсэлт ойлгогдоно',
       /дархан/i.test(a3.text) && /зээл/.test(a3.text), a3.text);
  }

  console.log('\n' + '═'.repeat(55));
  console.log('  ✅ Тэнцсэн: ' + passed + '    ❌ Унасан: ' + failed);
  console.log('═'.repeat(55));
  if (failures.length) {
    console.log('\n📋 УНАСАН:\n');
    for (const f of failures) console.log('❌ ' + f.name + '\n   ' + f.detail + '\n');
    process.exitCode = 1;
  }
})().catch(err => {
  console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
  process.exitCode = 1;
});
