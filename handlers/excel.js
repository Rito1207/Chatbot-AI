const ExcelJS = require('exceljs');
const db = require('../database/db');

// ═══════════════════════════════════════════════════
// 🎨 ЗАГВАРЫН ТОГТМОЛУУД
// ═══════════════════════════════════════════════════
const BRAND = {
  primary: 'FF1E40AF',      // Гүн цэнхэр (толгой)
  primaryLight: 'FF3B82F6', // Цайвар цэнхэр
  accent: 'FFEFF6FF',       // Маш цайвар цэнхэр (zebra)
  white: 'FFFFFFFF',
  dark: 'FF1E293B',
  gray: 'FF64748B',
  success: 'FF10B981',
  successBg: 'FFD1FAE5',
  warning: 'FFF59E0B',
  warningBg: 'FFFEF3C7',
  danger: 'FFEF4444',
  dangerBg: 'FFFEE2E2',
  border: 'FFE2E8F0',
  totalBg: 'FFF1F5F9'
};

const FONT = 'Arial';

// Тоон формат (төгрөг)
const FMT_CURRENCY = '#,##0" ₮";[Red](#,##0" ₮");-';
const FMT_NUMBER = '#,##0;[Red](#,##0);-';
const FMT_DATE = 'yyyy-mm-dd hh:mm';
const FMT_DATE_ONLY = 'yyyy-mm-dd';

// ═══════════════════════════════════════════════════
// Workbook үүсгэх
// ═══════════════════════════════════════════════════
function createWorkbook() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Зээлийн туслах AI';
  workbook.company = process.env.ORGANIZATION_NAME || 'Зээлийн газар';
  workbook.created = new Date();
  workbook.modified = new Date();
  return workbook;
}

// ═══════════════════════════════════════════════════
// Огноо хөрвүүлэгч (ExcelJS-д жинхэнэ Date өгнө)
// ═══════════════════════════════════════════════════
function toDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

// ═══════════════════════════════════════════════════
// 🏗️  Тайлангийн ерөнхий бүтэц үүсгэгч
// title мөр + огноо мөр + хоосон мөр + толгой мөр
// columns: [{ header, key, width, type }]
//   type: 'currency' | 'number' | 'date' | 'text' (default)
// ═══════════════════════════════════════════════════
function buildSheet(workbook, sheetName, reportTitle, columns) {
  const ws = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 4 }],  // Эхний 4 мөрийг царцаах
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });

  const colCount = columns.length;
  const lastColLetter = ws.getColumn(colCount).letter;

  // ── Мөр 1: Тайлангийн нэр (merge) ──
  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = reportTitle;
  titleCell.font = { name: FONT, bold: true, size: 16, color: { argb: BRAND.white } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.primary } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 36;

  // ── Мөр 2: Байгууллага + татсан огноо (merge) ──
  ws.mergeCells(`A2:${lastColLetter}2`);
  const subCell = ws.getCell('A2');
  const orgName = process.env.ORGANIZATION_NAME || 'Зээлийн газар';
  const now = new Date().toLocaleString('mn-MN');
  subCell.value = `${orgName}  •  Татсан: ${now}`;
  subCell.font = { name: FONT, size: 10, italic: true, color: { argb: BRAND.white } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.primaryLight } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  // ── Мөр 3: хоосон зай ──
  ws.getRow(3).height = 6;

  // ── Мөр 4: Баганын толгой ──
  const headerRow = ws.getRow(4);
  columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { name: FONT, bold: true, size: 11, color: { argb: BRAND.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.primary } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: BRAND.border } },
      bottom: { style: 'medium', color: { argb: BRAND.primary } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } }
    };
  });
  headerRow.height = 30;

  // Баганын өргөн тохируулах
  columns.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = col.width;
  });

  return ws;
}

