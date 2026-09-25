// ═══════════════════════════════════════════════════════════════
// 🔗 LOANCORP CLIENT — зээлийн газрын системтэй холбогдох давхарга
// ═══════════════════════════════════════════════════════════════
//
// Энэ файл бол chatbotAI ⇄ loanCorpAPI хоёрын ГАНЦ холбоос.
// Chatbot хэрэглэгчтэй ярьж байхад ард нь энэ давхарга компанийн
// сервер рүү хандаж бодит өгөгдөл авчирна.
//
// ───────────────────────────────────────────────────────────────
// 🛠️ ЮУ ЗАСАГДСАН БЭ (өмнөх хувилбартай харьцуулбал)
//
// 1️⃣ АЛДААГ ЗАЛГИДАГ БАЙСАН → одоо ялгаж хэлнэ
//    Өмнө: getCustomerLoans() алдаа гарвал [] буцаадаг байв.
//    Үр дагавар: LoanCorp унтарсан үед chatbot хэрэглэгчид
//    "Та манай харилцагч БИШ байна" гэж ХУДАЛ хэлдэг байсан.
//    Одоо: алдааг төрлөөр нь ялгаж шиднэ → chatbot "систем түр
//    завгүй байна" гэж ҮНЭНЭЭР хэлнэ.
//
// 2️⃣ ДАХИН ОРОЛДОХГҮЙ БАЙСАН → одоо ухаалаг retry
//    Түр зуурын сүлжээний алдаа (ECONNRESET, 502, timeout) нэг
//    удаагийн бүтэлгүйтэлд хэрэглэгч алддаг байв. Одоо GET-үүдийг
//    2 удаа дахин оролдоно (exponential backoff).
//
// 3️⃣ ДАВХАР БҮРТГЭЛИЙН ЭРСДЭЛ → Idempotency-Key
//    Retry нэмэхэд "сунгалт хоёр удаа бүртгэгдэх" эрсдэл үүснэ.
//    Тиймээс POST бүрт давтагдашгүй түлхүүр илгээнэ. LoanCorp тал
//    (services/idempotency.js) түүнийг санаж давхардлыг зогсооно.
//
// 4️⃣ БҮХ ХҮСЭЛТ 10 СЕКУНД ХҮЛЭЭДЭГ БАЙСАН → үүрэгт тохирсон хугацаа
//    Чат дундах хайлт 5 секундээс удаах ёсгүй (хэрэглэгч хүлээнэ),
//    PDF татахад 30 секунд ч болно.
//
// 5️⃣ УНТАРСАН СИСТЕМИЙГ ДАХИН ДАХИН ТОНШДОГ БАЙСАН → circuit breaker
//    LoanCorp унтарсан үед мессеж бүр 10 секунд гацдаг байв.
//    Одоо дараалсан алдааны дараа хэсэг хугацаанд ШУУД "завгүй" гэж
//    хариулна — хэрэглэгч хүлээхгүй, сервер ч амрана.
// ═══════════════════════════════════════════════════════════════

const axios = require('axios');
const crypto = require('crypto');

const API_URL = process.env.LOANCORP_API_URL || 'http://localhost:4000';
const API_TOKEN = process.env.LOANCORP_API_TOKEN;

// ── Хугацааны хязгаар (үүргээс хамаарна) ───────────────────────
const TIMEOUTS = {
  chat: parseInt(process.env.LOANCORP_TIMEOUT_MS) || 5000,   // хэрэглэгч хүлээж байгаа
  background: 15000,                                         // sync, тайлан
  download: 30000                                            // PDF
};

const client = axios.create({
  baseURL: API_URL,
  headers: {
    'Authorization': `Bearer ${API_TOKEN}`,
    'Content-Type': 'application/json'
  },
  timeout: TIMEOUTS.chat
});

// ═══════════════════════════════════════════════════════════════
// 1️⃣ АЛДААНЫ ТӨРӨЛ
// ═══════════════════════════════════════════════════════════════
// chat.js эдгээрийг ялгаж, хэрэглэгчид ЗӨВ мессеж харуулна:
//   not_found   → "Та манай харилцагч биш байна"
//   unavailable → "Систем түр завгүй байна"  (ГОМДООХГҮЙ!)

