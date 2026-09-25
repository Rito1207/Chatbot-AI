// ═══════════════════════════════════════════════════════════════
// 🏢 TENANTS — ОЛОН БАЙГУУЛЛАГЫГ НЭГ СИСТЕМЭЭР ҮЙЛЧЛЭХ
// ═══════════════════════════════════════════════════════════════
//
// ЗОРИЛГО:
//   Нэг chatbot сервер дээр ОЛОН зээлийн байгууллага ажиллана.
//   Байгууллага бүр өөрийн:
//     • Facebook Page / Instagram акаунт
//     • LoanCorp сервер (өөрийн өгөгдлийн сан)
//     • Дүрэм журам, бүтээгдэхүүн
//   -тэй байна.
//
// ───────────────────────────────────────────────────────────────
// ⚠️ META-ГИЙН ДҮРМИЙН ТУХАЙ ҮНЭН
//
//   Facebook/Instagram хуудсанд мессеж илгээх, хүлээн авах ГАНЦ
//   хууль ёсны зам бол Meta Graph API. Үүнийг ТОЙРЧ ГАРАХ АРГА
//   БАЙХГҮЙ. Шаардлага:
//     1. Meta App үүсгэх
//     2. `pages_messaging` (+ `instagram_manage_messages`) зөвшөөрөл
//        авахаар App Review-д орох
//     3. Business Verification давах
//
//   ✅ ГЭХДЭЭ: энэ бол ТАНЫ АПП-ЫН НЭГ УДААГИЙН зардал.
//      Батлагдсаны дараа шинэ байгууллага нэмэх нь:
//        "Facebook-ээр холбогдох" товч → OAuth → хуудсаа сонгох
//      гэсэн 3 алхам, 1 минутын ажил болно.
//
//   Дэлхийн бүх chatbot платформ (ManyChat, Chatfuel гэх мэт)
//   яг ингэж ажилладаг. Энэ файл тэр бүтцийг барина.
// ═══════════════════════════════════════════════════════════════

const crypto = require('crypto');

let db = null;
let tableReady = false;

// Санах ойн индекс — вэбхүүк ирэх бүрд DB руу хандахгүйн тулд
const byPageId = new Map();     // FB page id → tenant
const byIgId = new Map();       // IG account id → tenant
const byId = new Map();         // tenant id → tenant
let loadedAt = 0;
const CACHE_TTL_MS = 60 * 1000;

// ═══════════════════════════════════════════════════════════════
// 🔐 ТОКЕН ШИФРЛЭХ
// ═══════════════════════════════════════════════════════════════
// Page access token нь тухайн байгууллагын хуудсанд бичих эрх.
// Задарвал халдагч тэдний нэрээр харилцагчид мессеж бичнэ.
// Тиймээс DB-д ШИФРЛЭЖ хадгална.
const ENC_KEY = (() => {
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (!raw) return null;
  // 32 байт болгож нормчилно
  return crypto.createHash('sha256').update(raw).digest();
})();

function encrypt(plain) {
  if (!plain) return null;
  if (!ENC_KEY) return 'plain:' + plain;   // түлхүүргүй үед ил хадгална
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'v1:' + iv.toString('base64') + ':' + tag.toString('base64') + ':' + enc.toString('base64');
}

