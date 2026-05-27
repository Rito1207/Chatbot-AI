// ═══════════════════════════════════════════════════
// Chatbot AI — PostgreSQL Database Connection
// ═══════════════════════════════════════════════════
const { Pool } = require('pg');
const loancorp = require('../services/loancorpClient');

// PostgreSQL connection pool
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
    // Зэрэг олон query ажиллуулах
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

    // Active loans тоог API-аас авах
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

  // Active loans — API-аас уншина (database-д байхгүй болсон)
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
  // LOANCORP API-аас өгөгдөл авах wrapper функцууд
  // (Энэ функцуудыг handlers/chat.js ашиглана)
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
  }
};