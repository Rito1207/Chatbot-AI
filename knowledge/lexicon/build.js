// ═══════════════════════════════════════════════════════════════
// 🏗️ ЛЕКСИКОН УГСРАГЧ — үндэс үгсээс 20,000+ хэлбэр үүсгэнэ
// ═══════════════════════════════════════════════════════════════
//
// Ажиллуулах:   node knowledge/lexicon/build.js
// Гаралт:       knowledge/lexicon/words/*.js — үг бүр нь кодод амьд
//
// ЗАРЧИМ:
//   20,000 үгийг гараар бичих нь алдаа ихтэй, засвар боломжгүй.
//   Оронд нь ~1,800 ҮНДЭС үг бичээд, монгол хэлний залгаврын
//   дүрмээр (эгшиг зохицол!) бүх хэлбэрийг ҮҮСГЭНЭ:
//
//     "ажил"  → ажлын, ажилд, ажлыг, ажлаас, ажлаар, ажилтай,
//               ажлууд, ажлуудын, ажлаа, ажилдаа, ажил руу...
//     "яв"    → явах, явна, явсан, явж, явлаа, явмаар, явбал,
//               явдаг, явахгүй, явдаггүй, яваарай, явчихсан...
//
//   Латин хэлбэрийг мөн автоматаар: ajil, ajliin, ajild, yavah...
//
// ⚠️ ЭНЭ БОЛ ТАНИГЧ (recognizer), ҮҮСГЭГЧ БИШ:
//   Бот эдгээр хэлбэрийг ХЭЗЭЭ Ч өөрөө бичихгүй — зөвхөн хэрэглэгчийн
//   бичсэнийг ТАНИХАД ашиглана. Тиймээс дүрмийн хувьд бага зэрэг
//   илүү хэлбэр үүсэх нь ("зөөлний ь" алгасах г.м.) огт хор хөнөөлгүй,
//   харин ДУТУУ үүсэх нь л асуудал. Overgeneration is safe here.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

// ── Үндэс үгсийг ачаална ──────────────────────────────────────
const ROOT_DIR = path.join(__dirname, 'roots');
const sources = fs.readdirSync(ROOT_DIR).filter(f => f.endsWith('.js'));

const nouns = new Set();
const verbs = new Set();
const adjectives = new Set();
const fixed = new Set();
const semiInflect = new Set();
const emotionTags = { angry: [], anxious: [], happy: [] };
let slangMap = {};

for (const f of sources) {
  const mod = require(path.join(ROOT_DIR, f));
  (mod.nouns || []).forEach(w => nouns.add(w.trim()));
  (mod.verbs || []).forEach(w => verbs.add(w.trim()));
  (mod.adjectives || []).forEach(w => adjectives.add(w.trim()));
  (mod.fixed || []).forEach(w => fixed.add(w.trim()));
  (mod.semiInflect || []).forEach(w => semiInflect.add(w.trim()));
  for (const tag of ['angry', 'anxious', 'happy']) {
    (mod[tag] || []).forEach(w => emotionTags[tag].push(w.trim()));
  }
  if (mod.slangMap) slangMap = { ...slangMap, ...mod.slangMap };
}

// ═══════════════════════════════════════════════════════════════
// ЭГШИГ ЗОХИЦОЛ — залгаврын эгшгийг үндэснээс тодорхойлно
// ═══════════════════════════════════════════════════════════════
const BACK = new Set(['а', 'о', 'у', 'я', 'ё', 'ы']);
const FRONT = new Set(['э', 'ө', 'ү', 'е', 'и']);
const VOWELS = new Set([...BACK, ...FRONT]);

// Үндсэн зохицлын эгшиг: а / э / о / ө
function harmony(word) {
  let hasO = false, hasOe = false, hasBack = false, hasFront = false;
  for (const ch of word.toLowerCase()) {
    if (ch === 'о' || ch === 'ё') hasO = true;
    else if (ch === 'ө') hasOe = true;
    else if (BACK.has(ch)) hasBack = true;
    else if (FRONT.has(ch)) hasFront = true;
  }
  if (hasO && !hasOe) return 'о';
  if (hasOe) return 'ө';
  if (hasBack) return 'а';
  if (hasFront) return 'э';
  return 'э';
}