class LoanCorpError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'LoanCorpError';
    this.code = code;           // not_found | unavailable | timeout | auth | bad_request
    this.cause = cause;
    this.retryable = code === 'unavailable' || code === 'timeout';
  }
}

function classify(err) {
  if (err instanceof LoanCorpError) return err;

  const status = err.response?.status;

  if (err.code === 'ECONNABORTED' || /timeout/i.test(err.message || '')) {
    return new LoanCorpError('timeout', 'LoanCorp хариу өгөхгүй байна', err);
  }
  if (!err.response) {
    // Холболт огт тогтоогүй (унтарсан, DNS, сүлжээ тасарсан)
    return new LoanCorpError('unavailable', 'LoanCorp системтэй холбогдож чадсангүй', err);
  }
  if (status === 404) {
    return new LoanCorpError('not_found', 'Олдсонгүй', err);
  }
  if (status === 401 || status === 403) {
    return new LoanCorpError('auth', 'LoanCorp API түлхүүр буруу эсвэл эрх хүрэхгүй', err);
  }
  if (status === 409) {
    return new LoanCorpError('conflict', 'Ижил хүсэлт боловсрогдож байна', err);
  }
  if (status >= 500) {
    return new LoanCorpError('unavailable', 'LoanCorp серверийн алдаа', err);
  }
  return new LoanCorpError('bad_request', err.response?.data?.error || err.message, err);
}

// ═══════════════════════════════════════════════════════════════
// 2️⃣ CIRCUIT BREAKER — унтарсан системийг тоншихоо болих
// ═══════════════════════════════════════════════════════════════
// Гурван дараалсан алдааны дараа 30 секунд "тасалсан" төлөвт орно.
// Тэр хугацаанд хүсэлт илгээхгүй, шууд unavailable гэж хариулна.
// Ингэснээр:
//   • Хэрэглэгч мессеж бүрт 5 секунд хүлээхгүй (шууд хариу авна)
//   • Унтарсан сервер нэмэлт ачаалал авахгүй (сэргэхэд амар)

const breaker = {
  failures: 0,
  openedAt: 0,
  threshold: parseInt(process.env.LOANCORP_BREAKER_THRESHOLD) || 3,
  cooldownMs: parseInt(process.env.LOANCORP_BREAKER_COOLDOWN_MS) || 30000,
  lastError: null
};

function breakerIsOpen(b) {
  b = b || breaker;
  if (b.failures < b.threshold) return false;
  if (Date.now() - b.openedAt > b.cooldownMs) {
    // Хөргөх хугацаа дууслаа — нэг оролдлого өгч үзнэ (half-open)
    b.failures = b.threshold - 1;
    return false;
  }
  return true;
}

function breakerSuccess(b) {
  b = b || breaker;
  if (b.failures > 0) {
    console.log(`✅ LoanCorp холболт сэргэлээ${b.label ? ' [' + b.label + ']' : ''}`);
  }
  b.failures = 0;
  b.lastError = null;
}

function breakerFailure(err, b) {
  b = b || breaker;
  b.failures++;
  b.lastError = err.message;
  if (b.failures === b.threshold) {
    b.openedAt = Date.now();
    console.error(
      `🔌 LoanCorp холболт тасарлаа${b.label ? ' [' + b.label + ']' : ''} ` +
      `(${b.threshold} удаа дараалан алдаа). ` +
      `${b.cooldownMs / 1000} секунд шууд "завгүй" гэж хариулна.`
    );
  }
}

