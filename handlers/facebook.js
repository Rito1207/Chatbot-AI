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
const { processMessage, getReplyMeta } = require('./chat');
const aggregator = require('../services/aggregator');

const FB_GRAPH_BASE = 'https://graph.facebook.com/v26.0/me';
const FB_API = `${FB_GRAPH_BASE}/messages`;
const FB_TOKEN = process.env.FB_PAGE_ACCESS_TOKEN;

// ═══════════════════════════════════════════════════
// 🔁 ДАВХАРДСАН EVENT ШҮҮХ
// ═══════════════════════════════════════════════════
// Facebook 20 секундэд 200 хариу аваагүй бол ижил event-ийг ДАХИН
// илгээдэг. Хамгаалалтгүй бол хэрэглэгч нэг мессежээ 2-3 удаа
// боловсруулуулж, урсгал (нэр→регистр→утас) эмх замбараагүй болно.
const seenMessages = new Map();   // mid → цаг
const MID_TTL_MS = 10 * 60 * 1000;

function alreadyHandled(mid) {
  if (!mid) return false;
  const now = Date.now();
  if (seenMessages.size > 5000) {
    for (const [k, t] of seenMessages) if (now - t > MID_TTL_MS) seenMessages.delete(k);
  }
  if (seenMessages.has(mid)) return true;
  seenMessages.set(mid, now);
  return false;
}

// ═══════════════════════════════════════════════════
// 🚦 ХЭРЭГЛЭГЧ ТУС БҮРИЙН ДАРААЛАЛ
// ═══════════════════════════════════════════════════
// Хэрэглэгч хурдан 2 мессеж бичихэд хоёулаа ЗЭРЭГ боловсрогдож,
// нэг нь нөгөөгийнхөө session төлөвийг дардаг байв (жишээ: регистр
// бичих алхамд байхад өмнөх мессежийн хариу төлвийг ухраадаг).
// Хэрэглэгч бүрийн мессежийг ДАРААЛЛААР нь боловсруулна.
const userQueues = new Map();

