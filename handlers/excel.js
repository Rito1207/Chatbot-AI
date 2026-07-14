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

// Excel-ийн sheet бүрийн мөрийн хатуу хязгаар (1,048,576) — доогуур
// зайтай, толгойн 4 мөрд зай үлдээж хуваана. Сая гаруй мөртэй экспорт
// (жишээ нь 2 сая гаруй харилцагчийн идэвхтэй зээл) үүнээс хэтэрвэл
// шинэ sheet рүү автоматаар үргэлжилнэ — файл эвдрэхгүй.
const MAX_DATA_ROWS_PER_SHEET = 1000000;

// ═══════════════════════════════════════════════════
// Огноо хөрвүүлэгч (ExcelJS-д жинхэнэ Date өгнө)
// ═══════════════════════════════════════════════════
function toDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

// Тоог мянгатын таслалтай текст болгох (Node-ийн ICU-с
// хамааралгүй, тогтвортой ажиллана)
function fmtNum(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// Хүсэлтийн төлөвийг нягтланд ойлгомжтой монголоор
function statusLabel(status) {
  const map = {
    pending: 'Хүлээгдэж буй',
    approved: '✅ Баталгаажсан',
    rejected: 'Татгалзсан'
  };
  return map[status] || status || '';
}

// ═══════════════════════════════════════════════════
// 🌊 Streaming workbook — санах ойд бүх мөрийг зэрэг ачаалахгүй,
// HTTP хариу руу шууд урсгана. 2 сая гаруй мөртэй экспорт ч
// Node process-ийг санах ойгоор унагахгүй.
// ═══════════════════════════════════════════════════
function createStreamWorkbook(res, filename) {
  const today = new Date().toISOString().split('T')[0];
  const fullName = `${filename}_${today}.xlsx`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fullName)}"`);

  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: res,
    useStyles: true,
    useSharedStrings: true
  });
  workbook.creator = 'Зээлийн туслах AI';
  workbook.company = process.env.ORGANIZATION_NAME || 'Зээлийн газар';
  workbook.created = new Date();
  return workbook;
}

