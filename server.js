require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const crypto = require('crypto');
const path = require('path');

const { handleFBWebhook, setupMessengerProfile } = require('./handlers/facebook');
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
  verify: (req, res, buf) => {
    req.rawBody = buf;
  }
}));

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
  const appSecret = process.env.FB_APP_SECRET;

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
  const { sessionId, message } = req.body;

  // ── Input validation (DoS + гажуудлаас хамгаалах) ──
  if (typeof sessionId !== 'string' || typeof message !== 'string' ||
      !sessionId.trim() || !message.trim()) {
    return res.status(400).json({
      error: 'sessionId болон message шаардлагатай'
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
  if (message.length > 1000) {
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
    const reply = await processMessage(sessionId, message, 'web');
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
const server = app.listen({ port: PORT, exclusive: true }, async () => {
  console.log('\n╔════════════════════════════════════════════╗');
  console.log('║      🤖 Chatbot AI Server                  ║');
  console.log('╠════════════════════════════════════════════╣');
  console.log(`║  🚀 Port: ${PORT}`);
  console.log(`║  🌐 Chat: http://localhost:${PORT}/widget.html`);
  console.log(`║  🎛️  Admin: http://localhost:${PORT}/admin.html`);
  console.log(`║  📊 Stats: http://localhost:${PORT}/api/stats`);
  console.log('╚════════════════════════════════════════════╝\n');

  // Ойлгогдоогүй мессежийн хүснэгт байгаа эсэхийг баталгаажуулна
  // (хуучин DB дээр migration ажиллуулаагүй байсан ч автоматаар үүснэ)
  try {
    await db.ensureUnhandledTable();
    console.log('✅ unhandled_messages хүснэгт бэлэн');
  } catch (err) {
    console.error('⚠️ unhandled_messages хүснэгт үүсгэж чадсангүй:', err.message);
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
