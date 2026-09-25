// ═══════════════════════════════════════════════════════════════
// 📱 SOCIAL — Facebook Page + Instagram, ОЛОН БАЙГУУЛЛАГА
// ═══════════════════════════════════════════════════════════════
//
// Энэ файл нэг вэбхүүкээр ОЛОН байгууллагын хуудсыг үйлчилнэ.
//
//   Meta → POST /webhook/meta
//            ↓ entry[].id (page id / ig id)
//          tenants.resolveFromEntry()
//            ↓
//          тухайн байгууллагын page token-оор хариу илгээнэ
//
// ⚠️ ХАМГИЙН ЧУХАЛ АЮУЛГҮЙ БАЙДАЛ:
//    Байгууллагыг БУРУУ таньвал А компанийн харилцагчид Б компанийн
//    зээлийн мэдээлэл харагдана. Тиймээс:
//      • page id → tenant холбоос заавал байх ёстой
//      • олдоогүй бол ХАРИУЛАХГҮЙ (чимээгүй алгасна)
//      • session id-г байгууллагаар тусгаарлана
//
// ───────────────────────────────────────────────────────────────
// 📘 FACEBOOK ба 📸 INSTAGRAM-ийн ЯЛГАА
//
//   Ижил: Graph API, ижил вэбхүүк формат, ижил илгээх арга
//   Ялгаа:
//     • object: 'page' ба 'instagram'
//     • IG-д quick_replies дэмжигдэхгүй → товчийг текст болгоно
//     • IG-д 24 цагийн дүрэм илүү хатуу
//     • IG story reply, mention зэрэг нэмэлт event ирдэг
// ═══════════════════════════════════════════════════════════════

const axios = require('axios');
const { processMessage, getReplyMeta } = require('./chat');
const tenants = require('../services/tenants');
const aggregator = require('../services/aggregator');

const GRAPH = 'https://graph.facebook.com/v21.0';

// ═══════════════════════════════════════════════════════════════
// 🔁 ДАВХАРДАЛ, ДАРААЛАЛ (байгууллага бүрд тусад нь)
// ═══════════════════════════════════════════════════════════════
const seenMessages = new Map();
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

// Танихгүй хуудас ирэхэд кэшийг дахин ачаалах хязгаарлалт
let lastRefreshAt = 0;
const REFRESH_COOLDOWN_MS = 10 * 1000;

const userQueues = new Map();

function enqueue(key, task) {
  const prev = userQueues.get(key) || Promise.resolve();
  const next = prev.then(task, task).catch(err =>
    console.error('❌ Дараалал алдаа:', err.message)
  );
  userQueues.set(key, next);
  next.finally(() => { if (userQueues.get(key) === next) userQueues.delete(key); });
  return next;
}

// ═══════════════════════════════════════════════════════════════
// 📤 ИЛГЭЭХ — байгууллагын ӨӨРИЙНХ нь токеноор
// ═══════════════════════════════════════════════════════════════
async function sendAction(tenant, recipientId, action) {
  if (!tenant.facebook.pageToken) return;
  try {
    await axios.post(`${GRAPH}/me/messages`,
      { recipient: { id: recipientId }, sender_action: action },
      { params: { access_token: tenant.facebook.pageToken }, timeout: 5000 });
  } catch (err) { /* чухал биш */ }
}

async function sendText(tenant, recipientId, text, opts = {}) {
  if (!tenant.facebook.pageToken) {
    console.error('❌ Токенгүй байгууллага:', tenant.slug);
    return false;
  }
  const body = { recipient: { id: recipientId }, message: { text } };

  // Instagram quick_replies-ийг ХЯЗГААРТАЙ дэмждэг тул зөвхөн FB-д
  if (opts.quickReplies && opts.quickReplies.length && opts.platform !== 'instagram') {
    body.message.quick_replies = opts.quickReplies.slice(0, 13).map(b => ({
      content_type: 'text',
      title: b.length > 20 ? b.slice(0, 20) : b,
      payload: b
    }));
  }

  try {
    await axios.post(`${GRAPH}/me/messages`, body, {
      params: { access_token: tenant.facebook.pageToken },
      timeout: 10000
    });
    return true;
  } catch (err) {
    const fbErr = err.response?.data?.error;
    console.error(`❌ [${tenant.slug}] Илгээх алдаа:`, fbErr?.message || err.message);

    // 🔑 Токен хүчингүй болсон — байгууллагыг дахин холбох шаардлагатай
    if (fbErr && (fbErr.code === 190 || fbErr.type === 'OAuthException')) {
      console.error(`🔌 [${tenant.slug}] Page token хүчингүй боллоо. Дахин холбох шаардлагатай.`);
      tenants.markTokenInvalid(tenant.id, fbErr.message).catch(() => {});
    }
    return false;
  }
}

