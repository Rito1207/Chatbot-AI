// ═══════════════════════════════════════════════════════════════
// 🌐 REST/HTTP ХОЛБОГЧ — ЯМАР Ч ХЭЛЭЭР БИЧСЭН API-ТАЙ
// ═══════════════════════════════════════════════════════════════
//
// Энэ холбогч дараах бүх системтэй ажиллана:
//
//   PHP (Laravel)   GET  /api/clients?search=99112233  → {"data":[...]}
//   C# (.NET)       POST /Service.asmx  (SOAP)         → <Envelope>…
//   Java (Spring)   GET  /v1/loans/{id}                → {"content":[...]}
//   Python (Django) GET  /api/loans/?customer=5        → {"results":[...]}
//   Go (Gin)        GET  /loans?cid=5                  → [...]
//   Node/Express    GET  /api/loans/customer/5         → {"loans":[...]}
//
// Ямар хэлээр бичигдсэн нь ХАМААРАЛГҮЙ. Чухал нь:
//   1. Ямар хаяг руу, ямар аргаар хандах вэ  → `endpoints`
//   2. Хэрхэн нэвтрэх вэ                      → `auth`
//   3. Хариултын аль хэсэгт өгөгдөл байгаа вэ → `resultPath`
//   4. Талбарын нэрс хэрхэн таарах вэ         → `map`
//
// Эдгээрийг ТОХИРГООГООР заана — код өөрчлөх шаардлагагүй.
// ═══════════════════════════════════════════════════════════════

const axios = require('axios');
const crypto = require('crypto');
const mapping = require('./mapping');
const xmlLib = require('./xml');
const schema = require('./schema');

// ═══════════════════════════════════════════════════════════════
// АНХДАГЧ ХАЯГУУД — байгууллага заагаагүй бол эдгээрийг оролдоно
// ═══════════════════════════════════════════════════════════════
// Дэлхийн REST API-ууд ижил төстэй нэршилтэй байдаг тул хэдэн
// хувилбарыг дараалан үзэж, ажиллаж байгааг нь сонгоно.
const DEFAULT_ENDPOINTS = {
  searchCustomer: {
    method: 'GET',
    path: '/api/customers/search',
    query: { q: '{{query}}' }
  },
  customerLoans: {
    method: 'GET',
    path: '/api/loans/customer/{{customerId}}'
  },
  loanDetail: {
    method: 'GET',
    path: '/api/loans/{{loanNumber}}'
  },
  submitExtension: { method: 'POST', path: '/api/transactions/extension' },
  submitClosure:   { method: 'POST', path: '/api/transactions/closure' },
  submitApplication: { method: 'POST', path: '/api/applications' },
  organization:    { method: 'GET',  path: '/api/organization' },
  health:          { method: 'GET',  path: '/health' }
};

// ═══════════════════════════════════════════════════════════════
// 🔐 НЭВТРЭЛТ — бүх түгээмэл хэлбэр
// ═══════════════════════════════════════════════════════════════
async function applyAuth(config, auth, state) {
  if (!auth || !auth.type || auth.type === 'none') return;

  switch (auth.type) {
    case 'bearer':
      config.headers['Authorization'] = 'Bearer ' + auth.token;
      break;

    case 'apikey':
      // Толгойд эсвэл query-д
      if (auth.in === 'query') {
        config.params = { ...(config.params || {}), [auth.name || 'api_key']: auth.value };
      } else {
        config.headers[auth.header || auth.name || 'X-API-Key'] = auth.value;
      }
      break;

    case 'basic': {
      const raw = `${auth.username}:${auth.password}`;
      config.headers['Authorization'] = 'Basic ' + Buffer.from(raw).toString('base64');
      break;
    }

    case 'header':
      // Дурын толгойнууд:  { type:'header', headers:{ 'X-Token':'…' } }
      Object.assign(config.headers, auth.headers || {});
      break;

    case 'hmac': {
      // Банкны системүүдэд түгээмэл: гарын үсэг зурсан хүсэлт
      const ts = String(Date.now());
      const body = config.data ? JSON.stringify(config.data) : '';
      const payload = [
        (config.method || 'GET').toUpperCase(),
        config.url || '',
        ts,
        body
      ].join('\n');
      const sig = crypto.createHmac(auth.algorithm || 'sha256', auth.secret)
        .update(payload).digest(auth.encoding || 'hex');
      config.headers[auth.keyHeader || 'X-Api-Key'] = auth.key;
      config.headers[auth.timestampHeader || 'X-Timestamp'] = ts;
      config.headers[auth.signatureHeader || 'X-Signature'] = sig;
      break;
    }

    case 'oauth2': {
      // Client credentials урсгал — токеныг кэшлэнэ
      const token = await getOAuthToken(auth, state);
      config.headers['Authorization'] = (auth.tokenType || 'Bearer') + ' ' + token;
      break;
    }

    default:
      throw new Error(`Танихгүй нэвтрэлтийн төрөл: ${auth.type}`);
  }
}

