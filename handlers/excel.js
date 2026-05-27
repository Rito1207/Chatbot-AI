const ExcelJS = require('exceljs');
const db = require('../database/db');

function createWorkbook(title) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Зээлийн туслах AI';
    workbook.created = new Date();
    workbook.modified = new Date();
    return workbook;
}

function styleHeader(worksheet) {
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1A56DB' }
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.height = 28;
}

function styleZebra(worksheet) {
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1 && rowNumber % 2 === 0) {
      row.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF3F4F6' }
      };
    }
    row.alignment = { vertical: 'middle' };
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleString('mn-MN');
}

// ── 1. ШИНЭ ХҮСЭЛТҮҮД ────────────────────────────
async function exportApplications(res) {
  const workbook = createWorkbook();
  const ws = workbook.addWorksheet('Шинэ хүсэлтүүд');
  
  ws.columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Нэр', key: 'name', width: 20 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Утас', key: 'phone', width: 14 },
    { header: 'Зээлийн дүн', key: 'amount', width: 16 },
    { header: 'Зориулалт', key: 'purpose', width: 30 },
    { header: 'Төлөв', key: 'status', width: 12 },
    { header: 'Огноо', key: 'date', width: 20 }
  ];
  
  const data = await db.getAllApplications();
  data.forEach((app, i) => {
    ws.addRow({
      id: i + 1,
      name: app.name,
      register: app.register_number,
      phone: app.phone,
      amount: Number(app.amount).toLocaleString() + '₮',
      purpose: app.purpose,
      status: app.status === 'pending' ? 'Хүлээгдэж буй' : app.status,
      date: formatDate(app.created_at)
    });
  });
  
  styleHeader(ws);
  styleZebra(ws);
  
  await sendExcel(res, workbook, 'Шинэ_хүсэлтүүд');
}

// ── 2. БҮХ СУНГАЛТ ───────────────────────────────
async function exportExtensions(res, type = 'all') {
  const workbook = createWorkbook();
  
  let data, sheetName, title;
  if (type === 'overdue') {
    data = await db.getOverdueExtensions();
    sheetName = 'Хугацаа хэтэрсэн сунгалт';
    title = 'Хугацаа_хэтэрсэн_сунгалт';
  } else if (type === 'normal') {
    data = await db.getNormalExtensions();
    sheetName = 'Хэвийн сунгалт';
    title = 'Хэвийн_сунгалт';
  } else {
    data = await db.getAllExtensions();
    sheetName = 'Бүх сунгалт';
    title = 'Бүх_сунгалт';
  }
  
  const ws = workbook.addWorksheet(sheetName);
  
  ws.columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 15 },
    { header: 'Нэр', key: 'name', width: 20 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Сунгасан хугацаа', key: 'months', width: 16 },
    { header: 'Хураамж', key: 'fee', width: 15 },
    { header: 'Хугацаа хэтэрсэн эсэх', key: 'overdue', width: 22 },
    { header: 'Хэтэрсэн хоног', key: 'days', width: 16 },
    { header: 'Төлөв', key: 'status', width: 14 },
    { header: 'Огноо', key: 'date', width: 20 }
  ];
  
  data.forEach((ext, i) => {
    ws.addRow({
      id: i + 1,
      loan_number: ext.loan_number,
      name: ext.customer_name,
      register: ext.register_number,
      months: ext.extension_months + ' сар',
      fee: Number(ext.fee).toLocaleString() + '₮',
      overdue: ext.was_overdue ? '⚠️ Тийм' : '✅ Үгүй',
      days: ext.was_overdue ? ext.overdue_days_at_extension + ' хоног' : '-',
      status: ext.status === 'pending' ? 'Хүлээгдэж буй' : ext.status,
      date: formatDate(ext.created_at)
    });
  });
  
  styleHeader(ws);
  styleZebra(ws);
  
  await sendExcel(res, workbook, title);
}