// ═══════════════════════════════════════════════════
// 📊 Өгөгдлийн мөр нэмэх + формат хийх
// dataStartRow = 5 (толгойн дараа)
// ═══════════════════════════════════════════════════
function addDataRows(ws, columns, dataRows) {
  const startRow = 5;

  dataRows.forEach((rowData, rowIdx) => {
    const excelRow = ws.getRow(startRow + rowIdx);
    const isEven = rowIdx % 2 === 1;

    columns.forEach((col, colIdx) => {
      const cell = excelRow.getCell(colIdx + 1);
      const value = rowData[col.key];

      cell.value = value;
      cell.font = { name: FONT, size: 10, color: { argb: BRAND.dark } };

      // Zebra (сондгой мөр цайвар дэвсгэр)
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.accent } };
      }

      // Тоон/огноо формат
      if (col.type === 'currency') {
        cell.numFmt = FMT_CURRENCY;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (col.type === 'number') {
        cell.numFmt = FMT_NUMBER;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (col.type === 'date') {
        cell.numFmt = FMT_DATE;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (col.type === 'dateOnly') {
        cell.numFmt = FMT_DATE_ONLY;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (col.key === 'id') {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      }

      // Хүрээ
      cell.border = {
        bottom: { style: 'thin', color: { argb: BRAND.border } },
        right: { style: 'hair', color: { argb: BRAND.border } }
      };

      // Статус/ангиллын өнгөт badge
      if (col.colorize && value) {
        applyStatusColor(cell, value);
      }
    });
    excelRow.height = 22;
  });

  return startRow + dataRows.length; // дараагийн чөлөөт мөрийн дугаар
}

// Статусын утгад өнгө оноох
function applyStatusColor(cell, value) {
  const v = String(value);
  if (v.includes('Хэтэрсэн') || v.includes('Тийм') || v.includes('⚠️')) {
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: BRAND.danger } };
  } else if (v.includes('Хэвийн') || v.includes('Үгүй') || v.includes('✅') || v.includes('Сайн')) {
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: BRAND.success } };
  } else if (v.includes('Хүлээгдэж')) {
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: BRAND.warning } };
  }
}