// ═══════════════════════════════════════════════════
// 🏗️  Sheet-ийн толгой хэсэг (title + org/огноо/тойм + баганын толгой)
// Мөр 1-4-ийг шууд бичээд commit хийнэ (streaming-д буцаж засах боломжгүй
// тул тойм текстийг ӨМНӨ нь тооцоолсон байх ёстой).
// ═══════════════════════════════════════════════════
function buildSheetHeader(workbook, sheetName, reportTitle, columns, summaryText) {
  const ws = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });

  const colCount = columns.length;
  const lastColLetter = ws.getColumn(colCount).letter;

  columns.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = col.width;
  });

  // ── Мөр 1: Тайлангийн нэр (merge) ──
  ws.mergeCells(`A1:${lastColLetter}1`);
  const row1 = ws.getRow(1);
  const titleCell = row1.getCell(1);
  titleCell.value = reportTitle;
  titleCell.font = { name: FONT, bold: true, size: 16, color: { argb: BRAND.white } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.primary } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  row1.height = 36;
  row1.commit();

  // ── Мөр 2: Байгууллага + татсан огноо + тойм (merge) ──
  ws.mergeCells(`A2:${lastColLetter}2`);
  const row2 = ws.getRow(2);
  const subCell = row2.getCell(1);
  const orgName = process.env.ORGANIZATION_NAME || 'Зээлийн газар';
  const now = new Date().toLocaleString('mn-MN');
  subCell.value = summaryText
    ? `${orgName}   •   Татсан: ${now}   •   ${summaryText}`
    : `${orgName}   •   Татсан: ${now}`;
  subCell.font = { name: FONT, size: 10, italic: true, color: { argb: BRAND.white } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.primaryLight } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };
  row2.height = 20;
  row2.commit();

  // ── Мөр 3: хоосон зай ──
  const row3 = ws.getRow(3);
  row3.height = 6;
  row3.commit();

  // ── Мөр 4: Баганын толгой ──
  const row4 = ws.getRow(4);
  columns.forEach((col, idx) => {
    const cell = row4.getCell(idx + 1);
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
  row4.height = 30;
  row4.commit();

  ws.autoFilter = `A4:${lastColLetter}4`;

  // Хэвлэхэд толгой мөр (4-р мөр) хуудас бүр дээр давтагдана —
  // олон хуудастай тайланг хэн ч гараар засах шаардлагагүй шууд хэвлэнэ
  ws.pageSetup.printTitlesRow = '4:4';
  ws.headerFooter.oddFooter = `&L${orgName}&CХуудас &P / &N&R${new Date().toLocaleDateString('mn-MN')}`;

  return ws;
}

// ═══════════════════════════════════════════════════
// 📊 Нэг өгөгдлийн мөр бичээд commit хийх (streaming)
// ═══════════════════════════════════════════════════
function writeDataRow(ws, columns, rowData, localIdx) {
  const excelRow = ws.getRow(5 + localIdx);
  const isEven = localIdx % 2 === 1;

  columns.forEach((col, colIdx) => {
    const cell = excelRow.getCell(colIdx + 1);
    const value = rowData[col.key];

    cell.value = value;
    cell.font = { name: FONT, size: 10, color: { argb: BRAND.dark } };

    if (isEven) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.accent } };
    }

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

    cell.border = {
      bottom: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'hair', color: { argb: BRAND.border } }
    };

    if (col.colorize && value) {
      applyStatusColor(cell, value);
    }
  });
  excelRow.height = 22;
  excelRow.commit();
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
// Σ Нийлбэр/тооллогын мөр бичээд commit хийх
// ═══════════════════════════════════════════════════
function addTotalRow(ws, columns, count, totals) {
  const dataStartRow = 5;
  const dataEndRow = 5 + count - 1;
  const row = ws.getRow(dataEndRow + 1);

  const firstCell = row.getCell(1);
  firstCell.value = 'НИЙТ';
  firstCell.font = { name: FONT, bold: true, size: 11, color: { argb: BRAND.dark } };
  firstCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  columns.forEach((col, idx) => {
    const cell = row.getCell(idx + 1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND.totalBg } };
    cell.border = {
      top: { style: 'medium', color: { argb: BRAND.primary } },
      bottom: { style: 'medium', color: { argb: BRAND.primary } },
      left: { style: 'thin', color: { argb: BRAND.border } },
      right: { style: 'thin', color: { argb: BRAND.border } }
    };
    cell.font = cell.font || { name: FONT, bold: true, size: 11, color: { argb: BRAND.dark } };

    const totalDef = totals.find(t => t.col === col.key);
    if (totalDef) {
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
  row.commit();
}

// ═══════════════════════════════════════════════════
// Хоосон үед мессеж бичээд commit хийх
// ═══════════════════════════════════════════════════
function addEmptyNote(ws, columns) {
  const lastCol = ws.getColumn(columns.length).letter;
  ws.mergeCells(`A5:${lastCol}5`);
  const row = ws.getRow(5);
  const cell = row.getCell(1);
  cell.value = '📭 Одоогоор бүртгэл байхгүй байна';
  cell.font = { name: FONT, size: 12, italic: true, color: { argb: BRAND.gray } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  row.height = 40;
  row.commit();
}

// ═══════════════════════════════════════════════════
// 🚀 Тайланг урсгаж бичих ерөнхий цөм
// rowSource: async iterable, batch (массив)-аар мөр өгнө (db.js-ийн
//            iterate* generator, эсвэл LoanCorp-ын хуудаслагдсан urnaan)
// mapRow: түүхий мөр → Excel-ийн баганатай таарсан flat object
// ═══════════════════════════════════════════════════
async function streamReport({ res, filename, sheetTitle, reportTitle, columns, summaryText, rowSource, mapRow, totals }) {
  const workbook = createStreamWorkbook(res, filename);

  let sheetIndex = 1;
  let localIdx = 0;
  let grandTotal = 0;

  const openSheet = () => {
    const name = sheetIndex === 1 ? sheetTitle : `${sheetTitle} (${sheetIndex})`.slice(0, 31);
    const title = sheetIndex === 1 ? reportTitle : `${reportTitle} — ${sheetIndex}-Р ХЭСЭГ`;
    localIdx = 0;
    return buildSheetHeader(workbook, name, title, columns, sheetIndex === 1 ? summaryText : null);
  };

  const closeSheet = (ws, count) => {
    if (count === 0) addEmptyNote(ws, columns);
    else addTotalRow(ws, columns, count, totals);
    ws.commit();
  };

  let ws = openSheet();

  for await (const batch of rowSource) {
    for (const raw of batch) {
      if (localIdx >= MAX_DATA_ROWS_PER_SHEET) {
        closeSheet(ws, localIdx);
        sheetIndex++;
        ws = openSheet();
      }
      writeDataRow(ws, columns, mapRow(raw), localIdx);
      localIdx++;
      grandTotal++;
    }
  }

  closeSheet(ws, localIdx);
  await workbook.commit();
  return grandTotal;
}

// ═══════════════════════════════════════════════════
// 1️⃣ ШИНЭ ХҮСЭЛТҮҮД
// ═══════════════════════════════════════════════════
async function exportApplications(res) {
  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Харилцагчийн нэр', key: 'name', width: 22 },
    { header: 'Регистрийн дугаар', key: 'register', width: 16 },
    { header: 'Холбогдох утас', key: 'phone', width: 15 },
    { header: 'Хүссэн зээлийн дүн (₮)', key: 'amount', width: 19, type: 'currency' },
    { header: 'Зээлийн зориулалт', key: 'purpose', width: 32 },
    { header: 'Хүсэлтийн төлөв', key: 'status', width: 17, colorize: true },
    { header: 'Бүртгэсэн огноо', key: 'date', width: 20, type: 'date' }
  ];

  const summary = await db.getApplicationsSummary();
  const summaryText = summary.count > 0
    ? `Нийт хүсэлт: ${summary.count}   •   Нийт дүн: ${fmtNum(summary.total)}₮`
    : null;

  let id = 0;
  await streamReport({
    res,
    filename: 'Шинэ_хүсэлтүүд',
    sheetTitle: 'Шинэ хүсэлтүүд',
    reportTitle: '📋 ШИНЭ ЗЭЭЛИЙН ХҮСЭЛТИЙН ТАЙЛАН',
    columns,
    summaryText,
    rowSource: db.iterateApplications(),
    totals: [{ col: 'amount', type: 'sum' }, { col: 'name', type: 'count' }],
    mapRow: (app) => ({
      id: ++id,
      name: app.name,
      register: app.register_number,
      phone: app.phone,
      amount: Number(app.amount) || 0,
      purpose: app.purpose,
      status: statusLabel(app.status),
      date: toDate(app.created_at)
    })
  });
}

// ═══════════════════════════════════════════════════
// 2️⃣ СУНГАЛТУУД
// ═══════════════════════════════════════════════════
async function exportExtensions(res, type = 'all') {
  const filter = type === 'overdue' ? true : type === 'normal' ? false : null;

  let sheetName, reportTitle, fileName;
  if (type === 'overdue') {
    sheetName = 'Хэтэрсэн сунгалт';
    reportTitle = '⚠️ ХУГАЦАА ХЭТЭРСЭН ҮЕД СУНГАСАН ЗЭЭЛҮҮД';
    fileName = 'Хугацаа_хэтэрсэн_сунгалт';
  } else if (type === 'normal') {
    sheetName = 'Хэвийн сунгалт';
    reportTitle = '✅ ХЭВИЙН ХУГАЦААНД СУНГАСАН ЗЭЭЛҮҮД';
    fileName = 'Хэвийн_сунгалт';
  } else {
    sheetName = 'Бүх сунгалт';
    reportTitle = '🔄 ЗЭЭЛ СУНГАЛТЫН БҮРТГЭЛ — БҮХ ХАРИЛЦАГЧИД';
    fileName = 'Бүх_сунгалт';
  }

  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 16 },
    { header: 'Харилцагчийн нэр', key: 'name', width: 22 },
    { header: 'Регистрийн дугаар', key: 'register', width: 16 },
    { header: 'Сунгасан хугацаа (сар)', key: 'months', width: 18, type: 'number' },
    { header: 'Сунгалтын хураамж (₮)', key: 'fee', width: 19, type: 'currency' },
    { header: 'Хугацаа хэтэрсэн эсэх', key: 'overdue', width: 18, colorize: true },
    { header: 'Хэтэрсэн байсан хоног', key: 'days', width: 17, type: 'number' },
    { header: 'Хүсэлтийн төлөв', key: 'status', width: 17, colorize: true },
    { header: 'Бүртгэсэн огноо', key: 'date', width: 20, type: 'date' }
  ];

  const summary = await db.getExtensionsSummary(filter);
  const summaryText = summary.count > 0
    ? `Нийт сунгалт: ${summary.count}   •   Нийт хураамж: ${fmtNum(summary.total)}₮`
    : null;

  let id = 0;
  await streamReport({
    res,
    filename: fileName,
    sheetTitle: sheetName,
    reportTitle,
    columns,
    summaryText,
    rowSource: db.iterateExtensions(filter),
    totals: [{ col: 'fee', type: 'sum' }, { col: 'loan_number', type: 'count' }],
    mapRow: (ext) => ({
      id: ++id,
      loan_number: ext.loan_number,
      name: ext.customer_name,
      register: ext.register_number,
      months: Number(ext.extension_months) || 0,
      fee: Number(ext.fee) || 0,
      overdue: ext.was_overdue ? '⚠️ Тийм' : '✅ Үгүй',
      days: ext.was_overdue ? (Number(ext.overdue_days_at_extension) || 0) : 0,
      status: statusLabel(ext.status),
      date: toDate(ext.created_at)
    })
  });
}