// ── 3. ХААГДСАН ЗЭЭЛҮҮД ──────────────────────────
async function exportClosed(res, type = 'all') {
  const workbook = createWorkbook();
  
  let data, sheetName, title;
  if (type === 'overdue') {
    data = await db.getOverdueClosed();
    sheetName = 'Хугацаа хэтэрсэн ч хаасан';
    title = 'Хугацаа_хэтэрсэн_ч_хаасан';
  } else if (type === 'normal') {
    data = await db.getNormalClosed();
    sheetName = 'Хэвийн хаасан';
    title = 'Хэвийн_хаасан';
  } else {
    data = await db.getAllClosed();
    sheetName = 'Бүх хаасан';
    title = 'Бүх_хаасан_зээлүүд';
  }
  
  const ws = workbook.addWorksheet(sheetName);
  
  ws.columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 15 },
    { header: 'Нэр', key: 'name', width: 20 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Утас', key: 'phone', width: 14 },
    { header: 'Үндсэн дүн', key: 'amount', width: 16 },
    { header: 'Хаасан дүн', key: 'paid', width: 16 },
    { header: 'Хугацаа хэтэрсэн эсэх', key: 'overdue', width: 22 },
    { header: 'Хэтэрсэн хоног', key: 'days', width: 16 },
    { header: 'Төлөв', key: 'status', width: 14 },
    { header: 'Хүсэлтийн огноо', key: 'date', width: 20 }
  ];
  
  data.forEach((loan, i) => {
    ws.addRow({
      id: i + 1,
      loan_number: loan.loan_number,
      name: loan.customer_name,
      register: loan.register_number,
      phone: loan.phone,
      amount: Number(loan.original_amount).toLocaleString() + '₮',
      paid: Number(loan.total_paid).toLocaleString() + '₮',
      overdue: loan.was_overdue ? '⚠️ Тийм' : '✅ Үгүй',
      days: loan.was_overdue ? loan.overdue_days_at_close + ' хоног' : '-',
      status: loan.status === 'pending' ? 'Хүлээгдэж буй' : loan.status,
      date: formatDate(loan.close_request_date)
    });
  });
  
  styleHeader(ws);
  styleZebra(ws);
  
  await sendExcel(res, workbook, title);
}

// ── 4. ИДЭВХТЭЙ ЗЭЭЛҮҮД ──────────────────────────
async function exportActiveLoans(res, type = 'all') {
  const workbook = createWorkbook();
  
  const data = type === 'overdue' 
    ? await db.getOverdueLoans() 
    : await db.getActiveLoans();
  const sheetName = type === 'overdue' ? 'Хугацаа хэтэрсэн зээлүүд' : 'Бүх идэвхтэй зээл';
  const title = type === 'overdue' ? 'Хугацаа_хэтэрсэн_зээлүүд' : 'Идэвхтэй_зээлүүд';
  
  const ws = workbook.addWorksheet(sheetName);
  
  ws.columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 15 },
    { header: 'Нэр', key: 'name', width: 20 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Утас', key: 'phone', width: 14 },
    { header: 'Үндсэн дүн', key: 'amount', width: 16 },
    { header: 'Үлдэгдэл', key: 'balance', width: 16 },
    { header: 'Сарын төлбөр', key: 'monthly', width: 16 },
    { header: 'Дуусах огноо', key: 'due', width: 14 },
    { header: 'Хэтэрсэн хоног', key: 'overdue', width: 16 },
    { header: 'Төлөв', key: 'status', width: 14 }
  ];
  
  data.forEach((loan, i) => {
    ws.addRow({
      id: i + 1,
      loan_number: loan.loan_number,
      name: loan.customer_name,
      register: loan.register_number,
      phone: loan.phone,
      amount: Number(loan.amount).toLocaleString() + '₮',
      balance: Number(loan.remaining_balance).toLocaleString() + '₮',
      monthly: Number(loan.monthly_payment).toLocaleString() + '₮',
      due: loan.due_date,
      overdue: loan.overdue_days > 0 ? loan.overdue_days + ' хоног' : '-',
      status: loan.status === 'active' ? '✅ Хэвийн' : '⚠️ Хэтэрсэн'
    });
  });
  
  styleHeader(ws);
  styleZebra(ws);
  
  await sendExcel(res, workbook, title);
}

// ── 5. ЯРИАНУУД ──────────────────────────────────
async function exportConversations(res) {
  const workbook = createWorkbook();
  const ws = workbook.addWorksheet('Бүх яриа');
  
  ws.columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Сессийн ID', key: 'session', width: 22 },
    { header: 'Платформ', key: 'platform', width: 12 },
    { header: 'Мессеж тоо', key: 'count', width: 12 },
    { header: 'Эхэлсэн огноо', key: 'date', width: 20 }
  ];
  
  const data = await db.getAllConversations();
  data.forEach((conv, i) => {
    ws.addRow({
      id: i + 1,
      session: conv.session_id,
      platform: conv.platform === 'facebook' ? '📘 Facebook' : '🌐 Web',
      count: conv.message_count,
      date: formatDate(conv.created_at)
    });
  });
  
  styleHeader(ws);
  styleZebra(ws);
  
  await sendExcel(res, workbook, 'Бүх_яриа');
}

// ── Excel файлыг илгээх ───────────────────────────
async function sendExcel(res, workbook, filename) {
  const today = new Date().toISOString().split('T')[0];
  const fullName = `${filename}_${today}.xlsx`;
  
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fullName)}"`);
  
  await workbook.xlsx.write(res);
  res.end();
}

module.exports = {
  exportApplications,
  exportExtensions,
  exportClosed,
  exportActiveLoans,
  exportConversations
};