// ═══════════════════════════════════════════════════
// Σ Нийлбэр/тооллогын мөр нэмэх
// totals: [{ col: 'amount', type: 'sum' | 'count', label? }]
// ═══════════════════════════════════════════════════
function addTotalRow(ws, columns, totalRowNum, dataStartRow, dataEndRow, totals) {
  const row = ws.getRow(totalRowNum);

  // Эхний баганад "НИЙТ" гэж бичих
  const firstCell = row.getCell(1);
  firstCell.value = 'НИЙТ';
  firstCell.font = { name: FONT, bold: true, size: 11, color: { argb: BRAND.dark } };

  columns.forEach((col, idx) => {
    const cell = row.getCell(idx + 1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.totalBg } };
    cell.border = {
      top: { style: 'medium', color: { argb: BRAND.primary } },
      bottom: { style: 'medium', color: { argb: BRAND.primary } }
    };
    cell.font = cell.font || { name: FONT, bold: true, size: 11, color: { argb: BRAND.dark } };

    const totalDef = totals.find(t => t.col === col.key);
    if (totalDef && dataEndRow >= dataStartRow) {
      const colLetter = ws.getColumn(idx + 1).letter;
      const range = `${colLetter}${dataStartRow}:${colLetter}${dataEndRow}`;
      if (totalDef.type === 'sum') {
        cell.value = { formula: `SUM(${range})` };
        cell.numFmt = FMT_CURRENCY;
        cell.font = { name: FONT, bold: true, size: 11, color: { argb: BRAND.primary } };
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (totalDef.type === 'count') {
        cell.value = { formula: `COUNTA(${range})` };
        cell.numFmt = FMT_NUMBER;
        cell.font = { name: FONT, bold: true, size: 11, color: { argb: BRAND.primary } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    }
  });
  row.height = 26;
}

// ═══════════════════════════════════════════════════
// AutoFilter нэмэх (толгойн мөрөнд)
// ═══════════════════════════════════════════════════
function addAutoFilter(ws, columns, dataEndRow) {
  const lastCol = ws.getColumn(columns.length).letter;
  ws.autoFilter = `A4:${lastCol}4`;
}

// ═══════════════════════════════════════════════════
// Хоосон үед мессеж харуулах
// ═══════════════════════════════════════════════════
function addEmptyNote(ws, columns) {
  const lastCol = ws.getColumn(columns.length).letter;
  ws.mergeCells(`A5:${lastCol}5`);
  const cell = ws.getCell('A5');
  cell.value = '📭 Одоогоор бүртгэл байхгүй байна';
  cell.font = { name: FONT, size: 12, italic: true, color: { argb: BRAND.gray } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(5).height = 40;
}

// ═══════════════════════════════════════════════════
// 1️⃣ ШИНЭ ХҮСЭЛТҮҮД
// ═══════════════════════════════════════════════════
async function exportApplications(res) {
  const workbook = createWorkbook();
  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Нэр', key: 'name', width: 22 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Утас', key: 'phone', width: 14 },
    { header: 'Зээлийн дүн', key: 'amount', width: 18, type: 'currency' },
    { header: 'Зориулалт', key: 'purpose', width: 32 },
    { header: 'Төлөв', key: 'status', width: 16, colorize: true },
    { header: 'Бүртгэсэн огноо', key: 'date', width: 20, type: 'date' }
  ];

  const ws = buildSheet(workbook, 'Шинэ хүсэлтүүд', '📋 ШИНЭ ЗЭЭЛИЙН ХҮСЭЛТҮҮД', columns);

  const data = await db.getAllApplications();
  const rows = data.map((app, i) => ({
    id: i + 1,
    name: app.name,
    register: app.register_number,
    phone: app.phone,
    amount: Number(app.amount) || 0,
    purpose: app.purpose,
    status: app.status === 'pending' ? 'Хүлээгдэж буй' : (app.status || ''),
    date: toDate(app.created_at)
  }));

  if (rows.length === 0) {
    addEmptyNote(ws, columns);
  } else {
    const dataStart = 5;
    const dataEnd = addDataRows(ws, columns, rows) - 1;
    addTotalRow(ws, columns, dataEnd + 1, dataStart, dataEnd, [
      { col: 'amount', type: 'sum' },
      { col: 'name', type: 'count' }
    ]);
    addAutoFilter(ws, columns, dataEnd);
  }

  await sendExcel(res, workbook, 'Шинэ_хүсэлтүүд');
}

// ═══════════════════════════════════════════════════
// 2️⃣ СУНГАЛТУУД
// ═══════════════════════════════════════════════════
async function exportExtensions(res, type = 'all') {
  const workbook = createWorkbook();

  let data, sheetName, reportTitle, fileName;
  if (type === 'overdue') {
    data = await db.getOverdueExtensions();
    sheetName = 'Хэтэрсэн сунгалт';
    reportTitle = '⚠️ ХУГАЦАА ХЭТЭРСЭН ҮЕД СУНГАСАН';
    fileName = 'Хугацаа_хэтэрсэн_сунгалт';
  } else if (type === 'normal') {
    data = await db.getNormalExtensions();
    sheetName = 'Хэвийн сунгалт';
    reportTitle = '✅ ХЭВИЙН СУНГАЛТУУД';
    fileName = 'Хэвийн_сунгалт';
  } else {
    data = await db.getAllExtensions();
    sheetName = 'Бүх сунгалт';
    reportTitle = '🔄 ЗЭЭЛ СУНГАСАН БҮХ ХЭРЭГЛЭГЧИД';
    fileName = 'Бүх_сунгалт';
  }

  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 16 },
    { header: 'Нэр', key: 'name', width: 22 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Сунгасан сар', key: 'months', width: 14, type: 'number' },
    { header: 'Хураамж', key: 'fee', width: 16, type: 'currency' },
    { header: 'Хэтэрсэн эсэх', key: 'overdue', width: 16, colorize: true },
    { header: 'Хэтэрсэн хоног', key: 'days', width: 15, type: 'number' },
    { header: 'Төлөв', key: 'status', width: 16, colorize: true },
    { header: 'Огноо', key: 'date', width: 20, type: 'date' }
  ];

  const ws = buildSheet(workbook, sheetName, reportTitle, columns);

  const rows = data.map((ext, i) => ({
    id: i + 1,
    loan_number: ext.loan_number,
    name: ext.customer_name,
    register: ext.register_number,
    months: Number(ext.extension_months) || 0,
    fee: Number(ext.fee) || 0,
    overdue: ext.was_overdue ? '⚠️ Тийм' : '✅ Үгүй',
    days: ext.was_overdue ? (Number(ext.overdue_days_at_extension) || 0) : 0,
    status: ext.status === 'pending' ? 'Хүлээгдэж буй' : (ext.status || ''),
    date: toDate(ext.created_at)
  }));

  if (rows.length === 0) {
    addEmptyNote(ws, columns);
  } else {
    const dataStart = 5;
    const dataEnd = addDataRows(ws, columns, rows) - 1;
    addTotalRow(ws, columns, dataEnd + 1, dataStart, dataEnd, [
      { col: 'fee', type: 'sum' },
      { col: 'loan_number', type: 'count' }
    ]);
    addAutoFilter(ws, columns, dataEnd);
  }

  await sendExcel(res, workbook, fileName);
}