async function getOAuthToken(auth, state) {
  const now = Date.now();
  if (state.oauthToken && state.oauthExpiry > now + 30000) return state.oauthToken;

  const form = new URLSearchParams({
    grant_type: auth.grantType || 'client_credentials',
    client_id: auth.clientId,
    client_secret: auth.clientSecret
  });
  if (auth.scope) form.set('scope', auth.scope);
  if (auth.audience) form.set('audience', auth.audience);

  const r = await axios.post(auth.tokenUrl, form.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000
  });
  state.oauthToken = r.data.access_token;
  state.oauthExpiry = now + ((r.data.expires_in || 3600) * 1000);
  if (!state.oauthToken) throw new Error('OAuth сервер токен буцаасангүй');
  return state.oauthToken;
}

// ═══════════════════════════════════════════════════════════════
// 🌐 REST ХОЛБОГЧ
// ═══════════════════════════════════════════════════════════════
class RestConnector {
  constructor(config = {}) {
    this.config = config;
    this.type = 'rest';
    this.name = config.name || 'REST';
    this.format = (config.format || 'json').toLowerCase();   // json | xml | soap | form
    this.endpoints = { ...DEFAULT_ENDPOINTS, ...(config.endpoints || {}) };
    this.map = config.map || {};
    this.dateOrder = config.dateOrder || 'DMY';
    this.timeout = config.timeout || 8000;
    this.state = {};          // OAuth токен кэш
    this.lastReport = null;   // сүүлийн хөрвүүлэлтийн тайлан (оношлогоонд)

    if (!config.baseUrl) throw new Error('rest холбогчид baseUrl шаардлагатай');
    this.baseUrl = String(config.baseUrl).replace(/\/+$/, '');
  }

  // ── Нэг хүсэлт ──────────────────────────────────────────────
  async call(opName, vars = {}, body = null) {
    const ep = this.endpoints[opName];
    if (!ep) {
      const err = new Error(`"${opName}" үйлдэл тохируулаагүй байна`);
      err.code = 'not_configured';
      throw err;
    }

    const url = mapping.fillTemplate(ep.path, vars);
    const config = {
      method: (ep.method || 'GET').toLowerCase(),
      url: this.baseUrl + (url.startsWith('/') ? url : '/' + url),
      headers: {
        'Accept': this.format === 'json' ? 'application/json' : '*/*',
        ...(this.config.headers || {}),
        ...(ep.headers || {})
      },
      timeout: ep.timeout || this.timeout,
      // 4xx-ийг өөрсдөө шийднэ (404 = "олдсонгүй", алдаа биш)
      validateStatus: s => s < 500
    };

    // Query параметрүүд
    if (ep.query) {
      config.params = {};
      for (const [k, v] of Object.entries(ep.query)) {
        const filled = mapping.fillTemplate(v, vars);
        if (filled !== '') config.params[k] = filled;
      }
    }

    // Их бие
    if (body != null || ep.body) {
      const payload = ep.body
        ? JSON.parse(mapping.fillTemplate(JSON.stringify(ep.body), { ...vars, ...(body || {}) }))
        : body;

      if (this.format === 'soap') {
        config.data = xmlLib.buildSoap(ep.operation || opName, payload, {
          namespace: this.config.namespace,
          version: this.config.soapVersion
        });
        config.headers['Content-Type'] = this.config.soapVersion === '1.2'
          ? 'application/soap+xml; charset=utf-8'
          : 'text/xml; charset=utf-8';
        if (this.config.soapAction !== false) {
          config.headers['SOAPAction'] =
            (this.config.namespace || 'http://tempuri.org/') + (ep.operation || opName);
        }
      } else if (this.format === 'form') {
        config.data = new URLSearchParams(payload).toString();
        config.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      } else {
        config.data = payload;
        config.headers['Content-Type'] = 'application/json';
      }
    }

    // Идемпотент түлхүүр (давхар бүртгэлээс хамгаална)
    if (vars.idempotencyKey && config.method !== 'get') {
      config.headers[this.config.idempotencyHeader || 'Idempotency-Key'] = vars.idempotencyKey;
    }

    await applyAuth(config, this.config.auth, this.state);

    const res = await axios(config);

    if (res.status === 404) return { notFound: true, data: null, status: 404 };
    if (res.status === 401 || res.status === 403) {
      const err = new Error('Нэвтрэх эрх хүчингүй (' + res.status + ')');
      err.code = 'auth';
      throw err;
    }
    if (res.status >= 400) {
      const err = new Error(`Сервер ${res.status} буцаалаа`);
      err.code = 'bad_request';
      err.body = res.data;
      throw err;
    }

    return { notFound: false, data: this._parseBody(res), status: res.status };
  }

