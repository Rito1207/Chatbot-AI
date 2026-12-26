if (!process.env.PORTABLE_DATA_DIR) require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const crypto = require('crypto');
const path = require('path');

const { handleFBWebhook, setupMessengerProfile } = require('./handlers/facebook');
const tenants = require('./services/tenants');
const metaOAuth = require('./services/metaOAuth');
const social = require('./handlers/social');
const connectors = require('./services/connectors');
const { processMessage } = require('./handlers/chat');
const excel = require('./handlers/excel');
const db = require('./database/db');
const syncService = require('./services/syncService');

const app = express();
const PORT = process.env.PORT || 3000;

// ═══════════════════════════════════════════════
// MIDDLEWARE
// ═══════════════════════════════════════════════
app.use(cors());

// ⚠️ Facebook signature verification-д raw body хэрэгтэй
app.use(bodyParser.json({
  // 8МБ: чатаар зураг (base64) илгээхэд хангалттай.
  // Анхдагч 100КБ хязгаар нь утасны скриншотыг ч багтаадаггүй байв.
  limit: '8mb',
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

// HTML form илгээлт (хуудас холбох сонголт)
app.use(bodyParser.urlencoded({ extended: false }));

app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  const time = new Date().toLocaleTimeString('mn-MN');
  console.log(`[${time}] ${req.method} ${req.path}`);
  next();
});

// ───────────────────────────────────────────────
// Facebook webhook signature шалгах middleware
// ───────────────────────────────────────────────
function verifyFBSignature(req, res, next) {
  const appSecret = process.env.FB_APP_SECRET || process.env.META_APP_SECRET;

  if (!appSecret) {
    console.warn('⚠️  FB_APP_SECRET тохируулаагүй — signature шалгалт алгассан');
    return next();
  }

  const signature = req.headers['x-hub-signature-256'];
  if (!signature) {
    console.error('❌ FB signature алга');
    return res.sendStatus(403);
  }

  const expectedHash = crypto
    .createHmac('sha256', appSecret)
    .update(req.rawBody)
    .digest('hex');
  const expectedSignature = `sha256=${expectedHash}`;

  try {
    const sigBuffer = Buffer.from(signature);
    const expBuffer = Buffer.from(expectedSignature);
    if (sigBuffer.length !== expBuffer.length ||
        !crypto.timingSafeEqual(sigBuffer, expBuffer)) {
      console.error('❌ FB signature таарахгүй');
      return res.sendStatus(403);
    }
  } catch (err) {
    console.error('❌ Signature шалгах алдаа:', err.message);
    return res.sendStatus(403);
  }

  next();
}

// ───────────────────────────────────────────────
// 🔐 ADMIN KEY шалгах middleware
// ───────────────────────────────────────────────
// /api/dashboard, /api/export/*, /api/stats, /api/sync зэрэг
// хувийн мэдээлэл агуулсан endpoint-уудыг хамгаална.
// Key-г 2 аргаар дамжуулж болно:
//   1. Header:  x-admin-key: <ADMIN_KEY>   (admin.html-ийн fetch)
//   2. Query:   ?key=<ADMIN_KEY>           (Excel татах шууд линк)
// ⚠️ ADMIN_KEY env тохируулаагүй бол FAIL-CLOSED (бүгдийг хаана).
function requireAdminKey(req, res, next) {
  const adminKey = process.env.ADMIN_KEY;

  if (!adminKey || adminKey.length < 16) {
    console.error('❌ ADMIN_KEY тохируулаагүй эсвэл хэт богино (min 16 тэмдэгт)!');
    return res.status(503).json({
      error: 'Admin хэсэг идэвхгүй',
      message: 'Сервер дээр ADMIN_KEY тохируулна уу (min 16 тэмдэгт).'
    });
  }

  const provided = req.headers['x-admin-key'] || req.query.key;
  if (!provided) {
    return res.status(401).json({ error: 'Admin key шаардлагатай' });
  }

  // Timing-safe харьцуулалт (урт зөрвөл шууд татгалзана)
  const a = Buffer.from(String(provided));
  const b = Buffer.from(adminKey);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    console.warn(`⚠️ Admin key буруу оролдлого: ${req.ip} → ${req.path}`);
    return res.status(403).json({ error: 'Admin key буруу' });
  }

  next();
}

// ───────────────────────────────────────────────
// 🚦 CHAT RATE LIMIT (санах ойд, энгийн)
// ───────────────────────────────────────────────
// ⚠️ Олон instance болохоор Redis руу шилжүүлнэ (scale төлөвлөгөө).
const chatRateBuckets = new Map();
const CHAT_RATE_LIMIT = parseInt(process.env.CHAT_RATE_LIMIT) || 30; // мин тутамд

function checkChatRateLimit(clientKey) {
  const now = Date.now();
  let bucket = chatRateBuckets.get(clientKey);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 60000 };
    chatRateBuckets.set(clientKey, bucket);
  }
  bucket.count++;
  return bucket.count <= CHAT_RATE_LIMIT;
}

// Хуучирсан bucket-уудыг цэвэрлэх (санах ой чөлөөлөх)
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of chatRateBuckets) {
    if (now >= b.resetAt) chatRateBuckets.delete(k);
  }
}, 5 * 60 * 1000);

