// ═══════════════════════════════════════════════════
// 📱 FACEBOOK MESSENGER HANDLER — Засварласан
// ═══════════════════════════════════════════════════
// Гол өөрчлөлтүүд:
//   1. Flow дотор товч хавсаргахаа болино (хэрэглэгчийг төөрөлдүүлдэг)
//   2. "Get Started" болон postback товчны event дэмжсэн
//   3. Quick reply товчнууд нөхцөл байдалд тохирно
//   4. Mark seen + typing indicator нэмсэн (мэргэжлийн харагдана)
//   5. Алдааны лог сайжруулсан
// ═══════════════════════════════════════════════════

const axios = require('axios');
const { processMessage } = require('./chat');

const FB_API = 'https://graph.facebook.com/v18.0/me/messages';
const FB_TOKEN = process.env.FB_PAGE_ACCESS_TOKEN;

// ───────────────────────────────────────────────────
// Үндсэн товчнууд — зөвхөн эхний цэс эсвэл "ойлгосонгүй" үед
// ───────────────────────────────────────────────────
const MAIN_MENU_BUTTONS = [
  'Зээлийн мэдээлэл',
  'Миний зээл',
  'Хүсэлт өгөх',
  'Холбоо барих'
];

// ───────────────────────────────────────────────────
// Туслах: Энэ хариулт нь үндсэн цэс үү?
// (мэндчилгээ, "ойлгосонгүй" гэх мэт цэгцтэй эхлэлүүд)
// ───────────────────────────────────────────────────
function isMenuReply(reply) {
  return (
    /Сайн байна уу[\s\S]*зээлийн/i.test(reply) ||
    /сонголтуудаас сонгоно/i.test(reply) ||
    /асуултыг ойлгож чадсангүй/i.test(reply) ||
    /Танд баярлалаа/i.test(reply) ||
    /Сайхан өдөр/i.test(reply)
  );
}

// ───────────────────────────────────────────────────
// Туслах: Хариулт нь хэрэглэгчээс input хүлээж байна уу?
// (нэр, утас, регистр, дүн, зориулалт г.м.)
// Эдгээр үед товчнууд оруулахгүй — учир нь хэрэглэгч бичих ёстой
// ───────────────────────────────────────────────────
function isInputExpected(reply) {
  return (
    /Нэрээ бичнэ үү/i.test(reply) ||
    /Регистрийн дугаараа/i.test(reply) ||
    /Утасны дугаараа бичнэ үү/i.test(reply) ||
    /Хэдэн төгрөгийн/i.test(reply) ||
    /зориулалтаа товч бичнэ үү/i.test(reply) ||
    /Утасны дугаар эсвэл регистрийн дугаараа/i.test(reply) ||
    /Хэдэн сар сунгах/i.test(reply) ||
    /регистрээ дахин/i.test(reply) ||
    /бичнэ үү/i.test(reply)
  );
}

// ───────────────────────────────────────────────────
// Туслах: Хариулт нь "тийм/үгүй" асуулт уу?
// ───────────────────────────────────────────────────
function isYesNoQuestion(reply) {
  return /Тийм.*Үгүй|\(Тийм \/ Үгүй\)|баталгаажуулах уу/i.test(reply);
}

// ───────────────────────────────────────────────────
// Туслах: Хариулт нь зээлийн дэлгэрэнгүй (хаах/сунгах/буцах сонголттой) уу?
// ───────────────────────────────────────────────────
function isLoanActionPrompt(reply) {
  return /"Хаах"[\s\S]*"Сунгах"[\s\S]*"Буцах"|🤔 Сонголтуудаас сонгоно уу:/i.test(reply);
}

// ───────────────────────────────────────────────────
// Хариултын төрөлд тохирох товчнуудыг сонгох
// ───────────────────────────────────────────────────
function pickButtons(reply) {
  // Хэрэглэгч бичих ёстой үед товч байх ёсгүй
  if (isInputExpected(reply)) return null;

  // Тийм/үгүй асуултын үед
  if (isYesNoQuestion(reply)) return ['Тийм', 'Үгүй'];

  // Зээлийн дэлгэрэнгүй харсны дараа
  if (isLoanActionPrompt(reply)) return ['Хаах', 'Сунгах', 'Гэрээ', 'Буцах'];

  // Үндсэн цэс эсвэл "ойлгосонгүй" үед
  if (isMenuReply(reply)) return MAIN_MENU_BUTTONS;

  // Бусад үед товч оруулахгүй (хэт олон товч хэрэглэгчийг төөрөлдүүлнэ)
  return null;
}

// ═══════════════════════════════════════════════════
// FACEBOOK API ДУУДЛАГА
// ═══════════════════════════════════════════════════