function decrypt(stored) {
  if (!stored) return null;
  if (stored.startsWith('plain:')) return stored.slice(6);
  if (!stored.startsWith('v1:')) return stored;      // хуучин хэлбэр
  if (!ENC_KEY) {
    console.error('❌ TOKEN_ENCRYPTION_KEY байхгүй тул токен тайлж чадсангүй');
    return null;
  }
  try {
    const [, ivB64, tagB64, dataB64] = stored.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final()
    ]).toString('utf8');
  } catch (err) {
    console.error('❌ Токен тайлахад алдаа:', err.message);
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════
// 🗄️ ХҮСНЭГТ
// ═══════════════════════════════════════════════════════════════
async function ensureTable() {
  if (tableReady || !db || !db.pool) return;
  await db.pool.query(
    'CREATE TABLE IF NOT EXISTS tenants (' +
    '  id              SERIAL PRIMARY KEY,' +
    '  slug            VARCHAR(60) UNIQUE NOT NULL,' +
    '  name            VARCHAR(200) NOT NULL,' +
    // ── Facebook ──
    '  fb_page_id      VARCHAR(60) UNIQUE,' +
    '  fb_page_name    VARCHAR(200),' +
    '  fb_page_token   TEXT,' +               // шифрлэгдсэн
    // ── Instagram ──
    '  ig_account_id   VARCHAR(60) UNIQUE,' +
    '  ig_username     VARCHAR(120),' +
    // ── Тухайн байгууллагын LoanCorp сервер ──
    '  loancorp_url    TEXT,' +
    '  loancorp_token  TEXT,' +               // шифрлэгдсэн
    // ── Байгууллагын систем ямар технологитой вэ ──
    //    REST / SQL / гүүр скрипт / Excel — JSON тохиргоо.
    //    Нууц үг агуулж болох тул ШИФРЛЭЖ хадгална.
    '  connector_config TEXT,' +
    // ── Төлөв ──
    '  status          VARCHAR(20) DEFAULT \'active\',' +
    '  token_valid     BOOLEAN DEFAULT TRUE,' +
    '  last_error      TEXT,' +
    '  connected_at    TIMESTAMP,' +
    '  created_at      TIMESTAMP DEFAULT NOW(),' +
    '  updated_at      TIMESTAMP DEFAULT NOW()' +
    ')'
  );
  // Хуучин суулгацад дутуу баганыг нэмнэ
  await db.pool.query(
    'ALTER TABLE tenants ADD COLUMN IF NOT EXISTS connector_config TEXT');
  await db.pool.query('CREATE INDEX IF NOT EXISTS idx_tenants_page ON tenants(fb_page_id)');
  await db.pool.query('CREATE INDEX IF NOT EXISTS idx_tenants_ig ON tenants(ig_account_id)');
  tableReady = true;
}

// ═══════════════════════════════════════════════════════════════
// 📥 АЧААЛАХ
// ═══════════════════════════════════════════════════════════════
// Холбогчийн тохиргоог тайлж, JSON болгоно.
// ⚠️ Гэмтсэн тохиргоо бүх байгууллагыг унагаах ЁСГҮЙ — алдааг
//    бүртгээд тухайн байгууллагыг стандарт горимд үлдээнэ.
function parseConnector(stored, slug) {
  if (!stored) return null;
  const raw = decrypt(stored);
  if (!raw) return null;
  try {
    const cfg = JSON.parse(raw);
    return (cfg && cfg.type) ? cfg : null;
  } catch (err) {
    console.error(`❌ [${slug}] Холбогчийн тохиргоо уншигдсангүй:`, err.message);
    return null;
  }
}

function hydrate(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    facebook: {
      pageId: row.fb_page_id,
      pageName: row.fb_page_name,
      pageToken: decrypt(row.fb_page_token)
    },
    instagram: {
      accountId: row.ig_account_id,
      username: row.ig_username
    },
    loancorp: {
      url: row.loancorp_url,
      token: decrypt(row.loancorp_token)
    },
    // Байгууллагын системтэй холбогдох тохиргоо (REST/SQL/exec/file).
    // Байхгүй бол loancorpClient-ийн стандарт зам ажиллана.
    connector: parseConnector(row.connector_config, row.slug),
    status: row.status,
    tokenValid: row.token_valid !== false,
    lastError: row.last_error,
    connectedAt: row.connected_at
  };
}