  _parseBody(res) {
    const raw = res.data;
    const ct = String(res.headers?.['content-type'] || '').toLowerCase();

    if (this.format === 'soap' || this.format === 'xml' ||
        ct.includes('xml') || (typeof raw === 'string' && raw.trim().startsWith('<'))) {
      const parsed = xmlLib.parse(typeof raw === 'string' ? raw : String(raw));
      return this.format === 'soap' ? xmlLib.unwrapSoap(parsed) : parsed;
    }

    if (typeof raw === 'string') {
      const t = raw.trim();
      if (t.startsWith('{') || t.startsWith('[')) {
        try { return JSON.parse(t); } catch (e) { return raw; }
      }
    }
    return raw;
  }

  // ═══════════════════════════════════════════════════════════
  // СТАНДАРТ ҮЙЛДЛҮҮД
  // ═══════════════════════════════════════════════════════════
  async searchCustomer(query) {
    const r = await this.call('searchCustomer', { query });
    if (r.notFound || r.data == null) return null;

    const raw = mapping.extractObject(r.data, this.endpoints.searchCustomer.resultPath);
    if (!raw) return null;

    const { value, report } = mapping.mapObject(
      raw, schema.CUSTOMER_FIELDS, this.map.customer || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'searchCustomer', raw, report };

    if (!value.name && !value.customer_id) return null;   // хоосон хариу
    return value;
  }

  async getCustomerLoans(customerId) {
    const r = await this.call('customerLoans', { customerId });
    if (r.notFound || r.data == null) return [];

    const rawList = mapping.extractList(r.data, this.endpoints.customerLoans.resultPath);
    const { values, reports } = mapping.mapList(
      rawList, schema.LOAN_FIELDS, this.map.loan || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'customerLoans', raw: rawList[0], report: reports[0] };
    return values;
  }

  async getLoanDetails(loanNumber) {
    const r = await this.call('loanDetail', { loanNumber });
    if (r.notFound || r.data == null) return null;

    const raw = mapping.extractObject(r.data, this.endpoints.loanDetail.resultPath);
    if (!raw) return null;

    const { value, report } = mapping.mapObject(
      raw, schema.LOAN_FIELDS, this.map.loan || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'loanDetail', raw, report };
    return value.loan_number ? value : null;
  }

  async submitExtension(data, idempotencyKey) {
    const r = await this.call('submitExtension', { idempotencyKey }, data);
    return r.data;
  }

  async submitClosure(data, idempotencyKey) {
    const r = await this.call('submitClosure', { idempotencyKey }, data);
    return r.data;
  }

  async submitApplication(data, idempotencyKey) {
    const r = await this.call('submitApplication', { idempotencyKey }, data);
    return r.data;
  }

  async getOrganizationProfile() {
    try {
      const r = await this.call('organization', {});
      return r.notFound ? null : r.data;
    } catch (err) {
      if (err.code === 'not_configured') return null;
      throw err;
    }
  }

  async healthCheck() {
    // ⚠️ Ихэнх бодит систем /health хаяггүй. 404 ирлээ гэдэг нь
    //    "сервер УНТАРСАН" гэсэн үг БИШ — зүгээр тэр хаяг байхгүй.
    //    Тиймээс хайлтын хаягаар дахин шалгана. Үгүй бол интеграторт
    //    "холболт амжилтгүй" гэж ХУДЛА мэдэгдэнэ.
    try {
      const r = await this.call('health', {});
      if (!r.notFound) return { healthy: true, status: r.status, detail: r.data };
    } catch (err) {
      if (err.code === 'auth') return { healthy: false, error: err.message, code: 'auth' };
      // бусад алдаанд доорх нөөц шалгалт руу орно
    }

    try {
      await this.call('searchCustomer', { query: '__healthcheck__' });
      return { healthy: true, status: 200,
               detail: '/health хаяггүй — хайлтын хаягаар шалгав' };
    } catch (err) {
      return { healthy: false, error: err.message, code: err.code };
    }
  }
}

module.exports = { RestConnector, DEFAULT_ENDPOINTS, applyAuth };