// Mark message as seen (хэрэглэгч уншиж байгааг харна)
async function markSeen(recipientId) {
  try {
    await axios.post(FB_API,
      { recipient: { id: recipientId }, sender_action: 'mark_seen' },
      { params: { access_token: FB_TOKEN } }
    );
  } catch (err) {
    // Чухал биш — алдаа гарвал ч continue хийнэ
  }
}

// Typing indicator (... харагдана)
async function typingOn(recipientId) {
  try {
    await axios.post(FB_API,
      { recipient: { id: recipientId }, sender_action: 'typing_on' },
      { params: { access_token: FB_TOKEN } }
    );
  } catch (err) {}
}

async function typingOff(recipientId) {
  try {
    await axios.post(FB_API,
      { recipient: { id: recipientId }, sender_action: 'typing_off' },
      { params: { access_token: FB_TOKEN } }
    );
  } catch (err) {}
}

// Энгийн мессеж илгээх
async function sendFBMessage(recipientId, text) {
  try {
    await axios.post(FB_API,
      { recipient: { id: recipientId }, message: { text } },
      { params: { access_token: FB_TOKEN } }
    );
  } catch (err) {
    console.error('❌ FB илгээх алдаа:', err.response?.data || err.message);
  }
}

// 📄 PDF файл илгээх (multipart upload — нийтэд ил URL шаардахгүй)
// Node 18+-ийн төрөлх fetch/FormData/Blob ашиглана
async function sendFBDocument(recipientId, buffer, filename) {
  try {
    const form = new FormData();
    form.append('recipient', JSON.stringify({ id: recipientId }));
    form.append('message', JSON.stringify({
      attachment: { type: 'file', payload: { is_reusable: false } }
    }));
    form.append('filedata', new Blob([buffer], { type: 'application/pdf' }), filename);

    const res = await fetch(`${FB_API}?access_token=${encodeURIComponent(FB_TOKEN)}`, {
      method: 'POST',
      body: form
    });
    if (!res.ok) {
      const errBody = await res.text();
      console.error('❌ FB файл илгээх алдаа:', errBody.slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error('❌ FB файл илгээх алдаа:', err.message);
    return false;
  }
}

// Quick Reply товчтой мессеж
async function sendFBMessageWithButtons(recipientId, text, buttons) {
  try {
    const quickReplies = buttons.slice(0, 13).map(b => ({
      content_type: 'text',
      title: b.length > 20 ? b.slice(0, 20) : b,  // FB-ийн 20-тэмдэгтийн хязгаар
      payload: b
    }));

    await axios.post(FB_API,
      {
        recipient: { id: recipientId },
        message: {
          text: text,
          quick_replies: quickReplies
        }
      },
      { params: { access_token: FB_TOKEN } }
    );
  } catch (err) {
    console.error('❌ FB товч илгээх алдаа:', err.response?.data || err.message);
    // Fallback: товчгүй илгээх
    await sendFBMessage(recipientId, text);
  }
}

// ───────────────────────────────────────────────────
// Хариултыг ухаалгаар илгээх (урт мессеж → хэсэгчилнэ)
// ───────────────────────────────────────────────────
async function sendSmartReply(recipientId, reply) {
  const buttons = pickButtons(reply);

  // Урт мессеж — 2000 тэмдэгтээс илүү бол хувааж илгээх (FB-ийн limit)
  if (reply.length > 1900) {
    const parts = reply.match(/[\s\S]{1,1900}/g);
    for (let i = 0; i < parts.length; i++) {
      const isLast = i === parts.length - 1;
      if (isLast && buttons) {
        await sendFBMessageWithButtons(recipientId, parts[i], buttons);
      } else {
        await sendFBMessage(recipientId, parts[i]);
      }
      // Хэт хурдан илгээхээс зайлсхийх
      if (!isLast) await new Promise(r => setTimeout(r, 500));
    }
  } else {
    if (buttons) {
      await sendFBMessageWithButtons(recipientId, reply, buttons);
    } else {
      await sendFBMessage(recipientId, reply);
    }
  }
}

// ═══════════════════════════════════════════════════
// WEBHOOK BOLOVSRUULAGCH
// ═══════════════════════════════════════════════════
async function handleFBWebhook(req, res) {
  const body = req.body;

  // Зөвхөн "page" event-ийг хүлээн авна
  if (body.object !== 'page') {
    return res.sendStatus(404);
  }

  // FB-д 200 буцаах нь маш чухал (өөрөөр 20 секундын дотор retry хийнэ)
  res.sendStatus(200);

  for (const entry of body.entry || []) {
    for (const event of entry.messaging || []) {
      const senderId = event.sender?.id;
      if (!senderId) continue;

      try {
        // ── 1. POSTBACK (Get Started, Persistent Menu гэх мэт) ──
        if (event.postback) {
          await handlePostback(senderId, event.postback);
          continue;
        }

        // ── 2. QUICK REPLY (товч дарсан) ──
        if (event.message?.quick_reply) {
          const payload = event.message.quick_reply.payload;
          await handleMessage(senderId, payload);
          continue;
        }

        // ── 3. ENGIIN MESSAGE (текст) ──
        if (event.message?.text) {
          await handleMessage(senderId, event.message.text);
          continue;
        }

        // ── 4. Бусад event (sticker, attachment г.м.) ──
        if (event.message?.attachments) {
          await sendFBMessage(senderId, '🤔 Уучлаарай, би зөвхөн текст мессеж ойлгодог.\n\nТа доорх товчнуудаас сонгоно уу 👇');
          await sendFBMessageWithButtons(senderId, 'Та юу хиймээр байна?', MAIN_MENU_BUTTONS);
        }
      } catch (err) {
        console.error('❌ FB event боловсруулах алдаа:', err.message);
        try {
          await sendFBMessage(senderId, 'Уучлаарай, алдаа гарлаа. Дахин оролдоно уу.');
        } catch (e) {
          // ignore
        }
      }
    }
  }
}

// ───────────────────────────────────────────────────
// Postback event (Get Started, menu товч)
// ───────────────────────────────────────────────────
async function handlePostback(senderId, postback) {
  const payload = postback.payload;
  console.log(`📌 Postback: ${payload} (sender: ${senderId})`);

  // "Get Started" буюу хамгийн анхны товч
  if (payload === 'GET_STARTED' || payload === 'GET_STARTED_PAYLOAD') {
    await markSeen(senderId);
    await typingOn(senderId);

    // Эхний мэндчилгээг processMessage-аар авах
    const reply = await processMessage(senderId, 'сайн байна уу', 'facebook');
    await typingOff(senderId);
    await sendSmartReply(senderId, reply);
    return;
  }

  // Бусад postback-уудыг ердийн message шиг боловсруулна
  await handleMessage(senderId, payload);
}

// ───────────────────────────────────────────────────
// Текст мессеж боловсруулах (үндсэн логик)
// ───────────────────────────────────────────────────
async function handleMessage(senderId, text) {
  console.log(`💬 FB: ${senderId.slice(0, 8)}... → "${text}"`);

  await markSeen(senderId);
  await typingOn(senderId);

  let reply;
  try {
    reply = await processMessage(senderId, text, 'facebook');
  } catch (err) {
    console.error('❌ processMessage алдаа:', err.message);
    await typingOff(senderId);
    await sendFBMessage(senderId, 'Уучлаарай, түр алдаа гарлаа. Дахин оролдоно уу.');
    return;
  }

  await typingOff(senderId);
  await sendSmartReply(senderId, reply);
}

// ═══════════════════════════════════════════════════
// MESSENGER PROFILE SETUP (anх удаа эхлүүлэх үед)
// ═══════════════════════════════════════════════════
// Энэ функцыг нэг л удаа дуудах хэрэгтэй — Facebook Page дээр
// "Get Started" товч болон Persistent Menu-г тохируулна.
//
// Хэрхэн ажиллуулах:
//   const { setupMessengerProfile } = require('./handlers/facebook');
//   setupMessengerProfile();
// ═══════════════════════════════════════════════════
async function setupMessengerProfile() {
  if (!FB_TOKEN) {
    console.warn('⚠️  FB_PAGE_ACCESS_TOKEN тохируулагдаагүй — profile setup алгассан');
    return;
  }

  try {
    const profileUrl = 'https://graph.facebook.com/v18.0/me/messenger_profile';

    await axios.post(profileUrl,
      {
        get_started: {
          payload: 'GET_STARTED'
        },
        greeting: [{
          locale: 'default',
          text: 'Сайн байна уу! 👋 Бид зээлийн талаар тусалъя. "Эхлэх" товчийг дарна уу.'
        }],
        persistent_menu: [{
          locale: 'default',
          composer_input_disabled: false,
          call_to_actions: [
            { type: 'postback', title: '📋 Зээлийн мэдээлэл', payload: 'Зээлийн мэдээлэл' },
            { type: 'postback', title: '💼 Миний зээл', payload: 'Миний зээл' },
            { type: 'postback', title: '📝 Хүсэлт өгөх', payload: 'Хүсэлт өгөх' },
            { type: 'postback', title: '📞 Холбоо барих', payload: 'Холбоо барих' }
          ]
        }]
      },
      { params: { access_token: FB_TOKEN } }
    );

    console.log('✅ Facebook Messenger Profile тохируулагдлаа');
  } catch (err) {
    console.error('❌ Messenger Profile setup алдаа:', err.response?.data || err.message);
  }
}

module.exports = {
  handleFBWebhook,
  setupMessengerProfile,
  // Туршилтанд хэрэгтэй бол:
  sendFBMessage,
  sendFBMessageWithButtons,
  sendFBDocument
};
