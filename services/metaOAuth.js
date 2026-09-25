// ═══════════════════════════════════════════════════════════════
// 🔗 META OAUTH — байгууллага хуудсаа ӨӨРӨӨ холбоно
// ═══════════════════════════════════════════════════════════════
//
// ЗОРИЛГО:
//   Шинэ зээлийн байгууллага нэмэхэд танаас ямар ч ажил
//   шаардагдахгүй байх. Тэд өөрсдөө:
//
//     1. "Facebook-ээр холбогдох" товч дарна
//     2. Meta-гийн зөвшөөрлийн цонхонд "Зөвшөөрөх" гэнэ
//     3. Өөрсдийн хуудсаа сонгоно
//     ✅ Дууслаа — chatbot тэр хуудсанд ажиллаж эхэлнэ
//
// ───────────────────────────────────────────────────────────────
// ⚠️ META-ГИЙН ШААРДЛАГА (ТОЙРЧ БОЛОХГҮЙ)
//
//   Энэ урсгал ажиллахын тулд ТАНЫ Meta App дараах зөвшөөрөлтэй
//   байх ёстой (App Review-ээр батлуулна):
//
//     • pages_show_list          — хуудсуудыг нь жагсаах
//     • pages_messaging          — мессеж илгээх/хүлээн авах
//     • pages_manage_metadata    — вэбхүүк бүртгэх
//     • instagram_basic          — IG акаунт холбох
//     • instagram_manage_messages— IG мессеж
//     • business_management      — (IG-д ихэвчлэн шаардана)
//
//   ➕ Business Verification (компанийн бүртгэлээр)
//
//   ⏱️ Энэ бол НЭГ УДААГИЙН ~1-3 долоо хоногийн ажил.
//      Батлагдсаны дараа ХЭДЭН Ч байгууллага 1 минутад холбогдоно.
//
//   ❌ Хууль ёсны өөр зам БАЙХГҮЙ. Хувийн акаунтаар нэвтрэх,
//      автоматжуулах зэрэг нь Meta-гийн журам зөрчиж, хуудас
//      хаагдахад хүргэнэ.
// ═══════════════════════════════════════════════════════════════

const axios = require('axios');
const crypto = require('crypto');
const tenants = require('./tenants');

const GRAPH = 'https://graph.facebook.com/v21.0';
const APP_ID = process.env.META_APP_ID;
const APP_SECRET = process.env.META_APP_SECRET;
const REDIRECT_URI = process.env.META_REDIRECT_URI;   // https://таны-домэйн/connect/callback

// Шаардлагатай зөвшөөрлүүд
const SCOPES = [
  'pages_show_list',
  'pages_messaging',
  'pages_manage_metadata',
  'pages_read_engagement',
  'instagram_basic',
  'instagram_manage_messages',
  'business_management'
].join(',');

// CSRF хамгаалалт — state параметр
const pendingStates = new Map();
const STATE_TTL_MS = 10 * 60 * 1000;

function createState(meta) {
  const state = crypto.randomBytes(24).toString('hex');
  pendingStates.set(state, { at: Date.now(), ...meta });
  // Хуучирсныг цэвэрлэх
  for (const [k, v] of pendingStates) {
    if (Date.now() - v.at > STATE_TTL_MS) pendingStates.delete(k);
  }
  return state;
}

function consumeState(state) {
  const rec = pendingStates.get(state);
  if (!rec) return null;
  pendingStates.delete(state);
  if (Date.now() - rec.at > STATE_TTL_MS) return null;
  return rec;
}

function isConfigured() {
  return !!(APP_ID && APP_SECRET && REDIRECT_URI);
}

// ── 1. Холбогдох холбоос үүсгэх ──────────────────────────────
function buildAuthUrl(meta) {
  if (!isConfigured()) return null;
  const state = createState(meta || {});
  const params = new URLSearchParams({
    client_id: APP_ID,
    redirect_uri: REDIRECT_URI,
    state,
    scope: SCOPES,
    response_type: 'code'
  });
  return `https://www.facebook.com/v21.0/dialog/oauth?${params}`;
}

// ── 2. Код → хэрэглэгчийн токен ──────────────────────────────
async function exchangeCode(code) {
  const r = await axios.get(`${GRAPH}/oauth/access_token`, {
    params: {
      client_id: APP_ID,
      client_secret: APP_SECRET,
      redirect_uri: REDIRECT_URI,
      code
    },
    timeout: 15000
  });
  return r.data.access_token;
}

