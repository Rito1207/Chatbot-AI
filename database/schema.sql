CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  platform TEXT DEFAULT 'web',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS loan_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  name TEXT,
  register_number TEXT,
  phone TEXT,
  amount TEXT,
  purpose TEXT,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS active_loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_number TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  register_number TEXT,
  phone TEXT NOT NULL,
  amount INTEGER NOT NULL,
  remaining_balance INTEGER NOT NULL,
  monthly_payment INTEGER NOT NULL,
  monthly_rate REAL DEFAULT 0.025,
  total_months INTEGER NOT NULL,
  paid_months INTEGER DEFAULT 0,
  start_date DATE NOT NULL,
  due_date DATE NOT NULL,
  next_payment_date DATE,
  status TEXT DEFAULT 'active',
  overdue_days INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS extension_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT,
  loan_number TEXT,
  customer_name TEXT,
  register_number TEXT,
  was_overdue INTEGER DEFAULT 0,
  overdue_days_at_extension INTEGER DEFAULT 0,
  extension_months INTEGER,
  fee INTEGER,
  status TEXT DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS closed_loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loan_number TEXT,
  customer_name TEXT,
  register_number TEXT,
  phone TEXT,
  original_amount INTEGER,
  total_paid INTEGER,
  was_overdue INTEGER DEFAULT 0,
  overdue_days_at_close INTEGER DEFAULT 0,
  close_request_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  status TEXT DEFAULT 'pending'
);