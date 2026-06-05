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

// ═══════════════════════════════════════════════
// CHAT ENDPOINT (web widget)
// ═══════════════════════════════════════════════
app.post('/api/chat', async (req, res) => {
  const { sessionId, message } = req.body;

  if (!sessionId || !message) {
    return res.status(400).json({
      error: 'sessionId болон message шаардлагатай'
    });
  }

  try {
    const reply = await processMessage(sessionId, message, 'web');
    res.json({ reply, sessionId });
  } catch (error) {
    console.error('❌ Chat алдаа:', error);
    res.status(500).json({
      error: 'AI алдаа гарлаа: ' + error.message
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
app.get('/api/stats', async (req, res) => {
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
app.get('/api/dashboard', async (req, res) => {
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
app.get('/api/export/applications', (req, res) =>
  excel.exportApplications(res)
);

app.get('/api/export/extensions', (req, res) =>
  excel.exportExtensions(res, 'all')
);
app.get('/api/export/extensions/overdue', (req, res) =>
  excel.exportExtensions(res, 'overdue')
);
app.get('/api/export/extensions/normal', (req, res) =>
  excel.exportExtensions(res, 'normal')
);

app.get('/api/export/closed', (req, res) =>
  excel.exportClosed(res, 'all')
);
app.get('/api/export/closed/overdue', (req, res) =>
  excel.exportClosed(res, 'overdue')
);
app.get('/api/export/closed/normal', (req, res) =>
  excel.exportClosed(res, 'normal')
);

app.get('/api/export/active', (req, res) =>
  excel.exportActiveLoans(res, 'all')
);
app.get('/api/export/active/overdue', (req, res) =>
  excel.exportActiveLoans(res, 'overdue')
);

app.get('/api/export/conversations', (req, res) =>
  excel.exportConversations(res)
);

// ═══════════════════════════════════════════════
// 🔄 SYNC ENDPOINTS — LoanCorp статус синк
// ═══════════════════════════════════════════════

// Гар аргаар sync ажиллуулах (үзүүлбэрт/тестэд хэрэгтэй)
app.post('/api/sync', async (req, res) => {
  try {
    const result = await syncService.runSync();
    res.json({ success: true, message: 'Sync ажиллаа', stats: result });
  } catch (error) {
    console.error('❌ Sync алдаа:', error);
    res.status(500).json({ error: 'Sync амжилтгүй: ' + error.message });
  }
});

// Sync-ийн төлөв харах
app.get('/api/sync/status', (req, res) => {
  res.json(syncService.getSyncStatus());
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
  res.status(500).json({
    error: 'Серверийн алдаа',
    message: err.message
  });
});

// ═══════════════════════════════════════════════
// СЕРВЕР АСААХ
// ═══════════════════════════════════════════════
app.listen(PORT, async () => {
  console.log('\n╔════════════════════════════════════════════╗');
  console.log('║      🤖 Chatbot AI Server                  ║');
  console.log('╠════════════════════════════════════════════╣');
  console.log(`║  🚀 Port: ${PORT}`);
  console.log(`║  🌐 Chat: http://localhost:${PORT}/widget.html`);
  console.log(`║  🎛️  Admin: http://localhost:${PORT}/admin.html`);
  console.log(`║  📊 Stats: http://localhost:${PORT}/api/stats`);
  console.log('╚════════════════════════════════════════════╝\n');

  if (process.env.FB_PAGE_ACCESS_TOKEN && process.env.FB_SETUP_PROFILE === 'true') {
    await setupMessengerProfile();
  }

  // 🔄 LoanCorp статус sync эхлүүлэх (зөвхөн USE_REAL_API='true' үед ажиллана)
  if (process.env.USE_REAL_API === 'true') {
    const intervalSec = parseInt(process.env.SYNC_INTERVAL_SEC) || 60;
    syncService.startSync(intervalSec * 1000);
  } else {
    console.log('ℹ️  Sync идэвхгүй (USE_REAL_API=true болгож идэвхжүүлнэ)');
  }
});
