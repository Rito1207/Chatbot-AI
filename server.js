require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const { handleFBWebhook } = require('./handlers/facebook');
const { processMessage } = require('./handlers/chat');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/chat', async (req, res) => {
    const { sessionId, message } = req.body;
    if (!sessionId || !message) {
        return res.status(400).json({ error: 'sessionId болон message шаардлагатай' });
    }
    try {
        const reply = await processMessage(sessionId, message, 'web');
        res.json({ reply, sessionId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'AI алдаа гарлаа: ' + error.message });
    }
});

app.get('/api/stats', (req, res) => {
    // ── Excel экспортын route-ууд ────────────────────
    const excel = require('./handlers/excel');

    app.get('/api/export/applications', (req, res) => excel.exportApplications(res));
    app.get('/api/export/extensions', (req, res) => excel.exportExtensions(res, 'all'));
    app.get('/api/export/extensions/overdue', (req, res) => excel.exportExtensions(res, 'overdue'));
    app.get('/api/export/extensions/normal', (req, res) => excel.exportExtensions(res, 'normal'));
    app.get('/api/export/closed', (req, res) => excel.exportClosed(res, 'all'));
    app.get('/api/export/closed/overdue', (req, res) => excel.exportClosed(res, 'overdue'));
    app.get('/api/export/closed/normal', (req, res) => excel.exportClosed(res, 'normal'));
    app.get('/api/export/active', (req, res) => excel.exportActiveLoans(res, 'all'));
    app.get('/api/export/active/overdue', (req, res) => excel.exportActiveLoans(res, 'overdue'));
    app.get('/api/export/conversations', (req, res) => excel.exportConversations(res));
    
    res.json(db.getStats());
});

app.get('/webhook/facebook', (req, res) => {
    const { 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge } = req.query;
    if (mode === 'subscribe' && token === process.env.FB_VERIFY_TOKEN) {
        console.log('✅ Facebook webhook баталгаажлаа');
        res.status(200).send(challenge);
    } else {
        res.sendStatus(403);
    }
});

app.post('/webhook/facebook', handleFBWebhook);

app.listen(PORT, () => {
    console.log(`\n🚀 Сервер ажиллаж байна!`);
    console.log(`🌐 Chat: http://localhost:${PORT}/widget.html`);
    console.log(`📊 Stats: http://localhost:${PORT}/api/stats\n`);
});