// PDF/файл илгээх (зөвхөн Facebook — IG файл дэмждэггүй)
async function sendDocument(tenant, recipientId, buffer, filename) {
  if (!tenant.facebook.pageToken) return false;
  try {
    const form = new FormData();
    form.append('recipient', JSON.stringify({ id: recipientId }));
    form.append('message', JSON.stringify({
      attachment: { type: 'file', payload: { is_reusable: false } }
    }));
    form.append('filedata', new Blob([buffer], { type: 'application/pdf' }), filename);

    const res = await fetch(
      `${GRAPH}/me/messages?access_token=${encodeURIComponent(tenant.facebook.pageToken)}`,
      { method: 'POST', body: form }
    );
    if (!res.ok) {
      console.error(`❌ [${tenant.slug}] Файл илгээх алдаа:`, (await res.text()).slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error(`❌ [${tenant.slug}] Файл илгээх алдаа:`, err.message);
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════
// ✂️ УРТ МЕССЕЖ ХУВААХ (facebook.js-ийн логиктой ижил)
// ═══════════════════════════════════════════════════════════════
const LIMIT = { facebook: 1900, instagram: 950 };  // IG богино хязгаартай

function splitMessage(text, limit) {
  limit = limit || LIMIT.facebook;
  if (text.length <= limit) return [text];
  const parts = [];
  let current = '';
  const flush = () => { if (current.trim()) parts.push(current.trim()); current = ''; };

  for (const block of text.split(/\n\n+/)) {
    if (!current || (current.length + 2 + block.length) <= limit) {
      if (block.length <= limit) { current = current ? current + '\n\n' + block : block; continue; }
    } else if (block.length <= limit) { flush(); current = block; continue; }

    for (const line of block.split('\n')) {
      const sep = current ? '\n' : '';
      if (current.length + sep.length + line.length <= limit) current += sep + line;
      else {
        flush();
        if (line.length > limit) {
          for (let i = 0; i < line.length; i += limit) parts.push(line.slice(i, i + limit));
        } else current = line;
      }
    }
  }
  flush();
  return parts.length ? parts : [text.slice(0, limit)];
}

async function sendReply(tenant, recipientId, reply, platform, suggestions) {
  const parts = splitMessage(reply, LIMIT[platform] || LIMIT.facebook);

  for (let i = 0; i < parts.length; i++) {
    const isLast = i === parts.length - 1;
    let text = parts[i];

    // 📸 Instagram товч дэмждэггүй тул сонголтыг ТЕКСТ болгож нэмнэ
    if (isLast && platform === 'instagram' && suggestions && suggestions.length) {
      text += '\n\n' + suggestions.slice(0, 4).map(s => '• ' + s).join('\n');
    }

    await sendText(tenant, recipientId, text, {
      quickReplies: isLast ? suggestions : null,
      platform
    });

    if (!isLast) {
      await sendAction(tenant, recipientId, 'typing_on');
      await new Promise(r => setTimeout(r, 600));
    }
  }
}

// ═══════════════════════════════════════════════════════════════
// 🎯 ВЭБХҮҮК — БҮХ БАЙГУУЛЛАГЫН EVENT НЭГ ХААЯГААР ИРНЭ
// ═══════════════════════════════════════════════════════════════
async function handleWebhook(req, res) {
  const body = req.body;

  // Meta зөвхөн эдгээр object-ийг илгээнэ
  if (body.object !== 'page' && body.object !== 'instagram') {
    return res.sendStatus(404);
  }

  // ⏱️ 20 секундэд хариулахгүй бол Meta дахин илгээнэ — шууд 200
  res.sendStatus(200);

  const platform = body.object === 'instagram' ? 'instagram' : 'facebook';

  for (const entry of body.entry || []) {
    // 🔑 ХЭНИЙ ХУУДАС ВЭ?
    let tenant = tenants.resolveFromEntry(body.object, entry);

    // Кэш хоцорсон байж болзошгүй — дахин ачаалж үзнэ.
    // ⚠️ Гэхдээ танихгүй хуудсанд олон event ирвэл өгөгдлийн санг
    //    дарамтлахгүйн тулд 10 секундэд нэгээс олон удаа ачаалахгүй.
    if (!tenant && Date.now() - lastRefreshAt > REFRESH_COOLDOWN_MS) {
      lastRefreshAt = Date.now();
      await tenants.loadAll(true);
      tenant = tenants.resolveFromEntry(body.object, entry);
    }
    // Хуучин ганц байгууллагын горим руу шилжинэ
    if (!tenant) tenant = tenants.envTenant();

    if (!tenant) {
      // ⚠️ Танихгүй хуудас — ХАРИУЛАХГҮЙ.
      //    Буруу байгууллагын нэрээр хариулахаас дуугүй байх нь дээр.
      console.warn(`⚠️ Бүртгэлгүй хуудас (${platform}): ${entry.id} — алгаслаа`);
      continue;
    }
    if (!tenant.tokenValid) {
      console.warn(`⚠️ [${tenant.slug}] Токен хүчингүй — хариулахгүй`);
      continue;
    }

    for (const event of entry.messaging || []) {
      const senderId = event.sender?.id;
      if (!senderId) continue;

      // Шүүлтүүр
      if (event.message?.is_echo) continue;
      if (event.delivery || event.read) continue;
      if (alreadyHandled(event.message?.mid)) continue;

      // 🔒 SESSION ТУСГААРЛАЛТ
      //    Байгууллага бүрийн харилцагч тусдаа орон зайд байна.
      //    Ижил Facebook хэрэглэгч хоёр өөр компанийн хуудсанд
      //    бичвэл хоёр ӨӨР яриа явна.
      const sessionId = `${platform}:${tenant.id}:${senderId}`;

      // 🧩 Нийлүүлсэн мессежийг дарааллаар нэг удаа боловсруулагч
      const deliver = ({ text, attachments }) => {
        enqueue(sessionId, async () => {
          try {
            await handleIncoming(tenant, senderId, sessionId, text, platform,
              attachments && attachments.length ? { attachments } : {});
          } catch (err) {
            console.error(`❌ [${tenant.slug}] Event алдаа:`, err.message);
            try {
              await sendText(tenant, senderId,
                'Уучлаарай, түр зуурын алдаа гарлаа. Дахин бичнэ үү.', { platform });
            } catch (e) { /* ignore */ }
          }
        });
      };

      // ── ТОВЧ ДАРАХ — шууд үйлдэл тул хүлээлгүйгээр боловсруулна.
      //    Өмнө нь хүлээгдэж байсан фрагментүүдийг эхэлж явуулна.
      if (event.postback || event.message?.quick_reply) {
        aggregator.flush(sessionId);
        const payload = event.postback
          ? event.postback.payload
          : event.message.quick_reply.payload;
        enqueue(sessionId, async () => {
          try {
            await handleIncoming(tenant, senderId, sessionId, payload, platform);
          } catch (err) {
            console.error(`❌ [${tenant.slug}] Event алдаа:`, err.message);
          }
        });
        continue;
      }

      // 📷 ХАВСРАЛТЫГ ТЕКСТЭЭС ӨМНӨ ШАЛГАНА
      // ⚠️ Өмнө нь текстийг эхэлж шалгадаг байсан тул "энэ төлбөр
      //    орсон уу?" гэсэн тайлбартай зургийн ЗУРАГ нь чимээгүй
      //    хаягддаг байв — хамгийн түгээмэл бодит хэрэглээ алдагдаж
      //    байсан. Одоо зураг + тайлбар хоёул хамт боловсрогдоно.
      if (event.message?.attachments) {
        const atts = event.message.attachments;
        const kinds = atts.map(x => x.type);

        if (event.message.sticker_id || kinds.includes('like_heart')) {
          enqueue(sessionId, () =>
            sendText(tenant, senderId,
              'Баярлалаа. Асуух зүйл байвал бичнэ үү.', { platform }));
          continue;
        }

        // 🖼️ Зураг → цуглуулагчид (зураг + дараа нь ирэх тайлбар
        //    текст ХАМТ уншигдана), OCR нь chat.js доторх vision
        const images = atts
          .filter(x => x.type === 'image' && x.payload && x.payload.url)
          .map(x => ({ type: 'image', url: x.payload.url }));
        if (images.length) {
          sendAction(tenant, senderId, 'mark_seen');
          aggregator.push(sessionId,
            { text: event.message.text || '', attachments: images }, deliver);
          continue;
        }

        // Дуу/бичлэгийг унших боломж үнэхээр байхгүй — үнэнчээр,
        // гэхдээ юу хийж чадахаа хамт хэлнэ
        const what = kinds.includes('audio') ? 'дуу хоолой'
          : kinds.includes('video') ? 'бичлэг' : 'ийм төрлийн файл';
        enqueue(sessionId, () =>
          sendText(tenant, senderId,
            `Уучлаарай, ${what} сонсож/үзэж чадахгүй ч бичсэн зүйлийг тань бүрэн ойлгоно.\n\n` +
            `Асуудлаа товчхон бичээд өгөөч — жишээ нь: "зээлийн хүү хэд вэ", "миний зээл", "төлбөрөө хийж чадахгүй байна"`,
            { platform }));
        continue;
      }

      // ── ЭНГИЙН ТЕКСТ → 🧩 ЦУГЛУУЛАГЧ ──
      // Хүмүүс бодлоо таслаж хэд хэдэн мессежээр бичдэг тул шууд
      // хариулахгүй: "уншсан" тэмдэг тавьж, сүүлийн фрагментаас хойш
      // 10 секунд чимээгүй болтол хүлээгээд БҮГДИЙГ НЭГ ДОР уншина.
      if (event.message?.text) {
        sendAction(tenant, senderId, 'mark_seen');
        aggregator.push(sessionId, { text: event.message.text }, deliver);
      }
    }
  }
}

// ── Мессеж боловсруулах ───────────────────────────────────────
async function handleIncoming(tenant, senderId, sessionId, text, platform, extra = {}) {
  console.log(`💬 [${tenant.slug}/${platform}] ${senderId.slice(0, 8)}… → "${text}"` +
    (extra.attachments ? ` (+${extra.attachments.length} зураг)` : ''));

  await sendAction(tenant, senderId, 'mark_seen');
  await sendAction(tenant, senderId, 'typing_on');

  let reply;
  try {
    // ⚠️ chat.js-д тухайн байгууллагын контекстийг дамжуулна —
    //    ингэснээр тэр байгууллагын LoanCorp сервер рүү хандана.
    //    attachments байвал зургийн ойлголтын зам ажиллана.
    reply = await processMessage(sessionId, text, platform, false,
      { tenant, attachments: extra.attachments });
  } catch (err) {
    console.error(`❌ [${tenant.slug}] processMessage:`, err.message);
    await sendAction(tenant, senderId, 'typing_off');
    await sendText(tenant, senderId,
      'Уучлаарай, түр алдаа гарлаа. Дахин оролдоно уу.', { platform });
    return;
  }

  // Хүн шиг богино завсарлага
  await new Promise(r => setTimeout(r, Math.min(1800, 350 + reply.length * 4)));
  await sendAction(tenant, senderId, 'typing_off');

  const meta = getReplyMeta(sessionId);
  await sendReply(tenant, senderId, reply, platform, meta && meta.suggestions);
}

// ═══════════════════════════════════════════════════════════════
// ✅ ВЭБХҮҮК БАТАЛГААЖУУЛАЛТ
// ═══════════════════════════════════════════════════════════════
function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.FB_VERIFY_TOKEN) {
    console.log('✅ Meta вэбхүүк баталгаажлаа');
    return res.status(200).send(challenge);
  }
  console.error('❌ Meta вэбхүүк verify token таарахгүй');
  return res.sendStatus(403);
}

module.exports = {
  handleWebhook, verifyWebhook,
  sendText, sendDocument, sendReply, splitMessage,
  GRAPH
};