function endsWithVowel(w) {
  return VOWELS.has(w[w.length - 1]) || 'йь'.includes(w[w.length - 1]);
}

// Залгаврын загварыг зохицлын эгшгээр бөглөнө:
//   V  → а/э/о/ө      VV → аа/ээ/оо/өө
//   Y  → ы/ий (ы зөвхөн а/о-д, бусдад ий)
//   T  → тай/тэй/той/тэй
function fill(tpl, h) {
  const y = (h === 'а' || h === 'о') ? 'ы' : 'ий';
  const t = { 'а': 'тай', 'э': 'тэй', 'о': 'той', 'ө': 'тэй' }[h];
  return tpl
    .replace(/VV/g, h + h)
    .replace(/V/g, h)
    .replace(/Y/g, y)
    .replace(/T/g, t);
}

// ═══════════════════════════════════════════════════════════════
// НЭР ҮГИЙН ХУВИЛАЛ
// ═══════════════════════════════════════════════════════════════
// Эгшиг гээгдэлт: "ажил"→"ажл-", "сунгалт"→? (үгүй — зөвхөн
// СҮҮЛИЙН үе нь ГИЙГҮҮЛЭГЧ+богино эгшиг+Л/Н/Р/С/Г/Д/В хэлбэртэй
// үгэнд): ажил→ажлын, орон→орны, үнэр→үнэрийн(гээгдэхгүй ч болно).
// Танигчийн хувьд ХОЁУЛАНГ нь үүсгэх нь аюулгүй.
function elidedStem(word) {
  const m = word.match(/^(.+[бвгджзклмнпрстфхцчшщ])([аэиоөуү])([лнрстдгвж])$/);
  if (!m) return null;
  if (word.length < 4) return null;
  return m[1] + m[3];
}

function nounForms(word) {
  const h = harmony(word);
  const vEnd = endsWithVowel(word);
  const g = vEnd ? 'г' : '';           // эгшгээр төгссөн бол г- холбогч
  const n = vEnd ? 'н' : '';
  const forms = new Set([word]);

  const stems = [word];
  const el = elidedStem(word);
  if (el) stems.push(el);

  const add = tpl => {
    for (const st of stems) forms.add(st + fill(tpl, h));
  };

  // Тийн ялгал
  add(g + 'Yн');           // харьяалах:  ажлын / гэрийн / хотын
  add('д');                // өгөх орших: ажилд
  add('т');                //             ажилт (сургуульд/сургуульт)
  add(n + 'д');            // эгшгээр төгссөн: ээжинд биш ээжид ч болно
  add(g + 'Yг');           // заах:       ажлыг
  add(g + 'VVс');          // гарах:      ажлаас
  add(g + 'VVр');          // үйлдэх:     ажлаар
  add('T');                // хамтрах:    ажилтай
  add(g + 'VV');           // хамаатуулах: ажлаа / гэрээ
  add('дVV');              // өгөх+хам:   ажилдаа
  add('тVV');              //             ажилтаа
  add(g + 'VVсVV');        // гарах+хам:  ажлаасаа
  add(g + 'VVрVV');        // үйлдэх+хам: ажлаараа

  // Олон тоо + гол ялгалууд (гээгдсэн үндэстэй нь хамт)
  const pluralBases = [];
  for (const st of stems) {
    pluralBases.push(st + fill((h === 'а' || h === 'о') ? 'ууд' : 'үүд', h));
  }
  if (vEnd) pluralBases.push(word + fill((h === 'а' || h === 'о') ? 'нууд' : 'нүүд', h));
  for (const p of pluralBases) {
    forms.add(p);
    const ph = harmony(p);
    forms.add(p + fill('Yн', ph));
    forms.add(p + fill('т', ph));
    forms.add(p + fill('VVс', ph));
    forms.add(p + fill('T', ph));
    forms.add(p + fill('VV', ph));
  }

  // Чиглэл
  forms.add(word + ' руу');
  forms.add(word + ' рүү');
  return forms;
}