function enqueue(userId, task) {
  const prev = userQueues.get(userId) || Promise.resolve();
  const next = prev.then(task, task).catch(err =>
    console.error('❌ FB дараалал алдаа:', err.message)
  );
  userQueues.set(userId, next);
  // Дууссаны дараа цэвэрлэнэ (Map хэт томрохгүй)
  next.finally(() => {
    if (userQueues.get(userId) === next) userQueues.delete(userId);
  });
  return next;
}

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
// 🆕 ЭХЛЭЭД ТАРХИНЫ ТОДОРХОЙ САНАЛЫГ АВНА.
// Өмнө нь товчнуудыг хариултын ТЕКСТЭЭС regex-ээр таамагладаг байсан
// нь эмзэг байв — хариултын үг өөрчлөгдөхөд товч алга болдог. Одоо
// dialogue.js "энэ хариултын дараа юу санал болгох" гэдгээ өөрөө хэлнэ.
// Regex таамаглал нь зөвхөн урсгал доторх (тархи оролцоогүй) хариултад
// нөөц болж үлдэнэ.
function pickButtons(reply, sessionId) {
  if (sessionId) {
    const meta = getReplyMeta(sessionId);
    if (meta && Array.isArray(meta.suggestions) && meta.suggestions.length) {
      return meta.suggestions;
    }
  }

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
// Урт мессежийг УТГААР нь хуваах
// ───────────────────────────────────────────────────
// Хуучин код 1900 тэмдэгт тутамд шууд огтолдог байсан тул үг, бүр
// тоон утга дундуур тасардаг байв ("1,500,0" / "00₮"). Одоо эхлээд
// догол мөрөөр, шаардлагатай бол мөрөөр, эцэст нь л хүчээр огтолно.
const FB_LIMIT = 1900;

function splitMessage(text, limit = FB_LIMIT) {
  if (text.length <= limit) return [text];

  const parts = [];
  let current = '';

  const flush = () => { if (current.trim()) parts.push(current.trim()); current = ''; };

  for (const block of text.split(/\n\n+/)) {
    // Багтаж байвал энэ хэсэгт залгана
    if (!current || (current.length + 2 + block.length) <= limit) {
      if (block.length <= limit) {
        current = current ? current + '\n\n' + block : block;
        continue;
      }
    } else if (block.length <= limit) {
      flush();
      current = block;
      continue;
    }

    // Догол мөр өөрөө хэт урт — мөрөөр нь хуваана.
    // ⚠️ Энд flush ХИЙХГҮЙ: толгой мөр (жишээ: "📋 Гарчиг") дангаараа
    //    тусдаа мессеж болж явахгүйн тулд өмнөх агуулгадаа наалдана.
    for (const line of block.split('\n')) {
      const sep = current ? '\n' : '';
      if (current.length + sep.length + line.length <= limit) {
        current += sep + line;
      } else {
        flush();
        // Мөр ч хэт урт бол хүчээр (маш ховор)
        if (line.length > limit) {
          for (let i = 0; i < line.length; i += limit) parts.push(line.slice(i, i + limit));
        } else {
          current = line;
        }
      }
    }
  }
  flush();
  return parts.length ? parts : [text.slice(0, limit)];
}

// Хүн шиг бичих хугацаа — урт хариултад арай удаан "бичнэ"
// (шууд хариулах нь роботлог мэдрэмж төрүүлдэг)
function typingDelay(text) {
  const ms = Math.min(1800, 350 + text.length * 4);
  return new Promise(r => setTimeout(r, ms));
}

// ───────────────────────────────────────────────────
// Хариултыг ухаалгаар илгээх
// ───────────────────────────────────────────────────
async function sendSmartReply(recipientId, reply, opts = {}) {
  const buttons = pickButtons(reply, opts.sessionId || recipientId);
  const parts = splitMessage(reply);

  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    if (isLast && buttons) {
      await sendFBMessageWithButtons(recipientId, parts[i], buttons);
    } else {
      await sendFBMessage(recipientId, parts[i]);
    }
    // Хэсгүүдийн хооронд бичиж буй мэт завсарлага
    if (!isLast) {
      await typingOn(recipientId);
      await new Promise(r => setTimeout(r, 600));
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

      // ── 0. ШҮҮЛТҮҮД ────────────────────────────────────────
      // Хуудас өөрөө илгээсэн мессежийн цуурай — боловсруулбал
      // өөртэйгөө ярилцах давталтад орно
      if (event.message?.is_echo) continue;
      // "Хүлээн авлаа" / "уншлаа" мэдэгдлүүд — хариу шаардахгүй
      if (event.delivery || event.read) continue;
      // Давхардсан хүргэлт (FB retry)
      if (alreadyHandled(event.message?.mid)) {
        console.log('↩️ Давхардсан FB мессеж алгаслаа:', event.message.mid);
        continue;
      }

      // 🧩 Нийлүүлсэн мессежийг дарааллаар боловсруулагч
      const aggKey = 'fb-legacy:' + senderId;
      const deliver = ({ text, attachments }) => {
        enqueue(senderId, async () => {
          try {
            await handleMessage(senderId, text,
              attachments && attachments.length ? { attachments } : {});
          } catch (err) {
            console.error('❌ FB event боловсруулах алдаа:', err.message);
            try {
              await sendFBMessage(senderId, 'Уучлаарай, түр зуурын алдаа гарлаа. Дахин бичээд үзээрэй.');
            } catch (e) { /* ignore */ }
          }
        });
      };

      // ── 1-2. POSTBACK / QUICK REPLY — товч дарсан тул хүлээхгүй.
      //    Хүлээгдэж буй фрагментүүдийг эхэлж явуулна.
      if (event.postback || event.message?.quick_reply) {
        aggregator.flush(aggKey);
        enqueue(senderId, async () => {
          try {
            if (event.postback) return await handlePostback(senderId, event.postback);
            return await handleMessage(senderId, event.message.quick_reply.payload);
          } catch (err) {
            console.error('❌ FB event боловсруулах алдаа:', err.message);
          }
        });
        continue;
      }

      // ── 3. ХАВСРАЛТ — текстээс ӨМНӨ шалгана ──
      // ⚠️ Өмнө нь текст эхэлж шалгагддаг тул тайлбартай зургийн
      //    зураг нь чимээгүй хаягддаг байв. Одоо зураг + тайлбар
      //    хоёул хамт chat.js-ийн зургийн ойлголт руу орно.
      if (event.message?.attachments) {
        const atts = event.message.attachments;
        const kinds = atts.map(x => x.type);
        // Зүрх/сайшаалын стикер — эелдэг хариулна
        if (event.message.sticker_id || kinds.includes('like_heart')) {
          enqueue(senderId, () =>
            sendFBMessage(senderId, '😊 Баярлалаа! Асуух зүйл байвал бичээрэй.'));
          continue;
        }
        const images = atts
          .filter(x => x.type === 'image' && x.payload && x.payload.url)
          .map(x => ({ type: 'image', url: x.payload.url }));
        if (images.length) {
          markSeen(senderId);
          aggregator.push(aggKey,
            { text: event.message.text || '', attachments: images }, deliver);
          continue;
        }
        const what = kinds.includes('audio') ? 'дуу хоолой'
          : kinds.includes('video') ? 'бичлэг' : 'ийм төрлийн файл';
        enqueue(senderId, () =>
          sendFBMessageWithButtons(
            senderId,
            `Уучлаарай, ${what} сонсож/үзэж чадахгүй ч бичсэн зүйлийг тань бүрэн ойлгоно. Асуудлаа товчхон бичээд өгөөч.`,
            MAIN_MENU_BUTTONS
          ));
        continue;
      }

      // ── 4. ЭНГИЙН ТЕКСТ → 🧩 ЦУГЛУУЛАГЧ ──
      // Хүмүүс бодлоо таслаж хэд хэдэн мессежээр бичдэг тул шууд
      // хариулахгүй: "уншсан" тэмдэг тавьж, сүүлийн фрагментаас хойш
      // 10 секунд чимээгүй болтол хүлээгээд бүгдийг НЭГ ДОР уншина.
      if (event.message?.text) {
        markSeen(senderId);
        aggregator.push(aggKey, { text: event.message.text }, deliver);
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
    await sendSmartReply(senderId, reply, { sessionId: senderId });
    return;
  }

  // Бусад postback-уудыг ердийн message шиг боловсруулна
  await handleMessage(senderId, payload);
}

// ───────────────────────────────────────────────────
// Текст мессеж боловсруулах (үндсэн логик)
// ───────────────────────────────────────────────────
async function handleMessage(senderId, text, extra = {}) {
  console.log(`💬 FB: ${senderId.slice(0, 8)}... → "${text}"`);

  await markSeen(senderId);
  await typingOn(senderId);

  let reply;
  try {
    reply = await processMessage(senderId, text, 'facebook', false,
      { attachments: extra.attachments });
  } catch (err) {
    console.error('❌ processMessage алдаа:', err.message);
    await typingOff(senderId);
    await sendFBMessage(senderId, 'Уучлаарай, түр алдаа гарлаа. Дахин оролдоно уу.');
    return;
  }

  // Хүн шиг богино завсарлага — шууд хариулах нь роботлог мэдрэмж төрүүлдэг
  await typingDelay(reply);
  await typingOff(senderId);
  await sendSmartReply(senderId, reply, { sessionId: senderId });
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
    const profileUrl = `${FB_GRAPH_BASE}/messenger_profile`;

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
  sendFBDocument,
  splitMessage,
  pickButtons
};