// ── 3. Богино → УРТ хугацааны токен ──────────────────────────
// Урт хугацааны хэрэглэгчийн токеноос авсан PAGE токен нь
// хугацаагүй байдаг — тиймээс энэ алхам ЗААВАЛ.
async function toLongLived(shortToken) {
  const r = await axios.get(`${GRAPH}/oauth/access_token`, {
    params: {
      grant_type: 'fb_exchange_token',
      client_id: APP_ID,
      client_secret: APP_SECRET,
      fb_exchange_token: shortToken
    },
    timeout: 15000
  });
  return r.data.access_token;
}

// ── 4. Хэрэглэгчийн удирддаг хуудсуудыг авах ─────────────────
async function listPages(userToken) {
  const r = await axios.get(`${GRAPH}/me/accounts`, {
    params: {
      access_token: userToken,
      fields: 'id,name,access_token,instagram_business_account{id,username}'
    },
    timeout: 15000
  });
  return (r.data.data || []).map(p => ({
    pageId: p.id,
    pageName: p.name,
    pageToken: p.access_token,
    instagram: p.instagram_business_account
      ? { accountId: p.instagram_business_account.id,
          username: p.instagram_business_account.username }
      : null
  }));
}

// ── 5. Тухайн хуудсыг вэбхүүкт бүртгэх ───────────────────────
// Үүнгүйгээр Meta мессежийг бидэн рүү илгээхгүй.
async function subscribePage(pageId, pageToken) {
  const fields = [
    'messages', 'messaging_postbacks', 'messaging_optins',
    'message_deliveries', 'message_reads', 'messaging_referrals'
  ].join(',');
  const r = await axios.post(`${GRAPH}/${pageId}/subscribed_apps`, null, {
    params: { subscribed_fields: fields, access_token: pageToken },
    timeout: 15000
  });
  return r.data;
}

// ── 6. Бүх зүйлийг нэгтгэж байгууллага үүсгэх ────────────────
async function connectPage(selection) {
  const { pageId, pageName, pageToken, instagram, slug, name,
          loancorpUrl, loancorpToken } = selection;

  // Вэбхүүкт бүртгэнэ (алдаа гарвал ч байгууллагыг хадгална —
  // админ дараа нь гараар засаж болно)
  let subscribed = false;
  try {
    await subscribePage(pageId, pageToken);
    subscribed = true;
  } catch (err) {
    console.error('⚠️ Хуудас вэбхүүкт бүртгэхэд алдаа:',
      err.response?.data?.error?.message || err.message);
  }

  const tenant = await tenants.upsert({
    slug: slug || ('fb-' + pageId),
    name: name || pageName,
    fbPageId: pageId,
    fbPageName: pageName,
    fbPageToken: pageToken,
    igAccountId: instagram ? instagram.accountId : null,
    igUsername: instagram ? instagram.username : null,
    loancorpUrl: loancorpUrl || null,
    loancorpToken: loancorpToken || null
  });

  return { tenant, subscribed };
}

// ── Токен эрүүл эсэхийг шалгах ───────────────────────────────
async function checkToken(pageToken) {
  try {
    const r = await axios.get(`${GRAPH}/me`, {
      params: { access_token: pageToken, fields: 'id,name' },
      timeout: 8000
    });
    return { ok: true, page: r.data };
  } catch (err) {
    const e = err.response?.data?.error;
    return { ok: false, code: e?.code, message: e?.message || err.message };
  }
}

// ── Тохиргооны шалгалт (админд юу дутууг харуулна) ───────────
function setupStatus() {
  return {
    configured: isConfigured(),
    appId: APP_ID ? APP_ID.slice(0, 6) + '…' : null,
    redirectUri: REDIRECT_URI || null,
    verifyTokenSet: !!process.env.FB_VERIFY_TOKEN,
    encryptionKeySet: !!process.env.TOKEN_ENCRYPTION_KEY,
    requiredScopes: SCOPES.split(','),
    missing: [
      !APP_ID && 'META_APP_ID',
      !APP_SECRET && 'META_APP_SECRET',
      !REDIRECT_URI && 'META_REDIRECT_URI',
      !process.env.FB_VERIFY_TOKEN && 'FB_VERIFY_TOKEN',
      !process.env.TOKEN_ENCRYPTION_KEY && 'TOKEN_ENCRYPTION_KEY'
    ].filter(Boolean),
    note: 'Эдгээр зөвшөөрлийг Meta App Review-ээр батлуулсны дараа ' +
          'байгууллагууд өөрсдөө хуудсаа холбоно.'
  };
}

module.exports = {
  isConfigured, buildAuthUrl, consumeState,
  exchangeCode, toLongLived, listPages, subscribePage,
  connectPage, checkToken, setupStatus, SCOPES
};
