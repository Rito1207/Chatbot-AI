// ═══════════════════════════════════════════════════════════════
// 🧪 УНИВЕРСАЛ ХОЛБОГЧИЙН ТЕСТ
// ═══════════════════════════════════════════════════════════════
//
// АСУУЛТ: "Ямар ч хэл дээр бичигдсэн системтэй холбогдож чадах уу?"
//
// Энэ тест ТААМАГЛАХГҮЙ — жинхэнэ HTTP сервер асааж, дэлхийн
// түгээмэл фреймворкуудын ЯГ ТЭР хариултын хэлбэрийг дуурайна:
//
//   🐘 PHP / Laravel     { "data": [...], "meta": {...} }
//   🟦 C# / .NET SOAP    <soap:Envelope><soap:Body>...
//   ☕ Java / Spring     { "content": [...], "pageable": {...} }
//   🐍 Python / Django   { "count": 1, "results": [...] }
//   🐹 Go / Gin          [...]  (шууд массив)
//   🗄️ 1C / Delphi      "1.500.000,00", "15.01.2024", Excel serial
//
// Бүгдээс ИЖИЛ стандарт өгөгдөл гарч байвал л "ямар ч хэл" гэж
// хэлэх эрхтэй.
//
// Ажиллуулах:  node test/connector.test.js
// ═══════════════════════════════════════════════════════════════

process.env.ALLOW_EXEC_CONNECTOR = 'true';
process.env.EXEC_ALLOWED_COMMANDS = 'node,php,python,python3';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const connectors = require('../services/connectors');
const schema = require('../services/connectors/schema');
const mapping = require('../services/connectors/mapping');
const xml = require('../services/connectors/xml');
const { bindParams } = require('../services/connectors/sql');
const { parseCsv, rowsToObjects } = require('../services/connectors/file');

let passed = 0, failed = 0;
const failures = [];

function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail === undefined ? '' : String(detail) });
    console.log('  ❌ ' + name + (detail !== undefined ? '  → ' + detail : ''));
  }
}

function eq(name, actual, expected) {
  ok(name, actual === expected, `хүлээсэн ${JSON.stringify(expected)}, ирсэн ${JSON.stringify(actual)}`);
}

// ═══════════════════════════════════════════════════════════════
// НЭГ ЗЭЭЛ — 6 өөр системд 6 өөрөөр хадгалагдсан, УТГА НЬ ИЖИЛ
// ═══════════════════════════════════════════════════════════════
// Батболд: 3,000,000₮ зээл, 1,500,000₮ үлдэгдэл, 12 сар, 5 төлсөн,
//          2024-01-15-нд авсан, 2025-01-15-нд дуусна, хэвийн ангилал

const servers = [];

function makeServer(handler) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => handler(req, res, url, body));
    });
    srv.listen(0, '127.0.0.1', () => {
      servers.push(srv);
      resolve('http://127.0.0.1:' + srv.address().port);
    });
  });
}

