// ═══════════════════════════════════════════════════════════════
// 🧪 LOANCORP ХОЛБОЛТЫН ТЕСТ (chatbotAI ⇄ loanCorpAPI)
// ═══════════════════════════════════════════════════════════════
// Жинхэнэ HTTP сервер асааж, дараах зан үйлийг шалгана:
//   • Түр зуурын алдаанд дахин оролдох (retry)
//   • Дахин оролдоход ИЖИЛ Idempotency-Key ашиглах (давхардлаас хамгаалах)
//   • Унтарсан үед circuit breaker хаагдаж хурдан хариулах
//   • Алдааг төрлөөр нь ялгах (not_found ≠ unavailable)
//
// Ажиллуулах:  node test/loancorp.test.js
// ═══════════════════════════════════════════════════════════════

const http = require('http');

let passed = 0, failed = 0;
const failures = [];

function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail || '' });
    console.log('  ❌ ' + name + (detail ? '  → ' + detail : ''));
  }
}

// ── Хуурамч LoanCorp сервер ────────────────────────────────────
const state = {
  requests: [],          // бүх ирсэн хүсэлт
  failTimes: 0,          // хэдэн удаа 503 буцаах вэ
  idempotencyStore: new Map()
};

function makeServer() {
  return http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      state.requests.push({
        method: req.method,
        url: req.url,
        idempotencyKey: req.headers['idempotency-key'] || null,
        body: body ? JSON.parse(body) : null
      });

      const send = (code, obj) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };

      // Заасан тооны удаа зориуд унана (retry шалгах)
      if (state.failTimes > 0) {
        state.failTimes--;
        return send(503, { error: 'Түр завгүй' });
      }

      if (req.url.startsWith('/health')) {
        return send(200, { status: 'ok', database: 'connected' });
      }
      if (req.url.startsWith('/api/organization')) {
        return send(200, {
          success: true,
          organization: { name: 'Тест Зээл ХХК', phone: '9999-0000',
                          address: 'Тест хаяг', workingHours: '09:00-18:00' },
          products: [
            { name: 'Түргэн зээл', contracts: 40, confidence: 'high',
              amount: { min: 200000, max: 8000000 },
              duration: { min: 3, max: 18 }, monthlyRate: 0.031 },
            // ⚠️ Итгэл багатай + утгагүй хүү — хэрэглэгдэх ЁСГҮЙ
            { name: 'Ховор зээл', contracts: 2, confidence: 'low',
              amount: { min: 100, max: 999 },
              duration: { min: 1, max: 1 }, monthlyRate: 0.45 }
          ],
          banks: [{ bank: 'Тест банк', loans: 40 }],
          stats: { customers: 100, activeLoans: 40, overdueRate: 0.1 },
          capabilities: { documents: true, extensions: true }
        });
      }
      if (req.url.startsWith('/api/customers/search')) {
        if (req.url.includes('q=99112233')) {
          return send(200, { success: true, customer: {
            customer_id: 'C001', name: 'Тест Болд',
            register_number: 'УБ95011234', phone: '99112233', classification: 'B'
          } });
        }
        return send(404, { error: 'Хэрэглэгч олдсонгүй' });
      }
      if (req.url.startsWith('/api/loans/customer/')) {
        return send(200, { success: true, loans: [{
          loan_number: 'LN-1', amount: 1000000, remaining_balance: 500000,
          monthly_payment: 100000, monthly_rate: 0.025, total_months: 10,
          paid_months: 5, overdue_days: 0, status: 'active'
        }] });
      }
      if (req.method === 'POST' && req.url.startsWith('/api/transactions/')) {
        // LoanCorp талын idempotency зан үйлийг дуурайна
        const key = req.headers['idempotency-key'];
        if (key && state.idempotencyStore.has(key)) {
          res.setHeader('Idempotent-Replay', 'true');
          return send(200, state.idempotencyStore.get(key));
        }
        const result = { success: true, transaction_id: state.idempotencyStore.size + 1, status: 'pending' };
        if (key) state.idempotencyStore.set(key, result);
        return send(200, result);
      }
      send(404, { error: 'Route олдсонгүй' });
    });
  });
}

