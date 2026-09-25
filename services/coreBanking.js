// ═══════════════════════════════════════════════════════════════
// 🏦 CORE BANKING — БАЙГУУЛЛАГЫН СИСТЕМТЭЙ ЯРИХ ГАНЦ ХААЛГА
// ═══════════════════════════════════════════════════════════════
//
// Chatbot-ийн бусад бүх код ЗӨВХӨН энэ файлаар дамжина. Ард нь
// ямар технологи байгааг мэдэх шаардлагагүй:
//
//   chat.js ──► coreBanking ──┬─► REST API   (PHP / Java / C# / Go …)
//                             ├─► SQL сан    (MSSQL / MySQL / Oracle …)
//                             ├─► Гүүр скрипт (ямар ч хэл)
//                             ├─► Excel файл
//                             └─► loanCorpAPI (стандарт, анхдагч)
//
// ───────────────────────────────────────────────────────────────
// ⚠️ ХОЁР ГОРИМ
//
//   1. Байгууллагад `connector` тохиргоо БАЙВАЛ → тэрхүү холбогч
//   2. БАЙХГҮЙ бол → хуучин loancorpClient (одоо ажиллаж байгаа
//      бүх суулгац ямар ч өөрчлөлтгүй үргэлжилнэ)
//
//   Энэ нь шинэ давхарга нэмэхэд ХУУЧИН зүйл эвдрэхгүй гэсэн үг.
// ═══════════════════════════════════════════════════════════════

const connectors = require('./connectors');
const legacy = require('./loancorpClient');

// Байгууллагад холбогч тохируулсан эсэх
function connectorFor(tenant) {
  try {
    return connectors.forTenant(tenant);
  } catch (err) {
    // Тохиргоо буруу — хуучин зам руу шилжихгүй, АЛДААГ хэлнэ.
    // Чимээгүй буруу сервер рүү хандвал БУСАД байгууллагын
    // өгөгдөл харагдах эрсдэлтэй.
    console.error(
      `❌ [${tenant?.slug || 'default'}] Холбогчийн тохиргоо буруу: ${err.message}`);
    const e = new Error('Холболтын тохиргоо буруу байна');
    e.code = 'not_configured';
    e.detail = err.message;
    throw e;
  }
}

// ═══════════════════════════════════════════════════════════════
// УНШИХ ҮЙЛДЛҮҮД
// ═══════════════════════════════════════════════════════════════
async function searchCustomer(query, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.searchCustomer(query);
  return legacy.searchCustomer(query, tenant);
}

async function getCustomerLoans(customerId, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.getCustomerLoans(customerId);
  return legacy.getCustomerLoans(customerId, tenant);
}

async function getLoanDetails(loanNumber, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.getLoanDetails(loanNumber);
  return legacy.getLoanDetails(loanNumber, tenant);
}

async function getOrganizationProfile(fresh, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.getOrganizationProfile();
  return legacy.getOrganizationProfile(fresh, tenant);
}

// ═══════════════════════════════════════════════════════════════
// БИЧИХ ҮЙЛДЛҮҮД
// ═══════════════════════════════════════════════════════════════
// ⚠️ Зарим холболт (Excel, зөвхөн уншдаг SQL) бичиж чадахгүй.
//    Тэр үед `not_configured` алдаа гарна. Дуудагч тал хүсэлтийг
//    chatbot-ийн ӨӨРИЙН санд бүртгэж, ажилтанд харуулна —
//    харилцагчийн хүсэлт ХЭЗЭЭ Ч алдагдахгүй.
async function submitExtension(data, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.submitExtension(data);
  return legacy.submitExtension(data, tenant);
}

async function submitClosure(data, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.submitClosure(data);
  return legacy.submitClosure(data, tenant);
}

async function submitApplication(data, tenant) {
  const c = connectorFor(tenant);
  if (c) return c.submitApplication(data);
  return legacy.submitApplication(data, tenant);
}

// ═══════════════════════════════════════════════════════════════
// ТӨЛӨВ
// ═══════════════════════════════════════════════════════════════
async function healthCheck(tenant) {
  const c = connectorFor(tenant);
  if (c) return c.healthCheck();
  return legacy.healthCheck();
}

function connectionState(tenant) {
  try {
    const c = connectorFor(tenant);
    if (c) return c.state();
  } catch (err) {
    return { type: 'invalid', error: err.detail || err.message };
  }
  return legacy.connectionState();
}

// Холбогч бичих боломжгүй гэсэн алдаа мөн эсэх
function isWriteUnsupported(err) {
  return err && (err.code === 'not_configured' || err.code === 'forbidden');
}

module.exports = {
  searchCustomer, getCustomerLoans, getLoanDetails, getOrganizationProfile,
  submitExtension, submitClosure, submitApplication,
  healthCheck, connectionState, connectorFor, isWriteUnsupported,
  // Хуучин клиентийн үлдсэн үйлдлүүд (тайлан, sync — байгууллагын
  // бус, системийн дотоод хэрэглээ)
  legacy
};
