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
// ИДЭВХТЭЙ/ХЭТЭРСЭН ЗЭЭЛҮҮД (Excel экспортод)
// ═══════════════════════════════════════════════
// Сая гаруй хэрэглэгчийн хэмжээнд ч санах ойд бүгдийг зэрэг ачаалахгүйн
// тулд async generator-аар хуудаслаж (page/limit) урсгана — excel.js
// хуудас бүрийг ирэх үед нь шууд Excel рүү бичээд санах ойгоос гаргана.
//
// Хариултын бүтцийг уян хатан уншина ({loans:[]} эсвэл {data:[]} эсвэл
// шууд массив), учир нь LoanCorp-ийн жинхэнэ API-ийн яг тодорхойлолт
// цаашид өөрчлөгдөж болзошгүй.
const LOAN_PAGE_SIZE = 500;
const LOAN_MAX_PAGES = 20000; // аюулгүйн хязгаар: 20,000 × 500 = 10 сая мөр

async function* iterateLoanPages(endpoint) {
  let page = 1;
  let pagesFetched = 0;

  while (true) {
    let response;
    try {
      response = await client.get(endpoint, { params: { page, limit: LOAN_PAGE_SIZE } });
    } catch (err) {
      if (pagesFetched === 0) {
        console.error(`LoanCorp API алдаа (${endpoint}):`, err.message);
        throw new Error('LoanCorp-оос зээлийн жагсаалт татаж чадсангүй');
      }
      // Хэдэн хуудас амжилттай ирсний дараа алдаа гарвал дутуу ч гэсэн
      // татсан хэсгээ хэрэглэгчид өгье — бүрэн report биш ч хоосон
      // report-оос дээр
      console.error(`LoanCorp API алдаа (${endpoint}), ${page}-р хуудаснаас цааш зогслоо:`, err.message);
      return;
    }

    const body = response.data || {};
    const batch = Array.isArray(body.loans) ? body.loans
      : Array.isArray(body.data) ? body.data
      : Array.isArray(body) ? body
      : [];

    if (batch.length === 0) return;
    yield batch;
    pagesFetched++;

    const hasMore = typeof body.hasMore === 'boolean' ? body.hasMore : batch.length === LOAN_PAGE_SIZE;
    if (!hasMore || pagesFetched >= LOAN_MAX_PAGES) return;
    page++;
  }
}

function iterateAllActiveLoans() {
  return iterateLoanPages('/api/loans/active');
}

function iterateAllOverdueLoans() {
  return iterateLoanPages('/api/loans/overdue');
}

// ═══════════════════════════════════════════════
// 📄 ЗЭЭЛИЙН БАРИМТУУД (гэрээ, эргэн төлөлтийн хуваарь)
// ═══════════════════════════════════════════════
async function getLoanDocuments(loanNumber) {
  try {
    const response = await client.get(
      `/api/loans/${encodeURIComponent(loanNumber)}/documents`
    );
    return response.data.documents || [];
  } catch (err) {
    console.error('LoanCorp API алдаа (documents):', err.message);
    return [];
  }
}

// PDF-ийг Buffer болгож татна (FB attachment upload-д хэрэгтэй)
async function downloadLoanDocument(loanNumber, type) {
  const response = await client.get(
    `/api/loans/${encodeURIComponent(loanNumber)}/documents/${encodeURIComponent(type)}`,
    { responseType: 'arraybuffer', timeout: 30000 }
  );
  return Buffer.from(response.data);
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
  iterateAllActiveLoans,
  iterateAllOverdueLoans,
  getLoanDocuments,
  downloadLoanDocument,
  healthCheck
};
