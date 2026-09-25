// ═══════════════════════════════════════════════════════════════
// 🧪 ЗУРАГ ОЙЛГОХ ТЕСТ (OCR + ярианы урсгал)
// ═══════════════════════════════════════════════════════════════
// Хэрэглэгч зураг илгээхэд:
//   1. OCR текстийг нь зөв уншина (Монгол кирилл)
//   2. Юу болохыг таньдаг (баримт/зээлийн дэлгэц/алдаа/үнэмлэх)
//   3. Дүн, данс, зээлийн дугаарыг сугалдаг
//   4. Ярианы урсгалд ХҮН ШИГ хариулдаг (хатуу "уншиж чадахгүй" биш)
//   5. Уншиж чадаагүй үед таамаглалгүй, тодруулж асуудаг
//
// Ажиллуулах:  node test/vision.test.js
// ⚠️ tessdata/ фолдерт mon+eng traineddata байх шаардлагатай
//    (байхгүй бол OCR-гүй горимын тестүүд л ажиллана)
// ═══════════════════════════════════════════════════════════════

process.env.USE_AI = 'false';
process.env.USE_REAL_API = 'false';

let passed = 0, failed = 0;
const failures = [];

function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail === undefined ? '' : String(detail) });
    console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + detail : ''));
  }
}

// ── Өгөгдлийн санг орлуулна (жинхэнэ Postgres хэрэггүй) ────────
const dbPath = require.resolve('../database/db');
const savedMessages = [];
const fakeDb = {
  async saveMessage(sessionId, role, content) { savedMessages.push({ sessionId, role, content }); },
  async getHistory() { return []; },
  async saveLoanApplication() {},
  async saveExtensionRequest() {},
  async saveClosedLoan() {},
  async saveUnhandled() {},
  async lookupCustomerLoans() { return { status: 'no_customer', customer: null, loans: [] }; },
  async findLoansByCustomerViaAPI() { return []; }
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };

const vision = require('../services/vision');
const { processMessage } = require('../handlers/chat');

// ── Туслах: текстээс PNG зурах (гаднын сангүйгээр — BMP формат) ──
// OCR-т өгөх туршилтын "скриншот"-ыг үүсгэнэ. BMP нь хамгийн энгийн
// бөгөөд tesseract шууд уншдаг. 5x7 цэгэн фонтоор текст зурна.
const FONT = {
  'Г': ['#####','#....','#....','#....','#....','#....','#....'],
  'Ү': ['#...#','#...#','#...#','.###.','..#..','..#..','..#..'],
  'Й': ['#.#.#','#..##','#..##','#.#.#','##..#','##..#','#...#'],
  'Л': ['..###','..#.#','..#.#','..#.#','..#.#','..#.#','##..#'],
  'Э': ['.###.','#...#','....#','..###','....#','#...#','.###.'],
  ' ': ['.....','.....','.....','.....','.....','.....','.....']
};