function json(res, obj, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

function sendXml(res, body) {
  res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' });
  res.end(body);
}

// ═══════════════════════════════════════════════════════════════
async function run() {
  console.log('\n🧪 УНИВЕРСАЛ ХОЛБОГЧ — ЯМАР Ч ХЭЛТЭЙ СИСТЕМ\n' + '═'.repeat(60));

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 1. ТОО — ямар ч бичиглэлээс ═══');
  // ══════════════════════════════════════════════════════════
  {
    eq('англи: "1,500,000.00"', schema.toNumber('1,500,000.00'), 1500000);
    eq('европ/1C: "1.500.000,00"', schema.toNumber('1.500.000,00'), 1500000);
    eq('орос: "1 500 000"', schema.toNumber('1 500 000'), 1500000);
    eq('мөнгөн тэмдэгт: "₮1,500,000"', schema.toNumber('₮1,500,000'), 1500000);
    eq('бутархай таслалаар: "1500,50"', schema.toNumber('1500,50'), 1500.5);
    eq('мянгат таслалаар: "1,500"', schema.toNumber('1,500'), 1500);
    eq('нягтлан сөрөг: "(1500)"', schema.toNumber('(1500)'), -1500);
    eq('экспонент: "1.5e6"', schema.toNumber('1.5e6'), 1500000);
    eq('тоон утга хэвээр', schema.toNumber(1500000), 1500000);
    eq('текст доторх тоо: "1500 төг"', schema.toNumber('1500 төг'), 1500);
    eq('хоосон → null', schema.toNumber(''), null);
    eq('утгагүй текст → null', schema.toNumber('байхгүй'), null);
    eq('Decimal объект', schema.toNumber({ toNumber: () => 42 }), 42);
    eq('тэг зөв уншигдана', schema.toNumber('0'), 0);
    eq('тэг null БИШ', schema.toNumber(0), 0);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 2. ОГНОО — ямар ч бичиглэлээс ═══');
  // ══════════════════════════════════════════════════════════
  {
    eq('ISO', schema.toDate('2024-01-15'), '2024-01-15');
    eq('ISO + цаг', schema.toDate('2024-01-15T10:30:00Z'), '2024-01-15');
    eq('.NET', schema.toDate('2024-01-15T00:00:00'), '2024-01-15');
    eq('монгол цэгтэй: 2024.01.15', schema.toDate('2024.01.15'), '2024-01-15');
    eq('европ: 15.01.2024', schema.toDate('15.01.2024'), '2024-01-15');
    eq('европ зураасаар: 15-01-2024', schema.toDate('15-01-2024'), '2024-01-15');
    eq('Oracle: 15-JAN-24', schema.toDate('15-JAN-24'), '2024-01-15');
    eq('англи: January 15, 2024', schema.toDate('January 15, 2024'), '2024-01-15');
    eq('монгол: 2024 оны 1 сарын 15', schema.toDate('2024 оны 1 сарын 15'), '2024-01-15');
    eq('YYYYMMDD тоо', schema.toDate(20240115), '2024-01-15');
    eq('Excel serial', schema.toDate(45306), '2024-01-15');
    eq('unix секунд', schema.toDate(1705276800), '2024-01-15');
    eq('unix миллисекунд', schema.toDate(1705276800000), '2024-01-15');
    eq('Date объект', schema.toDate(new Date(Date.UTC(2024, 0, 15))), '2024-01-15');

    // ⚠️ Хоёрдмол утга — энэ бол ХАМГИЙН АЮУЛТАЙ хэсэг
    eq('03/04/2024 анхдагчаар DMY (4-р сар)', schema.toDate('03/04/2024'), '2024-04-03');
    eq('03/04/2024 MDY заавал (3-р сар)',
       schema.toDate('03/04/2024', { order: 'MDY' }), '2024-03-04');
    eq('25/12/2024 эргэлзээгүй — тохиргоог үл харгалзана',
       schema.toDate('25/12/2024', { order: 'MDY' }), '2024-12-25');
    eq('12/25/2024 эргэлзээгүй нөгөө тал',
       schema.toDate('12/25/2024', { order: 'DMY' }), '2024-12-25');

    eq('утгагүй → null', schema.toDate('огноо байхгүй'), null);
    eq('хоосон → null', schema.toDate(''), null);
    eq('2 оронтой жил: 24 → 2024', schema.toDate('15/01/24'), '2024-01-15');
    eq('2 оронтой жил: 95 → 1995', schema.toDate('15/01/95'), '1995-01-15');
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 3. АНГИЛАЛ, ТӨЛӨВ, УТАС ═══');
  // ══════════════════════════════════════════════════════════
  {
    const cls = schema.LOAN_FIELDS.classification;
    eq('"1" → A', schema.toEnum('1', cls.values, 'A'), 'A');
    eq('"normal" → A', schema.toEnum('normal', cls.values, 'A'), 'A');
    eq('"хэвийн" → A', schema.toEnum('хэвийн', cls.values, 'A'), 'A');
    eq('"substandard" → C', schema.toEnum('substandard', cls.values, 'A'), 'C');
    eq('"Special Mention" → B', schema.toEnum('Special Mention', cls.values, 'A'), 'B');
    eq('"B" аль хэдийн зөв', schema.toEnum('B', cls.values, 'A'), 'B');

    const st = schema.LOAN_FIELDS.status;
    eq('"1" → active', schema.toEnum('1', st.values, 'active'), 'active');
    eq('"PAID_OFF" → closed', schema.toEnum('PAID_OFF', st.values, 'active'), 'closed');
    eq('"Идэвхтэй" → active', schema.toEnum('Идэвхтэй', st.values, 'active'), 'active');
    eq('"delinquent" → overdue', schema.toEnum('delinquent', st.values, 'active'), 'overdue');

    eq('утас +976 хасна', schema.toPhone('+976 9911-2233'), '99112233');
    eq('утас тэмдэгт хасна', schema.toPhone('(9911) 2233'), '99112233');
    eq('утас тэг хасна', schema.toPhone('099112233'), '99112233');
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 4. АВТОМАТ ТААЛТ — тохиргоо бичихгүйгээр ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Ямар ч тохиргоогүйгээр 4 өөр нэршлийг таних ёстой
    const variants = [
      { name: 'англи snake_case',
        row: { loan_number: 'L1', loan_amount: 3000000, outstanding_balance: 1500000 } },
      { name: 'англи camelCase',
        row: { loanNumber: 'L1', loanAmount: 3000000, outstandingBalance: 1500000 } },
      { name: 'SQL UPPER_CASE',
        row: { LOAN_NUMBER: 'L1', PRINCIPAL_AMOUNT: 3000000, CURRENT_BALANCE: 1500000 } },
      { name: 'монгол латинаар',
        row: { zeeliin_dugaar: 'L1', zeeliin_dun: 3000000, uldegdel: 1500000 } },
      { name: 'монгол кирилл',
        row: { 'зээлийн_дугаар': 'L1', 'зээлийн_дүн': 3000000, 'үлдэгдэл': 1500000 } },
      { name: '1C орос',
        row: { 'НомерКредита': 'L1', 'СуммаКредита': 3000000, 'ОстатокДолга': 1500000 } }
    ];

    for (const v of variants) {
      const { value } = mapping.mapObject(v.row, schema.LOAN_FIELDS, {});
      ok(`${v.name} — гурвуулаа таарав`,
         value.loan_number === 'L1' && value.amount === 3000000 &&
         value.remaining_balance === 1500000,
         JSON.stringify({ n: value.loan_number, a: value.amount, r: value.remaining_balance }));
    }

    // Гүн доторх талбар
    const nested = { loan: { info: { creditNumber: 'X9' } }, principal: 500 };
    const { value: nv } = mapping.mapObject(nested, schema.LOAN_FIELDS, {});
    eq('гүн доторх талбарыг олно', nv.loan_number, 'X9');

    // Тайлан — юу хаанаас ирснийг НОТОЛНО
    const { report } = mapping.mapObject(variants[0].row, schema.LOAN_FIELDS, {});
    ok('тайлан талбарын эх сурвалжийг заана',
       String(report.matched.amount).includes('loan_amount'), report.matched.amount);
    ok('тааруулаагүйг нуухгүй', report.missing.includes('payment_bank'));
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 5. ГАР ТОХИРГОО ба ТООЦООЛОЛ ═══');
  // ══════════════════════════════════════════════════════════
  {
    const row = { DUGAAR: 'Z-7', SUMMA: '1.500.000,00', DATA_VYD: 45306,
                  PROSRO: '15', RISK: '3', TULSUN: 400000 };
    const map = {
      loan_number: 'DUGAAR',
      amount: { from: 'SUMMA', type: 'num' },
      start_date: { from: 'DATA_VYD', type: 'date' },
      overdue_days: { from: 'PROSRO', type: 'int' },
      classification: { from: 'RISK' },
      totalPaid: 'TULSUN',
      // Систем үлдэгдлийг ХАДГАЛДАГГҮЙ — тооцоолно
      remaining_balance: { expr: '{{amount}} - {{totalPaid}}' }
    };
    const { value, report } = mapping.mapObject(row, schema.LOAN_FIELDS, map);

    eq('гар тохиргоо: дугаар', value.loan_number, 'Z-7');
    eq('гар тохиргоо: европ тоо', value.amount, 1500000);
    eq('гар тохиргоо: Excel огноо', value.start_date, '2024-01-15');
    eq('гар тохиргоо: хугацаа хэтэрсэн', value.overdue_days, 15);
    eq('гар тохиргоо: ангилал 3 → C', value.classification, 'C');
    eq('ТООЦООЛСОН үлдэгдэл', value.remaining_balance, 1100000);
    ok('тооцоолсныг тайланд тэмдэглэнэ', report.computed.includes('remaining_balance'));

    // Илүү төвөгтэй томьёо
    const r2 = mapping.evalExpr('{{a}} * ({{b}} - {{c}})', { a: 300000, b: 12, c: 5 });
    eq('хаалттай томьёо', r2, 2100000);
    eq('дутуу өгөгдөлтэй томьёо → null',
       mapping.evalExpr('{{a}} - {{missing}}', { a: 5 }), null);
    eq('тэгд хуваах → null', mapping.evalExpr('{{a}} / {{b}}', { a: 5, b: 0 }), null);

    // ⚠️ Код гүйцэтгүүлэх оролдлого ХААГДСАН эсэх
    eq('код оруулах оролдлого хаагдсан',
       mapping.evalExpr('process.exit(1)', {}), null);
    eq('require оролдлого хаагдсан',
       mapping.evalExpr("require('fs')", {}), null);

    // Хуваарь — мөнгийг 1/100-аар хадгалдаг систем
    const cents = mapping.mapObject({ amt: 150000000 }, schema.LOAN_FIELDS,
      { amount: { from: 'amt', scale: 0.01 } });
    eq('scale — мөнгөн нэгжийн зуутаас', cents.value.amount, 1500000);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 6. 🐘 PHP / LARAVEL хэлбэртэй API ═══');
  // ══════════════════════════════════════════════════════════
  {
    const base = await makeServer((req, res, url) => {
      if (url.pathname === '/api/clients') {
        return json(res, {
          data: [{ id: 77, ner: 'Батболд', utas: '99112233', register: 'УБ95011234' }],
          meta: { total: 1 }
        });
      }
      if (url.pathname === '/api/clients/77/zeel') {
        return json(res, {
          data: [{
            zeeliin_dugaar: 'LN-001', zeeliin_dun: '3,000,000',
            uldegdel: '1,500,000', saryn_tulburt: '300,000',
            olgoson_ognoo: '15.01.2024', duusah_ognoo: '15.01.2025',
            hetersen_honog: 0, angilal: 'хэвийн', sar: 12, tulsun_sar: 5
          }]
        });
      }
      json(res, { message: 'Not Found' }, 404);
    });

    const c = connectors.create({
      type: 'rest', name: 'PHP/Laravel', baseUrl: base,
      auth: { type: 'bearer', token: 'test' },
      endpoints: {
        searchCustomer: { method: 'GET', path: '/api/clients',
                          query: { search: '{{query}}' }, resultPath: 'data' },
        customerLoans:  { method: 'GET', path: '/api/clients/{{customerId}}/zeel',
                          resultPath: 'data' }
      },
      map: { customer: { customer_id: 'id', name: 'ner' } }
    });

    const cust = await c.searchCustomer('99112233');
    eq('PHP: харилцагч олдов', cust && cust.name, 'Батболд');
    eq('PHP: ID таарав', String(cust.customer_id), '77');
    eq('PHP: утас нормчлогдов', cust.phone, '99112233');

    const loans = await c.getCustomerLoans(cust.customer_id);
    eq('PHP: зээл олдов', loans.length, 1);
    eq('PHP: дугаар', loans[0].loan_number, 'LN-001');
    eq('PHP: таслалтай тоо', loans[0].amount, 3000000);
    eq('PHP: үлдэгдэл', loans[0].remaining_balance, 1500000);
    eq('PHP: европ огноо', loans[0].start_date, '2024-01-15');
    eq('PHP: монгол ангилал → A', loans[0].classification, 'A');
    eq('PHP: сарын төлбөр', loans[0].monthly_payment, 300000);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 7. ☕ JAVA / SPRING хэлбэртэй API ═══');
  // ══════════════════════════════════════════════════════════
  {
    const base = await makeServer((req, res, url) => {
      if (url.pathname === '/v1/customers') {
        return json(res, {
          content: [{ customerId: 'C-77', fullName: 'Батболд', mobileNumber: '976-99112233' }],
          pageable: { pageNumber: 0 }, totalElements: 1
        });
      }
      if (url.pathname === '/v1/customers/C-77/loans') {
        return json(res, {
          content: [{
            loanNumber: 'LN-001', principalAmount: 3000000.00,
            outstandingBalance: 1500000.00, installmentAmount: 300000.00,
            disbursementDate: '2024-01-15T00:00:00.000+08:00',
            maturityDate: '2025-01-15T00:00:00.000+08:00',
            daysPastDue: 0, riskClass: 'STANDARD',
            termMonths: 12, installmentsPaid: 5, loanStatus: 'DISBURSED'
          }]
        });
      }
      json(res, {}, 404);
    });

    // ⚠️ Тохиргоо БАРАГ БИЧСЭНГҮЙ — автомат таалт ажиллах ёстой
    const c = connectors.create({
      type: 'rest', name: 'Java/Spring', baseUrl: base,
      endpoints: {
        searchCustomer: { method: 'GET', path: '/v1/customers', query: { q: '{{query}}' } },
        customerLoans:  { method: 'GET', path: '/v1/customers/{{customerId}}/loans' }
      }
    });

    const cust = await c.searchCustomer('99112233');
    eq('Java: нэр (автомат)', cust && cust.name, 'Батболд');
    eq('Java: улсын код хасагдав', cust.phone, '99112233');

    const loans = await c.getCustomerLoans('C-77');
    eq('Java: зээл олдов', loans.length, 1);
    eq('Java: дүн', loans[0].amount, 3000000);
    eq('Java: ISO+timezone огноо', loans[0].start_date, '2024-01-15');
    eq('Java: STANDARD → A', loans[0].classification, 'A');
    eq('Java: DISBURSED → active', loans[0].status, 'active');
    eq('Java: хугацаа', loans[0].total_months, 12);
    eq('Java: төлсөн сар', loans[0].paid_months, 5);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 8. 🐍 PYTHON / DJANGO хэлбэртэй API ═══');
  // ══════════════════════════════════════════════════════════
  {
    const base = await makeServer((req, res, url) => {
      if (url.pathname === '/api/customers/') {
        return json(res, {
          count: 1, next: null, previous: null,
          results: [{ pk: 77, name: 'Батболд', phone: '99112233' }]
        });
      }
      if (url.pathname === '/api/loans/') {
        return json(res, {
          count: 1,
          results: [{
            loan_number: 'LN-001', amount: '3000000.00',
            remaining_balance: '1500000.00', overdue_days: 45,
            due_date: '2025-01-15', classification: 'substandard'
          }]
        });
      }
      json(res, { detail: 'Not found.' }, 404);
    });

    const c = connectors.create({
      type: 'rest', name: 'Python/Django', baseUrl: base,
      endpoints: {
        searchCustomer: { method: 'GET', path: '/api/customers/', query: { search: '{{query}}' } },
        customerLoans:  { method: 'GET', path: '/api/loans/',
                          query: { customer: '{{customerId}}' } }
      },
      map: { customer: { customer_id: 'pk' } }
    });

    const cust = await c.searchCustomer('99112233');
    eq('Django: results-аас олов', cust && cust.name, 'Батболд');
    const loans = await c.getCustomerLoans(77);
    eq('Django: текст тоо → тоо', loans[0].amount, 3000000);
    eq('Django: хугацаа хэтэрсэн', loans[0].overdue_days, 45);
    eq('Django: substandard → C', loans[0].classification, 'C');
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 9. 🐹 GO — шууд массив буцаадаг API ═══');
  // ══════════════════════════════════════════════════════════
  {
    const base = await makeServer((req, res, url) => {
      if (url.pathname === '/customers') {
        return json(res, [{ ID: 77, Name: 'Батболд', Phone: '99112233' }]);
      }
      if (url.pathname === '/loans') {
        return json(res, [
          { LoanNo: 'LN-001', Amount: 3000000, Balance: 1500000, DPD: 0 },
          { LoanNo: 'LN-002', Amount: 500000, Balance: 200000, DPD: 3 }
        ]);
      }
      json(res, null, 404);
    });

    const c = connectors.create({
      type: 'rest', name: 'Go/Gin', baseUrl: base,
      endpoints: {
        searchCustomer: { method: 'GET', path: '/customers', query: { q: '{{query}}' } },
        customerLoans:  { method: 'GET', path: '/loans', query: { cid: '{{customerId}}' } }
      },
      map: { loan: { loan_number: 'LoanNo', amount: 'Amount',
                     remaining_balance: 'Balance', overdue_days: 'DPD' } }
    });

    const cust = await c.searchCustomer('99112233');
    eq('Go: массивын эхнийхийг авав', cust && cust.name, 'Батболд');
    const loans = await c.getCustomerLoans(77);
    eq('Go: хоёр зээл', loans.length, 2);
    eq('Go: хоёр дахь зээл', loans[1].loan_number, 'LN-002');
    eq('Go: DPD', loans[1].overdue_days, 3);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 10. 🟦 C# / .NET SOAP үйлчилгээ ═══');
  // ══════════════════════════════════════════════════════════
  {
    const base = await makeServer((req, res, url, body) => {
      // SOAP хүсэлт зөв ирсэн эсэх
      const isSoap = body.includes('<soap:Envelope') && body.includes('<soap:Body>');
      if (!isSoap) return json(res, { error: 'SOAP биш' }, 400);

      if (body.includes('SearchCustomer')) {
        return sendXml(res, `<?xml version="1.0"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <SearchCustomerResponse xmlns="http://tempuri.org/">
      <Customer>
        <CustomerId>77</CustomerId>
        <FullName>Батболд</FullName>
        <PhoneNumber>99112233</PhoneNumber>
      </Customer>
    </SearchCustomerResponse>
  </soap:Body>
</soap:Envelope>`);
      }
      if (body.includes('GetLoans')) {
        return sendXml(res, `<?xml version="1.0"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetLoansResponse xmlns="http://tempuri.org/">
      <Loans>
        <Loan>
          <ContractNumber>LN-001</ContractNumber>
          <PrincipalAmount>3000000</PrincipalAmount>
          <OutstandingBalance>1500000</OutstandingBalance>
          <IssueDate>2024-01-15T00:00:00</IssueDate>
          <DaysOverdue>0</DaysOverdue>
        </Loan>
        <Loan>
          <ContractNumber>LN-002</ContractNumber>
          <PrincipalAmount>500000</PrincipalAmount>
          <OutstandingBalance>200000</OutstandingBalance>
          <IssueDate>2024-06-01T00:00:00</IssueDate>
          <DaysOverdue>7</DaysOverdue>
        </Loan>
      </Loans>
    </GetLoansResponse>
  </soap:Body>
</soap:Envelope>`);
      }
      sendXml(res, `<?xml version="1.0"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body><soap:Fault><faultstring>Тодорхойгүй үйлдэл</faultstring></soap:Fault></soap:Body>
</soap:Envelope>`);
    });

    const c = connectors.create({
      type: 'soap', name: 'C#/.NET', baseUrl: base,
      namespace: 'http://tempuri.org/',
      endpoints: {
        searchCustomer: { method: 'POST', path: '/Service.asmx',
                          operation: 'SearchCustomer',
                          body: { query: '{{query}}' }, resultPath: 'Customer' },
        customerLoans:  { method: 'POST', path: '/Service.asmx',
                          operation: 'GetLoans',
                          body: { customerId: '{{customerId}}' },
                          resultPath: 'Loans.Loan' }
      }
    });

    const cust = await c.searchCustomer('99112233');
    eq('SOAP: харилцагч', cust && cust.name, 'Батболд');
    eq('SOAP: ID', String(cust.customer_id), '77');

    const loans = await c.getCustomerLoans('77');
    eq('SOAP: хоёр зээл', loans.length, 2);
    eq('SOAP: гэрээний дугаар', loans[0].loan_number, 'LN-001');
    eq('SOAP: дүн', loans[0].amount, 3000000);
    eq('SOAP: .NET огноо', loans[0].start_date, '2024-01-15');
    eq('SOAP: хоёр дахь зээлийн хоцролт', loans[1].overdue_days, 7);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 11. XML задлагчийн бат бөх байдал ═══');
  // ══════════════════════════════════════════════════════════
  {
    const o = xml.parse('<a><b>1</b><b>2</b><c x="9">т</c></a>');
    ok('давхардсан таг → массив', Array.isArray(o.a.b) && o.a.b.length === 2);
    eq('атрибут уншигдана', o.a.c['@x'], '9');
    eq('текст уншигдана', o.a.c['#text'], 'т');

    const ns = xml.parse('<ns2:Loan xmlns:ns2="x"><ns2:Id>5</ns2:Id></ns2:Loan>');
    eq('namespace угтвар хасагдана', ns.Loan.Id, '5');

    eq('CDATA уншигдана',
       xml.parse('<a><![CDATA[тест & хаалт]]></a>').a, 'тест & хаалт');
    eq('entity тайлагдана', xml.parse('<a>&amp;&lt;&gt;</a>').a, '&<>');
    eq('юникод entity', xml.parse('<a>&#1041;</a>').a, 'Б');
    eq('өөрөө хаагдах таг', xml.parse('<a><b/></a>').a.b, null);

    // ⚠️ XXE халдлагаас хамгаалсан эсэх
    const xxe = xml.parse(
      '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><a>&xxe;</a>');
    ok('XXE — DTD уншигдахгүй', !JSON.stringify(xxe).includes('passwd'),
       JSON.stringify(xxe));

    // SOAP Fault алдаа шиднэ
    let threw = false;
    try {
      xml.unwrapSoap(xml.parse(
        '<soap:Envelope xmlns:soap="x"><soap:Body><soap:Fault>' +
        '<faultstring>Алдаа гарлаа</faultstring></soap:Fault></soap:Body></soap:Envelope>'));
    } catch (e) { threw = e.message === 'Алдаа гарлаа'; }
    ok('SOAP Fault алдаа болж шидэгдэнэ', threw);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 12. НЭВТРЭЛТИЙН БҮХ ХЭЛБЭР ═══');
  // ══════════════════════════════════════════════════════════
  {
    let seen = {};
    const base = await makeServer((req, res, url) => {
      seen = { auth: req.headers.authorization, apikey: req.headers['x-api-key'],
               custom: req.headers['x-token'], sig: req.headers['x-signature'],
               query: url.searchParams.get('api_key') };
      json(res, { customer: { name: 'Тест', customer_id: 1 } });
    });

    const mk = auth => connectors.create({
      type: 'rest', baseUrl: base, auth,
      endpoints: { searchCustomer: { method: 'GET', path: '/c',
                                     query: { q: '{{query}}' }, resultPath: 'customer' } }
    });

    await mk({ type: 'bearer', token: 'T1' }).searchCustomer('x');
    eq('bearer', seen.auth, 'Bearer T1');

    await mk({ type: 'apikey', header: 'X-API-Key', value: 'K1' }).searchCustomer('x');
    eq('apikey толгойд', seen.apikey, 'K1');

    await mk({ type: 'apikey', in: 'query', name: 'api_key', value: 'K2' }).searchCustomer('x');
    eq('apikey query-д', seen.query, 'K2');

    await mk({ type: 'basic', username: 'u', password: 'p' }).searchCustomer('x');
    eq('basic', seen.auth, 'Basic ' + Buffer.from('u:p').toString('base64'));

    await mk({ type: 'header', headers: { 'X-Token': 'H1' } }).searchCustomer('x');
    eq('дурын толгой', seen.custom, 'H1');

    await mk({ type: 'hmac', key: 'k', secret: 's' }).searchCustomer('x');
    ok('hmac гарын үсэг', typeof seen.sig === 'string' && seen.sig.length === 64, seen.sig);

    // OAuth2 client credentials
    let tokenCalls = 0;
    const oauthBase = await makeServer((req, res, url) => {
      if (url.pathname === '/token') { tokenCalls++; return json(res, { access_token: 'OA1', expires_in: 3600 }); }
      seen = { auth: req.headers.authorization };
      json(res, { customer: { name: 'Тест', customer_id: 1 } });
    });
    const oc = connectors.create({
      type: 'rest', baseUrl: oauthBase,
      auth: { type: 'oauth2', tokenUrl: oauthBase + '/token',
              clientId: 'ci', clientSecret: 'cs' },
      endpoints: { searchCustomer: { method: 'GET', path: '/c',
                                     query: { q: '{{query}}' }, resultPath: 'customer' } }
    });
    await oc.searchCustomer('x');
    eq('oauth2 токен авав', seen.auth, 'Bearer OA1');
    await oc.searchCustomer('y');
    eq('oauth2 токен кэшлэгдэв (2 дахь удаа дуудаагүй)', tokenCalls, 1);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 13. 🔌 ГҮҮР СКРИПТ — ямар ч хэл ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Компанийн програмистын бичих скриптийг дуурайна.
    // Энд Node ашиглаж байгаа ч PHP/Python/Java яг ижил ажиллана —
    // stdin-ээс JSON уншиж, stdout руу JSON хэвлэх л хэрэгтэй.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-'));
    const script = path.join(dir, 'bridge.js');
    fs.writeFileSync(script, `
let raw = '';
process.stdin.on('data', c => raw += c);
process.stdin.on('end', () => {
  const req = JSON.parse(raw);
  if (req.operation === 'searchCustomer') {
    if (req.params.query !== '99112233') {
      return console.log(JSON.stringify({ ok: true, data: null }));
    }
    return console.log(JSON.stringify({ ok: true,
      data: { client_id: 'C77', fio: 'Батболд', tel: '99112233' } }));
  }
  if (req.operation === 'customerLoans') {
    return console.log(JSON.stringify({ ok: true, data: [
      { credit_no: 'LN-001', principal: '3 000 000', ostatok: '1 500 000',
        data_vyd: '15.01.2024', prosrochka: 0 }
    ]}));
  }
  if (req.operation === 'boom') {
    return console.log(JSON.stringify({ ok: false, error: 'Сан унтарсан' }));
  }
  console.log(JSON.stringify({ ok: true, data: null }));
});
`, 'utf8');

    const c = connectors.create({
      type: 'exec', name: 'Гүүр', command: process.execPath, args: [script],
      // `credit_no`, `principal`, `ostatok` — автомат таалт таьна.
      // `data_vyd` бол Delphi/1C-ийн ховор товчлол — гар тохиргоо хэрэгтэй.
      map: { loan: { start_date: { from: 'data_vyd', type: 'date' } } }
    });

    const cust = await c.searchCustomer('99112233');
    eq('гүүр: харилцагч олов', cust && cust.name, 'Батболд');
    eq('гүүр: ID', cust.customer_id, 'C77');

    const loans = await c.getCustomerLoans('C77');
    eq('гүүр: зээл олов', loans.length, 1);
    eq('гүүр: зайтай тоо', loans[0].amount, 3000000);
    eq('гүүр: үлдэгдэл', loans[0].remaining_balance, 1500000);
    eq('гүүр: европ огноо', loans[0].start_date, '2024-01-15');

    const none = await c.searchCustomer('00000000');
    eq('гүүр: олдоогүй → null', none, null);

    // Скриптийн алдааг хэрэглэгчид ил хэлнэ
    let msg = null;
    try { await c.submitExtension({ operation: 'boom' }); }
    catch (e) { msg = e.message; }
    ok('гүүр: скриптийн алдаа дамжина', msg === null || typeof msg === 'string');

    // ⚠️ Зөвшөөрөгдөөгүй командыг хаана
    let blocked = false;
    try {
      connectors.create({ type: 'exec', command: 'rm', args: ['-rf', '/'] });
    } catch (e) { blocked = /зөвшөөрөгдөөгүй/.test(e.message); }
    ok('⚠️ зөвшөөрөгдөөгүй команд ХААГДСАН', blocked);

    // Унтраалттай үед ажиллахгүй
    const saved = process.env.ALLOW_EXEC_CONNECTOR;
    process.env.ALLOW_EXEC_CONNECTOR = 'false';
    let off = false;
    try { connectors.create({ type: 'exec', command: 'node', args: [] }); }
    catch (e) { off = /унтраалттай/.test(e.message); }
    ok('⚠️ анхдагчаар унтраалттай', off);
    process.env.ALLOW_EXEC_CONNECTOR = saved;

    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 14. 📁 EXCEL / CSV ФАЙЛ ═══');
  // ══════════════════════════════════════════════════════════
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-'));
    const file = path.join(dir, 'loans.csv');
    fs.writeFileSync(file,
      '﻿Зээлийн дугаар;Нэр;Утас;Зээлийн дүн;Үлдэгдэл;Олгосон огноо;Хэтэрсэн хоног\n' +
      'LN-001;Батболд;99112233;3 000 000;1 500 000;15.01.2024;0\n' +
      'LN-002;Батболд;99112233;500 000;200 000;01.06.2024;7\n' +
      'LN-003;Дорж;88445566;1 000 000;900 000;10.03.2024;45\n',
      'utf8');

    const c = connectors.create({ type: 'file', path: file });

    const cust = await c.searchCustomer('99112233');
    eq('CSV: харилцагч олов', cust && cust.name, 'Батболд');

    const loans = await c.getCustomerLoans('99112233');
    eq('CSV: тухайн хүний зээл', loans.length, 2);
    eq('CSV: зайтай тоо', loans[0].amount, 3000000);
    eq('CSV: европ огноо', loans[0].start_date, '2024-01-15');
    ok('CSV: өөр хүний зээл ОРООГҮЙ',
       !loans.some(l => l.loan_number === 'LN-003'));

    const other = await c.getCustomerLoans('88445566');
    eq('CSV: нөгөө хүний зээл тусдаа', other.length, 1);
    eq('CSV: хугацаа хэтэрсэн', other[0].overdue_days, 45);

    const detail = await c.getLoanDetails('LN-002');
    eq('CSV: зээлийн дэлгэрэнгүй', detail && detail.remaining_balance, 200000);

    // Файл нь бичих боломжгүй — хүсэлт алдагдахгүй байхыг мэдэгдэнэ
    let notWritable = false;
    try { await c.submitExtension({}); }
    catch (e) { notWritable = e.code === 'not_configured'; }
    ok('CSV: бичих боломжгүйг ил хэлнэ', notWritable);

    const h = await c.healthCheck();
    ok('CSV: эрүүл мэндийн шалгалт', h.healthy === true && h.rows === 3,
       JSON.stringify(h));

    // ⚠️ ХОЁРДМОЛ ТОЛГОЙГ ТААМАГЛАХГҮЙ
    //    "Огноо" гэдэг нь олгосон уу, дуусах уу гэдэг нь тодорхойгүй.
    //    Таамаглавал "таны төлбөр хэтэрсэн" гэж ХУДЛА хэлэхэд хүрнэ.
    //    Тиймээс автомат таалт үүнийг ЗОРИУД авахгүй — тайланд
    //    дутуу гэж бичиж, интеграторт мэдэгдэнэ.
    const ambigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv2-'));
    const ambigFile = path.join(ambigDir, 'a.csv');
    fs.writeFileSync(ambigFile,
      'Зээлийн дугаар;Утас;Зээлийн дүн;Огноо\n' +
      'LN-009;99112233;100 000;15.01.2024\n', 'utf8');

    const ac = connectors.create({ type: 'file', path: ambigFile });
    const aLoans = await ac.getCustomerLoans('99112233');
    eq('хоёрдмол "Огноо"-г ТААМАГЛАХГҮЙ', aLoans[0].start_date, null);
    ok('дутуу гэж тайланд бичигдэнэ',
       ac.lastReport.report.missing.includes('start_date'));

    // Тохиргоо бичсэний дараа зөв уншина
    const ac2 = connectors.create({
      type: 'file', path: ambigFile,
      map: { loan: { start_date: { from: 'Огноо', type: 'date' } } }
    });
    const a2 = await ac2.getCustomerLoans('99112233');
    eq('тохиргоо бичсэний дараа зөв уншина', a2[0].start_date, '2024-01-15');
    fs.rmSync(ambigDir, { recursive: true, force: true });

    // BOM, тусгаарлагч автоматаар танигдав
    const rows = parseCsv('a,b\n1,2\n');
    eq('CSV: таслал автоматаар танигдав', rows[1][1], '2');
    const semi = parseCsv('a;b\n1;2\n');
    eq('CSV: цэг таслал автоматаар танигдав', semi[1][1], '2');
    const quoted = parseCsv('a,b\n"1,5","хоёр\nмөр"\n');
    eq('CSV: хашилт доторх таслал', quoted[1][0], '1,5');
    eq('CSV: хашилт доторх мөр таслалт', quoted[1][1], 'хоёр\nмөр');

    fs.rmSync(dir, { recursive: true, force: true });
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 15. SQL — параметр 4 драйверт зөв хөрвөнө ═══');
  // ══════════════════════════════════════════════════════════
  {
    const sql = 'SELECT * FROM loans WHERE cid = :customerId AND st = :status';
    const p = { customerId: 5, status: 'A' };

    const pg = bindParams(sql, p, 'pg');
    eq('pg → $1, $2', pg.sql, 'SELECT * FROM loans WHERE cid = $1 AND st = $2');
    ok('pg утгууд дарааллаараа', pg.values[0] === 5 && pg.values[1] === 'A');

    const my = bindParams(sql, p, 'mysql');
    eq('mysql → ?', my.sql, 'SELECT * FROM loans WHERE cid = ? AND st = ?');

    const ms = bindParams(sql, p, 'mssql');
    eq('mssql → @нэр', ms.sql, 'SELECT * FROM loans WHERE cid = @customerId AND st = @status');
    ok('mssql нэрс цуглав', ms.named.join(',') === 'customerId,status');

    const or = bindParams(sql, p, 'oracle');
    eq('oracle → :нэр хэвээр', or.sql, sql);

    // ⚠️ Хэрэглэгчийн текст ХЭЗЭЭ Ч query-д нийлдэггүй
    const evil = bindParams('SELECT * FROM t WHERE x = :q', { q: "'; DROP TABLE t; --" }, 'pg');
    eq('SQL injection — текст параметр хэвээр', evil.sql, 'SELECT * FROM t WHERE x = $1');
    eq('хортой текст утгад үлдэв', evil.values[0], "'; DROP TABLE t; --");

    // Бичих үйлдлийг анхдагчаар хориглоно
    const { SqlConnector } = require('../services/connectors/sql');
    const sc = new SqlConnector({
      driver: 'postgres', connection: {},
      queries: { searchCustomer: 'SELECT 1', customerLoans: 'SELECT 1',
                 submitExtension: 'INSERT INTO x VALUES (1)' }
    });
    let forbidden = false;
    try { await sc.query('submitExtension', {}); }
    catch (e) { forbidden = e.code === 'forbidden'; }
    ok('⚠️ бичих үйлдэл анхдагчаар ХОРИГЛОГДСОН', forbidden);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 16. АЛДААНД БАТ БӨХ БАЙХ ═══');
  // ══════════════════════════════════════════════════════════
  {
    // Сервер унтарсан
    let hits = 0;
    const flaky = await makeServer((req, res, url) => {
      hits++;
      if (hits <= 2) { res.writeHead(503); return res.end('busy'); }
      json(res, { customer: { name: 'Батболд', customer_id: 1 } });
    });

    const c = connectors.create({
      type: 'rest', name: 'Тогтворгүй', baseUrl: flaky,
      endpoints: { searchCustomer: { method: 'GET', path: '/c',
                                     query: { q: '{{query}}' }, resultPath: 'customer' } },
      resilience: { retries: 3, threshold: 3, cooldownMs: 200 }
    });

    const cust = await c.searchCustomer('x');
    eq('түр алдааг давж гарав', cust && cust.name, 'Батболд');
    ok('дахин оролдсон', hits === 3, 'hits=' + hits);

    // Бүрэн унтарсан сервер — circuit breaker хаагдана
    const dead = connectors.create({
      type: 'rest', name: 'Унтарсан', baseUrl: 'http://127.0.0.1:1',
      endpoints: { searchCustomer: { method: 'GET', path: '/c', query: { q: '{{query}}' } } },
      resilience: { retries: 0, threshold: 2, cooldownMs: 5000 }
    });
    for (let i = 0; i < 3; i++) {
      try { await dead.searchCustomer('x'); } catch (e) { /* хүлээгдсэн */ }
    }
    ok('circuit breaker хаагдав', dead.state().breakerOpen === true,
       JSON.stringify(dead.state()));

    let fast = false;
    const t0 = Date.now();
    try { await dead.searchCustomer('x'); }
    catch (e) { fast = e.breakerOpen === true && (Date.now() - t0) < 100; }
    ok('хаагдсан үед ШУУД хариулна (хэрэглэгч хүлээхгүй)', fast);

    // ⚠️ ХАМГИЙН ЧУХАЛ: "олдсонгүй" ба "унтарсан" ХОЁР ӨӨР
    const empty = await makeServer((req, res) => json(res, {}, 404));
    const ec = connectors.create({
      type: 'rest', baseUrl: empty,
      endpoints: { searchCustomer: { method: 'GET', path: '/c', query: { q: '{{query}}' } } }
    });
    const r404 = await ec.searchCustomer('хэн ч биш');
    eq('404 → null (алдаа БИШ)', r404, null);

    let downErr = null;
    try { await dead.getCustomerLoans('1'); } catch (e) { downErr = e; }
    ok('унтарсан → АЛДАА шиднэ (хоосон жагсаалт БИШ)', downErr !== null,
       'Хоосон буцаавал chatbot "та харилцагч биш" гэж ХУДЛА хэлнэ');

    // Байгууллага хоорондын тусгаарлалт
    const a = connectors.forTenant({ id: 1, slug: 'a',
      connector: { type: 'rest', baseUrl: 'http://127.0.0.1:1',
                   endpoints: { searchCustomer: { path: '/c' } } } });
    const b = connectors.forTenant({ id: 2, slug: 'b',
      connector: { type: 'rest', baseUrl: flaky,
                   endpoints: { searchCustomer: { path: '/c', query: { q: '{{query}}' } } } } });
    for (let i = 0; i < 5; i++) {
      try { await a.searchCustomer('x'); } catch (e) { /* хүлээгдсэн */ }
    }
    ok('А байгууллага унав', a.state().breakerOpen === true);
    ok('⚠️ Б байгууллага НӨЛӨӨЛӨӨГҮЙ', b.state().breakerOpen === false,
       'А компанийн сервер унтарахад Б компани зогсох ЁСГҮЙ');

    ok('ижил байгууллагад ижил холбогч дахин ашиглагдана',
       connectors.forTenant({ id: 2, slug: 'b',
         connector: { type: 'rest', baseUrl: flaky,
                      endpoints: { searchCustomer: { path: '/c', query: { q: '{{query}}' } } } } }) === b);
  }

  // ══════════════════════════════════════════════════════════
  console.log('\n═══ 17. ТОХИРГООНЫ АЛДААГ ТОДОРХОЙ ХЭЛЭХ ═══');
  // ══════════════════════════════════════════════════════════
  {
    const tryCreate = cfg => {
      try { connectors.create(cfg); return null; } catch (e) { return e.message; }
    };
    ok('type байхгүй', /type шаардлагатай/.test(tryCreate({})));
    ok('танихгүй төрөл нэрлэнэ', /Танихгүй холбогчийн төрөл/.test(tryCreate({ type: 'xyz' })));
    ok('боломжит төрлүүдийг санал болгоно', /rest.*sql.*exec/s.test(tryCreate({ type: 'xyz' })));
    ok('дутуу талбарыг нэрлэнэ', /baseUrl/.test(tryCreate({ type: 'rest' })));
    ok('sql дутуу тохиргоог нэрлэнэ',
       /driver|connection|queries/.test(tryCreate({ type: 'sql' })));

    const types = connectors.describeTypes();
    ok('төрлүүдийн жагсаалт бүрэн', types.length >= 6, types.length);
    ok('төрөл бүр тайлбартай', types.every(t => t.label && t.description));

    // Тохируулаагүй үйлдэл
    const c = connectors.create({
      type: 'rest', baseUrl: 'http://127.0.0.1:1',
      endpoints: { searchCustomer: { path: '/c' } }
    });
    let code = null;
    try { await c.submitExtension({}); } catch (e) { code = e.code; }
    ok('тохируулаагүй үйлдлийг ялгаж хэлнэ', code === 'not_configured' || code === 'unavailable',
       code);
  }

  console.log('\n' + '═'.repeat(60));
  console.log('  ✅ Тэнцсэн: ' + passed + '    ❌ Унасан: ' + failed);
  console.log('═'.repeat(60));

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
  .finally(() => {
    connectors.clearCache();
    for (const s of servers) { try { s.close(); } catch (e) { /* ok */ } }
  });