// ═══════════════════════════════════════════════════
// 3️⃣ ХААГДСАН ЗЭЭЛҮҮД
// ═══════════════════════════════════════════════════
async function exportClosed(res, type = 'all') {
  const workbook = createWorkbook();

  let data, sheetName, reportTitle, fileName;
  if (type === 'overdue') {
    data = await db.getOverdueClosed();
    sheetName = 'Хэтэрсэн ч хаасан';
    reportTitle = '⚠️ ХУГАЦАА ХЭТЭРСЭН Ч ХААСАН ЗЭЭЛҮҮД';
    fileName = 'Хугацаа_хэтэрсэн_ч_хаасан';
  } else if (type === 'normal') {
    data = await db.getNormalClosed();
    sheetName = 'Хэвийн хаасан';
    reportTitle = '✅ ХЭВИЙН ХААСАН ЗЭЭЛҮҮД';
    fileName = 'Хэвийн_хаасан';
  } else {
    data = await db.getAllClosed();
    sheetName = 'Бүх хаасан';
    reportTitle = '💳 ЗЭЭЛ ХААСАН БҮХ ХЭРЭГЛЭГЧИД';
    fileName = 'Бүх_хаасан_зээлүүд';
  }

  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 16 },
    { header: 'Нэр', key: 'name', width: 22 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Утас', key: 'phone', width: 14 },
    { header: 'Үндсэн дүн', key: 'amount', width: 18, type: 'currency' },
    { header: 'Хаасан дүн', key: 'paid', width: 18, type: 'currency' },
    { header: 'Хэтэрсэн эсэх', key: 'overdue', width: 16, colorize: true },
    { header: 'Хэтэрсэн хоног', key: 'days', width: 15, type: 'number' },
    { header: 'Төлөв', key: 'status', width: 16, colorize: true },
    { header: 'Огноо', key: 'date', width: 20, type: 'date' }
  ];

  const ws = buildSheet(workbook, sheetName, reportTitle, columns);

  const rows = data.map((loan, i) => ({
    id: i + 1,
    loan_number: loan.loan_number,
    name: loan.customer_name,
    register: loan.register_number,
    phone: loan.phone,
    amount: Number(loan.original_amount) || 0,
    paid: Number(loan.total_paid) || 0,
    overdue: loan.was_overdue ? '⚠️ Тийм' : '✅ Үгүй',
    days: loan.was_overdue ? (Number(loan.overdue_days_at_close) || 0) : 0,
    status: loan.status === 'pending' ? 'Хүлээгдэж буй' : (loan.status || ''),
    date: toDate(loan.close_request_date)
  }));

  if (rows.length === 0) {
    addEmptyNote(ws, columns);
  } else {
    const dataStart = 5;
    const dataEnd = addDataRows(ws, columns, rows) - 1;
    addTotalRow(ws, columns, dataEnd + 1, dataStart, dataEnd, [
      { col: 'amount', type: 'sum' },
      { col: 'paid', type: 'sum' },
      { col: 'loan_number', type: 'count' }
    ]);
    addAutoFilter(ws, columns, dataEnd);
  }

  await sendExcel(res, workbook, fileName);
}

