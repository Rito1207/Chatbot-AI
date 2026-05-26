const axios = require('axios');
const { processMessage } = require('./chat');

// Facebook руу энгийн мессеж илгээх
async function sendFBMessage(recipientId, text) {
  try {
    await axios.post(
      'https://graph.facebook.com/v18.0/me/messages',
      { recipient: { id: recipientId }, message: { text } },
      { params: { access_token: process.env.FB_PAGE_ACCESS_TOKEN } }
    );
  } catch (err) {
    console.error('FB илгээх алдаа:', err.message);
  }
}

// Facebook руу Quick Reply товчтой мессеж илгээх
async function sendFBMessageWithButtons(recipientId, text, buttons) {
  try {
    const quickReplies = buttons.map(b => ({
      content_type: 'text',
      title: b,
      payload: b
    }));

    await axios.post(
      'https://graph.facebook.com/v18.0/me/messages',
      {
        recipient: { id: recipientId },
        message: {
          text: text,
          quick_replies: quickReplies
        }
      },
      { params: { access_token: process.env.FB_PAGE_ACCESS_TOKEN } }
    );
  } catch (err) {
    console.error('FB товч илгээх алдаа:', err.message);
  }
}

// Facebook webhook-аас ирэх мессеж боловсруулах
async function handleFBWebhook(req, res) {
  const body = req.body;
  if (body.object !== 'page') return res.sendStatus(404);

  res.sendStatus(200);

  for (const entry of body.entry || []) {
    for (const event of entry.messaging || []) {
      if (!event.message?.text) continue;
      
      const senderId = event.sender.id;
      const text = event.message.text;
      
      try {
        const reply = await processMessage(senderId, text, 'facebook');
        
        // Эхний мэндчилгээ эсвэл "ойлгосонгүй" хариулт ирвэл — товчтой илгээх
        const isGreeting = /Сайн байна уу.*зээлийн/i.test(reply) || /сонголтуудаас сонгоно/i.test(reply);
        
        // Бүх хариултанд товч нэмнэ
        const quickButtons = [
          'Зээлийн мэдээлэл',
          'Миний зээл',
          'Хүсэлт өгөх',
          'Холбоо барих'
        ];
        
        // Урт мессеж бол хувааж илгээх
        if (reply.length > 1900) {
          const parts = reply.match(/[\s\S]{1,1900}/g);
          for (let i = 0; i < parts.length; i++) {
            // Зөвхөн сүүлийн хэсэгт товчнуудыг хавсаргана
            if (i === parts.length - 1) {
              await sendFBMessageWithButtons(senderId, parts[i], quickButtons);
            } else {
              await sendFBMessage(senderId, parts[i]);
              await new Promise(r => setTimeout(r, 500));
            }
          }
        } else {
          await sendFBMessageWithButtons(senderId, reply, quickButtons);
        }
      } catch (err) {
        console.error('FB алдаа:', err.message);
        await sendFBMessage(senderId, 'Уучлаарай, алдаа гарлаа. Дахин оролдоно уу.');
      }
    }
  }
}

module.exports = { handleFBWebhook };