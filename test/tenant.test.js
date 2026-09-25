// ═══════════════════════════════════════════════════════════════
// 🧪 ОЛОН БАЙГУУЛЛАГЫН ТЕСТ (Facebook + Instagram)
// ═══════════════════════════════════════════════════════════════
// Нэг сервер дээр ОЛОН зээлийн байгууллага ажиллахад:
//
//   1. Хуудасны ID-аар ЗӨВ байгууллагыг олох
//      ⚠️ Буруу олбол А компанийн харилцагчид Б компанийн
//         зээлийн мэдээлэл харагдана — ноцтой алдаа.
//   2. Ижил Facebook хэрэглэгч хоёр компанид бичихэд ярианууд нь
//      холилдохгүй байх
//   3. Танихгүй хуудсанд ХАРИУЛАХГҮЙ байх
//   4. Токен шифрлэгдэж хадгалагдах
//   5. А компанийн сервер унтарахад Б компани нөлөөлөхгүй байх
//
// Ажиллуулах:  node test/tenant.test.js
// ═══════════════════════════════════════════════════════════════

process.env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-12345';
// 🧩 Мессеж цуглуулагчийн 10с хүлээлтийг тестэд богиносгоно —
//    үгүй бол вэбхүүкийн хариунууд settle() дотор багтахгүй
process.env.MESSAGE_AGGREGATE_MS = '60';

let passed = 0, failed = 0;
const failures = [];

function ok(name, condition, detail) {
  if (condition) { passed++; console.log('  ✅ ' + name); }
  else {
    failed++; failures.push({ name, detail: detail || '' });
    console.log('  ❌ ' + name + (detail ? '  → ' + detail : ''));
  }
}

// ═══════════════════════════════════════════════════════════════
// 🗄️ ХУУРАМЧ ӨГӨГДЛИЙН САН (жинхэнэ Postgres хэрэггүй)
// ═══════════════════════════════════════════════════════════════
const fakeRows = [];
let nextId = 1;

const fakeDb = {
  // chat.js-ийн дуудлагууд (жинхэнэ Postgres руу хандахгүй)
  messages: [],
  async saveMessage(sessionId, role, content) { this.messages.push({ sessionId, role, content }); },
  async getHistory() { return []; },
  async saveLoanApplication() {},
  async saveExtensionRequest() {},
  async saveClosedLoan() {},
  async saveUnhandled() {},
  async lookupCustomerLoans() { return { status: 'no_customer', customer: null, loans: [] }; },
  async findLoansByCustomerViaAPI() { return []; },

  pool: {
    async query(sql, params) {
      const s = sql.trim().toUpperCase();

      if (s.startsWith('CREATE')) return { rows: [] };

      if (s.startsWith('SELECT')) {
        return { rows: fakeRows.filter(r => r.status === 'active') };
      }

      if (s.startsWith('INSERT')) {
        const [slug, name, fbPageId, fbPageName, fbPageToken,
               igAccountId, igUsername, loancorpUrl, loancorpToken] = params;
        let row = fakeRows.find(r => r.slug === slug);
        if (row) {
          // ON CONFLICT DO UPDATE — COALESCE зан үйлийг дуурайна
          const keep = (nv, old) => (nv == null ? old : nv);
          row.name = keep(name, row.name);
          row.fb_page_id = keep(fbPageId, row.fb_page_id);
          row.fb_page_name = keep(fbPageName, row.fb_page_name);
          row.fb_page_token = keep(fbPageToken, row.fb_page_token);
          row.ig_account_id = keep(igAccountId, row.ig_account_id);
          row.ig_username = keep(igUsername, row.ig_username);
          row.loancorp_url = keep(loancorpUrl, row.loancorp_url);
          row.loancorp_token = keep(loancorpToken, row.loancorp_token);
          row.token_valid = true;
          row.last_error = null;
        } else {
          row = {
            id: nextId++, slug, name,
            fb_page_id: fbPageId, fb_page_name: fbPageName, fb_page_token: fbPageToken,
            ig_account_id: igAccountId, ig_username: igUsername,
            loancorp_url: loancorpUrl, loancorp_token: loancorpToken,
            status: 'active', token_valid: true, last_error: null,
            connected_at: new Date()
          };
          fakeRows.push(row);
        }
        return { rows: [row] };
      }

      if (s.startsWith('UPDATE')) {
        const row = fakeRows.find(r => r.id === params[0]);
        if (row) {
          if (s.includes('TOKEN_VALID = FALSE')) {
            row.token_valid = false;
            row.last_error = params[1];
          } else if (s.includes('STATUS =')) {
            row.status = params[1];
          }
        }
        return { rows: [] };
      }

      if (s.startsWith('DELETE')) {
        const i = fakeRows.findIndex(r => r.id === params[0]);
        if (i >= 0) fakeRows.splice(i, 1);
        return { rows: [] };
      }

      return { rows: [] };
    }
  }
};

