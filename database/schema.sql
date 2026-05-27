-- ═══════════════════════════════════════════════════
-- Chatbot AI — PostgreSQL Schema
-- ═══════════════════════════════════════════════════
-- ⚠️ active_loans хүснэгт хасагдсан!
-- Зээлийн мэдээллийг loanCorpAPI-аас (port 4000) авна
-- Энэ database-д зөвхөн chat, application, request 
-- мэдээллийг хадгална
-- ═══════════════════════════════════════════════════

-- Хуучин хүснэгт байвал устгах
DROP TABLE IF EXISTS closed_loans CASCADE;
DROP TABLE IF EXISTS extension_requests CASCADE;
DROP TABLE IF EXISTS loan_applications CASCADE;
DROP TABLE IF EXISTS messages CASCADE;
DROP TABLE IF EXISTS conversations CASCADE;

-- ═══════════════════════════════════════════════════
-- Чатын яриа (conversations)
-- Хэн ямар платформоос орж ярьсаныг бүртгэнэ
-- ═══════════════════════════════════════════════════
CREATE TABLE conversations (
  id SERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  platform TEXT DEFAULT 'web',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ═══════════════════════════════════════════════════
-- Чатын мессеж (messages)
-- Хэрэглэгч + AI хооронд солилцсон бүх мессеж
-- ═══════════════════════════════════════════════════
CREATE TABLE messages (
  id SERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ═══════════════════════════════════════════════════
-- Шинэ зээлийн хүсэлтүүд (loan_applications)
-- Chatbot-аас орсон шинэ зээл авах хүсэлтүүд
-- ═══════════════════════════════════════════════════
CREATE TABLE loan_applications (
  id SERIAL PRIMARY KEY,
  session_id TEXT,
  name TEXT,
  register_number TEXT,
  phone TEXT,
  amount TEXT,
  purpose TEXT,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ═══════════════════════════════════════════════════
-- Сунгах хүсэлтүүд (extension_requests)
-- ═══════════════════════════════════════════════════
CREATE TABLE extension_requests (
  id SERIAL PRIMARY KEY,
  session_id TEXT,
  loan_number TEXT,
  customer_name TEXT,
  register_number TEXT,
  was_overdue BOOLEAN DEFAULT FALSE,
  overdue_days_at_extension INTEGER DEFAULT 0,
  extension_months INTEGER,
  fee INTEGER,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ═══════════════════════════════════════════════════
-- Хаах хүсэлтүүд (closed_loans)
-- ═══════════════════════════════════════════════════
CREATE TABLE closed_loans (
  id SERIAL PRIMARY KEY,
  loan_number TEXT,
  customer_name TEXT,
  register_number TEXT,
  phone TEXT,
  original_amount INTEGER,
  total_paid INTEGER,
  was_overdue BOOLEAN DEFAULT FALSE,
  overdue_days_at_close INTEGER DEFAULT 0,
  close_request_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  status TEXT DEFAULT 'pending'
);

-- ═══════════════════════════════════════════════════
-- Хайлтыг хурдасгах индексүүд
-- ═══════════════════════════════════════════════════
CREATE INDEX idx_messages_session ON messages(session_id);
CREATE INDEX idx_applications_status ON loan_applications(status);
CREATE INDEX idx_extensions_status ON extension_requests(status);
CREATE INDEX idx_closed_loans_status ON closed_loans(status);