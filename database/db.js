const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'chatbot.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

module.exports = {
  saveMessage(sessionId, role, content, platform = 'web') {
    const existing = db.prepare('SELECT id FROM conversations WHERE session_id = ?').get(sessionId);
    if (!existing) {
      db.prepare('INSERT INTO conversations (session_id, platform) VALUES (?, ?)').run(sessionId, platform);
    }
    db.prepare('INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)').run(sessionId, role, content);
  },

  getHistory(sessionId, limit = 12) {
    return db.prepare(
      'SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(sessionId, limit).reverse();
  },

  saveLoanApplication(data) {
    return db.prepare(
      'INSERT INTO loan_applications (session_id, name, register_number, phone, amount, purpose) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(data.sessionId, data.name, data.register_number, data.phone, data.amount, data.purpose);
  },

  findLoansByCustomer(searchTerm) {
    const term = searchTerm.trim();
    return db.prepare(`
      SELECT * FROM active_loans 
      WHERE phone = ? OR register_number = ?
      ORDER BY status DESC, due_date ASC
    `).all(term, term.toUpperCase());
  },

  findLoan(searchTerm) {
    return db.prepare(`
      SELECT * FROM active_loans 
      WHERE loan_number = ? OR phone = ? OR register_number = ?
    `).get(searchTerm, searchTerm, searchTerm.toUpperCase());
  },

  getLoanDetailsByNumber(loanNumber) {
    const loan = db.prepare('SELECT * FROM active_loans WHERE loan_number = ?').get(loanNumber);
    if (!loan) return null;
    
    const currentMonthInterest = Math.round(loan.remaining_balance * loan.monthly_rate);
    const totalToClose = loan.remaining_balance + currentMonthInterest;
    const totalPaid = loan.amount - loan.remaining_balance;
    const remainingMonths = loan.total_months - loan.paid_months;
    
    return { ...loan, currentMonthInterest, totalToClose, totalPaid, remainingMonths };
  },

  saveExtensionRequest(data) {
    return db.prepare(`
      INSERT INTO extension_requests 
      (session_id, loan_number, customer_name, register_number, was_overdue, overdue_days_at_extension, extension_months, fee)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.sessionId, data.loan_number, data.customer_name, data.register_number || '',
      data.was_overdue ? 1 : 0, data.overdue_days_at_extension || 0,
      data.extension_months, data.fee
    );
  },

  saveClosedLoan(data) {
    return db.prepare(`
      INSERT INTO closed_loans 
      (loan_number, customer_name, register_number, phone, original_amount, total_paid, was_overdue, overdue_days_at_close)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      data.loan_number, data.customer_name, data.register_number, data.phone,
      data.original_amount, data.total_paid,
      data.was_overdue ? 1 : 0, data.overdue_days_at_close || 0
    );
  },

  getStats() {
    return {
      totalConversations: db.prepare('SELECT COUNT(*) as count FROM conversations').get().count,
      totalMessages: db.prepare('SELECT COUNT(*) as count FROM messages').get().count,
      newApplications: db.prepare("SELECT COUNT(*) as count FROM loan_applications WHERE status = 'pending'").get().count,
      activeLoans: db.prepare('SELECT COUNT(*) as count FROM active_loans').get().count,
      overdueLoans: db.prepare('SELECT COUNT(*) as count FROM active_loans WHERE overdue_days > 0').get().count,
      extensionRequests: db.prepare('SELECT COUNT(*) as count FROM extension_requests').get().count,
      overdueExtensions: db.prepare('SELECT COUNT(*) as count FROM extension_requests WHERE was_overdue = 1').get().count,
      normalExtensions: db.prepare('SELECT COUNT(*) as count FROM extension_requests WHERE was_overdue = 0').get().count,
      closedLoans: db.prepare('SELECT COUNT(*) as count FROM closed_loans').get().count,
      overdueClosed: db.prepare('SELECT COUNT(*) as count FROM closed_loans WHERE was_overdue = 1').get().count,
      normalClosed: db.prepare('SELECT COUNT(*) as count FROM closed_loans WHERE was_overdue = 0').get().count
    };
  },

  getAllApplications() {
    return db.prepare('SELECT * FROM loan_applications ORDER BY created_at DESC').all();
  },
  getAllExtensions() {
    return db.prepare('SELECT * FROM extension_requests ORDER BY created_at DESC').all();
  },
  getOverdueExtensions() {
    return db.prepare('SELECT * FROM extension_requests WHERE was_overdue = 1 ORDER BY created_at DESC').all();
  },
  getNormalExtensions() {
    return db.prepare('SELECT * FROM extension_requests WHERE was_overdue = 0 ORDER BY created_at DESC').all();
  },
  getAllClosed() {
    return db.prepare('SELECT * FROM closed_loans ORDER BY close_request_date DESC').all();
  },
  getOverdueClosed() {
    return db.prepare('SELECT * FROM closed_loans WHERE was_overdue = 1 ORDER BY close_request_date DESC').all();
  },
  getNormalClosed() {
    return db.prepare('SELECT * FROM closed_loans WHERE was_overdue = 0 ORDER BY close_request_date DESC').all();
  },
  getActiveLoans() {
    return db.prepare('SELECT * FROM active_loans ORDER BY overdue_days DESC, due_date ASC').all();
  },
  getOverdueLoans() {
    return db.prepare('SELECT * FROM active_loans WHERE overdue_days > 0 ORDER BY overdue_days DESC').all();
  },
  getAllConversations() {
    return db.prepare(`
      SELECT c.session_id, c.platform, c.created_at, COUNT(m.id) as message_count
      FROM conversations c
      LEFT JOIN messages m ON m.session_id = c.session_id
      GROUP BY c.session_id
      ORDER BY c.created_at DESC
    `).all();
  },

  // ── LoanCorp API wrapper ─────────────────────────
  async findLoansByCustomerViaAPI(searchTerm) {
    const loancorp = require('../services/loancorpClient');
    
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
    const loancorp = require('../services/loancorpClient');
    const loan = await loancorp.getLoanDetails(loanNumber);
    if (!loan) return null;
    return loan;
  }
};