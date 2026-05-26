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

async function searchCustomer(query) {
  try {
    const response = await client.get(`/api/customers/search?q=${encodeURIComponent(query)}`);
    return response.data.customer;
  } catch (err) {
    if (err.response?.status === 404) return null;
    console.error('LoanCorp API алдаа:', err.message);
    throw new Error('LoanCorp системтэй холбогдож чадсангүй');
  }
}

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
  healthCheck
};