// ───────────────────────────────────────────────
// 🎫 ГАРЫН ҮСЭГТЭЙ SESSION (hijack-аас хамгаалах)
// ───────────────────────────────────────────────
// Өмнө нь widget өөрөө Math.random()-оор sessionId үүсгэдэг байсан —
// таамаглаж болохуйц бөгөөд халдагч дурын sessionId-гаар бусдын
// урсгалын дундаас "хаах" гэж бичих боломжтой байв.
// Одоо: сервер crypto-random ID үүсгэж HMAC гарын үсэг зурна.
// /api/chat зөвхөн хүчинтэй гарын үсэгтэй sessionId хүлээн авна.
// Stateless тул restart/олон instance-д ажиллана (SECRET ижил бол).
const SESSION_SECRET = process.env.SESSION_SECRET || (() => {
  console.warn('⚠️  SESSION_SECRET тохируулаагүй — түр санамсаргүй secret үүсгэв.');
  console.warn('    Restart бүрт хуучин session хүчингүй болно. Prod-д заавал тохируулна уу!');
  return crypto.randomBytes(32).toString('hex');
})();

function signSessionId(id) {
  return crypto.createHmac('sha256', SESSION_SECRET)
    .update(id).digest('hex').substring(0, 16);
}

function issueSessionId() {
  const id = 'web_' + crypto.randomBytes(16).toString('hex');
  return `${id}.${signSessionId(id)}`;
}