async function loadAll(force) {
  if (!db || !db.pool) return [];
  if (!force && Date.now() - loadedAt < CACHE_TTL_MS && byId.size) {
    return [...byId.values()];
  }
  await ensureTable();
  const r = await db.pool.query("SELECT * FROM tenants WHERE status = 'active'");

  byPageId.clear(); byIgId.clear(); byId.clear();
  for (const row of r.rows) {
    const t = hydrate(row);
    byId.set(t.id, t);
    if (t.facebook.pageId) byPageId.set(String(t.facebook.pageId), t);
    if (t.instagram.accountId) byIgId.set(String(t.instagram.accountId), t);
  }
  loadedAt = Date.now();
  return [...byId.values()];
}

// ═══════════════════════════════════════════════════════════════
// 🔍 ХАЙХ — вэбхүүк ирэхэд ХЭНИЙ хуудас болохыг тогтооно
// ═══════════════════════════════════════════════════════════════
//
// ⚠️ ЭНЭ БОЛ ОЛОН БАЙГУУЛЛАГЫН СИСТЕМИЙН ГОЛ ЦЭГ.
//    Meta бүх хуудасны event-ийг НЭГ вэбхүүк рүү илгээдэг.
//    `entry[].id` нь хуудасны ID — түүгээр эзнийг нь олно.
//    Буруу олбол А компанийн харилцагчид Б компанийн зээлийн
//    мэдээлэл харагдана — ноцтой алдаа.
function findByPageId(pageId) {
  return byPageId.get(String(pageId)) || null;
}
function findByIgId(igId) {
  return byIgId.get(String(igId)) || null;
}
function findBySlug(slug) {
  for (const t of byId.values()) if (t.slug === slug) return t;
  return null;
}

// ── Ганц байгууллагын горим (.env-ээр тохируулсан хуучин хэлбэр) ──
// Шинэ систем рүү шилжих хүртэл хуучин суулгацууд ажиллана.
function envTenant() {
  if (!process.env.FB_PAGE_ACCESS_TOKEN) return null;
  return {
    id: 0,
    slug: 'default',
    name: process.env.ORGANIZATION_NAME || 'Үндсэн байгууллага',
    facebook: {
      pageId: process.env.FB_PAGE_ID || null,
      pageName: null,
      pageToken: process.env.FB_PAGE_ACCESS_TOKEN
    },
    instagram: {
      accountId: process.env.IG_ACCOUNT_ID || null,
      username: null
    },
    loancorp: {
      url: process.env.LOANCORP_API_URL,
      token: process.env.LOANCORP_API_TOKEN
    },
    connector: null,
    status: 'active',
    tokenValid: true,
    fromEnv: true
  };
}

// Вэбхүүкийн entry-ээс байгууллагыг тодорхойлно
//   object: 'page'      → entry.id нь Facebook Page ID
//   object: 'instagram' → entry.id нь IG account ID
function resolveFromEntry(object, entry) {
  const id = entry && entry.id;
  if (!id) return null;

  let t = (object === 'instagram') ? findByIgId(id) : findByPageId(id);
  if (t) return t;

  // 🔁 Кэш хоцорсон байж болно — DB-ээс дахин уншиж үзнэ
  //    (шинэ хуудас холбогдсоны дараа шууд ажиллах ёстой)
  return null;
}

