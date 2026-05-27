require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const { handleFBWebhook } = require('./handlers/facebook');
const { processMessage } = require('./handlers/chat');
const excel = require('./handlers/excel');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

// ═══════════════════════════════════════════════
// MIDDLEWARE
// ═══════════════════════════════════════════════
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Бүх хүсэлтийг лог хийнэ
app.use((req, res, next) => {
  const time = new Date().toLocaleTimeString('mn-MN');
  console.log(`[${time}] ${req.method} ${req.path}`);
  next();
});

// ═══════════════════════════════════════════════
// CHAT ENDPOINT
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
    res.sendStatus(403);
  }
});

app.post('/webhook/facebook', handleFBWebhook);

// ═══════════════════════════════════════════════
// СТАТИСТИК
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
// EXCEL EXPORT ENDPOINTS
// ⚠️ Эдгээр route-уудыг /api/stats-ын ГАДНА байрлуулсан
// (өмнө дотор байснаас memory leak гарч байсан)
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
app.listen(PORT, () => {
  console.log('\n╔════════════════════════════════════════════╗');
  console.log('║      🤖 Chatbot AI Server                  ║');
  console.log('╠════════════════════════════════════════════╣');
  console.log(`║  🚀 Port: ${PORT}`);
  console.log(`║  🌐 Chat: http://localhost:${PORT}/widget.html`);
  console.log(`║  🎛️  Admin: http://localhost:${PORT}/admin.html`);
  console.log(`║  📊 Stats: http://localhost:${PORT}/api/stats`);
  console.log('╚════════════════════════════════════════════╝\n');
});