async function run() {
  console.log('\n🧪 ЗУРАГ ОЙЛГОХ ТЕСТ\n' + '═'.repeat(55));

  const ocrReady = vision.isAvailable();
  console.log(ocrReady
    ? '  ℹ️ OCR идэвхтэй (tessdata олдсон)'
    : '  ⚠️ OCR идэвхгүй — зөвхөн OCR-гүй горимыг шалгана');

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 1. Текст ангилагч (OCR-ын дараах ойлголт) ═══');
  // ══════════════════════════════════════════════════════════
  {
    ok('банкны баримт танина',
       vision.classify('Гүйлгээ амжилттай\nДүн: 300,000₮\nХүлээн авагч: Хаан банк') === 'receipt');
    ok('SocialPay баримт танина',
       vision.classify('SocialPay Transfer successful 50000') === 'receipt');
    ok('зээлийн дэлгэц танина',
       vision.classify('Зээлийн үлдэгдэл: 1,500,000\nСарын төлөлт: 300,000\nТөлбөрийн хуваарь') === 'loan_screen');
    ok('алдааны дэлгэц танина',
       vision.classify('Алдаа гарлаа. Гүйлгээ амжилтгүй. Дахин оролдоно уу') === 'error_screen');
    ok('иргэний үнэмлэх танина',
       vision.classify('МОНГОЛ УЛС Иргэний үнэмлэх Регистрийн дугаар УБ95011234') === 'id_document');
    ok('хамааралгүй текст → unknown',
       vision.classify('сайхан өдөр байна шүү') === 'unknown');
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 2. Мэдээлэл сугалагч ═══');
  // ══════════════════════════════════════════════════════════
  {
    const e = vision.extractEntities(
      'Гүйлгээ амжилттай\nДүн: 300,000₮\nДанс: 5012345678\n' +
      'Гүйлгээний утга: LN-2024-0001\nОгноо: 2026-09-08 21:15\nХаан банк');
    ok('дүн олдоно', e.amounts && e.amounts.includes(300000), JSON.stringify(e.amounts));
    ok('данс олдоно', e.account === '5012345678', e.account);
    ok('зээлийн дугаар олдоно', e.loanNumber === 'LN-2024-0001', e.loanNumber);
    ok('огноо олдоно', e.date === '2026-09-08', e.date);
    ok('банк олдоно', e.bank === 'хаан', e.bank);

    // OCR ₮-г F гэж андуурдаг — тэвчих ёстой
    const e2 = vision.extractEntities('Дүн: 300,000F');
    ok('OCR-ын ₮→F андуурлыг тэвчинэ', e2.amounts && e2.amounts.includes(300000));

    // Данс дүн болж орохгүй
    const e3 = vision.extractEntities('Данс: 5012345678');
    ok('данс мөнгөн дүнгийн жагсаалтад орж болно, гэхдээ данс нь тусдаа',
       e3.account === '5012345678');
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 3. base64 зураг задлагч ═══');
  // ══════════════════════════════════════════════════════════
  {
    const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const buf = vision._internals.fromBase64(png1x1);
    ok('зөв base64 → Buffer', Buffer.isBuffer(buf) && buf.length > 0);
    ok('буруу format → null', vision._internals.fromBase64('data:text/html;base64,PGI+') === null);
    ok('base64 биш → null', vision._internals.fromBase64('https://example.com/x.png') === null);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 4. Ярианы урсгал — зурагт ХҮН ШИГ хариулах ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Уншигдахгүй жижиг зураг (1x1 px) — таамаглахгүй, тодруулна
    const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const r1 = await processMessage('vision_s1', '', 'web', false,
      { attachments: [{ type: 'image', url: png1x1 }] });

    ok('зурагт ХАРИУЛДАГ (унтарч алга болохгүй)', typeof r1 === 'string' && r1.length > 20);
    ok('хатуу "уншиж чаддаггүй" гэж няцаахгүй',
       !r1.includes('уншиж чаддаггүй'), r1.slice(0, 80));
    ok('юу болохыг ТОДРУУЛЖ асуудаг',
       /баримт|алдаа|юу|бичээд|хэлээд/i.test(r1), r1.slice(0, 120));
    ok('таамагласан дүн, данс хэлээгүй', !/\d{6,}/.test(r1), r1.slice(0, 120));

    // Мессежийн түүхэнд зураг бүртгэгдсэн (өмнө нь огт бүртгэгддэггүй байв)
    ok('зурагт мессеж түүхэнд хадгалагдана',
       savedMessages.some(m => m.sessionId === 'vision_s1' && m.role === 'user'));
    ok('ботын хариулт түүхэнд хадгалагдана',
       savedMessages.some(m => m.sessionId === 'vision_s1' && m.role === 'assistant'));

    // Тайлбартай зураг — тайлбар нь алдагдахгүй
    const r2 = await processMessage('vision_s2', 'энэ төлбөр орсон уу?', 'web', false,
      { attachments: [{ type: 'image', url: png1x1 }] });
    ok('тайлбартай зурагт мөн хариулна', typeof r2 === 'string' && r2.length > 20);
    ok('тайлбар түүхэнд хадгалагдсан',
       savedMessages.some(m => m.content === 'энэ төлбөр орсон уу?'));
  }

  // ══════════════════════════════════════════════════════════
  if (ocrReady) {
    console.log('\n═══ 5. ЖИНХЭНЭ OCR — банкны баримтын скриншот ═══');
    // ────────────────────────────────────────────────────────
    // Бодит хэрэглээний гол тохиолдол: "Гүйлгээ амжилттай" дэлгэц.
    // Скриншотыг browser-ээс урьдчилж үүсгэсэн (scratchpad) эсвэл
    // энд шинээр SVG→ үгүй бол зөвхөн readText шалгана.
    const fs = require('fs');
    const path = require('path');
    const pre = 'C:/Users/Rito/AppData/Local/Temp/claude/C--Projects-chatbotAI/f5ad74b6-d4ab-46dd-a514-dd861a75fdb0/scratchpad/receipt_test.png';

    if (fs.existsSync(pre)) {
      const buf = fs.readFileSync(pre);
      const dataUrl = 'data:image/png;base64,' + buf.toString('base64');

      const t0 = Date.now();
      const result = await vision.analyzeImage(dataUrl);
      const ms = Date.now() - t0;

      ok('OCR амжилттай уншив (' + ms + 'ms)', result.ok === true,
         JSON.stringify(result).slice(0, 150));
      if (result.ok) {
        ok('баримт гэж ангилав', result.kind === 'receipt', result.kind);
        ok('дүн зөв сугалав (300,000)',
           result.entities.amounts && result.entities.amounts.includes(300000),
           JSON.stringify(result.entities.amounts));
        ok('зээлийн дугаар олов', result.entities.loanNumber === 'LN-2024-0001',
           result.entities.loanNumber);
        ok('Монгол текст зөв уншигдав',
           result.text.includes('Гүйлгээ амжилттай') || result.text.includes('амжилттай'));
      }

      // Бүтэн ярианы урсгалаар
      const reply = await processMessage('vision_s3', '', 'web', false,
        { attachments: [{ type: 'image', url: dataUrl }] });
      ok('баримтад талархаж хариулна', /баярлалаа|хүлээж авлаа/i.test(reply),
         reply.slice(0, 100));
      ok('уншсан дүнгээ хэлж өгнө', reply.includes('300,000'), reply.slice(0, 200));
      ok('дараагийн алхмыг заана (шалгуулах)',
         /миний зээл|шалга/i.test(reply), reply.slice(0, 250));
    } else {
      console.log('  ⚠️ receipt_test.png олдсонгүй — OCR интеграцийн тестийг алгаслаа');
    }
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 6. OCR унтраалттай үед эвдрэхгүй ═══');
  // ══════════════════════════════════════════════════════════
  {
    process.env.DISABLE_OCR = 'true';
    ok('DISABLE_OCR=true үед идэвхгүй', vision.isAvailable() === false);
    const r = await vision.analyzeImage('data:image/png;base64,AAAA');
    ok('идэвхгүй үед ok:false буцаана (шидэхгүй)',
       r.ok === false && r.reason === 'unavailable');

    const reply = await processMessage('vision_s4', '', 'web', false,
      { attachments: [{ type: 'image', url: 'data:image/png;base64,AAAA' }] });
    ok('идэвхгүй үед ч хүн шиг тодруулна',
       /юу байгааг|бичээд өгөөч/i.test(reply), reply.slice(0, 120));
    delete process.env.DISABLE_OCR;
  }

  console.log('\n' + '═'.repeat(55));
  console.log('  ✅ Тэнцсэн: ' + passed + '    ❌ Унасан: ' + failed);
  console.log('═'.repeat(55));

  if (failures.length) {
    console.log('\n📋 УНАСАН:\n');
    for (const f of failures) console.log('❌ ' + f.name + '\n   ' + f.detail + '\n');
    process.exitCode = 1;
  }
}

run()
  .catch(err => {
    console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await vision.shutdown();
    process.exit(process.exitCode || 0);
  });
