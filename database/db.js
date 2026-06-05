// ═══════════════════════════════════════════════════
// Chatbot AI — PostgreSQL Database Connection
// ═══════════════════════════════════════════════════
const { Pool } = require('pg');
const loancorp = require('../services/loancorpClient');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false
});

pool.on('connect', () => {
  console.log('✅ PostgreSQL-тэй холбогдлоо (chatbotAI)');
});

pool.on('error', (err) => {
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
// CHAT функцууд (database-д хадгалдаг)
// ═══════════════════════════════════════════════════

module.exports = {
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
  // ТАЙЛАН — Excel экспортод хэрэглэгдэнэ
  // ═══════════════════════════════════════════════════
  async getAllApplications() {
    return await dbAll('SELECT * FROM loan_applications ORDER BY created_at DESC');
  },

  async getAllExtensions() {
    return await dbAll('SELECT * FROM extension_requests ORDER BY created_at DESC');
  },

  async getOverdueExtensions() {
    return await dbAll('SELECT * FROM extension_requests WHERE was_overdue = TRUE ORDER BY created_at DESC');
  },

  async getNormalExtensions() {
    return await dbAll('SELECT * FROM extension_requests WHERE was_overdue = FALSE ORDER BY created_at DESC');
  },

  async getAllClosed() {
    return await dbAll('SELECT * FROM closed_loans ORDER BY close_request_date DESC');
  },

  async getOverdueClosed() {
    return await dbAll('SELECT * FROM closed_loans WHERE was_overdue = TRUE ORDER BY close_request_date DESC');
  },

  async getNormalClosed() {
    return await dbAll('SELECT * FROM closed_loans WHERE was_overdue = FALSE ORDER BY close_request_date DESC');
  },

  // Active loans — API-аас уншина
  async getActiveLoans() {
    try {
      return await loancorp.getAllActiveLoans();
    } catch (err) {
      console.error('❌ Active loans API-аас авч чадсангүй:', err.message);
      return [];
    }
  },

  async getOverdueLoans() {
    try {
      return await loancorp.getAllOverdueLoans();
    } catch (err) {
      console.error('❌ Overdue loans API-аас авч чадсангүй:', err.message);
      return [];
    }
  },

  async getAllConversations() {
    return await dbAll(`
      SELECT c.session_id, c.platform, c.created_at, COUNT(m.id)::int as message_count
      FROM conversations c
      LEFT JOIN messages m ON m.session_id = c.session_id
      GROUP BY c.session_id, c.platform, c.created_at
      ORDER BY c.created_at DESC
    `);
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
  async findLoansByCustomerViaAPI(searchTerm) {
    const customer = await loancorp.searchCustomer(searchTerm.trim());
    if (!customer) return [];

    const loans = await loancorp.getCustomerLoans(customer.customer_id);
    if (!loans || loans.length === 0) return [];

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
    const loan = await loancorp.getLoanDetails(loanNumber);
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
  }
};