// ═══════════════════════════════════════════════════════════════
// ҮЙЛ ҮГИЙН ХУВИЛАЛ
// ═══════════════════════════════════════════════════════════════
function verbForms(stem) {
  const h = harmony(stem);
  const vEnd = endsWithVowel(stem);
  const forms = new Set();
  const add = tpl => forms.add(stem + fill(tpl, h));

  // Үйлт нэр (-х): яв→явах, ир→ирэх, уу→уух
  const inf = vEnd ? stem + 'х' : stem + fill('Vх', h);
  forms.add(inf);
  forms.add(inf + fill('Vд', harmony(inf)));    // явахад
  forms.add(inf + 'гүй');                        // явахгүй
  forms.add(inf + fill('VVр', harmony(inf)));    // явахаар
  forms.add(inf + 'ыг');
  forms.add(inf + 'ийг');

  add('нV');              // явна / ирнэ
  add('сVн');             // явсан / ирсэн
  add('сVнгүй');          // явсангүй
  add('лVV');             // явлаа / ирлээ
  add('жээ'); add('чээ'); // явжээ
  add('ж');  add('ч');    // явж / гарч
  // Эгшгээр төгссөн үндэст эгшгээр эхэлсэн залгаварт г-холбогч:
  // хий+гээд, уу+гаарай (үгүйсгэлгүй "хийээд" гэж хэн ч бичдэггүй ч
  // хоёуланг нь үүсгэх нь танигчид аюулгүй)
  if (vEnd) {
    forms.add(stem + 'г' + fill('VVд', h));      // хийгээд
    forms.add(stem + 'г' + fill('VVрVй', h));    // хийгээрэй
    forms.add(stem + 'г' + fill('VVсVй', h).replace('сй','с'));
  }
  add('VVд');             // яваад / ирээд
  add('дVг');             // явдаг
  add('дVггүй');          // явдаггүй
  add('мVVр');            // явмаар
  add('мVVргүй');         // явмааргүй
  add('вVл');             // явбал (х→вал бичлэг олон янз — танигчид OK)
  add('вVVс');            // яваас (ховор, гэхдээ хор хөнөөлгүй)
  add('VVрVй');           // яваарай / ирээрэй
  add('чих');             // явчих
  add('чихсVн');          // явчихсан
  add('чихлVV');          // явчихлаа
  add('чихVVд');          // явчихаад
  add('чихнV');           // явчихна / төлчихнө (ирээдүй, амлалт)
  add('чиж');             // явчиж / хэтэрчиж — ярианы товчилсон хэлбэр
  //   ("хэтэрчихэж"-ийг чатад ингэж бичдэг: keterchij г.м)
  add('чихVж');           // явчихаж / хэтэрчихэж (бүтэн хэлбэр нь)
  // Үгүйсгэсэн өнгөрсөн: яваагүй / төлөөгүй; эгшгээр төгссөн бол
  // г-холбогчтой (хийГЭЭгүй)
  if (vEnd) {
    forms.add(stem + 'г' + fill('VVгүй', h));
  } else {
    add('VVгүй');
  }
  add('цгVV');            // явцгаа (олон хүнд хандсан)
  // Хүсэлт: явъя / иръе / оръё — ъ/ь ялгааг хоёуланг нь үүсгэнэ
  const vol = { 'а': ['ъя'], 'э': ['ье'], 'о': ['ъё'], 'ө': ['ье'] }[h];
  for (const v of vol) forms.add(stem + v);
  add('я'); add('е');

  return forms;
}

// ═══════════════════════════════════════════════════════════════
// ТЭМДЭГ НЭРИЙН ХУВИЛАЛ (цөөн)
// ═══════════════════════════════════════════════════════════════
function adjForms(word) {
  const h = harmony(word);
  const forms = new Set([word]);
  forms.add(word + fill((h === 'а' || h === 'о') ? 'хан' : 'хэн', h));
  forms.add(word + fill('VVр', h));
  return forms;
}