// ═══════════════════════════════════════════════════
// 3️⃣ ХААГДСАН ЗЭЭЛҮҮД
// ═══════════════════════════════════════════════════
async function exportClosed(res, type = 'all') {
  const filter = type === 'overdue' ? true : type === 'normal' ? false : null;

  let sheetName, reportTitle, fileName;
  if (type === 'overdue') {
    sheetName = 'Хэтэрсэн ч хаасан';
    reportTitle = '⚠️ ХУГАЦАА ХЭТЭРСЭН Ч ХААСАН ЗЭЭЛҮҮД';
    fileName = 'Хугацаа_хэтэрсэн_ч_хаасан';
  } else if (type === 'normal') {
    sheetName = 'Хэвийн хаасан';
    reportTitle = '✅ ХЭВИЙН ХУГАЦААНД ХААСАН ЗЭЭЛҮҮД';
    fileName = 'Хэвийн_хаасан';
  } else {
    sheetName = 'Бүх хаасан';
    reportTitle = '💳 ЗЭЭЛ ХААЛТЫН БҮРТГЭЛ — БҮХ ХАРИЛЦАГЧИД';
    fileName = 'Бүх_хаасан_зээлүүд';
  }

  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 16 },
    { header: 'Харилцагчийн нэр', key: 'name', width: 22 },
    { header: 'Регистрийн дугаар', key: 'register', width: 16 },
    { header: 'Холбогдох утас', key: 'phone', width: 15 },
    { header: 'Үндсэн зээлийн дүн (₮)', key: 'amount', width: 19, type: 'currency' },
    { header: 'Барагдуулсан нийт дүн (₮)', key: 'paid', width: 21, type: 'currency' },
    { header: 'Хугацаа хэтэрсэн эсэх', key: 'overdue', width: 18, colorize: true },
    { header: 'Хэтэрсэн байсан хоног', key: 'days', width: 17, type: 'number' },
    { header: 'Хүсэлтийн төлөв', key: 'status', width: 17, colorize: true },
    { header: 'Хаалт хийсэн огноо', key: 'date', width: 20, type: 'date' }
  ];

  const summary = await db.getClosedSummary(filter);
  const summaryText = summary.count > 0
    ? `Нийт хаалт: ${summary.count}   •   Нийт барагдуулсан дүн: ${fmtNum(summary.total)}₮`
    : null;

  let id = 0;
  await streamReport({
    res,
    filename: fileName,
    sheetTitle: sheetName,
    reportTitle,
    columns,
    summaryText,
    rowSource: db.iterateClosed(filter),
    totals: [{ col: 'amount', type: 'sum' }, { col: 'paid', type: 'sum' }, { col: 'loan_number', type: 'count' }],
    mapRow: (loan) => ({
      id: ++id,
      loan_number: loan.loan_number,
      name: loan.customer_name,
      register: loan.register_number,
      phone: loan.phone,
      amount: Number(loan.original_amount) || 0,
      paid: Number(loan.total_paid) || 0,
      overdue: loan.was_overdue ? '⚠️ Тийм' : '✅ Үгүй',
      days: loan.was_overdue ? (Number(loan.overdue_days_at_close) || 0) : 0,
      status: statusLabel(loan.status),
      date: toDate(loan.close_request_date)
    })
  });
}

