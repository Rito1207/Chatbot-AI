// ═══════════════════════════════════════════════════
// 🔄 SYNC SERVICE — Chatbot ↔ LoanCorp статус синк
// ═══════════════════════════════════════════════════
// Энэ модуль нь тогтмол хугацаанд LoanCorp-аас баталгаажсан
// (approved) транзакцуудыг татаж, chatbot-ийн локал статусыг
// шинэчилнэ. Ингэснээр нягтлан баталгаажуулсан даруйд
// admin.html дээр "сунгагдсан/хаагдсан" гэж автоматаар харагдана.
//
// АЖИЛЛАХ ЗАРЧИМ:
//   1. LoanCorp-аас status='approved' транзакцуудыг татна
//   2. Chatbot-ийн локал DB-д тэдгээрийн статусыг 'approved' болгоно
//   3. admin.html дараагийн refresh-д шинэ статусыг харуулна
// ═══════════════════════════════════════════════════

const db = require('../database/db');
const loancorp = require('./loancorpClient');

let syncRunning = false;
let lastSyncTime = null;
let syncStats = { extensions: 0, closures: 0, applications: 0, lastRun: null, errors: 0 };

// ── Нэг удаагийн sync ажиллуулах ──────────────────
async function runSync() {
  if (syncRunning) {
    console.log('⏳ Sync аль хэдийн ажиллаж байна, алгасав');
    return syncStats;
  }
  if (process.env.USE_REAL_API !== 'true') {
    return syncStats;  // API идэвхгүй бол sync хийхгүй
  }

  syncRunning = true;
  let updated = { extensions: 0, closures: 0, applications: 0 };

  try {
    // ── 1. Баталгаажсан СУНГАЛТУУД ──
    const extensions = await loancorp.getApprovedTransactions('extension');
    for (const tx of extensions) {
      const result = await db.markExtensionApproved(tx.loan_number);
      if (result.changes > 0) {
        updated.extensions += result.changes;
        console.log(`✅ Sync: Сунгалт баталгаажлаа — ${tx.loan_number}`);
      }
    }

    // ── 2. Баталгаажсан ХААЛТУУД ──
    const closures = await loancorp.getApprovedTransactions('closure');
    for (const tx of closures) {
      const result = await db.markClosureApproved(tx.loan_number);
      if (result.changes > 0) {
        updated.closures += result.changes;
        console.log(`✅ Sync: Хаалт баталгаажлаа — ${tx.loan_number}`);
      }
    }

    // ── 3. Баталгаажсан ХҮСЭЛТҮҮД ──
    const applications = await loancorp.getApprovedTransactions('application');
    for (const tx of applications) {
      if (tx.phone && tx.name) {
        const result = await db.markApplicationApproved(tx.phone, tx.name);
        if (result.changes > 0) {
          updated.applications += result.changes;
          console.log(`✅ Sync: Хүсэлт баталгаажлаа — ${tx.name}`);
        }
      }
    }

    syncStats = {
      extensions: syncStats.extensions + updated.extensions,
      closures: syncStats.closures + updated.closures,
      applications: syncStats.applications + updated.applications,
      lastRun: new Date().toISOString(),
      errors: syncStats.errors
    };
    lastSyncTime = Date.now();

    const total = updated.extensions + updated.closures + updated.applications;
    if (total > 0) {
      console.log(`🔄 Sync дууслаа: ${total} транзакц шинэчлэгдлээ`);
    }
  } catch (err) {
    syncStats.errors++;
    console.error('❌ Sync алдаа:', err.message);
  } finally {
    syncRunning = false;
  }

  return syncStats;
}

// ── Тогтмол sync эхлүүлэх (default: 60 секунд тутам) ──
function startSync(intervalMs = 60 * 1000) {
  console.log(`🔄 Sync service эхэллээ (${intervalMs / 1000} секунд тутам)`);
  // Эхлээд 10 секундын дараа нэг удаа ажиллуулна (сервер бүрэн асахыг хүлээх)
  setTimeout(runSync, 10 * 1000);
  // Дараа нь тогтмол
  return setInterval(runSync, intervalMs);
}

// ── Sync-ийн төлөв авах (admin.html-д) ──
function getSyncStatus() {
  return {
    ...syncStats,
    running: syncRunning,
    lastSyncAgo: lastSyncTime ? Math.round((Date.now() - lastSyncTime) / 1000) : null
  };
}

module.exports = { runSync, startSync, getSyncStatus };