async function run() {
  const server = makeServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  process.env.LOANCORP_API_URL = 'http://127.0.0.1:' + port;
  process.env.LOANCORP_API_TOKEN = 'test-token';
  process.env.LOANCORP_TIMEOUT_MS = '2000';
  process.env.LOANCORP_BREAKER_THRESHOLD = '3';
  process.env.LOANCORP_BREAKER_COOLDOWN_MS = '1500';

  const client = require('../services/loancorpClient');

  // Хоёр дахь сервер — байгууллагын тохиргооны тестэд.
  // (Эхний сервер нь circuit breaker шалгахын тулд унтардаг)
  const server2 = makeServer();
  const port2 = port + 1;

  console.log('\n═══ 1. Хэвийн үед ажиллах ═══');
  {
    state.requests.length = 0;
    const c = await client.searchCustomer('99112233');
    ok('Харилцагч олдлоо', c && c.customer_id === 'C001', JSON.stringify(c));

    const loans = await client.getCustomerLoans('C001');
    ok('Зээлийн жагсаалт ирлээ', loans.length === 1);

    const health = await client.healthCheck();
    ok('/health ажиллаж байна', health.ok === true, JSON.stringify(health));
  }

  console.log('\n═══ 2. Байхгүй харилцагч ≠ систем унасан ═══');
  {
    const c = await client.searchCustomer('77777777');
    ok('404 → null буцаана (алдаа шидэхгүй)', c === null);
    ok('Circuit breaker 404-д хаагдахгүй',
       client.connectionState().consecutiveFailures === 0,
       JSON.stringify(client.connectionState()));
  }

  console.log('\n═══ 3. Түр зуурын алдаанд дахин оролдох ═══');
  {
    state.requests.length = 0;
    state.failTimes = 2;              // эхний 2 хүсэлт унана
    const c = await client.searchCustomer('99112233');
    ok('2 удаа унасны дараа амжилттай', c && c.customer_id === 'C001');
    ok('Нийт 3 хүсэлт илгээсэн (1 + 2 retry)',
       state.requests.length === 3, 'илгээсэн: ' + state.requests.length);
    ok('Амжилтын дараа breaker цэвэрлэгдсэн',
       client.connectionState().consecutiveFailures === 0);
  }

  console.log('\n═══ 4. 🔁 Idempotency — давхар бүртгэлээс хамгаалах ═══');
  {
    state.requests.length = 0;
    state.idempotencyStore.clear();
    state.failTimes = 1;              // эхний оролдлого унана → retry

    const result = await client.submitExtension({
      loan_number: 'LN-1', extension_months: 3, fee: 65000
    });
    ok('Сунгалт амжилттай бүртгэгдлээ', result && result.success === true);

    const posts = state.requests.filter(r => r.method === 'POST');
    ok('Дахин оролдсон (2 POST)', posts.length === 2, 'POST тоо: ' + posts.length);
    ok('Хоёулаа Idempotency-Key-тэй',
       posts.every(p => !!p.idempotencyKey));
    ok('🔑 ИЖИЛ түлхүүр ашигласан — давхардахгүй',
       posts[0].idempotencyKey === posts[1].idempotencyKey,
       posts.map(p => p.idempotencyKey).join(' vs '));
    ok('Сервер талд НЭГ л бүртгэл үүссэн',
       state.idempotencyStore.size === 1, 'бүртгэл: ' + state.idempotencyStore.size);
  }

  console.log('\n═══ 5. Тусдаа хүсэлт → ӨӨР түлхүүр ═══');
  {
    state.requests.length = 0;
    await client.submitApplication({ name: 'Дорж', phone: '99001122', amount: 500000 });
    await client.submitApplication({ name: 'Дорж', phone: '99001122', amount: 500000 });
    const posts = state.requests.filter(r => r.method === 'POST');
    ok('Хоёр тусдаа хүсэлт → өөр түлхүүр',
       posts.length === 2 && posts[0].idempotencyKey !== posts[1].idempotencyKey);
  }

  console.log('\n═══ 6. 🔌 Circuit breaker — унтарсан үед хурдан хариулах ═══');
  {
    // Серверийг унтраана
    await new Promise(r => server.close(r));

    const t0 = Date.now();
    let firstErr = null;
    try { await client.searchCustomer('99112233'); } catch (e) { firstErr = e; }
    const firstMs = Date.now() - t0;

    ok('Холболтгүй үед алдаа шидлээ', firstErr !== null);
    ok('Алдааны төрөл нь unavailable',
       firstErr && firstErr.code === 'unavailable', firstErr && firstErr.code);

    // Breaker хаагдтал дахин оролдоно
    for (let i = 0; i < 3; i++) {
      try { await client.searchCustomer('99112233'); } catch (e) {}
    }
    ok('Breaker хаагдсан', client.connectionState().open === true,
       JSON.stringify(client.connectionState()));

    // Хаагдсан үед ШУУД хариулах ёстой (сүлжээ хүлээхгүй)
    const t1 = Date.now();
    try { await client.searchCustomer('99112233'); } catch (e) {}
    const fastMs = Date.now() - t1;
    ok('Хаагдсан үед шууд хариулна (<50ms)', fastMs < 50, fastMs + 'ms');
    ok('Анхны оролдлогоос хамаагүй хурдан', fastMs < firstMs + 1);
  }

  console.log('\n═══ 6.5 🏛️ Байгууллагын өгөгдлөөр өөрийгөө тохируулах ═══');
  {
    await new Promise(r => server2.listen(port2, '127.0.0.1', r));
    client.setBaseUrl('http://127.0.0.1:' + port2);   // хаягийг шууд солино
    process.env.USE_REAL_API = 'true';

    const { LOAN_KNOWLEDGE } = require('../knowledge/loan_info');
    const orgProfile = require('../services/orgProfile');
    const calc = require('../knowledge/calculator');

    orgProfile.resetToDefaults();
    const beforeRate = calc.calculate(1000000, 12).monthlyRate;

    const result = await orgProfile.sync();
    ok('Байгууллагын мэдээлэл татагдлаа', result.ok === true, JSON.stringify(result));
    ok('Нэр шинэчлэгдсэн', LOAN_KNOWLEDGE.orgName === 'Тест Зээл ХХК', LOAN_KNOWLEDGE.orgName);
    ok('Утас шинэчлэгдсэн', LOAN_KNOWLEDGE.phone === '9999-0000', LOAN_KNOWLEDGE.phone);
    ok('Бүтээгдэхүүн бодит өгөгдлөөр солигдсон',
       LOAN_KNOWLEDGE.loanTypes.length === 1 &&
       LOAN_KNOWLEDGE.loanTypes[0].name === 'Түргэн зээл',
       JSON.stringify(LOAN_KNOWLEDGE.loanTypes.map(l => l.name)));
    ok('⚠️ Итгэл багатай/утгагүй бүтээгдэхүүн ОРООГҮЙ',
       !LOAN_KNOWLEDGE.loanTypes.some(l => l.name === 'Ховор зээл'));

    const afterRate = calc.calculate(1000000, 12).monthlyRate;
    ok('Тооцоолуур ШИНЭ хүүгээр бодож байна',
       Math.abs(afterRate - 0.031) < 0.0001 && afterRate !== beforeRate,
       'өмнө ' + beforeRate + ' → одоо ' + afterRate);

    ok('Банкны НЭР авсан (дансны дугаар БИШ)',
       Array.isArray(LOAN_KNOWLEDGE.paymentBanks) &&
       LOAN_KNOWLEDGE.paymentBanks[0] === 'Тест банк');

    const st = orgProfile.status();
    ok('Админд эх сурвалж харагдана', st.source === 'loancorp');
    ok('Юу өөрчлөгдсөнийг бүртгэсэн', st.changes.length > 0);

    orgProfile.resetToDefaults();
    ok('Үндсэн тохиргоо руу буцаж чадна',
       LOAN_KNOWLEDGE.orgName !== 'Тест Зээл ХХК' &&
       LOAN_KNOWLEDGE.loanTypes.length === 3);

    await new Promise(r => server2.close(r));
    process.env.USE_REAL_API = 'false';
  }

  console.log('\n═══ 7. Алдааны төрөл бүрэн ═══');
  {
    const st = client.connectionState();
    ok('connectionState() бүтэн мэдээлэл өгнө',
       typeof st.healthy === 'boolean' && typeof st.consecutiveFailures === 'number' &&
       typeof st.open === 'boolean');
    ok('LoanCorpError экспортлогдсон', typeof client.LoanCorpError === 'function');
    const e = new client.LoanCorpError('unavailable', 'тест');
    ok('unavailable нь retryable', e.retryable === true);
    const e2 = new client.LoanCorpError('not_found', 'тест');
    ok('not_found нь retryable БИШ', e2.retryable === false);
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

run().catch(err => {
  console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
  process.exitCode = 1;
});