// ═══════════════════════════════════════════════════
// 4️⃣ ИДЭВХТЭЙ/ХЭТЭРСЭН ЗЭЭЛҮҮД (LoanCorp API-аас хуудаслаж урсгана)
// ═══════════════════════════════════════════════════
async function exportActiveLoans(res, type = 'all') {
  const sheetName = type === 'overdue' ? 'Хэтэрсэн зээл' : 'Идэвхтэй зээл';
  const reportTitle = type === 'overdue'
    ? '⚠️ ХУГАЦАА ХЭТЭРСЭН ИДЭВХТЭЙ ЗЭЭЛҮҮД'
    : '💰 ИДЭВХТЭЙ ЗЭЭЛИЙН ЖАГСААЛТ';
  const fileName = type === 'overdue' ? 'Хугацаа_хэтэрсэн_зээлүүд' : 'Идэвхтэй_зээлүүд';

  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Зээлийн дугаар', key: 'loan_number', width: 16 },
    { header: 'Харилцагчийн нэр', key: 'name', width: 22 },
    { header: 'Регистрийн дугаар', key: 'register', width: 16 },
    { header: 'Холбогдох утас', key: 'phone', width: 15 },
    { header: 'Үндсэн зээлийн дүн (₮)', key: 'amount', width: 19, type: 'currency' },
    { header: 'Үлдэгдэл өр (₮)', key: 'balance', width: 18, type: 'currency' },
    { header: 'Сарын эргэн төлөлт (₮)', key: 'monthly', width: 19, type: 'currency' },
    { header: 'Төлбөрийн эцсийн хугацаа', key: 'due', width: 20, type: 'dateOnly' },
    { header: 'Хугацаа хэтэрсэн хоног', key: 'overdue', width: 18, type: 'number' },
    { header: 'Зээлийн төлөв', key: 'status', width: 16, colorize: true }
  ];

  // LoanCorp API хуудас бүрийн хэмжээгээр л мэдэгддэг тул урьдчилсан
  // нийт дүнгийн тойм энд байхгүй — доод НИЙТ мөр бодит SUM томьёогоор
  // тооцоологдоно (Excel нээхэд шууд харагдана).
  const rowSource = type === 'overdue' ? db.iterateOverdueLoans() : db.iterateActiveLoans();

  let id = 0;
  await streamReport({
    res,
    filename: fileName,
    sheetTitle: sheetName,
    reportTitle,
    columns,
    summaryText: null,
    rowSource,
    totals: [
      { col: 'amount', type: 'sum' },
      { col: 'balance', type: 'sum' },
      { col: 'monthly', type: 'sum' },
      { col: 'loan_number', type: 'count' }
    ],
    mapRow: (loan) => ({
      id: ++id,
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
    })
  });
}