// ═══════════════════════════════════════════════════
// 4️⃣ ИДЭВХТЭЙ ЗЭЭЛҮҮД
// ═══════════════════════════════════════════════════
async function exportActiveLoans(res, type = 'all') {
  const workbook = createWorkbook();

  const data = type === 'overdue'
    ? await db.getOverdueLoans()
    : await db.getActiveLoans();
  const sheetName = type === 'overdue' ? 'Хэтэрсэн зээл' : 'Идэвхтэй зээл';
  const reportTitle = type === 'overdue'
    ? '⚠️ ХУГАЦАА ХЭТЭРСЭН ИДЭВХТЭЙ ЗЭЭЛҮҮД'
    : '💰 БҮХ ИДЭВХТЭЙ ЗЭЭЛҮҮД';
  const fileName = type === 'overdue' ? 'Хугацаа_хэтэрсэн_зээлүүд' : 'Идэвхтэй_зээлүүд';

  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 16 },
    { header: 'Нэр', key: 'name', width: 22 },
    { header: 'Регистр', key: 'register', width: 15 },
    { header: 'Утас', key: 'phone', width: 14 },
    { header: 'Үндсэн дүн', key: 'amount', width: 18, type: 'currency' },
    { header: 'Үлдэгдэл', key: 'balance', width: 18, type: 'currency' },
    { header: 'Сарын төлбөр', key: 'monthly', width: 16, type: 'currency' },
    { header: 'Дуусах огноо', key: 'due', width: 15, type: 'dateOnly' },
    { header: 'Хэтэрсэн хоног', key: 'overdue', width: 15, type: 'number' },
    { header: 'Төлөв', key: 'status', width: 16, colorize: true }
  ];

  const ws = buildSheet(workbook, sheetName, reportTitle, columns);

  const rows = data.map((loan, i) => ({
    id: i + 1,
    loan_number: loan.loan_number,
    name: loan.customer_name,
    register: loan.register_number,
    phone: loan.phone,
    amount: Number(loan.amount) || 0,
    balance: Number(loan.remaining_balance) || 0,
    monthly: Number(loan.monthly_payment) || 0,
    due: toDate(loan.due_date),
    overdue: Number(loan.overdue_days) || 0,
    status: loan.overdue_days > 0 ? '⚠️ Хэтэрсэн' : '✅ Хэвийн'
  }));

  if (rows.length === 0) {
    addEmptyNote(ws, columns);
  } else {
    const dataStart = 5;
    const dataEnd = addDataRows(ws, columns, rows) - 1;
    addTotalRow(ws, columns, dataEnd + 1, dataStart, dataEnd, [
      { col: 'amount', type: 'sum' },
      { col: 'balance', type: 'sum' },
      { col: 'monthly', type: 'sum' },
      { col: 'loan_number', type: 'count' }
    ]);
    addAutoFilter(ws, columns, dataEnd);
  }

  await sendExcel(res, workbook, fileName);
}

// ═══════════════════════════════════════════════════
// 5️⃣ ЯРИАНУУД
// ═══════════════════════════════════════════════════
async function exportConversations(res) {
  const workbook = createWorkbook();
  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Сессийн ID', key: 'session', width: 26 },
    { header: 'Платформ', key: 'platform', width: 16 },
    { header: 'Мессеж тоо', key: 'count', width: 14, type: 'number' },
    { header: 'Эхэлсэн огноо', key: 'date', width: 20, type: 'date' }
  ];

  const ws = buildSheet(workbook, 'Бүх яриа', '💬 ХАРИЛЦАГЧДЫН ЯРИАНЫ ЛОГ', columns);

  const data = await db.getAllConversations();
  const rows = data.map((conv, i) => ({
    id: i + 1,
    session: conv.session_id,
    platform: conv.platform === 'facebook' ? '📘 Facebook' : '🌐 Web',
    count: Number(conv.message_count) || 0,
    date: toDate(conv.created_at)
  }));

  if (rows.length === 0) {
    addEmptyNote(ws, columns);
  } else {
    const dataStart = 5;
    const dataEnd = addDataRows(ws, columns, rows) - 1;
    addTotalRow(ws, columns, dataEnd + 1, dataStart, dataEnd, [
      { col: 'count', type: 'sum' },
      { col: 'session', type: 'count' }
    ]);
    addAutoFilter(ws, columns, dataEnd);
  }

  await sendExcel(res, workbook, 'Бүх_яриа');
}

// ═══════════════════════════════════════════════════
// 📤 Excel файлыг илгээх
// ═══════════════════════════════════════════════════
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
