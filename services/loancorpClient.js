const axios = require('axios');

const API_URL = process.env.LOANCORP_API_URL || 'http://localhost:4000';
const API_TOKEN = process.env.LOANCORP_API_TOKEN;

const client = axios.create({
  baseURL: API_URL,
  headers: {
    'Authorization': `Bearer ${API_TOKEN}`,
    'Content-Type': 'application/json'
  },
  timeout: 10000
});

// ═══════════════════════════════════════════════
// ХАРИЛЦАГЧ ХАЙХ
// ═══════════════════════════════════════════════
async function searchCustomer(query) {
  try {
    const response = await client.get(
      `/api/customers/search?q=${encodeURIComponent(query)}`
    );
    return response.data.customer;
  } catch (err) {
    if (err.response?.status === 404) return null;
    console.error('LoanCorp API алдаа:', err.message);
    throw new Error('LoanCorp системтэй холбогдож чадсангүй');
  }
}

// ═══════════════════════════════════════════════
// ЗЭЭЛИЙН МЭДЭЭЛЭЛ
// ═══════════════════════════════════════════════
async function getCustomerLoans(customerId) {
  try {
    const response = await client.get(`/api/loans/customer/${customerId}`);
    return response.data.loans;
  } catch (err) {
    console.error('LoanCorp API алдаа:', err.message);
    return [];
  }
}

async function getLoanDetails(loanNumber) {
  try {
    const response = await client.get(`/api/loans/${loanNumber}`);
    return response.data.loan;
  } catch (err) {
    if (err.response?.status === 404) return null;
    console.error('LoanCorp API алдаа:', err.message);
    return null;
  }
}

// ═══════════════════════════════════════════════
// ХҮСЭЛТ ИЛГЭЭХ
// ═══════════════════════════════════════════════
async function submitExtension(data) {
  try {
    const response = await client.post('/api/transactions/extension', {
      ...data,
      source: 'chatbot'
    });
    return response.data;
  } catch (err) {
    console.error('LoanCorp API алдаа:', err.message);
    throw new Error('Сунгалтын хүсэлт илгээж чадсангүй');
  }
}

async function submitClosure(data) {
  try {
    const response = await client.post('/api/transactions/closure', {
      ...data,
      source: 'chatbot'
    });
    return response.data;
  } catch (err) {
    console.error('LoanCorp API алдаа:', err.message);
    throw new Error('Хаах хүсэлт илгээж чадсангүй');
  }
}

async function submitApplication(data) {
  try {
    const response = await client.post('/api/transactions/application', {
      ...data,
      source: 'chatbot'
    });
    return response.data;
  } catch (err) {
    console.error('LoanCorp API алдаа:', err.message);
    throw new Error('Хүсэлт илгээж чадсангүй');
  }
}

// ═══════════════════════════════════════════════
// СТАТИСТИК
// ═══════════════════════════════════════════════
async function getApiStats() {
  try {
    const response = await client.get('/api/stats');
    return response.data.stats;
  } catch (err) {
    console.error('LoanCorp API алдаа:', err.message);
    return null;
  }
}

// 🆕 Харилцагчдын статистик (ангиллын задаргаатай) — admin dashboard-д
async function getCustomerStats() {
  try {
    const response = await client.get('/api/customers/stats');
    return response.data.stats;
  } catch (err) {
    console.error('LoanCorp API алдаа (customer stats):', err.message);
    return null;
  }
}

// ═══════════════════════════════════════════════
// ИДЭВХТЭЙ ЗЭЭЛҮҮД (Excel экспортод)
// ═══════════════════════════════════════════════
async function getAllActiveLoans() {
  console.warn('⚠️  getAllActiveLoans: loanCorpAPI-д endpoint хараахан байхгүй');
  return [];
}

async function getAllOverdueLoans() {
  console.warn('⚠️  getAllOverdueLoans: loanCorpAPI-д endpoint хараахан байхгүй');
  return [];
}

// ═══════════════════════════════════════════════
// 🔄 SYNC — Баталгаажсан транзакцуудыг татах
// ═══════════════════════════════════════════════
// type: 'extension' | 'closure' | 'application'
async function getApprovedTransactions(type, since = null) {
  try {
    let url = `/api/transactions/${type}?status=approved`;
    if (since) url += `&since=${encodeURIComponent(since)}`;
    const response = await client.get(url);
    return response.data.transactions || [];
  } catch (err) {
    console.error(`LoanCorp sync алдаа (${type}):`, err.message);
    return [];
  }
}

// ═══════════════════════════════════════════════
// HEALTH CHECK
// ═══════════════════════════════════════════════
async function healthCheck() {
  try {
    const response = await client.get('/');
    return { ok: true, data: response.data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  searchCustomer,
  getCustomerLoans,
  getLoanDetails,
  submitExtension,
  submitClosure,
  submitApplication,
  getApiStats,
  getCustomerStats,
  getApprovedTransactions,
  getAllActiveLoans,
  getAllOverdueLoans,
  healthCheck
};