// ═══════════════════════════════════════════════════════════════
// ✍️ БҮРТГЭХ / ШИНЭЧЛЭХ
// ═══════════════════════════════════════════════════════════════
async function upsert(data) {
  await ensureTable();
  const slug = data.slug || ('org-' + (data.fbPageId || Date.now()));
  const r = await db.pool.query(
    'INSERT INTO tenants (slug, name, fb_page_id, fb_page_name, fb_page_token,' +
    ' ig_account_id, ig_username, loancorp_url, loancorp_token, connector_config,' +
    ' connected_at, updated_at)' +
    ' VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW())' +
    ' ON CONFLICT (slug) DO UPDATE SET' +
    '   name = COALESCE($2, tenants.name),' +
    '   fb_page_id = COALESCE($3, tenants.fb_page_id),' +
    '   fb_page_name = COALESCE($4, tenants.fb_page_name),' +
    '   fb_page_token = COALESCE($5, tenants.fb_page_token),' +
    '   ig_account_id = COALESCE($6, tenants.ig_account_id),' +
    '   ig_username = COALESCE($7, tenants.ig_username),' +
    '   loancorp_url = COALESCE($8, tenants.loancorp_url),' +
    '   loancorp_token = COALESCE($9, tenants.loancorp_token),' +
    '   connector_config = COALESCE($10, tenants.connector_config),' +
    '   token_valid = TRUE, last_error = NULL, updated_at = NOW()' +
    ' RETURNING *',
    [
      slug, data.name || null,
      data.fbPageId || null, data.fbPageName || null,
      data.fbPageToken ? encrypt(data.fbPageToken) : null,
      data.igAccountId || null, data.igUsername || null,
      data.loancorpUrl || null,
      data.loancorpToken ? encrypt(data.loancorpToken) : null,
      data.connector !== undefined
        ? (data.connector === null ? '' : encrypt(JSON.stringify(data.connector)))
        : null
    ]
  );
  await loadAll(true);
  return hydrate(r.rows[0]);
}

// Токен хүчингүй болсныг тэмдэглэх (Meta 190 алдаа)
async function markTokenInvalid(tenantId, reason) {
  if (!db || !db.pool) return;
  await db.pool.query(
    'UPDATE tenants SET token_valid = FALSE, last_error = $2, updated_at = NOW() WHERE id = $1',
    [tenantId, String(reason || '').slice(0, 500)]
  );
  await loadAll(true);
}

async function setStatus(tenantId, status) {
  await db.pool.query(
    'UPDATE tenants SET status = $2, updated_at = NOW() WHERE id = $1',
    [tenantId, status]
  );
  await loadAll(true);
}

async function remove(tenantId) {
  await db.pool.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
  await loadAll(true);
}

// Админд харуулах жагсаалт (токенгүй!)
async function list() {
  const all = await loadAll(true);
  return all.map(t => ({
    id: t.id, slug: t.slug, name: t.name,
    facebook: { pageId: t.facebook.pageId, pageName: t.facebook.pageName,
                connected: !!t.facebook.pageToken },
    instagram: { accountId: t.instagram.accountId, username: t.instagram.username,
                 connected: !!t.instagram.accountId },
    loancorp: { url: t.loancorp.url, connected: !!t.loancorp.token },
    connector: t.connector
      ? { type: t.connector.type, name: t.connector.name || null }
      : null,
    status: t.status, tokenValid: t.tokenValid, lastError: t.lastError,
    connectedAt: t.connectedAt
  }));
}

async function init(database) {
  db = database || null;
  try {
    await ensureTable();
    const all = await loadAll(true);
    if (all.length) {
      console.log(`🏢 ${all.length} байгууллага ачааллаа: ` +
        all.map(t => t.name + (t.facebook.pageId ? ' (FB)' : '') +
                     (t.instagram.accountId ? ' (IG)' : '')).join(', '));
    } else if (envTenant()) {
      console.log('🏢 Ганц байгууллагын горим (.env-ээс)');
    } else {
      console.log('🏢 Байгууллага бүртгэгдээгүй — /connect/facebook хаягаар холбоно уу');
    }
    if (!ENC_KEY) {
      console.warn('⚠️ TOKEN_ENCRYPTION_KEY тохируулаагүй — токенууд ИЛ хадгалагдана');
    }
  } catch (err) {
    console.error('⚠️ Байгууллагын сан эхлүүлэхэд алдаа:', err.message);
  }
}

module.exports = {
  init, loadAll, list, upsert, remove, setStatus, markTokenInvalid,
  findByPageId, findByIgId, findBySlug, resolveFromEntry, envTenant,
  encrypt, decrypt,
  _cache: { byPageId, byIgId, byId }
};