// ⚙️ Ажиллах үед хаяг/түлхүүрийг солих
// Хэрэгтэй тохиолдол:
//   • Тест (хуурамч сервер рүү чиглүүлэх)
//   • Ирээдүйд олон байгууллагыг нэг instance-аар үйлчлэх
//   • Сервер шилжсэн үед дахин асаалгүйгээр залгах
function setBaseUrl(url, token) {
  if (url) client.defaults.baseURL = url;
  if (token) client.defaults.headers['Authorization'] = `Bearer ${token}`;
  // Шинэ хаяг руу цэвэр эхлэл — хуучин холболтын алдаа шилжихгүй
  breaker.failures = 0;
  breaker.lastError = null;
  return client.defaults.baseURL;
}

// Гадна харуулах төлөв (admin dashboard, /health)
function connectionState() {
  return {
    healthy: breaker.failures === 0,
    open: breakerIsOpen(),
    consecutiveFailures: breaker.failures,
    lastError: breaker.lastError,
    cooldownRemainingMs: breakerIsOpen()
      ? Math.max(0, breaker.cooldownMs - (Date.now() - breaker.openedAt))
      : 0
  };
}

// ═══════════════════════════════════════════════════════════════
// 🏢 ОЛОН БАЙГУУЛЛАГА — тус бүрд ӨӨРИЙН холболт
// ═══════════════════════════════════════════════════════════════
//
// Байгууллага бүр ӨӨРИЙН LoanCorp сервер, өгөгдлийн сантай.
// Тиймээс байгууллага тус бүрд тусдаа axios клиент, тусдаа
// circuit breaker хэрэгтэй:
//
//   • А компанийн сервер унтарахад Б компани нөлөөлөх ЁСГҮЙ
//   • А компанийн токеноор Б компанийн өгөгдөл авах БОЛОМЖГҮЙ
//
const tenantClients = new Map();   // tenant.id → { client, breaker }