// ═══════════════════════════════════════════════════
// 5️⃣ ЯРИАНУУД
// ═══════════════════════════════════════════════════
async function exportConversations(res) {
  const columns = [
    { header: '№', key: 'id', width: 6 },
    { header: 'Сессийн ID', key: 'session', width: 26 },
    { header: 'Платформ', key: 'platform', width: 16 },
    { header: 'Нийт мессежийн тоо', key: 'count', width: 18, type: 'number' },
    { header: 'Ярианы эхэлсэн огноо', key: 'date', width: 20, type: 'date' }
  ];

  const summary = await db.getConversationsSummary();
  const summaryText = summary.count > 0
    ? `Нийт харилцагч: ${summary.count}   •   Нийт мессеж: ${fmtNum(summary.total)}`
    : null;

  let id = 0;
  await streamReport({
    res,
    filename: 'Бүх_яриа',
    sheetTitle: 'Бүх яриа',
    reportTitle: '💬 ХАРИЛЦАГЧДЫН ЯРИАНЫ ЛОГ',
    columns,
    summaryText,
    rowSource: db.iterateConversations(),
    totals: [{ col: 'count', type: 'sum' }, { col: 'session', type: 'count' }],
    mapRow: (conv) => ({
      id: ++id,
      session: conv.session_id,
      platform: conv.platform === 'facebook' ? '📘 Facebook' : '🌐 Web',
      count: Number(conv.message_count) || 0,
      date: toDate(conv.created_at)
    })
  });
}

module.exports = {
  exportApplications,
  exportExtensions,
  exportClosed,
  exportActiveLoans,
  exportConversations
};
