const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'chatbot.db');
const db = new Database(DB_PATH);

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

console.log('📋 Хүснэгт шалгалаа');

db.prepare('DELETE FROM active_loans').run();
console.log('🗑️  Хуучин тестийн зээлүүд устгагдлаа');

function addDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

const testLoans = [
  {
    loan_number: 'L001', customer_name: 'Болд', register_number: 'УБ95011234', phone: '99001122',
    amount: 2000000, remaining_balance: 1500000, monthly_payment: 195000, monthly_rate: 0.025,
    total_months: 12, paid_months: 3, start_date: addDays(-90), due_date: addDays(20),
    next_payment_date: addDays(7), status: 'active', overdue_days: 0
  },
  {
    loan_number: 'L007', customer_name: 'Болд', register_number: 'УБ95011234', phone: '99001122',
    amount: 1000000, remaining_balance: 500000, monthly_payment: 95000, monthly_rate: 0.025,
    total_months: 12, paid_months: 6, start_date: addDays(-180), due_date: addDays(180),
    next_payment_date: addDays(15), status: 'active', overdue_days: 0
  },
  {
    loan_number: 'L002', customer_name: 'Сараа', register_number: 'РД88123456', phone: '88334455',
    amount: 5000000, remaining_balance: 4200000, monthly_payment: 480000, monthly_rate: 0.025,
    total_months: 12, paid_months: 2, start_date: addDays(-60), due_date: addDays(-16),
    next_payment_date: addDays(-16), status: 'overdue', overdue_days: 16
  },
  {
    loan_number: 'L003', customer_name: 'Энхээ', register_number: 'ОЕ92087654', phone: '95667788',
    amount: 1000000, remaining_balance: 850000, monthly_payment: 105000, monthly_rate: 0.025,
    total_months: 12, paid_months: 2, start_date: addDays(-60), due_date: addDays(3),
    next_payment_date: addDays(3), status: 'active', overdue_days: 0
  },
  {
    loan_number: 'L004', customer_name: 'Тэмүүлэн', register_number: 'УБ90112233', phone: '94556677',
    amount: 3000000, remaining_balance: 2700000, monthly_payment: 280000, monthly_rate: 0.025,
    total_months: 12, paid_months: 1, start_date: addDays(-90), due_date: addDays(-35),
    next_payment_date: addDays(-35), status: 'overdue', overdue_days: 35
  }
];

const stmt = db.prepare(`
  INSERT INTO active_loans 
  (loan_number, customer_name, register_number, phone, amount, remaining_balance, monthly_payment, monthly_rate, total_months, paid_months, start_date, due_date, next_payment_date, status, overdue_days)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

testLoans.forEach(loan => {
  stmt.run(
    loan.loan_number, loan.customer_name, loan.register_number, loan.phone,
    loan.amount, loan.remaining_balance, loan.monthly_payment, loan.monthly_rate,
    loan.total_months, loan.paid_months, loan.start_date, loan.due_date,
    loan.next_payment_date, loan.status, loan.overdue_days
  );
});

console.log(`\n✅ ${testLoans.length} тестийн зээл (fallback) бүртгэгдлээ!\n`);
console.log('💡 LoanCorp API ажиллахгүй үед энэ өгөгдлийг ашиглана.\n');

db.close();