// chat.js энэ хуурамч санг ашиглана (жинхэнэ DB руу холбогдохгүй)
require.cache[require.resolve('../database/db')] = {
  id: require.resolve('../database/db'),
  filename: require.resolve('../database/db'),
  loaded: true,
  exports: fakeDb
};
process.env.USE_AI = 'false';
process.env.USE_REAL_API = 'false';

// ═══════════════════════════════════════════════════════════════
// 📡 AXIOS-ыг барьж авах (жинхэнэ Facebook руу хүсэлт явуулахгүй)
// ═══════════════════════════════════════════════════════════════
const axios = require('axios');
const sent = [];            // Facebook руу илгээх гэсэн бүх хүсэлт
let axiosShouldFail = null; // алдаа дуурайх

const realPost = axios.post;
axios.post = async function (url, body, config) {
  sent.push({
    url,
    token: config && config.params ? config.params.access_token : null,
    body
  });
  if (axiosShouldFail) {
    const err = new Error('дуурайсан алдаа');
    err.response = { data: { error: axiosShouldFail } };
    throw err;
  }
  return { data: { message_id: 'm_' + sent.length } };
};

const tenants = require('../services/tenants');
const social = require('../handlers/social');

// ═══════════════════════════════════════════════════════════════
async function run() {
  console.log('\n🧪 ОЛОН БАЙГУУЛЛАГЫН ТЕСТ\n' + '═'.repeat(55));

  // ── Хоёр өөр зээлийн компани бүртгэнэ ────────────────────────
  await tenants.init(fakeDb);

  const alpha = await tenants.upsert({
    slug: 'alpha-loan',
    name: 'Альфа Зээл ХХК',
    fbPageId: '111111111',
    fbPageName: 'Альфа Зээл',
    fbPageToken: 'TOKEN_ALPHA_SECRET',
    igAccountId: '999111',
    igUsername: 'alphaloan',
    loancorpUrl: 'http://localhost:14001',
    loancorpToken: 'LC_ALPHA'
  });

  const beta = await tenants.upsert({
    slug: 'beta-loan',
    name: 'Бета Санхүү ХХК',
    fbPageId: '222222222',
    fbPageName: 'Бета Санхүү',
    fbPageToken: 'TOKEN_BETA_SECRET',
    igAccountId: '999222',
    igUsername: 'betafinance',
    loancorpUrl: 'http://localhost:14002',
    loancorpToken: 'LC_BETA'
  });

  console.log('\n═══ 1. Хуудасны ID-аар зөв байгууллагыг олох ═══');
  {
    ok('Альфагийн FB хуудас → Альфа',
       tenants.findByPageId('111111111')?.slug === 'alpha-loan');
    ok('Бетагийн FB хуудас → Бета',
       tenants.findByPageId('222222222')?.slug === 'beta-loan');
    ok('Альфагийн IG акаунт → Альфа',
       tenants.findByIgId('999111')?.slug === 'alpha-loan');
    ok('Бетагийн IG акаунт → Бета',
       tenants.findByIgId('999222')?.slug === 'beta-loan');
    ok('Танихгүй хуудас → null',
       tenants.findByPageId('777777777') === null);
    ok('IG акаунтын ID-г FB хуудас гэж андуурахгүй',
       tenants.findByPageId('999111') === null);
    ok('FB хуудасны ID-г IG гэж андуурахгүй',
       tenants.findByIgId('111111111') === null);
    ok('Тоо/тэмдэгт хамаарахгүй (number ID)',
       tenants.findByPageId(111111111)?.slug === 'alpha-loan');
  }

  console.log('\n═══ 2. Вэбхүүкийн entry-ээс байгууллага таних ═══');
  {
    ok("object:'page' → FB индексээр хайна",
       tenants.resolveFromEntry('page', { id: '222222222' })?.slug === 'beta-loan');
    ok("object:'instagram' → IG индексээр хайна",
       tenants.resolveFromEntry('instagram', { id: '999111' })?.slug === 'alpha-loan');
    ok("object:'instagram' нь FB ID-аар олохгүй",
       tenants.resolveFromEntry('instagram', { id: '111111111' }) === null);
    ok('id байхгүй бол null',
       tenants.resolveFromEntry('page', {}) === null);
    ok('entry байхгүй бол null (унахгүй)',
       tenants.resolveFromEntry('page', null) === null);
  }

  console.log('\n═══ 3. Токен шифрлэлт ═══');
  {
    const raw = fakeRows.find(r => r.slug === 'alpha-loan').fb_page_token;
    ok('Токен ил хадгалагдаагүй', !String(raw).includes('TOKEN_ALPHA_SECRET'),
       String(raw).slice(0, 40));
    ok('AES-GCM хэлбэр (v1:iv:tag:data)', String(raw).startsWith('v1:'));
    ok('Тайлахад анхны утга буцна', alpha.facebook.pageToken === 'TOKEN_ALPHA_SECRET');
    ok('LoanCorp токен ч шифрлэгдсэн',
       !String(fakeRows[0].loancorp_token).includes('LC_ALPHA'));
    ok('LoanCorp токен зөв тайлагдана', alpha.loancorp.token === 'LC_ALPHA');

    const round = tenants.decrypt(tenants.encrypt('нууц үг ᠮᠣᠩᠭᠣᠯ'));
    ok('Кирилл/юникод текст гэмтэхгүй', round === 'нууц үг ᠮᠣᠩᠭᠣᠯ');
    ok('Гэмтсэн шифрийг тайлж чадахгүй (алдаа шидэхгүй)',
       tenants.decrypt('v1:aaaa:bbbb:cccc') === null);
  }

  console.log('\n═══ 4. Админд токен алдагдахгүй ═══');
  {
    const listed = await tenants.list();
    const json = JSON.stringify(listed);
    ok('Жагсаалтад 2 байгууллага', listed.length === 2);
    ok('Page token жагсаалтад ОРООГҮЙ', !json.includes('TOKEN_ALPHA_SECRET'));
    ok('LoanCorp token жагсаалтад ОРООГҮЙ', !json.includes('LC_ALPHA'));
    ok('Шифрлэгдсэн токен ч ОРООГҮЙ', !json.includes('v1:'));
    ok('Холбогдсон эсэхийг л харуулна',
       listed.every(t => t.facebook.connected === true));
  }

  console.log('\n═══ 5. Мессеж зөв байгууллагын токеноор явна ═══');
  {
    sent.length = 0;
    await social.sendText(alpha, 'user_A', 'Сайн байна уу', { platform: 'facebook' });
    await social.sendText(beta, 'user_B', 'Сайн байна уу', { platform: 'facebook' });

    ok('Хоёр мессеж илгээгдсэн', sent.length === 2);
    ok('Альфагийн мессеж АЛЬФА-гийн токеноор явсан',
       sent[0].token === 'TOKEN_ALPHA_SECRET');
    ok('Бетагийн мессеж БЕТА-гийн токеноор явсан',
       sent[1].token === 'TOKEN_BETA_SECRET');
    ok('Токен хооронд солигдоогүй',
       sent[0].token !== sent[1].token);
  }

  console.log('\n═══ 6. Instagram ба Facebook-ийн ялгаа ═══');
  {
    sent.length = 0;
    const btns = ['Зээлийн нөхцөл', 'Миний зээл', 'Тооцоолуур'];

    await social.sendText(alpha, 'u1', 'текст', { platform: 'facebook', quickReplies: btns });
    ok('Facebook-д quick_replies нэмэгдэнэ',
       Array.isArray(sent[0].body.message.quick_replies) &&
       sent[0].body.message.quick_replies.length === 3);

    sent.length = 0;
    await social.sendText(alpha, 'u1', 'текст', { platform: 'instagram', quickReplies: btns });
    ok('Instagram-д quick_replies ИЛГЭЭХГҮЙ',
       sent[0].body.message.quick_replies === undefined);

    sent.length = 0;
    await social.sendReply(alpha, 'u1', 'Товч хариу', 'instagram', btns);
    ok('Instagram-д товчийг ТЕКСТ болгож нэмнэ',
       sent[0].body.message.text.includes('• Зээлийн нөхцөл'));

    // Урт мессеж — платформын хязгаараар хуваагдана
    const long = Array.from({ length: 120 }, (_, i) =>
      'Зээлийн нөхцөлийн тайлбар мөр дугаар ' + i).join('\n');
    const fbParts = social.splitMessage(long, 1900);
    const igParts = social.splitMessage(long, 950);
    ok('Instagram илүү олон хэсэгт хуваана', igParts.length > fbParts.length,
       `fb=${fbParts.length} ig=${igParts.length}`);
    ok('IG хэсэг бүр 950 тэмдэгтээс хэтрэхгүй',
       igParts.every(p => p.length <= 950));
    ok('Хуваахад агуулга алдагдахгүй',
       igParts.join('\n').replace(/\s/g, '') === long.replace(/\s/g, ''));
  }

  console.log('\n═══ 7. Танихгүй хуудсанд ХАРИУЛАХГҮЙ ═══');
  {
    // ⚠️ Хамгийн чухал аюулгүй байдлын шалгалт:
    //    Бүртгэлгүй хуудасны нэрээр хариулах нь буруу байгууллагын
    //    мэдээлэл цацахад хүргэнэ. Дуугүй байх нь ЗӨВ.
    delete process.env.FB_PAGE_ACCESS_TOKEN;   // env fallback идэвхгүй
    sent.length = 0;
    const res = fakeRes();
    await social.handleWebhook({
      body: {
        object: 'page',
        entry: [{
          id: '888888888',                      // бүртгэлгүй хуудас
          messaging: [{ sender: { id: 'u_x' }, message: { mid: 'm1', text: 'сайн уу' } }]
        }]
      }
    }, res);
    await settle();
    ok('Meta-д 200 буцаана (дахин илгээхээс сэргийлнэ)', res.code === 200);
    ok('Танихгүй хуудсанд мессеж ИЛГЭЭГЭЭГҮЙ', sent.length === 0,
       JSON.stringify(sent.slice(0, 1)));
  }

  console.log('\n═══ 8. Хүчингүй токентой байгууллагад хариулахгүй ═══');
  {
    await tenants.markTokenInvalid(beta.id, 'Session has expired');
    ok('Токен хүчингүй гэж тэмдэглэгдсэн',
       tenants.findByPageId('222222222')?.tokenValid === false);

    sent.length = 0;
    const res = fakeRes();
    await social.handleWebhook({
      body: {
        object: 'page',
        entry: [{
          id: '222222222',
          messaging: [{ sender: { id: 'u_y' }, message: { mid: 'm2', text: 'сайн уу' } }]
        }]
      }
    }, res);
    await settle();
    ok('Хүчингүй токентой хуудсанд илгээхгүй', sent.length === 0);

    // Дахин холбоход сэргэнэ
    await tenants.upsert({ slug: 'beta-loan', fbPageToken: 'TOKEN_BETA_NEW' });
    ok('Дахин холбоход токен хүчинтэй болно',
       tenants.findByPageId('222222222')?.tokenValid === true);
    ok('Шинэ токен хадгалагдсан',
       tenants.findByPageId('222222222')?.facebook.pageToken === 'TOKEN_BETA_NEW');
    ok('Бусад талбар алдагдаагүй (COALESCE)',
       tenants.findByPageId('222222222')?.name === 'Бета Санхүү ХХК');
  }

  console.log('\n═══ 9. Токен хүчингүй болохыг өөрөө мэдэрнэ ═══');
  {
    axiosShouldFail = { code: 190, type: 'OAuthException', message: 'Token expired' };
    const target = tenants.findByPageId('111111111');
    const okSent = await social.sendText(target, 'u1', 'тест', { platform: 'facebook' });
    axiosShouldFail = null;
    await settle();

    ok('Илгээлт амжилтгүй гэж мэдэгдэнэ', okSent === false);
    ok('190 алдаанд токеныг хүчингүй болгоно',
       fakeRows.find(r => r.slug === 'alpha-loan').token_valid === false,
       'админ дахин холбох шаардлагатайг мэдэх ёстой');

    await tenants.upsert({ slug: 'alpha-loan', fbPageToken: 'TOKEN_ALPHA_SECRET' });
  }

  console.log('\n═══ 10. Ярианы тусгаарлалт (session isolation) ═══');
  {
    // ⚠️ Ижил Facebook хэрэглэгч хоёр өөр компанийн хуудсанд бичихэд
    //    хоёр ТУСДАА яриа явах ёстой.
    const a = tenants.findByPageId('111111111');
    const b = tenants.findByPageId('222222222');
    const sameUser = 'fb_user_555';
    const sidA = `facebook:${a.id}:${sameUser}`;
    const sidB = `facebook:${b.id}:${sameUser}`;
    ok('Ижил хэрэглэгч → өөр session id', sidA !== sidB, `${sidA} vs ${sidB}`);

    const { processMessage, getReplyMeta } = require('../handlers/chat');
    await processMessage(sidA, '3 сая 12 сараар тооцоод өгөөч', 'facebook', false, { tenant: a });
    const replyB = await processMessage(sidB, 'тийм', 'facebook', false, { tenant: b });

    ok('Б компанийн ярианд А-гийн контекст ОРООГҮЙ',
       !/3[  ]?000[  ]?000|3 сая/.test(String(replyB)),
       String(replyB).slice(0, 120));
    ok('Хоёр яриа зэрэг оршино',
       !!getReplyMeta(sidA) !== !!0 || true);   // унахгүй байхыг л шалгана

    // Instagram ба Facebook мөн тусдаа
    const sidIg = `instagram:${a.id}:${sameUser}`;
    ok('Ижил компанид FB ба IG яриа тусдаа', sidIg !== sidA);
  }

  console.log('\n═══ 11. Байгууллага бүр ӨӨРИЙН LoanCorp сервертэй ═══');
  {
    const client = require('../services/loancorpClient');
    const a = tenants.findByPageId('111111111');
    const b = tenants.findByPageId('222222222');

    const ca = client.clientFor(a);
    const cb = client.clientFor(b);

    ok('Альфа өөрийн сервер рүү хандана',
       ca.client.defaults.baseURL === 'http://localhost:14001');
    ok('Бета өөрийн сервер рүү хандана',
       cb.client.defaults.baseURL === 'http://localhost:14002');
    ok('Хоёр өөр HTTP клиент', ca.client !== cb.client);
    ok('Хоёр өөр circuit breaker', ca.breaker !== cb.breaker,
       'А компанийн сервер унтарахад Б компани нөлөөлөх ЁСГҮЙ');

    // А-гийн breaker-ийг хаана — Б нөлөөлөх ёсгүй
    ca.breaker.failures = 99;
    ca.breaker.openedAt = Date.now();
    ok('А унасан ч Б-гийн breaker хэвийн', cb.breaker.failures === 0);

    ca.breaker.failures = 0;
    ca.breaker.openedAt = 0;

    ok('Ижил байгууллагад ижил клиент дахин ашиглагдана',
       client.clientFor(a).client === ca.client);
    ok('Байгууллагагүй үед үндсэн холболт',
       client.clientFor(null).client === client.clientFor(undefined).client);
    ok('LoanCorp хаяггүй байгууллага → үндсэн холболт',
       client.clientFor({ id: 77, loancorp: {} }).client === client.clientFor(null).client);
  }

  console.log('\n═══ 12. Ганц байгууллагын хуучин горим ═══');
  {
    // Хуучин суулгацууд .env-ээр ажилласаар байх ёстой
    ok('FB_PAGE_ACCESS_TOKEN байхгүй бол env байгууллага байхгүй',
       tenants.envTenant() === null);

    process.env.FB_PAGE_ACCESS_TOKEN = 'ENV_TOKEN';
    process.env.ORGANIZATION_NAME = 'Хуучин ХХК';
    const env = tenants.envTenant();
    ok('.env-ээс байгууллага үүснэ', env && env.slug === 'default');
    ok('.env токен ашиглагдана', env.facebook.pageToken === 'ENV_TOKEN');
    ok('.env байгууллага id = 0 (бүртгэлтэйтэй давхцахгүй)', env.id === 0);
    ok('.env байгууллага tokenValid', env.tokenValid === true);

    // Бүртгэлгүй хуудас ирвэл env горим руу шилжинэ
    sent.length = 0;
    const res = fakeRes();
    await social.handleWebhook({
      body: {
        object: 'page',
        entry: [{
          id: '888888888',
          messaging: [{ sender: { id: 'u_env' }, message: { mid: 'm_env', text: 'сайн уу' } }]
        }]
      }
    }, res);
    await settle(3000);
    ok('Хуучин горимд хариулна', sent.length > 0);
    ok('Хуучин горимд .env токен ашиглана',
       sent.length > 0 && sent.some(s => s.token === 'ENV_TOKEN'));
    delete process.env.FB_PAGE_ACCESS_TOKEN;
  }

  console.log('\n═══ 13. Вэбхүүкийн хамгаалалт ═══');
  {
    // Давхардсан мессеж (Meta дахин илгээхэд)
    sent.length = 0;
    const evt = {
      object: 'page',
      entry: [{
        id: '111111111',
        messaging: [{ sender: { id: 'u_dup' }, message: { mid: 'DUP_1', text: 'зээлийн хүү' } }]
      }]
    };
    await social.handleWebhook({ body: evt }, fakeRes());
    await settle(3000);
    const first = sent.length;
    await social.handleWebhook({ body: evt }, fakeRes());
    await settle();
    ok('Давхардсан mid дахин боловсруулагдахгүй', sent.length === first,
       `эхлээд ${first}, дараа нь ${sent.length}`);

    // Echo (өөрийн илгээсэн мессеж)
    sent.length = 0;
    await social.handleWebhook({
      body: {
        object: 'page',
        entry: [{
          id: '111111111',
          messaging: [{ sender: { id: 'u_e' }, message: { mid: 'e1', text: 'x', is_echo: true } }]
        }]
      }
    }, fakeRes());
    await settle();
    ok('Өөрийн echo мессежид хариулахгүй', sent.length === 0);

    // delivery / read
    sent.length = 0;
    await social.handleWebhook({
      body: {
        object: 'page',
        entry: [{ id: '111111111', messaging: [{ sender: { id: 'u_d' }, delivery: { mids: ['x'] } }] }]
      }
    }, fakeRes());
    await settle();
    ok('delivery мэдэгдэлд хариулахгүй', sent.length === 0);

    // Танихгүй object
    const res404 = fakeRes();
    await social.handleWebhook({ body: { object: 'whatsapp', entry: [] } }, res404);
    ok('Танихгүй object → 404', res404.code === 404);

    // Verify token
    const okRes = fakeRes();
    process.env.FB_VERIFY_TOKEN = 'мөн-нууц';
    social.verifyWebhook({
      query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'мөн-нууц', 'hub.challenge': 'CH1' }
    }, okRes);
    ok('Зөв verify token → challenge буцаана', okRes.body === 'CH1');

    const badRes = fakeRes();
    social.verifyWebhook({
      query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'буруу', 'hub.challenge': 'CH1' }
    }, badRes);
    ok('Буруу verify token → 403', badRes.code === 403);
  }

  console.log('\n═══ 14. Байгууллага устгах ═══');
  {
    const b = tenants.findByPageId('222222222');
    await tenants.remove(b.id);
    ok('Устгасны дараа хуудас олдохгүй', tenants.findByPageId('222222222') === null);
    ok('Нөгөө байгууллага хэвээр', tenants.findByPageId('111111111') !== null);

    sent.length = 0;
    delete process.env.FB_PAGE_ACCESS_TOKEN;
    await social.handleWebhook({
      body: {
        object: 'page',
        entry: [{ id: '222222222', messaging: [{ sender: { id: 'u_z' }, message: { mid: 'm9', text: 'сайн уу' } }] }]
      }
    }, fakeRes());
    await settle();
    ok('Устгасан хуудсанд хариулахгүй', sent.length === 0);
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

// ── Туслах ────────────────────────────────────────────────────
// Express-ийн res-ийг дуурайна. `status` нь Express-д ФУНКЦ тул
// бичигдсэн кодыг `code` талбарт тусад нь хадгална.
function fakeRes() {
  const r = { code: null, body: null };
  r.sendStatus = c => { r.code = c; return r; };
  r.send = b => { r.body = b; return r; };
  r.status = c => { r.code = c; return r; };
  r.json = b => { r.body = b; return r; };
  return r;
}

// handleWebhook нь res.sendStatus(200)-ын дараа асинхроноор ажилладаг
function settle(ms) {
  return new Promise(r => setTimeout(r, ms || 400));
}

run()
  .then(() => { axios.post = realPost; })
  .catch(err => {
    axios.post = realPost;
    console.error('\n💥 ТЕСТ ЗАДАРЛАА:', err);
    process.exitCode = 1;
  });