function clientFor(tenant) {
  // Байгууллага заагаагүй, эсвэл өөрийн сервергүй бол үндсэн холболт
  if (!tenant || !tenant.loancorp || !tenant.loancorp.url) {
    return { client, breaker };
  }

  const key = tenant.id != null ? String(tenant.id) : tenant.loancorp.url;
  let entry = tenantClients.get(key);

  // Хаяг/токен өөрчлөгдсөн бол дахин үүсгэнэ
  if (entry && entry.url === tenant.loancorp.url && entry.token === tenant.loancorp.token) {
    return entry;
  }

  entry = {
    url: tenant.loancorp.url,
    token: tenant.loancorp.token,
    client: axios.create({
      baseURL: tenant.loancorp.url,
      headers: {
        'Authorization': `Bearer ${tenant.loancorp.token}`,
        'Content-Type': 'application/json'
      },
      timeout: TIMEOUTS.chat
    }),
    // Байгууллага бүрд ТУСДАА circuit breaker
    breaker: {
      failures: 0, openedAt: 0,
      threshold: breaker.threshold,
      cooldownMs: breaker.cooldownMs,
      lastError: null,
      label: tenant.slug || tenant.name || key
    }
  };
  tenantClients.set(key, entry);
  return entry;
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ХҮСЭЛТ ИЛГЭЭГЧ (retry + breaker)
// ═══════════════════════════════════════════════════════════════

const sleep = ms => new Promise(r => setTimeout(r, ms));

// opts: { retries, timeout, skipBreaker, tenant }
async function request(config, opts = {}) {
  const retries = opts.retries != null ? opts.retries : 0;
  const timeout = opts.timeout || TIMEOUTS.chat;

  // 🏢 Байгууллагын өөрийн холболт (байхгүй бол үндсэн)
  const conn = clientFor(opts.tenant);
  const activeClient = conn.client;
  const activeBreaker = conn.breaker;

  if (!opts.skipBreaker && breakerIsOpen(activeBreaker)) {
    throw new LoanCorpError(
      'unavailable',
      'LoanCorp түр хүртээмжгүй байна (холболт тасарсан)'
    );
  }

  let lastErr = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await activeClient.request({ ...config, timeout });
      breakerSuccess(activeBreaker);
      return res;
    } catch (rawErr) {
      const err = classify(rawErr);
      lastErr = err;

      // 404 бол "алдаа" биш — хайсан зүйл байхгүй гэсэн үг. Дахин
      // оролдох утгагүй бөгөөд circuit breaker-т тоологдох ёсгүй.
      if (err.code === 'not_found' || err.code === 'bad_request' ||
          err.code === 'auth' || err.code === 'conflict') {
        throw err;
      }

      breakerFailure(err, activeBreaker);

      if (attempt < retries) {
        // Exponential backoff: 300ms → 900ms
        const delay = 300 * Math.pow(3, attempt);
        console.warn(
          `⏳ LoanCorp дахин оролдоно (${attempt + 1}/${retries}) ${delay}ms дараа: ${err.message}`
        );
        await sleep(delay);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

// Давтагдашгүй түлхүүр — POST бүрт нэг удаа үүсгэнэ.
// Дахин оролдлого ИЖИЛ түлхүүр ашиглана → давхар бүртгэл үүсэхгүй.
function newIdempotencyKey(prefix) {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ ХАРИЛЦАГЧ ХАЙХ
// ═══════════════════════════════════════════════════════════════
async function searchCustomer(query, tenant) {
  try {
    const res = await request(
      { method: 'get', url: '/api/customers/search', params: { q: query } },
      { retries: 2, tenant }
    );
    return res.data.customer;
  } catch (err) {
    if (err.code === 'not_found') return null;   // хайлт хоосон — алдаа биш
    console.error('LoanCorp хайлт алдаа:', err.code, err.message);
    throw err;
  }
}

// ═══════════════════════════════════════════════════════════════
// 5️⃣ ЗЭЭЛИЙН МЭДЭЭЛЭЛ
// ═══════════════════════════════════════════════════════════════
async function getCustomerLoans(customerId, tenant) {
  // ⚠️ ЭНД БАЙСАН АЛДАА: өмнө нь `catch → return []` хийдэг байв.
  //    Тиймээс LoanCorp зээлийн жагсаалтыг өгч чадахгүй болоход
  //    chatbot "зээл байхгүй" → "та харилцагч биш" гэж дүгнэдэг
  //    байсан. Бодит харилцагчийг гомдоох хамгийн муу алдаа.
  //    Одоо алдааг дээшээ шидэж, chatbot "систем завгүй" гэж хэлнэ.
  const res = await request(
    { method: 'get', url: `/api/loans/customer/${encodeURIComponent(customerId)}` },
    { retries: 2, tenant }
  );
  return res.data.loans || [];
}

async function getLoanDetails(loanNumber, tenant) {
  try {
    const res = await request(
      { method: 'get', url: `/api/loans/${encodeURIComponent(loanNumber)}` },
      { retries: 2, tenant }
    );
    return res.data.loan;
  } catch (err) {
    if (err.code === 'not_found') return null;
    console.error('LoanCorp зээлийн дэлгэрэнгүй алдаа:', err.code, err.message);
    return null;   // дэлгэрэнгүй авч чадаагүй ч жагсаалтын мэдээлэл бий
  }
}

// ═══════════════════════════════════════════════════════════════
// 6️⃣ ХҮСЭЛТ ИЛГЭЭХ (бичих үйлдэл — Idempotency-Key заавал)
// ═══════════════════════════════════════════════════════════════
// Бичих үйлдлийг дахин оролдох нь ЭРСДЭЛТЭЙ. Гэхдээ Idempotency-Key
// байгаа тул LoanCorp давхардлыг таньж зогсооно — иймд аюулгүйгээр
// 1 удаа дахин оролдоно.

async function submitWrite(url, data, keyPrefix, errorMessage, tenant) {
  const idempotencyKey = newIdempotencyKey(keyPrefix);
  try {
    const res = await request(
      {
        method: 'post',
        url,
        data: { ...data, source: 'chatbot' },
        headers: { 'Idempotency-Key': idempotencyKey }
      },
      { retries: 1, timeout: TIMEOUTS.background, tenant }
    );
    return res.data;
  } catch (err) {
    console.error(`LoanCorp ${keyPrefix} алдаа:`, err.code, err.message);
    throw new LoanCorpError(err.code, errorMessage, err);
  }
}

async function submitExtension(data, tenant) {
  return submitWrite('/api/transactions/extension', data, 'ext',
    'Сунгалтын хүсэлт илгээж чадсангүй', tenant);
}

async function submitClosure(data, tenant) {
  // ⚠️ `closed_early` талбарыг LoanCorp тал уншдаггүй байсан (2026-08
  //    засвар). Одоо хоёр тал зөв дамжуулж, хадгална.
  return submitWrite('/api/transactions/closure', data, 'cls',
    'Хаах хүсэлт илгээж чадсангүй', tenant);
}

async function submitApplication(data, tenant) {
  return submitWrite('/api/transactions/application', data, 'app',
    'Хүсэлт илгээж чадсангүй', tenant);
}

// ═══════════════════════════════════════════════════════════════
// 🏛️ БАЙГУУЛЛАГЫН ПАСПОРТ (өөрийгөө тохируулахад)
// ═══════════════════════════════════════════════════════════════
// Тухайн байгууллагын БОДИТ бүтээгдэхүүн, хүү, дүн, данс.
// services/orgProfile.js үүнийг аваад мэдлэгийн санг шинэчилнэ.
async function getOrganizationProfile(fresh, tenant) {
  const res = await request(
    { method: 'get', url: '/api/organization', params: fresh ? { fresh: '1' } : {} },
    { retries: 1, timeout: TIMEOUTS.background, tenant }
  );
  return res.data;
}

// ═══════════════════════════════════════════════════════════════
// 7️⃣ СТАТИСТИК (админ самбар — алдаа гарвал хоосон буцаана)
// ═══════════════════════════════════════════════════════════════
async function getApiStats() {
  try {
    const res = await request({ method: 'get', url: '/api/stats' },
      { retries: 1, timeout: TIMEOUTS.background });
    return res.data.stats;
  } catch (err) {
    console.error('LoanCorp статистик алдаа:', err.code, err.message);
    return null;
  }
}

async function getCustomerStats() {
  try {
    const res = await request({ method: 'get', url: '/api/customers/stats' },
      { retries: 1, timeout: TIMEOUTS.background });
    return res.data.stats;
  } catch (err) {
    console.error('LoanCorp харилцагчийн статистик алдаа:', err.code, err.message);
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════
// 8️⃣ ИДЭВХТЭЙ/ХЭТЭРСЭН ЗЭЭЛҮҮД (Excel экспортод, хуудаслан)
// ═══════════════════════════════════════════════════════════════
// Сая гаруй мөр байсан ч санах ойд бүгдийг зэрэг ачаалахгүй —
// хуудас бүрийг ирэх үед нь excel.js шууд бичээд гаргана.
const LOAN_PAGE_SIZE = 500;
const LOAN_MAX_PAGES = 20000;   // аюулгүйн хязгаар: 10 сая мөр

async function* iterateLoanPages(endpoint) {
  let page = 1;
  let pagesFetched = 0;

  while (true) {
    let response;
    try {
      response = await request(
        { method: 'get', url: endpoint, params: { page, limit: LOAN_PAGE_SIZE } },
        { retries: 2, timeout: TIMEOUTS.background }
      );
    } catch (err) {
      if (pagesFetched === 0) {
        console.error(`LoanCorp алдаа (${endpoint}):`, err.code, err.message);
        throw new LoanCorpError(err.code,
          'LoanCorp-оос зээлийн жагсаалт татаж чадсангүй', err);
      }
      // Хэдэн хуудас амжилттай ирсний дараа тасарвал дутуу ч гэсэн
      // татсанаа өгье — бүрэн бус тайлан нь хоосон тайлангаас дээр
      console.error(
        `LoanCorp алдаа (${endpoint}), ${page}-р хуудаснаас цааш зогслоо:`, err.message
      );
      return;
    }

    const body = response.data || {};
    const batch = Array.isArray(body.loans) ? body.loans
      : Array.isArray(body.data) ? body.data
      : Array.isArray(body) ? body
      : [];

    if (batch.length === 0) return;
    yield batch;
    pagesFetched++;

    const hasMore = typeof body.hasMore === 'boolean'
      ? body.hasMore
      : batch.length === LOAN_PAGE_SIZE;
    if (!hasMore || pagesFetched >= LOAN_MAX_PAGES) return;
    page++;
  }
}

function iterateAllActiveLoans() {
  return iterateLoanPages('/api/loans/active');
}

function iterateAllOverdueLoans() {
  return iterateLoanPages('/api/loans/overdue');
}

// ═══════════════════════════════════════════════════════════════
// 9️⃣ ЗЭЭЛИЙН БАРИМТУУД (гэрээ, эргэн төлөлтийн хуваарь)
// ═══════════════════════════════════════════════════════════════
async function getLoanDocuments(loanNumber, tenant) {
  try {
    const res = await request(
      { method: 'get', url: `/api/loans/${encodeURIComponent(loanNumber)}/documents` },
      { retries: 1, tenant }
    );
    return res.data.documents || [];
  } catch (err) {
    console.error('LoanCorp баримтын жагсаалт алдаа:', err.code, err.message);
    return [];
  }
}

// PDF-ийг Buffer болгож татна (FB attachment upload-д хэрэгтэй)
async function downloadLoanDocument(loanNumber, type, tenant) {
  const res = await request(
    {
      method: 'get',
      url: `/api/loans/${encodeURIComponent(loanNumber)}/documents/${encodeURIComponent(type)}`,
      responseType: 'arraybuffer'
    },
    { retries: 1, timeout: TIMEOUTS.download, tenant }
  );
  return Buffer.from(res.data);
}

// ═══════════════════════════════════════════════════════════════
// 🔟 SYNC — баталгаажсан транзакцуудыг татах
// ═══════════════════════════════════════════════════════════════
// type: 'extension' | 'closure' | 'application'
async function getApprovedTransactions(type, since = null) {
  try {
    const params = { status: 'approved' };
    if (since) params.since = since;
    const res = await request(
      { method: 'get', url: `/api/transactions/${encodeURIComponent(type)}`, params },
      { retries: 2, timeout: TIMEOUTS.background }
    );
    return res.data.transactions || [];
  } catch (err) {
    console.error(`LoanCorp sync алдаа (${type}):`, err.code, err.message);
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════
// ❤️ ЭРҮҮЛ МЭНДИЙН ШАЛГАЛТ
// ═══════════════════════════════════════════════════════════════
// LoanCorp-ийн /health нь DB хүртэл шалгадаг тул үүнийг эхэлж
// оролдоод, хуучин хувилбарт байхгүй бол `/` руу шилжинэ.
async function healthCheck() {
  try {
    const res = await request({ method: 'get', url: '/health' },
      { retries: 0, timeout: 3000, skipBreaker: true });
    return { ok: true, data: res.data, connection: connectionState() };
  } catch (err) {
    if (err.code === 'not_found' || err.code === 'bad_request') {
      // Хуучин LoanCorp — /health байхгүй, үндсэн хаягаар шалгана
      try {
        const res = await request({ method: 'get', url: '/' },
          { retries: 0, timeout: 3000, skipBreaker: true });
        return { ok: true, data: res.data, connection: connectionState() };
      } catch (e2) {
        return { ok: false, error: e2.message, code: e2.code, connection: connectionState() };
      }
    }
    return { ok: false, error: err.message, code: err.code, connection: connectionState() };
  }
}

module.exports = {
  searchCustomer,
  getCustomerLoans,
  getLoanDetails,
  submitExtension,
  submitClosure,
  submitApplication,
  getApiStats,
  getCustomerStats,
  getApprovedTransactions,
  iterateAllActiveLoans,
  iterateAllOverdueLoans,
  getLoanDocuments,
  downloadLoanDocument,
  healthCheck,
  getOrganizationProfile,
  setBaseUrl,
  // Шинэ: холболтын төлөв, алдааны төрөл
  connectionState,
  clientFor,
  LoanCorpError,
  TIMEOUTS,
  // тестэд
  _breaker: breaker
};