function isValidSessionId(sessionId) {
  const dotIdx = sessionId.lastIndexOf('.');
  if (dotIdx === -1) return false;
  const id = sessionId.substring(0, dotIdx);
  const sig = sessionId.substring(dotIdx + 1);
  const expected = signSessionId(id);
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

// Widget нээгдэхэд session авах endpoint
app.get('/api/session', (req, res) => {
  res.json({ sessionId: issueSessionId() });
});

// ═══════════════════════════════════════════════
// CHAT ENDPOINT (web widget)
// ═══════════════════════════════════════════════
app.post('/api/chat', async (req, res) => {
  const { sessionId, message, image } = req.body;

  // 📷 Зураг: data:image/...;base64 хэлбэрээр ирнэ (заавал биш).
  //    Зурагтай үед текст хоосон байж болно (зураг дангаараа мессеж).
  const hasImage = typeof image === 'string' &&
    /^data:image\/(png|jpe?g|webp|bmp|gif);base64,/.test(image) &&
    image.length < 8 * 1024 * 1024;

  // ── Input validation (DoS + гажуудлаас хамгаалах) ──
  if (typeof sessionId !== 'string' || !sessionId.trim() ||
      (typeof message !== 'string') ||
      (!message.trim() && !hasImage)) {
    return res.status(400).json({
      error: 'sessionId болон message (эсвэл зураг) шаардлагатай'
    });
  }
  if (sessionId.length > 100) {
    return res.status(400).json({ error: 'sessionId хэт урт' });
  }
  // ── Гарын үсэг шалгах (өөрөө зохиосон/таамагласан ID-г татгалзана) ──
  if (!isValidSessionId(sessionId)) {
    return res.status(401).json({
      error: 'session_invalid',
      message: 'Session хүчингүй байна. Шинэ session авна уу (GET /api/session).'
    });
  }
  // ⚠️ Урт хязгаар ЧУХАЛ: transliterate/translateEnglish нь текстийн
  // урттай пропорциональ CPU зарцуулдаг тул хязгааргүй бол DoS боломжтой.
  if (message && message.length > 1000) {
    return res.status(400).json({
      error: 'Мессеж хэт урт байна (max 1000 тэмдэгт). Товчхон бичнэ үү.'
    });
  }

  // ── Rate limit (IP + session хослолоор) ──
  const clientKey = `${req.ip}:${sessionId}`;
  if (!checkChatRateLimit(clientKey)) {
    return res.status(429).json({
      error: 'Хэт олон мессеж илгээж байна. 1 минут хүлээгээд дахин оролдоно уу.'
    });
  }

  try {
    const reply = await processMessage(sessionId, message || '', 'web', false,
      hasImage ? { attachments: [{ type: 'image', url: image }] } : {});
    res.json({ reply, sessionId });
  } catch (error) {
    // ⚠️ error.message-ийг клиентэд буцаахгүй (дотоод мэдээлэл задрахаас сэргийлнэ)
    console.error('❌ Chat алдаа:', error);
    res.status(500).json({
      error: 'Түр зуурын алдаа гарлаа. Дахин оролдоно уу.'
    });
  }
});

// ═══════════════════════════════════════════════
// FACEBOOK MESSENGER WEBHOOK
// ═══════════════════════════════════════════════
if (process.env.PORTABLE_DATA_DIR && !process.env.FB_PAGE_ACCESS_TOKEN) {
  app.all('/webhook/facebook', (req, res) => res.sendStatus(503));
}

app.get('/webhook/facebook', (req, res) => {
  const {
    'hub.mode': mode,
    'hub.verify_token': token,
    'hub.challenge': challenge
  } = req.query;

  if (mode === 'subscribe' && token === process.env.FB_VERIFY_TOKEN) {
    console.log('✅ Facebook webhook баталгаажлаа');
    res.status(200).send(challenge);
  } else {
    console.error('❌ Facebook webhook verify token таарахгүй');
    res.sendStatus(403);
  }
});

app.post('/webhook/facebook', verifyFBSignature, handleFBWebhook);

// ═══════════════════════════════════════════════
// 📱 META ВЭБХҮҮК — ОЛОН БАЙГУУЛЛАГА (FB + Instagram)
// ═══════════════════════════════════════════════
// Meta бүх хуудасны event-ийг ЭНЭ нэг хаяг руу илгээнэ.
// social.js `entry[].id`-аар ямар байгууллагынх болохыг тогтоож,
// тэр байгууллагын токеноор хариулна.
//
// Meta App тохиргоонд Callback URL:
//   https://таны-домэйн/webhook/meta
app.get('/webhook/meta', social.verifyWebhook);
app.post('/webhook/meta', verifyFBSignature, social.handleWebhook);

// ═══════════════════════════════════════════════
// 🔗 БАЙГУУЛЛАГА ХУУДСАА ХОЛБОХ (OAuth)
// ═══════════════════════════════════════════════
// Зээлийн байгууллага энэ 3 алхмаар өөрөө холбогдоно:
//   1. /connect/facebook   → Meta зөвшөөрлийн цонх
//   2. /connect/callback   → хуудсуудынх нь жагсаалт
//   3. POST /connect/select → сонгосон хуудсыг идэвхжүүлнэ

// Тохиргоо бэлэн эсэх (админд юу дутууг харуулна)
app.get('/connect/status', requireAdminKey, (req, res) => {
  res.json(metaOAuth.setupStatus());
});

// 1️⃣ Холбогдох эхлэл
app.get('/connect/facebook', (req, res) => {
  if (!metaOAuth.isConfigured()) {
    return res.status(503).json({
      error: 'Meta App тохируулаагүй',
      missing: metaOAuth.setupStatus().missing,
      help: 'META_APP_ID, META_APP_SECRET, META_REDIRECT_URI-г .env-д оруулна уу'
    });
  }
  const url = metaOAuth.buildAuthUrl({ loancorpUrl: req.query.loancorp_url || null });
  res.redirect(url);
});

// Хуудсуудын токеныг ТҮР серверт хадгална (браузер руу гаргахгүй)
const pendingPages = new Map();          // түлхүүр → { at, pages, loancorpUrl }
const PENDING_TTL_MS = 10 * 60 * 1000;

function stashPages(pages, meta) {
  for (const [k, v] of pendingPages) {
    if (Date.now() - v.at > PENDING_TTL_MS) pendingPages.delete(k);
  }
  const key = crypto.randomBytes(18).toString('hex');
  pendingPages.set(key, { at: Date.now(), pages, ...meta });
  return key;
}

function takePages(key) {
  const rec = pendingPages.get(key);
  if (!rec) return null;
  if (Date.now() - rec.at > PENDING_TTL_MS) { pendingPages.delete(key); return null; }
  return rec;
}

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function page(title, body) {
  return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
    <body style="font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;
                 line-height:1.6;color:#1a1a1a">${body}</body>`;
}

// 2️⃣ Meta-гаас буцаж ирэх
app.get('/connect/callback', async (req, res) => {
  const { code, state, error, error_description: errDesc } = req.query;

  if (error) {
    return res.status(400).send(page('Холболт цуцлагдлаа',
      `<h2>Холболт цуцлагдлаа</h2><p>${esc(String(errDesc || error).slice(0, 300))}</p>`));
  }
  const stateData = metaOAuth.consumeState(state);
  if (!stateData) {
    return res.status(400).send(page('Хугацаа дууссан',
      '<h2>Хугацаа дууссан</h2><p>Эхнээс нь дахин оролдоно уу.</p>'));
  }

  try {
    const shortToken = await metaOAuth.exchangeCode(code);
    const userToken = await metaOAuth.toLongLived(shortToken);
    const pages = await metaOAuth.listPages(userToken);

    if (!pages.length) {
      return res.send(page('Хуудас олдсонгүй',
        '<h2>Хуудас олдсонгүй</h2>' +
        '<p>Таны удирдах эрхтэй Facebook Page олдсонгүй. ' +
        'Зөвшөөрөл өгөх үедээ хуудсаа сонгосон эсэхээ шалгаад дахин оролдоно уу.</p>'));
    }

    const key = stashPages(pages, { loancorpUrl: stateData.loancorpUrl || null });

    const rows = pages.map((p, i) => `
      <li style="margin:12px 0">
        <form method="POST" action="/connect/select">
          <input type="hidden" name="key" value="${esc(key)}">
          <input type="hidden" name="pageId" value="${esc(p.pageId)}">
          <b>${esc(p.pageName)}</b>${p.instagram ? ' · Instagram @' + esc(p.instagram.username) : ''}
          <button type="submit" style="margin-left:12px;padding:6px 14px">Холбох</button>
        </form>
      </li>`).join('');

    res.send(page('Хуудсаа сонгоно уу',
      `<h2>Холбох хуудсаа сонгоно уу</h2>
       <ul style="list-style:none;padding:0">${rows}</ul>
       <p style="color:#666;font-size:14px">Сонгосон хуудсанд ирсэн мессежид
       chatbot таны байгууллагын дүрэм журмын дагуу хариулна.</p>`));
  } catch (err) {
    console.error('❌ OAuth алдаа:', err.response?.data || err.message);
    res.status(500).send(page('Алдаа',
      '<h2>Холбоход алдаа гарлаа</h2><p>' +
      esc(String(err.response?.data?.error?.message || err.message).slice(0, 300)) + '</p>'));
  }
});

// 3️⃣ Сонгосон хуудсыг идэвхжүүлэх
app.post('/connect/select', async (req, res) => {
  try {
    const { key, pageId } = req.body || {};
    const rec = takePages(key);
    if (!rec) {
      return res.status(400).send(page('Хугацаа дууссан',
        '<h2>Хугацаа дууссан</h2><p><a href="/connect/facebook">Дахин холбогдох</a></p>'));
    }
    const chosen = rec.pages.find(p => p.pageId === String(pageId));
    if (!chosen) {
      return res.status(400).send(page('Алдаа', '<h2>Хуудас олдсонгүй</h2>'));
    }
    pendingPages.delete(key);

    const result = await metaOAuth.connectPage({
      pageId: chosen.pageId,
      pageName: chosen.pageName,
      pageToken: chosen.pageToken,
      instagram: chosen.instagram,
      loancorpUrl: rec.loancorpUrl || null
    });

    res.send(page('Холбогдлоо',
      `<h2>✅ Холбогдлоо</h2>
       <p><b>${esc(result.tenant.name)}</b> хуудас амжилттай холбогдлоо.</p>
       <p>Вэбхүүк: ${result.subscribed
          ? '✅ бүртгэгдсэн'
          : '⚠️ бүртгэгдээгүй — Meta App-ийн зөвшөөрлийг шалгана уу'}</p>
       ${result.tenant.instagram && result.tenant.instagram.accountId
          ? '<p>📸 Instagram: @' + esc(result.tenant.instagram.username) + '</p>' : ''}
       <p style="color:#666">Одоо тэр хуудсанд ирсэн мессежид chatbot хариулна.</p>`));
  } catch (err) {
    console.error('❌ Хуудас холбоход алдаа:', err.message);
    res.status(500).send(page('Алдаа',
      '<h2>Холбоход алдаа гарлаа</h2><p>' + esc(err.message) + '</p>'));
  }
});

// ═══════════════════════════════════════════════
// 🔗 СИСТЕМИЙН ХОЛБОЛТ — ЯМАР Ч ТЕХНОЛОГИТОЙ
// ═══════════════════════════════════════════════
//
// Зээлийн газар бүр өөр системтэй: PHP+MySQL, C#+MSSQL,
// Java+Oracle, эсвэл зүгээр Excel файл. Эдгээрийг БҮГДИЙГ
// тохиргоогоор холбоно — код өөрчлөх шаардлагагүй.

// Ямар төрлийн холболт боломжтой вэ
app.get('/api/connectors/types', requireAdminKey, (req, res) => {
  res.json({ types: connectors.describeTypes() });
});

// ═══════════════════════════════════════════════
// 🔍 ХОЛБОЛТЫГ ТУРШИХ — ИНТЕГРАТОРЫН ГОЛ ХЭРЭГСЭЛ
// ═══════════════════════════════════════════════
//
// Тохиргоо хадгалахаас ӨМНӨ туршина. Хариултад:
//   • Тэдний системээс ЯГ юу ирсэн (raw)
//   • Бид юу гэж ойлгосон (mapped)
//   • Талбар бүр ХААНААС ирсэн (matched)  ← нотолгоо
//   • Юу таараагүй (missing)              ← засах жагсаалт
//
// Ингэснээр интегратор таамаглахгүй — ЯГ юу болж байгааг харна.
app.post('/api/connectors/test', requireAdminKey, async (req, res) => {
  const { config, query, customerId, loanNumber } = req.body || {};
  if (!config || !config.type) {
    return res.status(400).json({
      error: 'config шаардлагатай',
      hint: 'Жишээ: { "config": { "type": "rest", "baseUrl": "..." }, "query": "99112233" }'
    });
  }

  let connector;
  try {
    connector = connectors.create(config);
  } catch (err) {
    return res.status(400).json({
      ok: false, stage: 'тохиргоо',
      error: err.message,
      types: connectors.describeTypes().map(t => t.type)
    });
  }

  const out = { ok: true, type: config.type, steps: [] };

  // 1️⃣ Холболт амьд эсэх
  try {
    const h = await connector.healthCheck();
    out.steps.push({ step: 'холболт', ok: !!h.healthy, detail: h });
    if (!h.healthy) out.ok = false;
  } catch (err) {
    out.steps.push({ step: 'холболт', ok: false, error: err.message });
    out.ok = false;
  }

  // 2️⃣ Харилцагч хайх
  if (query) {
    try {
      const customer = await connector.searchCustomer(query);
      const rep = connector.lastReport;
      out.steps.push({
        step: 'харилцагч хайх', ok: !!customer,
        query,
        raw: rep && rep.raw,                    // тэдний системээс ирсэн
        mapped: customer,                        // бид юу ойлгосон
        matched: rep && rep.report.matched,      // талбар бүр хаанаас
        missing: rep && rep.report.missing
      });
      if (!customer) {
        out.hint = 'Харилцагч олдсонгүй. Хайлтын хаяг/query зөв эсэх, ' +
                   'эсвэл тест утас/регистр зөв эсэхийг шалгана уу.';
      }

      // 3️⃣ Зээлүүдийг нь татах
      const cid = customerId || (customer && customer.customer_id);
      if (cid) {
        const loans = await connector.getCustomerLoans(cid);
        const lrep = connector.lastReport;
        out.steps.push({
          step: 'зээл татах', ok: loans.length > 0,
          customerId: cid, count: loans.length,
          raw: lrep && lrep.raw,
          mapped: loans[0] || null,
          matched: lrep && lrep.report.matched,
          missing: lrep && lrep.report.missing
        });

        // ⚠️ Chatbot ажиллахад ЗААВАЛ хэрэгтэй талбарууд
        if (loans[0]) {
          const critical = ['loan_number', 'amount', 'remaining_balance',
                            'monthly_payment', 'overdue_days', 'due_date'];
          const empty = critical.filter(f => loans[0][f] == null);
          out.readiness = {
            ready: empty.length === 0,
            missingCritical: empty,
            note: empty.length
              ? 'Эдгээр талбаргүйгээр chatbot зарим асуултад хариулж чадахгүй. ' +
                'map тохиргоонд нэмнэ үү.'
              : 'Бүх чухал талбар таарсан — chatbot бүрэн ажиллана.'
          };
        }
      }
    } catch (err) {
      out.steps.push({ step: 'харилцагч хайх', ok: false,
                       error: err.message, code: err.code });
      out.ok = false;
    }
  }

  // 4️⃣ Зээлийн дэлгэрэнгүй
  if (loanNumber) {
    try {
      const loan = await connector.getLoanDetails(loanNumber);
      const rep = connector.lastReport;
      out.steps.push({
        step: 'зээлийн дэлгэрэнгүй', ok: !!loan, loanNumber,
        raw: rep && rep.raw, mapped: loan,
        matched: rep && rep.report.matched, missing: rep && rep.report.missing
      });
    } catch (err) {
      out.steps.push({ step: 'зээлийн дэлгэрэнгүй', ok: false, error: err.message });
    }
  }

  try { await connector.close(); } catch (e) { /* ok */ }
  res.json(out);
});

// ── Байгууллагын холболтыг хадгалах ──────────────────────────
app.put('/api/tenants/:slug/connector', requireAdminKey, async (req, res) => {
  const config = req.body || {};
  if (!config.type) {
    return res.status(400).json({ error: 'type шаардлагатай' });
  }
  // Хадгалахаас өмнө зөв эсэхийг шалгана
  try {
    connectors.create(config);
  } catch (err) {
    return res.status(400).json({ error: 'Тохиргоо буруу байна', detail: err.message });
  }

  try {
    const t = await tenants.upsert({ slug: req.params.slug, connector: config });
    connectors.clearCache(t.id);
    res.json({ success: true, slug: t.slug, connector: { type: config.type } });
  } catch (err) {
    console.error('❌ Холболт хадгалах алдаа:', err.message);
    res.status(500).json({ error: 'Хадгалахад алдаа гарлаа' });
  }
});

// ── Холболтыг цуцлах (стандарт горим руу буцна) ──────────────
app.delete('/api/tenants/:slug/connector', requireAdminKey, async (req, res) => {
  try {
    const t = await tenants.upsert({ slug: req.params.slug, connector: null });
    connectors.clearCache(t.id);
    res.json({ success: true, slug: t.slug, connector: null });
  } catch (err) {
    res.status(500).json({ error: 'Устгахад алдаа гарлаа' });
  }
});

// ── Холболтуудын одоогийн төлөв ──────────────────────────────
app.get('/api/connectors/status', requireAdminKey, async (req, res) => {
  const core = require('./services/coreBanking');
  const all = await tenants.list();
  const rows = [];

  for (const t of all) {
    const full = tenants.findBySlug(t.slug);
    rows.push({
      slug: t.slug, name: t.name,
      connector: t.connector,
      state: core.connectionState(full)
    });
  }
  res.json({ connections: rows });
});

// ═══════════════════════════════════════════════
// 🏢 БАЙГУУЛЛАГУУДЫГ УДИРДАХ (админ)
// ═══════════════════════════════════════════════
// Хуучин (.env) горимын хуудасны мэдээллийг Meta-гаас 5 минут кэшлэнэ
let envPageCache = { at: 0, info: null };

app.get('/api/tenants', requireAdminKey, async (req, res) => {
  try {
    const list = await tenants.list();

    // ⚠️ Ганц байгууллагын горим (.env) — өгөгдлийн санд бүртгэлгүй ч
    //    ЖИНХЭНЭ ажиллаж байгаа холболт. Үүнийг нуувал админд
    //    "юу ч холбогдоогүй" гэж ХУДАЛ харагдана.
    const env = tenants.envTenant();
    if (env) {
      // Хуудасны жинхэнэ нэр, токены төлөвийг Meta-гаас асууна (кэштэй)
      if (Date.now() - envPageCache.at > 5 * 60 * 1000) {
        try {
          const chk = await metaOAuth.checkToken(env.facebook.pageToken);
          envPageCache = { at: Date.now(), info: chk };
        } catch (e) {
          envPageCache = { at: Date.now(), info: null };
        }
      }
      const info = envPageCache.info;

      // ⚠️ Meta-гийн алдааны кодуудыг ЯЛГАЖ ойлгоно:
      //    190 = токен үнэхээр хүчингүй → дахин холбох шаардлагатай
      //    100 = зөвшөөрөл дутуу (App Review хийгдээгүй) — мессеж
      //          илгээхэд токен ХЭВИЙН ажиллана, зөвхөн хуудасны
      //          нэрийг уншиж чадахгүй. Үүнийг "хүчингүй" гэж
      //          харуулбал админд ХУДАЛ анхааруулга болно.
      const tokenDead = !!(info && info.ok === false && info.code === 190);

      list.unshift({
        id: 0,
        slug: 'default',
        name: (info && info.ok && info.page.name) || env.name,
        fromEnv: true,
        facebook: {
          pageId: env.facebook.pageId || (info && info.ok ? info.page.id : null),
          pageName: info && info.ok ? info.page.name : null,
          connected: true
        },
        instagram: {
          accountId: env.instagram.accountId,
          username: null,
          connected: !!env.instagram.accountId
        },
        loancorp: { url: env.loancorp.url, connected: !!env.loancorp.token },
        status: 'active',
        tokenValid: !tokenDead,
        lastError: tokenDead ? info.message : null,
        connectedAt: null
      });
    }

    res.json({ tenants: list, singleTenantMode: !!env });
  } catch (err) {
    res.status(500).json({ error: 'Жагсаалт авахад алдаа гарлаа' });
  }
});

// Байгууллагын LoanCorp холболтыг тохируулах
app.patch('/api/tenants/:slug', requireAdminKey, async (req, res) => {
  try {
    const { loancorpUrl, loancorpToken, name } = req.body || {};
    const t = await tenants.upsert({
      slug: req.params.slug, name, loancorpUrl, loancorpToken
    });
    res.json({ success: true, tenant: { slug: t.slug, name: t.name,
      loancorp: { url: t.loancorp.url, connected: !!t.loancorp.token } } });
  } catch (err) {
    console.error('❌ Tenant update алдаа:', err.message);
    res.status(500).json({ error: 'Хадгалахад алдаа гарлаа' });
  }
});

app.delete('/api/tenants/:id', requireAdminKey, async (req, res) => {
  try {
    await tenants.remove(parseInt(req.params.id, 10));
    res.json({ success: true, removed: req.params.id });
  } catch (err) {
    res.status(500).json({ error: 'Устгахад алдаа гарлаа' });
  }
});


// ═══════════════════════════════════════════════
// СТАТИСТИК (хуучин endpoint, нийцэлд хадгалсан)
// ═══════════════════════════════════════════════
app.get('/api/stats', requireAdminKey, async (req, res) => {
  try {
    const stats = await db.getStats();
    res.json(stats);
  } catch (error) {
    console.error('❌ Stats алдаа:', error);
    res.status(500).json({ error: 'Статистик авч чадсангүй' });
  }
});

// ═══════════════════════════════════════════════
// 🆕 DASHBOARD ENDPOINT — admin.html-д бүх өгөгдлийг нэг дор
// ═══════════════════════════════════════════════
app.get('/api/dashboard', requireAdminKey, async (req, res) => {
  try {
    const [
      stats,
      recentApplications,
      recentExtensions,
      recentClosures,
      dailyActivity,
      platformBreakdown
    ] = await Promise.all([
      db.getStats(),
      db.getRecentApplications(8),
      db.getRecentExtensions(8),
      db.getRecentClosures(8),
      db.getDailyActivity(7),
      db.getPlatformBreakdown()
    ]);

    // Ангиллын задаргаа (LoanCorp customers/stats-аас)
    let classificationBreakdown = null;
    try {
      const loancorp = require('./services/loancorpClient');
      if (loancorp.getCustomerStats) {
        const custStats = await loancorp.getCustomerStats();
        classificationBreakdown = custStats?.byClassification || null;
      }
    } catch (err) {
      console.warn('⚠️  Ангиллын задаргаа авч чадсангүй:', err.message);
    }

    res.json({
      stats,
      recentApplications,
      recentExtensions,
      recentClosures,
      dailyActivity,
      platformBreakdown,
      classificationBreakdown,
      generatedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error('❌ Dashboard алдаа:', error);
    res.status(500).json({ error: 'Dashboard өгөгдөл авч чадсангүй' });
  }
});

// ═══════════════════════════════════════════════
// EXCEL EXPORT ENDPOINTS
// ═══════════════════════════════════════════════
app.get('/api/export/applications', requireAdminKey, (req, res) =>
  excel.exportApplications(res)
);

app.get('/api/export/extensions', requireAdminKey, (req, res) =>
  excel.exportExtensions(res, 'all')
);
app.get('/api/export/extensions/overdue', requireAdminKey, (req, res) =>
  excel.exportExtensions(res, 'overdue')
);
app.get('/api/export/extensions/normal', requireAdminKey, (req, res) =>
  excel.exportExtensions(res, 'normal')
);

app.get('/api/export/closed', requireAdminKey, (req, res) =>
  excel.exportClosed(res, 'all')
);
app.get('/api/export/closed/overdue', requireAdminKey, (req, res) =>
  excel.exportClosed(res, 'overdue')
);
app.get('/api/export/closed/normal', requireAdminKey, (req, res) =>
  excel.exportClosed(res, 'normal')
);

app.get('/api/export/active', requireAdminKey, (req, res) =>
  excel.exportActiveLoans(res, 'all')
);
app.get('/api/export/active/overdue', requireAdminKey, (req, res) =>
  excel.exportActiveLoans(res, 'overdue')
);

app.get('/api/export/conversations', requireAdminKey, (req, res) =>
  excel.exportConversations(res)
);

// ═══════════════════════════════════════════════
// 🔄 SYNC ENDPOINTS — LoanCorp статус синк
// ═══════════════════════════════════════════════

// Гар аргаар sync ажиллуулах (үзүүлбэрт/тестэд хэрэгтэй)
app.post('/api/sync', requireAdminKey, async (req, res) => {
  try {
    const result = await syncService.runSync();
    res.json({ success: true, message: 'Sync ажиллаа', stats: result });
  } catch (error) {
    console.error('❌ Sync алдаа:', error);
    res.status(500).json({ error: 'Sync амжилтгүй: ' + error.message });
  }
});

// Sync-ийн төлөв харах
app.get('/api/sync/status', requireAdminKey, (req, res) => {
  res.json(syncService.getSyncStatus());
});

// ═══════════════════════════════════════════════
// ❓ ОЙЛГОГДООГҮЙ МЕССЕЖҮҮД (admin)
// ═══════════════════════════════════════════════
// Bot-ийн unknown fallback-д унасан мессежүүдийг давтамжаар нь
// бүлэглэж харуулна — topics.js-ээ юугаар баяжуулахаа эндээс мэднэ.
app.get('/api/unhandled', requireAdminKey, async (req, res) => {
  try {
    const [groups, total] = await Promise.all([
      db.getUnhandledGroups(50),
      db.getUnhandledCount()
    ]);
    res.json({ groups, total });
  } catch (error) {
    console.error('❌ Unhandled жагсаалт алдаа:', error);
    res.status(500).json({ error: 'Жагсаалт авахад алдаа гарлаа' });
  }
});

// Бүлгийг "шийдсэн" болгох (topics.js-д түлхүүр үг нэмсний дараа дарна)
app.patch('/api/unhandled/resolve', requireAdminKey, async (req, res) => {
  try {
    const { normalized } = req.body;
    if (typeof normalized !== 'string' || !normalized.trim()) {
      return res.status(400).json({ error: 'normalized талбар шаардлагатай' });
    }
    const result = await db.resolveUnhandledGroup(normalized);
    res.json({ resolved: result.changes });
  } catch (error) {
    console.error('❌ Unhandled resolve алдаа:', error);
    res.status(500).json({ error: 'Шийдсэн гэж тэмдэглэхэд алдаа гарлаа' });
  }
});

// ═══════════════════════════════════════════════
// 🎓 СУРАЛЦАХ ДАВХАРГА (self-learning)
// ═══════════════════════════════════════════════
// Бот ярианаас юу сурснаа ил тод харуулна. Админ хянаж,
// зөвшөөрөх/татгалзах эрхтэй — "хар хайрцаг" болохгүй.

const learning = require('./services/learning');
const orgProfile = require('./services/orgProfile');

// Сургалтын ерөнхий байдал
app.get('/api/learning/stats', requireAdminKey, (req, res) => {
  res.json(learning.stats());
});

// Сурсан хэллэгүүд (юуг юу гэж ойлгодог болсон бэ)
app.get('/api/learning/phrases', requireAdminKey, (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);
  res.json({ phrases: learning.learnedPhrases(limit) });
});

// Шинэ түлхүүр үгийн санал (админ баталгаажуулна)
app.get('/api/learning/vocab', requireAdminKey, (req, res) => {
  res.json({ suggestions: learning.vocabularySuggestions(50) });
});

// Түлхүүр үгийн саналыг зөвшөөрөх
app.post('/api/learning/vocab/approve', requireAdminKey, async (req, res) => {
  const { term, topicId } = req.body || {};
  if (typeof term !== 'string' || typeof topicId !== 'string') {
    return res.status(400).json({ error: 'term болон topicId шаардлагатай' });
  }
  try {
    res.json(await learning.approveVocab(term, topicId));
  } catch (err) {
    console.error('❌ Vocab approve алдаа:', err.message);
    res.status(500).json({ error: 'Хадгалахад алдаа гарлаа' });
  }
});

// Түлхүүр үгийн саналаас татгалзах
app.post('/api/learning/vocab/reject', requireAdminKey, async (req, res) => {
  const { term, topicId } = req.body || {};
  if (typeof term !== 'string' || typeof topicId !== 'string') {
    return res.status(400).json({ error: 'term болон topicId шаардлагатай' });
  }
  try {
    res.json(await learning.rejectVocab(term, topicId));
  } catch (err) {
    console.error('❌ Vocab reject алдаа:', err.message);
    res.status(500).json({ error: 'Хадгалахад алдаа гарлаа' });
  }
});

// ═══════════════════════════════════════════════
// 🏛️ БАЙГУУЛЛАГЫН ТОХИРГОО
// ═══════════════════════════════════════════════
// Chatbot одоо ЯМАР мэдээллээр ярьж байгааг ил тод харуулна:
// хатуу кодтой үндсэн утгаараа юу, эсвэл LoanCorp-оос татсан
// бодит өгөгдлөөрөө юу.
app.get('/api/organization/status', requireAdminKey, (req, res) => {
  res.json(orgProfile.status());
});

// Гараар дахин татах (хүү өөрчлөгдсөн үед хүлээхгүйгээр)
app.post('/api/organization/sync', requireAdminKey, async (req, res) => {
  try {
    const result = await orgProfile.sync();
    res.json({ ...result, status: orgProfile.status() });
  } catch (err) {
    console.error('❌ Org sync алдаа:', err.message);
    res.status(500).json({ error: 'Татахад алдаа гарлаа', message: err.message });
  }
});

// Үндсэн тохиргоо руу буцаах (буруу өгөгдөл ирсэн үед)
app.post('/api/organization/reset', requireAdminKey, (req, res) => {
  orgProfile.resetToDefaults();
  res.json({ ok: true, status: orgProfile.status() });
});

// Буруу сурсан хэллэгийг мартуулах
app.post('/api/learning/forget', requireAdminKey, async (req, res) => {
  const { signature } = req.body || {};
  if (typeof signature !== 'string' || !signature.trim()) {
    return res.status(400).json({ error: 'signature шаардлагатай' });
  }
  try {
    res.json(await learning.forgetPhrase(signature));
  } catch (err) {
    console.error('❌ Forget алдаа:', err.message);
    res.status(500).json({ error: 'Устгахад алдаа гарлаа' });
  }
});

// ═══════════════════════════════════════════════
// 📄 ГЭРЭЭНИЙ БАРИМТ ТАТАХ (web хэрэглэгчид)
// ═══════════════════════════════════════════════
// Chat flow-ийн баталгаажуулалт давсан хэрэглэгчид 10 минутын
// хугацаатай signed холбоос очдог — token нь эрхийн нотолгоо тул
// admin key шаардлагагүй. LoanCorp-оос urssgаж дамжуулна.
const docTokens = require('./services/docTokens');

app.get('/api/documents/:token', async (req, res) => {
  const doc = docTokens.verifyDocToken(req.params.token);
  if (!doc) {
    return res.status(403).json({
      error: 'Холбоос хүчингүй эсвэл хугацаа нь дууссан',
      message: 'Chatbot дээрээс "Гэрээ" гэж дахин бичээд шинэ холбоос авна уу.'
    });
  }
  try {
    const loancorp = require('./services/loancorpClient');
    const buffer = await loancorp.downloadLoanDocument(doc.loanNumber, doc.type);
    const names = { contract: 'Зээлийн_гэрээ', schedule: 'Эргэн_төлөлтийн_хуваарь' };
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition',
      `attachment; filename="${encodeURIComponent(`${doc.loanNumber}_${names[doc.type] || doc.type}.pdf`)}"`);
    res.send(buffer);
  } catch (err) {
    console.error('❌ Баримт татах алдаа:', err.message);
    res.status(502).json({ error: 'Баримтыг татаж чадсангүй. Дахин оролдоно уу.' });
  }
});

// ═══════════════════════════════════════════════
// HEALTH CHECK (Render.com-д шаардлагатай)
// ═══════════════════════════════════════════════
app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ═══════════════════════════════════════════════
// 404 ба ERROR HANDLER
// ═══════════════════════════════════════════════
app.use((req, res) => {
  res.status(404).json({
    error: 'Route олдсонгүй',
    path: req.path
  });
});

app.use((err, req, res, next) => {
  console.error('❌ Серверийн алдаа:', err);
  // ⚠️ err.message-ийг клиентэд буцаахгүй (stack/дотоод зам задрахаас сэргийлнэ)
  res.status(500).json({
    error: 'Серверийн алдаа'
  });
});

// ═══════════════════════════════════════════════
// СЕРВЕР АСААХ
// ═══════════════════════════════════════════════
let syncInterval = null;

// exclusive: true — Windows дээр өөр процесс портыг эзэлсэн байхад
// чимээгүй "амжилттай" bind болдог алдаанаас сэргийлнэ (SO_EXCLUSIVEADDRUSE)
const host = process.env.PORTABLE_DATA_DIR ? '127.0.0.1' : undefined;
const server = require('node:http').createServer(app);
function listen() {
  server.listen({ port: PORT, host, exclusive: true });
}
if (db.pool.ready) {
  db.pool.ready.then(listen).catch(error => {
    console.error('Portable database:', error.message);
    process.exit(1);
  });
} else {
  listen();
}
server.once('listening', async () => {
  console.log('\n╔════════════════════════════════════════════╗');
  console.log('║      🤖 Chatbot AI Server                  ║');
  console.log('╠════════════════════════════════════════════╣');
  console.log(`║  🚀 Port: ${PORT}`);
  console.log(`║  🌐 Chat: http://${host || 'localhost'}:${PORT}/widget.html`);
  console.log(`║  🎛️  Admin: http://${host || 'localhost'}:${PORT}/admin.html`);
  console.log(`║  📊 Stats: http://${host || 'localhost'}:${PORT}/api/stats`);
  console.log('╚════════════════════════════════════════════╝\n');

  // Ойлгогдоогүй мессежийн хүснэгт байгаа эсэхийг баталгаажуулна
  // (хуучин DB дээр migration ажиллуулаагүй байсан ч автоматаар үүснэ)
  try {
    await db.ensureUnhandledTable();
    console.log('✅ unhandled_messages хүснэгт бэлэн');
  } catch (err) {
    console.error('⚠️ unhandled_messages хүснэгт үүсгэж чадсангүй:', err.message);
  }

  // 🎓 Сурсан загварыг сэргээх (өмнөх ажиллагааны туршлага үргэлжилнэ).
  // DB холбогдохгүй байсан ч чат ажиллана — санах ойн горимд шилжинэ.
  try {
    await learning.init(db);
  } catch (err) {
    console.error('⚠️ Сургалтын давхарга эхлүүлэхэд алдаа:', err.message);
  }

  // 🏢 Бүртгэлтэй байгууллагуудыг ачаална (олон хуудасны горим)
  try {
    await tenants.init(db);
  } catch (err) {
    console.error('⚠️ Байгууллагын сан:', err.message);
  }

  // 🏛️ БАЙГУУЛЛАГЫН ӨГӨГДЛӨӨР ӨӨРИЙГӨӨ ТОХИРУУЛАХ
  // LoanCorp-оос тухайн байгууллагын БОДИТ бүтээгдэхүүн, хүү, дүн,
  // хугацаа, дансыг татаж аваад мэдлэгийн сангаа шинэчилнэ.
  // Ингэснээр нэг chatbot ямар ч зээлийн байгууллагад тохирно.
  try {
    await orgProfile.start();
  } catch (err) {
    console.error('⚠️ Байгууллагын тохиргоо:', err.message);
  }

  if (process.env.FB_PAGE_ACCESS_TOKEN && process.env.FB_SETUP_PROFILE === 'true') {
    await setupMessengerProfile();
  }

  // 🔄 LoanCorp статус sync эхлүүлэх (зөвхөн USE_REAL_API='true' үед ажиллана)
  if (process.env.USE_REAL_API === 'true') {
    const intervalSec = parseInt(process.env.SYNC_INTERVAL_SEC) || 60;
    syncInterval = syncService.startSync(intervalSec * 1000);
  } else {
    console.log('ℹ️  Sync идэвхгүй (USE_REAL_API=true болгож идэвхжүүлнэ)');
  }
  if (process.env.PORTABLE_DATA_DIR) process.send?.('ready');
});

// Порт эзлэгдсэн үед тодорхой алдаа хэвлээд гарна
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Порт ${PORT} өөр процесс эзэлж байна!`);
    console.error(`   Шалгах:   netstat -ano | findstr :${PORT}`);
    console.error(`   Унтраах:  taskkill /PID <дугаар> /F\n`);
  } else {
    console.error('❌ Сервер асаахад алдаа:', err.message);
  }
  process.exit(1);
});

// ═══════════════════════════════════════════════
// GRACEFUL SHUTDOWN (Render redeploy, PM2 restart үед)
// ═══════════════════════════════════════════════
// SIGTERM ирэхэд: шинэ холболт авахаа зогсоож, идэвхтэй
// хүсэлтүүдийг дуусгаад, DB pool-оо цэвэрхэн хаана.
// Ингэснээр deploy бүрт хэрэглэгчийн хүсэлт тасрахгүй.
function shutdown(signal) {
  console.log(`\n⏹️  ${signal} хүлээн авлаа — серверийг цэвэрхэн зогсоож байна...`);
  if (syncInterval) clearInterval(syncInterval);

  server.close(async () => {
    try {
      if (db.closePool) await db.closePool();
      console.log('✅ Сервер цэвэрхэн зогслоо');
      process.exit(0);
    } catch (err) {
      console.error('⚠️ Хаах үед алдаа:', err.message);
      process.exit(1);
    }
  });

  // 10 секундэд багтаж хаагдаагүй бол хүчээр зогсооно
  setTimeout(() => {
    console.error('⚠️ Хугацаа хэтэрлээ — хүчээр зогсоов');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

if (process.env.PORTABLE_DATA_DIR) process.once('disconnect', () => shutdown('disconnect'));