function semiForms(word) {
  const h = harmony(word);
  const vEnd = endsWithVowel(word);
  const g = vEnd ? 'г' : '';
  const forms = new Set([word]);
  const add = tpl => forms.add(word + fill(tpl, h));
  add(g + 'Yн'); add('д'); add(g + 'VVс'); add('T');
  return forms;
}

// ═══════════════════════════════════════════════════════════════
// ЛАТИН ГАЛИГ — хэлбэр бүрд 1-2 түгээмэл бичлэг
// ═══════════════════════════════════════════════════════════════
// Монголчууд латинаар хоёр янз бичдэг:
//   Хувилбар 1 (залуусын түгээмэл): ө→u, ү→u, х→h, ц→ts, й→i
//   Хувилбар 2 (албаны/ISO-дөхсөн):  ө→o, ү→u, х→kh, ц→c
const LAT1 = {
  'а':'a','б':'b','в':'v','г':'g','д':'d','е':'ye','ё':'yo','ж':'j','з':'z',
  'и':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','ө':'u','п':'p',
  'р':'r','с':'s','т':'t','у':'u','ү':'u','ф':'f','х':'h','ц':'ts','ч':'ch',
  'ш':'sh','щ':'sh','ъ':'','ы':'ii','ь':'i','э':'e','ю':'yu','я':'ya',' ':' '
};
const LAT2 = { ...LAT1, 'ө':'o', 'х':'kh', 'ц':'c', 'е':'e', 'й':'y', 'ы':'y' };

function toLatin(word, map) {
  let out = '';
  for (const ch of word.toLowerCase()) out += (map[ch] !== undefined ? map[ch] : ch);
  return out;
}

// ═══════════════════════════════════════════════════════════════
// УГСРАЛТ
// ═══════════════════════════════════════════════════════════════
console.log('🏗️ Лексикон угсарч байна...');
console.log(`   Үндэс: ${nouns.size} нэр, ${verbs.size} үйл, ` +
            `${adjectives.size} тэмдэг, ${fixed.size} тогтмол, ${semiInflect.size} хагас`);

// cyr: хэлбэр → үндэс (stemming/засварт хэрэгтэй)
const cyr = {};
function put(form, root) {
  const f = form.trim();
  if (f.length < 2) return;
  if (cyr[f] === undefined) cyr[f] = root;
}

for (const w of nouns) for (const f of nounForms(w)) put(f, w);
for (const v of verbs) for (const f of verbForms(v)) put(f, v);
for (const a of adjectives) for (const f of adjForms(a)) put(f, a);
for (const s of semiInflect) for (const f of semiForms(s)) put(f, s);
for (const x of fixed) put(x, x);
// Сэтгэл хөдлөлийн хэллэгүүд мөн танигдах ёстой
for (const tag of Object.keys(emotionTags)) {
  for (const w of emotionTags[tag]) put(w, w);
}
// Slang-ийн ЗӨВ талууд мөн санд байх ёстой
for (const v of Object.values(slangMap)) if (v) put(v, v);

// Латин индекс: латин бичлэг → кирилл хэлбэр
const lat = {};
let latCount = 0;
for (const form of Object.keys(cyr)) {
  const l1 = toLatin(form, LAT1);
  const l2 = toLatin(form, LAT2);
  if (l1 && lat[l1] === undefined) { lat[l1] = form; latCount++; }
  if (l2 !== l1 && lat[l2] === undefined) { lat[l2] = form; latCount++; }
}

const out = {
  version: 1,
  builtAt: new Date().toISOString(),
  counts: {
    roots: nouns.size + verbs.size + adjectives.size + fixed.size + semiInflect.size,
    cyrillic: Object.keys(cyr).length,
    latin: latCount,
    total: Object.keys(cyr).length + latCount
  },
  cyr,
  lat,
  emotionTags,
  slangMap
};

