// ═══════════════════════════════════════════════════
// Chatbot AI — PostgreSQL Database Connection
// ═══════════════════════════════════════════════════
const { Pool } = require('pg');
const loancorp = require('../services/loancorpClient');
// 🌐 Ямар ч технологитой байгууллагын системтэй холбогдох фасад
const core = require('../services/coreBanking');

const pool = process.env.PORTABLE_DATA_DIR
  ? require('./portable')
  : new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false,
  // ── Scale тохиргоо ──
  // max: нэг instance-ийн зэрэг барих холболтын дээд хэмжээ.
  // Олон instance ажиллуулбал (instance тоо × max) нь PostgreSQL-ийн
  // max_connections-оос БАГА байх ёстойг санаарай.
  max: parseInt(process.env.PG_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

pool.on?.('connect', () => {
  console.log('✅ PostgreSQL-тэй холбогдлоо (chatbotAI)');
});

pool.on?.('error', (err) => {
  console.error('❌ PostgreSQL алдаа:', err);
});

// ═══════════════════════════════════════════════════
// Туслах функцууд
// ═══════════════════════════════════════════════════
async function dbGet(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows[0] || null;
}

async function dbAll(sql, params = []) {
  const result = await pool.query(sql, params);
  return result.rows;
}

async function dbRun(sql, params = []) {
  const result = await pool.query(sql, params);
  return {
    lastID: result.rows[0]?.id || null,
    changes: result.rowCount
  };
}

// ═══════════════════════════════════════════════════
// Chunk-аар унших generator (Excel экспортод) — сая гаруй
// мөртэй ч LIMIT/OFFSET-ээр хэсэг хэсгээр нь урсгах тул
// Node process санах ойд бүгдийг зэрэг ачаалахгүй
// ═══════════════════════════════════════════════════
async function* chunkedQuery(baseSql, params = [], chunkSize = 2000) {
  let offset = 0;
  while (true) {
    const rows = await dbAll(`${baseSql} LIMIT ${chunkSize} OFFSET ${offset}`, params);
    if (rows.length === 0) return;
    yield rows;
    if (rows.length < chunkSize) return;
    offset += chunkSize;
  }
}

// ═══════════════════════════════════════════════════
// CHAT функцууд (database-д хадгалдаг)
// ═══════════════════════════════════════════════════

module.exports = {
  // Түүхий pool — сургалтын давхарга (services/learning.js) өөрийн
  // хүснэгтүүдээ үүсгэж, унших/бичихэд ашиглана
  pool,
  // Мессеж хадгалах
  async saveMessage(sessionId, role, content, platform = 'web') {
    const existing = await dbGet(
      'SELECT id FROM conversations WHERE session_id = $1',
      [sessionId]
    );

    if (!existing) {
      await dbRun(
        'INSERT INTO conversations (session_id, platform) VALUES ($1, $2)',
        [sessionId, platform]
      );
    }

    await dbRun(
      'INSERT INTO messages (session_id, role, content) VALUES ($1, $2, $3)',
      [sessionId, role, content]
    );
  },

  // Чатын түүх авах
  async getHistory(sessionId, limit = 12) {
    const rows = await dbAll(
      `SELECT role, content FROM messages
       WHERE session_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [sessionId, limit]
    );
    return rows.reverse();
  },

  // Зээлийн хүсэлт хадгалах
  async saveLoanApplication(data) {
    return await dbRun(
      `INSERT INTO loan_applications
       (session_id, name, register_number, phone, amount, purpose)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [data.sessionId, data.name, data.register_number, data.phone, data.amount, data.purpose]
    );
  },

  // Сунгалтын хүсэлт хадгалах
  async saveExtensionRequest(data) {
    return await dbRun(
      `INSERT INTO extension_requests
       (session_id, loan_number, customer_name, register_number,
        was_overdue, overdue_days_at_extension, extension_months, fee)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        data.sessionId, data.loan_number, data.customer_name, data.register_number || '',
        data.was_overdue || false, data.overdue_days_at_extension || 0,
        data.extension_months, data.fee
      ]
    );
  },

  // Хаах хүсэлт хадгалах
  async saveClosedLoan(data) {
    return await dbRun(
      `INSERT INTO closed_loans
       (loan_number, customer_name, register_number, phone,
        original_amount, total_paid, was_overdue, overdue_days_at_close)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        data.loan_number, data.customer_name, data.register_number, data.phone,
        data.original_amount, data.total_paid,
        data.was_overdue || false, data.overdue_days_at_close || 0
      ]
    );
  },

  // ═══════════════════════════════════════════════════
  // СТАТИСТИК
  // ═══════════════════════════════════════════════════
  async getStats() {
    const [
      conversations, messages, applications,
      extensions, overdueExt, normalExt,
      closed, overdueClosed, normalClosed
    ] = await Promise.all([
      dbGet('SELECT COUNT(*)::int as count FROM conversations'),
      dbGet('SELECT COUNT(*)::int as count FROM messages'),
      dbGet("SELECT COUNT(*)::int as count FROM loan_applications WHERE status = 'pending'"),
      dbGet('SELECT COUNT(*)::int as count FROM extension_requests'),
      dbGet('SELECT COUNT(*)::int as count FROM extension_requests WHERE was_overdue = TRUE'),
      dbGet('SELECT COUNT(*)::int as count FROM extension_requests WHERE was_overdue = FALSE'),
      dbGet('SELECT COUNT(*)::int as count FROM closed_loans'),
      dbGet('SELECT COUNT(*)::int as count FROM closed_loans WHERE was_overdue = TRUE'),
      dbGet('SELECT COUNT(*)::int as count FROM closed_loans WHERE was_overdue = FALSE')
    ]);

    let activeLoans = 0;
    let overdueLoans = 0;
    try {
      const apiStats = await loancorp.getApiStats();
      activeLoans = apiStats?.activeLoans || 0;
      overdueLoans = apiStats?.overdueLoans || 0;
    } catch (err) {
      console.warn('⚠️  loanCorp API статистик авч чадсангүй');
    }

    return {
      totalConversations: conversations.count,
      totalMessages: messages.count,
      newApplications: applications.count,
      activeLoans,
      overdueLoans,
      extensionRequests: extensions.count,
      overdueExtensions: overdueExt.count,
      normalExtensions: normalExt.count,
      closedLoans: closed.count,
      overdueClosed: overdueClosed.count,
      normalClosed: normalClosed.count
    };
  },

  // ═══════════════════════════════════════════════════
  // ТАЙЛАН — Excel экспортод хэрэглэгдэнэ (streaming)
  // iterate* нь generator — chunk-аар өгөгдөл урсгана.
  // *Summary нь толгой хэсэгт шууд харуулах хөнгөн нийлбэр/тоо.
  // ═══════════════════════════════════════════════════
  iterateApplications() {
    return chunkedQuery('SELECT * FROM loan_applications ORDER BY created_at DESC');
  },
  async getApplicationsSummary() {
    // amount нь TEXT багана (чатаар чөлөөтэй бичигддэг тул "500,000₮"
    // гэх мэт формат орж болзошгүй) — тоон бус тэмдэгтийг хасаад cast хийнэ
    const row = await dbGet(`
      SELECT COUNT(*)::int AS cnt,
             COALESCE(SUM(NULLIF(regexp_replace(amount, '[^0-9]', '', 'g'), '')::numeric), 0)::bigint AS total
      FROM loan_applications
    `);
    return { count: row.cnt, total: Number(row.total) };
  },

  iterateExtensions(filter = null) {
    const where = filter === true ? 'WHERE was_overdue = TRUE'
      : filter === false ? 'WHERE was_overdue = FALSE' : '';
    return chunkedQuery(`SELECT * FROM extension_requests ${where} ORDER BY created_at DESC`);
  },
  async getExtensionsSummary(filter = null) {
    const where = filter === true ? 'WHERE was_overdue = TRUE'
      : filter === false ? 'WHERE was_overdue = FALSE' : '';
    const row = await dbGet(`SELECT COUNT(*)::int AS cnt, COALESCE(SUM(fee),0)::bigint AS total FROM extension_requests ${where}`);
    return { count: row.cnt, total: Number(row.total) };
  },

  iterateClosed(filter = null) {
    const where = filter === true ? 'WHERE was_overdue = TRUE'
      : filter === false ? 'WHERE was_overdue = FALSE' : '';
    return chunkedQuery(`SELECT * FROM closed_loans ${where} ORDER BY close_request_date DESC`);
  },
  async getClosedSummary(filter = null) {
    const where = filter === true ? 'WHERE was_overdue = TRUE'
      : filter === false ? 'WHERE was_overdue = FALSE' : '';
    const row = await dbGet(`SELECT COUNT(*)::int AS cnt, COALESCE(SUM(total_paid),0)::bigint AS total FROM closed_loans ${where}`);
    return { count: row.cnt, total: Number(row.total) };
  },

  // Идэвхтэй/хэтэрсэн зээл — LoanCorp API-аас хуудаслаж урсгана.
  // API дээр endpoint байхгүй/алдаатай бол хоосон урсгаад чимээгүй зогсоно
  // (одоогийн getActiveLoans()-ийн зан төлөвтэй ижил — dashboard/Excel эвдрэхгүй).
  async* iterateActiveLoans() {
    try {
      for await (const batch of loancorp.iterateAllActiveLoans()) yield batch;
    } catch (err) {
      console.error('❌ Active loans API-аас авч чадсангүй:', err.message);
    }
  },
  async* iterateOverdueLoans() {
    try {
      for await (const batch of loancorp.iterateAllOverdueLoans()) yield batch;
    } catch (err) {
      console.error('❌ Overdue loans API-аас авч чадсангүй:', err.message);
    }
  },

  iterateConversations() {
    return chunkedQuery(`
      SELECT c.session_id, c.platform, c.created_at, COUNT(m.id)::int as message_count
      FROM conversations c
      LEFT JOIN messages m ON m.session_id = c.session_id
      GROUP BY c.session_id, c.platform, c.created_at
      ORDER BY c.created_at DESC
    `);
  },
  async getConversationsSummary() {
    const row = await dbGet(`
      SELECT COUNT(*)::int AS cnt, COALESCE(SUM(msg_count),0)::bigint AS total
      FROM (
        SELECT COUNT(m.id) AS msg_count
        FROM conversations c
        LEFT JOIN messages m ON m.session_id = c.session_id
        GROUP BY c.session_id
      ) t
    `);
    return { count: row.cnt, total: Number(row.total) };
  },

  // ═══════════════════════════════════════════════════
  // 🆕 DASHBOARD-Д ЗОРИУЛСАН ШИНЭ ФУНКЦУУД
  // ═══════════════════════════════════════════════════

  // Сүүлийн N шинэ хүсэлт (dashboard жагсаалтад)
  async getRecentApplications(limit = 8) {
    return await dbAll(
      `SELECT name, register_number, phone, amount, purpose, status, created_at
       FROM loan_applications
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );
  },

  // Сүүлийн N сунгалт
  async getRecentExtensions(limit = 8) {
    return await dbAll(
      `SELECT loan_number, customer_name, extension_months, fee,
              was_overdue, created_at
       FROM extension_requests
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );
  },

  // Сүүлийн N хаалт
  async getRecentClosures(limit = 8) {
    return await dbAll(
      `SELECT loan_number, customer_name, original_amount, total_paid,
              was_overdue, close_request_date
       FROM closed_loans
       ORDER BY close_request_date DESC
       LIMIT $1`,
      [limit]
    );
  },

  // Сүүлийн 7 хоногийн өдөр тутмын идэвх (график)
  async getDailyActivity(days = 7) {
    return await dbAll(
      `SELECT
         d.day::date AS date,
         COALESCE(a.cnt, 0)::int AS applications,
         COALESCE(e.cnt, 0)::int AS extensions,
         COALESCE(c.cnt, 0)::int AS closures
       FROM generate_series(
              CURRENT_DATE - ($1::int - 1), CURRENT_DATE, '1 day'
            ) AS d(day)
       LEFT JOIN (
         SELECT created_at::date AS day, COUNT(*) AS cnt
         FROM loan_applications GROUP BY created_at::date
       ) a ON a.day = d.day
       LEFT JOIN (
         SELECT created_at::date AS day, COUNT(*) AS cnt
         FROM extension_requests GROUP BY created_at::date
       ) e ON e.day = d.day
       LEFT JOIN (
         SELECT close_request_date::date AS day, COUNT(*) AS cnt
         FROM closed_loans GROUP BY close_request_date::date
       ) c ON c.day = d.day
       ORDER BY d.day ASC`,
      [days]
    );
  },

  // Платформын задаргаа (Web vs Facebook)
  async getPlatformBreakdown() {
    return await dbAll(
      `SELECT platform, COUNT(*)::int AS count
       FROM conversations
       GROUP BY platform
       ORDER BY count DESC`
    );
  },

  // ═══════════════════════════════════════════════════
  // LOANCORP API-аас өгөгдөл авах wrapper функцууд
  // ═══════════════════════════════════════════════════
  // 🆕 Дэлгэрэнгүй хайлт — гурван ӨӨР үр дүнг ялгаж хэлнэ:
  //     'no_customer' → уг дугаараар бүртгэлтэй хүн алга
  //     'no_loans'    → хүн бүртгэлтэй ч идэвхтэй зээл алга
  //     'ok'          → зээл олдлоо
  //
  // ⚠️ Өмнө нь хоёуланг нь [] гэж буцаадаг байсан тул chatbot
  //    зээлгүй БОДИТ харилцагчид "та манай харилцагч биш" гэж
  //    буруу хэлдэг байв.
  // ⚠️ `tenant` — олон байгууллагын горимд ЯМАР компанийн серверээс
  //    хайхыг заана. Байхгүй бол үндсэн (.env) холболтоор явна.
  async lookupCustomerLoans(searchTerm, tenant) {
    const customer = await core.searchCustomer(String(searchTerm).trim(), tenant);
    if (!customer) return { status: 'no_customer', customer: null, loans: [] };

    const loans = await core.getCustomerLoans(customer.customer_id, tenant);
    if (!loans || loans.length === 0) {
      return { status: 'no_loans', customer, loans: [] };
    }
    return { status: 'ok', customer, loans: this._mapLoans(customer, loans) };
  },

  async findLoansByCustomerViaAPI(searchTerm) {
    const result = await this.lookupCustomerLoans(searchTerm);
    return result.status === 'ok' ? result.loans : [];
  },

  _mapLoans(customer, loans) {
    return loans.map(l => ({
      loan_number: l.loan_number,
      customer_name: customer.name,
      register_number: customer.register_number,
      phone: customer.phone,
      classification: customer.classification || 'A',
      amount: l.amount,
      remaining_balance: l.remaining_balance,
      monthly_payment: l.monthly_payment,
      monthly_rate: l.monthly_rate,
      total_months: l.total_months,
      paid_months: l.paid_months,
      consecutive_ontime_months: l.consecutive_ontime_months || 0,
      start_date: l.start_date,
      due_date: l.due_date,
      next_payment_date: l.next_payment_date,
      payment_account: l.payment_account,
      payment_bank: l.payment_bank,
      status: l.status,
      overdue_days: l.overdue_days,
      currentMonthInterest: l.currentMonthInterest,
      totalToClose: l.totalToClose,
      totalPaid: l.totalPaid,
      remainingMonths: l.remainingMonths
    }));
  },

  async getLoanDetailsByNumberViaAPI(loanNumber) {
    const loan = await core.getLoanDetails(loanNumber);
    return loan || null;
  },

  // ═══════════════════════════════════════════════════
  // 🔄 SYNC: Локал транзакцийн статус шинэчлэх
  // (LoanCorp-аас баталгаажсан гэж ирэхэд дуудна)
  // ═══════════════════════════════════════════════════

  // Сунгалтын статусыг loan_number-ээр шинэчлэх
  async markExtensionApproved(loanNumber) {
    return await dbRun(
      `UPDATE extension_requests SET status = 'approved'
       WHERE loan_number = $1 AND status = 'pending'`,
      [loanNumber]
    );
  },

  // Хаалтын статусыг loan_number-ээр шинэчлэх
  async markClosureApproved(loanNumber) {
    return await dbRun(
      `UPDATE closed_loans SET status = 'approved'
       WHERE loan_number = $1 AND status = 'pending'`,
      [loanNumber]
    );
  },

  // Хүсэлтийн статусыг утас/нэрээр шинэчлэх
  async markApplicationApproved(phone, name) {
    return await dbRun(
      `UPDATE loan_applications SET status = 'approved'
       WHERE phone = $1 AND name = $2 AND status = 'pending'`,
      [phone, name]
    );
  },

  // Pool-ыг цэвэрхэн хаах (graceful shutdown-д ашиглана)
  async closePool() {
    await pool.end();
    console.log('✅ PostgreSQL pool хаагдлаа');
  },

  // ═══════════════════════════════════════════════════
  // ОЙЛГОГДООГҮЙ МЕССЕЖҮҮД
  // ═══════════════════════════════════════════════════

  // Хүснэгтийг байхгүй бол үүсгэнэ (сервер асахад дуудагдана —
  // хуучин DB дээр migration ажиллуулахаа мартсан ч эвдрэхгүй)
  async ensureUnhandledTable() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS unhandled_messages (
        id SERIAL PRIMARY KEY,
        session_id VARCHAR(100),
        platform VARCHAR(20) DEFAULT 'web',
        original_text TEXT NOT NULL,
        normalized_text TEXT NOT NULL,
        status VARCHAR(20) DEFAULT 'new',
        created_at TIMESTAMP DEFAULT NOW()
      )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_unhandled_norm
                      ON unhandled_messages(normalized_text)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_unhandled_status
                      ON unhandled_messages(status)`);
  },

  // Ойлгогдоогүй мессеж бүртгэх (fire-and-forget зориулалттай)
  async saveUnhandled(sessionId, originalText, normalizedText, platform = 'web') {
    // Хэт урт текстийг тайрч хадгална (FB-ээс урт мессеж ирж болно)
    const orig = String(originalText || '').slice(0, 500);
    const norm = String(normalizedText || '').trim().toLowerCase().slice(0, 500);
    if (!norm) return;
    await dbRun(
      `INSERT INTO unhandled_messages
         (session_id, platform, original_text, normalized_text)
       VALUES ($1, $2, $3, $4)`,
      [sessionId, platform, orig, norm]
    );
  },

  // Давтамжаар бүлэглэсэн жагсаалт (dashboard-д)
  async getUnhandledGroups(limit = 50) {
    return await dbAll(
      `SELECT normalized_text,
              COUNT(*)::int AS cnt,
              MAX(created_at) AS last_seen,
              (ARRAY_AGG(original_text ORDER BY created_at DESC))[1] AS example
       FROM unhandled_messages
       WHERE status = 'new'
       GROUP BY normalized_text
       ORDER BY cnt DESC, last_seen DESC
       LIMIT $1`,
      [limit]
    );
  },

  // Нийт шинэ бүртгэлийн тоо
  async getUnhandledCount() {
    const row = await dbGet(
      `SELECT COUNT(*)::int AS total FROM unhandled_messages WHERE status = 'new'`
    );
    return row ? row.total : 0;
  },

  // Бүлгийг "шийдсэн" болгох (topics.js-д нэмсний дараа dashboard-аас дарна)
  async resolveUnhandledGroup(normalizedText) {
    return await dbRun(
      `UPDATE unhandled_messages SET status = 'resolved'
       WHERE normalized_text = $1 AND status = 'new'`,
      [String(normalizedText || '').trim().toLowerCase()]
    );
  }
};