// ═══════════════════════════════════════════════════════════════
// ГАРАЛТ — ҮГИЙН САН БҮХЭЛДЭЭ УНШИГДАХУЙЦ JS КОД БАЙНА
// ═══════════════════════════════════════════════════════════════
// words/ дотор үсэг бүрээр нь салгасан JS файлууд гарна. Мөр бүрт
// НЭГ үг, "хэлбэр": "үндэс" форматтай — нээгээд нүдээр харж,
// тоолж, хайж болно. lexicon.js яг эндээс л ачаалдаг тул энэ бол
// ботын ажилладаг ЖИНХЭНЭ үгийн сан (хийсвэр биш).
const wordsDir = path.join(__dirname, 'words');
fs.rmSync(wordsDir, { recursive: true, force: true });
fs.mkdirSync(wordsDir, { recursive: true });

const collator = new Intl.Collator('mn');

function writeWordModule(file, title, obj) {
  const keys = Object.keys(obj).sort(collator.compare);
  const lines = keys.map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(obj[k])},`);
  const body =
    '// ═══════════════════════════════════════════════════════════\n' +
    `// ${title} — ${keys.length.toLocaleString()} үг\n` +
    '// Формат: "хэлбэр": "үндэс үг"\n' +
    '// ⚠️ build.js автоматаар үүсгэсэн. Шинэ үг нэмэхдээ roots/*.js-д\n' +
    '//    нэмээд: node knowledge/lexicon/build.js\n' +
    '// ═══════════════════════════════════════════════════════════\n' +
    'module.exports = {\n' + lines.join('\n') + '\n};\n';
  fs.writeFileSync(path.join(wordsDir, file), body);
  return keys.length;
}

// Кирилл үгс — эхний үсгээр нь бүлэглэнэ (хүн уншихад дөхөм)
const cyrGroups = {};
for (const form of Object.keys(cyr)) {
  const ch = form[0].toLowerCase();
  const key = /[а-яөүё]/.test(ch) ? ch : 'busad';
  (cyrGroups[key] = cyrGroups[key] || {})[form] = cyr[form];
}
// Латин бичлэгүүд (латин → кирилл хөрвүүлэг)
const latGroups = {};
for (const form of Object.keys(lat)) {
  const ch = form[0].toLowerCase();
  const key = /[a-z]/.test(ch) ? ch : 'busad';
  (latGroups[key] = latGroups[key] || {})[form] = lat[form];
}

const moduleFiles = [];
for (const letter of Object.keys(cyrGroups).sort(collator.compare)) {
  const fname = `kirill-${letter}.js`;
  writeWordModule(fname, `КИРИЛЛ ҮГИЙН САН: "${letter.toUpperCase()}" үсэг`, cyrGroups[letter]);
  moduleFiles.push(fname);
}

// ── МОНГОЛ ЦАГААН ТОЛГОЙН 35 ҮСЭГ БҮРЭН ─────────────────────────
// й, ы, ь, ъ, щ үсгээр монгол үг ЭХЭЛДЭГГҮЙ (цагаан толгойн дүрэм)
// тул эхний үсгийн ангилалд файл үүсдэггүй байв. Үсэг бүр өөрийн
// файлтай байх ёстой: эдгээр үсгийн файлд тухайн үсгийг АГУУЛСАН
// бүх үгийг оруулж, үсгийн дүрмийг нь толгойд нь бичнэ.
const alphabet = require('../alphabet');
for (const letter of [...alphabet.NEVER_INITIAL].sort(collator.compare)) {
  if (cyrGroups[letter]) continue;   // (жишээ нь "р" — гадаад үг эхэлдэг тул файл нь бий)
  const contains = {};
  for (const form of Object.keys(cyr)) {
    if (form.includes(letter)) contains[form] = cyr[form];
  }
  const rule = (alphabet.info(letter) || {}).тайлбар || '';
  const fname = `kirill-${letter}.js`;
  writeWordModule(fname,
    `КИРИЛЛ ҮГИЙН САН: "${letter.toUpperCase()}" үсэг — үг ЭХЭЛДЭГГҮЙ, доорх үгсэд ДОТРОО ордог\n// Дүрэм: ${rule}`,
    contains);
  moduleFiles.push(fname);
}
for (const letter of Object.keys(latGroups).sort()) {
  const fname = `latin-${letter}.js`;
  writeWordModule(fname, `ЛАТИН БИЧЛЭГ: "${letter}" (латин → кирилл)`, latGroups[letter]);
  moduleFiles.push(fname);
}

// Сэтгэл хөдлөлийн үгс, слэнг мөн уншигдахуйц JS-ээр
fs.writeFileSync(path.join(wordsDir, 'emotion-tags.js'),
  '// Сэтгэл хөдлөлийн үгсийн сан (build.js үүсгэсэн)\n' +
  'module.exports = ' + JSON.stringify(emotionTags, null, 2) + ';\n');
fs.writeFileSync(path.join(wordsDir, 'slang.js'),
  '// Слэнг → зөв бичлэгийн хөрвүүлэг (build.js үүсгэсэн)\n' +
  'module.exports = ' + JSON.stringify(slangMap, null, 2) + ';\n');

// index.js — бүх файлыг нэгтгэж lexicon.js-д өгнө
const indexBody =
  '// ═══════════════════════════════════════════════════════════\n' +
  '// ҮГИЙН САНГИЙН НЭГТГЭЛ (build.js үүсгэсэн)\n' +
  `// Угсарсан: ${out.builtAt}\n` +
  `// Үндэс: ${out.counts.roots.toLocaleString()} | Кирилл: ${out.counts.cyrillic.toLocaleString()} | ` +
  `Латин: ${out.counts.latin.toLocaleString()} | НИЙТ: ${out.counts.total.toLocaleString()}\n` +
  '// ═══════════════════════════════════════════════════════════\n' +
  'const cyr = Object.assign({},\n' +
  moduleFiles.filter(f => f.startsWith('kirill-')).map(f => `  require('./${f}')`).join(',\n') + '\n);\n' +
  'const lat = Object.assign({},\n' +
  moduleFiles.filter(f => f.startsWith('latin-')).map(f => `  require('./${f}')`).join(',\n') + '\n);\n' +
  'module.exports = {\n' +
  `  version: ${out.version},\n` +
  `  builtAt: ${JSON.stringify(out.builtAt)},\n` +
  `  counts: ${JSON.stringify(out.counts)},\n` +
  '  cyr,\n  lat,\n' +
  "  emotionTags: require('./emotion-tags.js'),\n" +
  "  slangMap: require('./slang.js')\n" +
  '};\n';
fs.writeFileSync(path.join(wordsDir, 'index.js'), indexBody);

// Хуучин нууцлаг JSON-г устгана — үгийн сан одоо ЗӨВХӨН JS кодоор амьдарна
fs.rmSync(path.join(__dirname, 'lexicon.json'), { force: true });

let totalBytes = 0;
for (const f of fs.readdirSync(wordsDir)) totalBytes += fs.statSync(path.join(wordsDir, f)).size;
const sizeMb = (totalBytes / 1024 / 1024).toFixed(1);

console.log('✅ Бэлэн боллоо:');
console.log(`   Кирилл хэлбэр:  ${out.counts.cyrillic.toLocaleString()}`);
console.log(`   Латин бичлэг:   ${out.counts.latin.toLocaleString()}`);
console.log(`   НИЙТ ҮГИЙН САН: ${out.counts.total.toLocaleString()}`);
console.log(`   Гаралт: knowledge/lexicon/words/ — ${moduleFiles.length + 3} JS файл (${sizeMb}МБ)`);

if (out.counts.total < 20000) {
  console.error('⚠️ 20,000 үгийн зорилтод хүрсэнгүй — үндэс нэмэх хэрэгтэй!');
  process.exitCode = 1;
}
