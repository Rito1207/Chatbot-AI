// ═══════════════════════════════════════════════════════════════
// 📐 SCHEMA — НЭГДСЭН ЗАГВАР ба УТГЫН ХӨРВҮҮЛЭЛТ
// ═══════════════════════════════════════════════════════════════
//
// ЗОРИЛГО:
//   Зээлийн газар бүр өөр өөр систем ашигладаг:
//
//     PHP + MySQL     →  { "zeeliin_dun": "1,500,000", "huulsan_ognoo": "15.01.2024" }
//     C# + MSSQL      →  { "LoanAmount": 1500000.00, "IssueDate": "2024-01-15T00:00:00" }
//     Java + Oracle   →  { "PRINCIPAL_AMT": 1500000, "DT_START": "15-JAN-24" }
//     1C              →  { "СуммаКредита": "1500000,00", "ДатаВыдачи": "20240115" }
//     Delphi/Firebird →  { "SUMMA": 1500000, "DATA_VYD": 45306 }   ← Excel serial
//
//   Chatbot эдгээрийг БҮГДИЙГ нь ойлгох ёстой. Энэ файл нь
//   "юу ч ирсэн → НЭГ стандарт хэлбэр" болгож хувиргана.
//
// ───────────────────────────────────────────────────────────────
// ⚠️ ЯАГААД ЭНЭ ЧУХАЛ ВЭ
//   Хэрэв огноог буруу уншвал "таны төлбөр 3 сарын өмнө хэтэрсэн"
//   гэж ХУДАЛ хэлнэ. Хэрэв "1,500,000"-г 1 гэж уншвал үлдэгдлийг
//   1 сая дахин буруу хэлнэ. Тиймээс хөрвүүлэлт БОДИТ, шалгагдсан
//   байх ёстой — таамаглаж болохгүй.
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// 1️⃣ НЭГДСЭН ЗАГВАР — chatbot ЗӨВХӨН эдгээр талбарыг мэднэ
// ═══════════════════════════════════════════════════════════════
// Ямар ч системээс ирсэн өгөгдөл эцэст нь ЭНЭ хэлбэрт орно.
// Доорх `aliases` нь дэлхийн системүүдэд түгээмэл тохиолддог
// нэрсийн жагсаалт — тохиргоо бичихгүйгээр ихэнхийг нь өөрөө таана.

const LOAN_FIELDS = {
  loan_number: {
    type: 'str', required: true,
    aliases: ['loan_number', 'loanNumber', 'loan_no', 'loanNo', 'loan_id', 'loanId',
              'credit_number', 'creditNumber', 'credit_no', 'creditId', 'contract_number',
              'contractNumber', 'contract_no', 'agreement_number', 'agreementNo',
              'number', 'no', 'code', 'reference', 'ref',
              'zeeliin_dugaar', 'gereenii_dugaar', 'dugaar',
              'зээлийн_дугаар', 'гэрээний_дугаар', 'дугаар',
              'НомерКредита', 'НомерДоговора']
  },
  customer_id: {
    type: 'str',
    aliases: ['customer_id', 'customerId', 'client_id', 'clientId', 'borrower_id',
              'borrowerId', 'party_id', 'partyId', 'cif', 'cif_number', 'customer_code',
              'kharitsagchiin_id', 'харилцагчийн_id', 'КодКлиента']
  },
  customer_name: {
    type: 'str',
    aliases: ['customer_name', 'customerName', 'client_name', 'clientName', 'borrower_name',
              'borrowerName', 'full_name', 'fullName', 'name', 'fio',
              'ovog_ner', 'ner', 'нэр', 'овог_нэр', 'харилцагчийн_нэр',
              'ФИО', 'НаименованиеКлиента']
  },
  register_number: {
    type: 'str',
    aliases: ['register_number', 'registerNumber', 'register', 'register_no', 'registry',
              'national_id', 'nationalId', 'personal_id', 'personalId', 'ssn', 'inn',
              'id_number', 'idNumber', 'passport', 'passport_no',
              'register', 'rd', 'register_dugaar',
              'регистр', 'регистрийн_дугаар', 'РегистрационныйНомер']
  },
  phone: {
    type: 'phone',
    aliases: ['phone', 'phone_number', 'phoneNumber', 'mobile', 'mobile_number',
              'mobileNumber', 'cell', 'cellphone', 'tel', 'telephone', 'msisdn', 'contact',
              'utas', 'utasnii_dugaar', 'утас', 'утасны_дугаар', 'Телефон']
  },
  amount: {
    type: 'num', required: true,
    aliases: ['amount', 'loan_amount', 'loanAmount', 'principal', 'principal_amount',
              'principalAmount', 'principal_amt', 'disbursed_amount', 'disbursedAmount',
              'credit_amount', 'creditAmount', 'original_amount', 'originalAmount',
              'total_amount', 'sum', 'summa', 'value',
              'zeeliin_dun', 'dun', 'зээлийн_дүн', 'дүн', 'үндсэн_дүн',
              'СуммаКредита', 'Сумма']
  },
  remaining_balance: {
    type: 'num',
    aliases: ['remaining_balance', 'remainingBalance', 'balance', 'outstanding',
              'outstanding_balance', 'outstandingBalance', 'outstanding_principal',
              'current_balance', 'currentBalance', 'remaining', 'remaining_amount',
              'unpaid', 'unpaid_amount', 'due_amount', 'debt', 'ostatok',
              'uldegdel', 'үлдэгдэл', 'үлдэгдэл_дүн', 'зээлийн_үлдэгдэл',
              'ОстатокДолга', 'Остаток']
  },
  monthly_payment: {
    type: 'num',
    aliases: ['monthly_payment', 'monthlyPayment', 'installment', 'installment_amount',
              'installmentAmount', 'emi', 'payment', 'payment_amount', 'paymentAmount',
              'annuity', 'periodic_payment', 'scheduled_payment',
              'saryn_tulburt', 'sariin_tulbur', 'сарын_төлбөр', 'төлбөр',
              'ЕжемесячныйПлатеж', 'Платеж']
  },
  monthly_rate: {
    type: 'num',
    aliases: ['monthly_rate', 'monthlyRate', 'interest_rate', 'interestRate', 'rate',
              'nominal_rate', 'nominalRate', 'percent', 'percentage', 'apr_monthly',
              'huu', 'saryn_huu', 'хүү', 'сарын_хүү', 'хүүгийн_хувь',
              'ПроцентнаяСтавка', 'Ставка']
  },
  total_months: {
    type: 'int',
    aliases: ['total_months', 'totalMonths', 'term', 'term_months', 'termMonths',
              'duration', 'duration_months', 'tenor', 'tenure', 'periods',
              'number_of_installments', 'num_installments', 'installments_count',
              'hugatsaa', 'sar', 'нийт_сар', 'хугацаа', 'хугацаа_сар',
              'СрокМесяцев', 'Срок']
  },
  paid_months: {
    type: 'int',
    aliases: ['paid_months', 'paidMonths', 'installments_paid', 'installmentsPaid',
              'paid_installments', 'periods_paid', 'payments_made', 'paymentsMade',
              'tulsun_sar', 'төлсөн_сар', 'ОплаченоМесяцев']
  },
  consecutive_ontime_months: {
    type: 'int', default: 0,
    aliases: ['consecutive_ontime_months', 'consecutiveOntimeMonths', 'ontime_streak',
              'on_time_months', 'good_months', 'consecutive_good',
              'дараалсан_цагтаа', 'тогтмол_төлсөн_сар']
  },
  overdue_days: {
    type: 'int', default: 0,
    aliases: ['overdue_days', 'overdueDays', 'days_overdue', 'daysOverdue', 'dpd',
              'days_past_due', 'daysPastDue', 'delay_days', 'delayDays', 'delinquency_days',
              'arrears_days', 'late_days', 'past_due_days', 'prosrochka',
              'hetersen_honog', 'hugatsaa_hetersen', 'хэтэрсэн_хоног',
              'хугацаа_хэтэрсэн', 'хоцорсон_хоног',
              'ДнейПросрочки', 'Просрочка']
  },
  classification: {
    type: 'enum', default: 'A',
    aliases: ['classification', 'class', 'loan_class', 'loanClass', 'risk_class',
              'riskClass', 'category', 'grade', 'rating', 'quality', 'bucket',
              'ангилал', 'зээлийн_ангилал', 'Классификация', 'Категория'],
    // Дэлхийн түгээмэл ангиллын кодуудыг Монголын A/B/C/D/E рүү буулгана
    values: {
      '1': 'A', '2': 'B', '3': 'C', '4': 'D', '5': 'E',
      '0': 'A',
      'normal': 'A', 'standard': 'A', 'current': 'A', 'good': 'A', 'performing': 'A',
      'watch': 'B', 'specialmention': 'B', 'special_mention': 'B', 'sm': 'B',
      'substandard': 'C', 'sub_standard': 'C',
      'doubtful': 'D',
      'loss': 'E', 'writeoff': 'E', 'write_off': 'E', 'baddebt': 'E',
      'хэвийн': 'A', 'хэвийн_зээл': 'A',
      'хугацаа_хэтэрсэн': 'B', 'анхаарах': 'B',
      'чанаргүй': 'C', 'хэвийн_бус': 'C',
      'эргэлзээтэй': 'D',
      'муу': 'E', 'муу_зээл': 'E'
    }
  },
  status: {
    type: 'enum', default: 'active',
    aliases: ['status', 'loan_status', 'loanStatus', 'state', 'condition', 'stage',
              'is_active', 'isActive', 'active',
              'toluv', 'төлөв', 'зээлийн_төлөв', 'Статус', 'Состояние'],
    values: {
      '1': 'active', '0': 'closed', 'true': 'active', 'false': 'closed',
      'a': 'active', 'o': 'active', 'open': 'active', 'ongoing': 'active',
      'current': 'active', 'disbursed': 'active', 'running': 'active',
      'performing': 'active', 'live': 'active',
      'c': 'closed', 'closed': 'closed', 'paid': 'closed', 'paid_off': 'closed',
      'settled': 'closed', 'completed': 'closed', 'finished': 'closed',
      'terminated': 'closed', 'repaid': 'closed',
      'overdue': 'overdue', 'delinquent': 'overdue', 'late': 'overdue',
      'past_due': 'overdue', 'arrears': 'overdue',
      'default': 'default', 'npl': 'default', 'written_off': 'default',
      'идэвхтэй': 'active', 'нээлттэй': 'active', 'явцтай': 'active',
      'хаагдсан': 'closed', 'төлөгдсөн': 'closed', 'дууссан': 'closed',
      'хэтэрсэн': 'overdue', 'хугацаа_хэтэрсэн': 'overdue',
      'Активный': 'active', 'Закрыт': 'closed'
    }
  },
  start_date: {
    type: 'date',
    aliases: ['start_date', 'startDate', 'issue_date', 'issueDate', 'disbursement_date',
              'disbursementDate', 'value_date', 'valueDate', 'open_date', 'openDate',
              'contract_date', 'contractDate', 'created_at', 'createdAt', 'date_from',
              'olgoson_ognoo', 'ehelsen_ognoo', 'олгосон_огноо', 'эхэлсэн_огноо',
              'ДатаВыдачи', 'ДатаНачала']
  },
  due_date: {
    type: 'date',
    aliases: ['due_date', 'dueDate', 'maturity_date', 'maturityDate', 'end_date', 'endDate',
              'expiry_date', 'expiryDate', 'close_date', 'final_date', 'date_to',
              'duusah_ognoo', 'etssiin_ognoo', 'дуусах_огноо', 'эцсийн_огноо',
              'ДатаОкончания', 'ДатаПогашения']
  },
  next_payment_date: {
    type: 'date',
    aliases: ['next_payment_date', 'nextPaymentDate', 'next_due_date', 'nextDueDate',
              'next_installment_date', 'next_payment', 'nextPayment', 'next_due',
              'daraagiin_tulbur', 'дараагийн_төлбөр', 'дараагийн_огноо',
              'СледующийПлатеж']
  },
  payment_bank: {
    type: 'str',
    aliases: ['payment_bank', 'paymentBank', 'bank', 'bank_name', 'bankName',
              'beneficiary_bank', 'settlement_bank',
              'bank_ner', 'банк', 'банкны_нэр', 'Банк']
  },
  payment_account: {
    type: 'str',
    aliases: ['payment_account', 'paymentAccount', 'account', 'account_number',
              'accountNumber', 'account_no', 'iban', 'beneficiary_account',
              'settlement_account', 'dansnii_dugaar', 'данс', 'дансны_дугаар',
              'НомерСчета', 'Счет']
  },
  currentMonthInterest: {
    type: 'num',
    aliases: ['currentMonthInterest', 'current_month_interest', 'accrued_interest',
              'accruedInterest', 'interest_due', 'interestDue', 'interest_amount',
              'interest', 'monthly_interest', 'unpaid_interest',
              'saryn_huu_dun', 'хүүгийн_дүн', 'сарын_хүү_дүн', 'НачисленныеПроценты']
  },
  totalPaid: {
    type: 'num',
    aliases: ['totalPaid', 'total_paid', 'paid_amount', 'paidAmount', 'amount_paid',
              'repaid_amount', 'principal_paid', 'total_repayment',
              'tulsun_dun', 'төлсөн_дүн', 'ОплаченнаяСумма']
  },
  totalToClose: {
    type: 'num',
    aliases: ['totalToClose', 'total_to_close', 'payoff_amount', 'payoffAmount',
              'settlement_amount', 'settlementAmount', 'early_settlement',
              'closure_amount', 'full_repayment_amount',
              'haah_dun', 'хаах_дүн', 'бүрэн_төлөх_дүн', 'СуммаПогашения']
  },
  penalty_amount: {
    type: 'num', default: 0,
    aliases: ['penalty_amount', 'penaltyAmount', 'penalty', 'fine', 'late_fee', 'lateFee',
              'default_interest', 'overdue_interest', 'charges',
              'aldangi', 'алданги', 'торгууль', 'Пеня', 'Штраф']
  },
  remainingMonths: {
    type: 'int',
    aliases: ['remainingMonths', 'remaining_months', 'months_left', 'periods_remaining',
              'үлдсэн_сар', 'ОсталосьМесяцев']
  }
};

const CUSTOMER_FIELDS = {
  customer_id: LOAN_FIELDS.customer_id,
  name: {
    type: 'str', required: true,
    aliases: LOAN_FIELDS.customer_name.aliases
  },
  register_number: LOAN_FIELDS.register_number,
  phone: LOAN_FIELDS.phone,
  classification: LOAN_FIELDS.classification
};

// ═══════════════════════════════════════════════════════════════
// 2️⃣ ТОО — ямар ч бичиглэлээс
// ═══════════════════════════════════════════════════════════════
//   "1,500,000.00"  → 1500000     (англи)
//   "1.500.000,00"  → 1500000     (европ / 1C)
//   "1 500 000"     → 1500000     (орос / монгол)
//   "₮1,500,000"    → 1500000
//   "(1500)"        → -1500       (нягтлан бодох сөрөг)
//   "1.5e6"         → 1500000
function toNumber(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'object') {
    // Зарим драйвер Decimal-ийг объектоор буцаана
    if (typeof v.toNumber === 'function') return v.toNumber();
    if (typeof v.value !== 'undefined') return toNumber(v.value);
    return null;
  }

  let s = String(v).trim();
  if (!s) return null;

  // Нягтлан бодох бүртгэлийн сөрөг: (1500)
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }

  // Мөнгөн тэмдэгт, хоосон зай, тусгай тэмдэгтүүдийг хасна
  s = s.replace(/[₮$€£¥₩¢\s  ']/g, '');
  if (s.startsWith('-')) { negative = true; s = s.slice(1); }
  if (s.startsWith('+')) s = s.slice(1);

  if (!s) return null;

  // Экспоненциал бичиглэл
  if (/^\d+(\.\d+)?e[+-]?\d+$/i.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? (negative ? -n : n) : null;
  }

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Аль нь сүүлд байна — тэр нь бутархайн таслал
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')   // 1.500.000,00
      : s.replace(/,/g, '');                     // 1,500,000.00
  } else if (hasComma) {
    const parts = s.split(',');
    // "1,500" → мянгатын тусгаарлагч уу, бутархай уу?
    // Сүүлийн хэсэг яг 3 оронтой бол мянгат гэж үзнэ (1,500 = 1500)
    s = (parts.length > 2 || (parts[1] && parts[1].length === 3))
      ? s.replace(/,/g, '')
      : s.replace(',', '.');
  } else if (hasDot) {
    const parts = s.split('.');
    // "1.500.000" → мянгатын тусгаарлагч
    if (parts.length > 2) s = s.replace(/\./g, '');
  }

  if (!/^\d*\.?\d*$/.test(s)) {
    // Дотор нь тоо байвал сугалж авна ("1500 төг" гэх мэт)
    const m = s.match(/\d+\.?\d*/);
    if (!m) return null;
    s = m[0];
  }

  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

function toInt(v) {
  const n = toNumber(v);
  return n == null ? null : Math.round(n);
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ ОГНОО — ямар ч бичиглэлээс 'YYYY-MM-DD' болгоно
// ═══════════════════════════════════════════════════════════════
//
// ⚠️ ХОЁРДМОЛ УТГЫН АСУУДАЛ: "03/04/2024" гэдэг нь
//    3-р сарын 4 (АНУ) эсвэл 4-р сарын 3 (Европ/Монгол) байж болно.
//    Аль нэгийг таамаглах нь ХУДАЛ өдөр хэлэхэд хүргэнэ.
//
//    Шийдэл: `order` тохиргоо ('DMY' | 'MDY'). Анхдагч нь 'DMY'
//    (Монгол, Европ). Эргэлзээгүй тохиолдолд (эхний тоо > 12)
//    тохиргоог үл харгалзан зөв уншина.
//
const MONTH_NAMES = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11,
  dec: 12, december: 12,
  янв: 1, фев: 2, мар: 3, апр: 4, май: 5, июн: 6, июл: 7,
  авг: 8, сен: 9, окт: 10, ноя: 11, дек: 12
};

function pad2(n) { return String(n).padStart(2, '0'); }

function ymd(y, m, d) {
  if (!(y >= 1900 && y <= 2200)) return null;
  if (!(m >= 1 && m <= 12)) return null;
  if (!(d >= 1 && d <= 31)) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function toDate(v, opts = {}) {
  if (v == null || v === '') return null;
  const order = (opts.order || 'DMY').toUpperCase();

  // Date объект
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null
      : ymd(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }

  if (typeof v === 'number') return numericDate(v);

  let s = String(v).trim();
  if (!s) return null;

  // Зөвхөн тоо — unix ts эсвэл Excel serial эсвэл YYYYMMDD
  if (/^\d+$/.test(s)) return numericDate(Number(s));

  // ISO: 2024-01-15, 2024-01-15T10:30:00Z, 2024-01-15 10:30:00
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);

  // YYYY/MM/DD эсвэл YYYY.MM.DD  (Монголд түгээмэл)
  m = s.match(/^(\d{4})[./](\d{1,2})[./](\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);

  // 15-JAN-24 / 15 January 2024 / Jan 15, 2024
  m = s.match(/^(\d{1,2})[\s\-/]+([A-Za-zА-Яа-я]{3,})[\s\-/]+(\d{2,4})/);
  if (m) {
    const mon = MONTH_NAMES[m[2].toLowerCase().slice(0, m[2].length >= 4 ? m[2].length : 3)]
             || MONTH_NAMES[m[2].toLowerCase().slice(0, 3)];
    if (mon) return ymd(expandYear(+m[3]), mon, +m[1]);
  }
  m = s.match(/^([A-Za-zА-Яа-я]{3,})[\s\-/]+(\d{1,2}),?[\s\-/]+(\d{2,4})/);
  if (m) {
    const mon = MONTH_NAMES[m[1].toLowerCase().slice(0, 3)];
    if (mon) return ymd(expandYear(+m[3]), mon, +m[2]);
  }

  // Монгол хэлбэр: "2024 оны 1 сарын 15"
  m = s.match(/(\d{4})\s*он[ыий]?\s*(\d{1,2})\s*сар[ынй]*\s*(\d{1,2})/i);
  if (m) return ymd(+m[1], +m[2], +m[3]);

  // DD/MM/YYYY, MM/DD/YYYY, DD.MM.YYYY, DD-MM-YY …
  m = s.match(/^(\d{1,2})[./\-](\d{1,2})[./\-](\d{2,4})/);
  if (m) {
    const a = +m[1], b = +m[2], y = expandYear(+m[3]);
    // Эргэлзээгүй тохиолдол — тохиргоог үл харгалзана
    if (a > 12 && b <= 12) return ymd(y, b, a);
    if (b > 12 && a <= 12) return ymd(y, a, b);
    return order === 'MDY' ? ymd(y, a, b) : ymd(y, b, a);
  }

  // Сүүлийн арга — Date.parse
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

function expandYear(y) {
  if (y >= 1000) return y;
  if (y >= 100) return y;                 // хэлбэр буруу
  return y <= 69 ? 2000 + y : 1900 + y;   // 24 → 2024, 95 → 1995
}

// Тоон огноог таних: YYYYMMDD | Excel serial | unix секунд | unix мс
function numericDate(n) {
  if (!Number.isFinite(n)) return null;

  // YYYYMMDD  (19000101 – 22001231)
  if (n >= 19000101 && n <= 22001231) {
    const y = Math.floor(n / 10000);
    const mo = Math.floor((n % 10000) / 100);
    const d = n % 100;
    const r = ymd(y, mo, d);
    if (r) return r;
  }
  // Unix миллисекунд
  if (n >= 1e12 && n <= 4e12) {
    const d = new Date(n);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  // Unix секунд
  if (n >= 1e8 && n <= 4e9) {
    const d = new Date(n * 1000);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  // Excel/Delphi серийн дугаар (1900-01-01 = 1)
  if (n > 0 && n < 100000) {
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ УТАС, ТЕКСТ, ЛОГИК
// ═══════════════════════════════════════════════════════════════
function toPhone(v) {
  if (v == null) return null;
  let s = String(v).replace(/[^\d+]/g, '');
  if (!s) return null;
  s = s.replace(/^\+?976/, '');            // Монголын код
  s = s.replace(/^0+/, '');
  return s || null;
}

function toStr(v) {
  if (v == null) return null;
  if (typeof v === 'object') {
    // XML парсер зарим үед { '#text': '...' } буцаана
    if (v['#text'] != null) return String(v['#text']).trim() || null;
    if (v._ != null) return String(v._).trim() || null;
    return null;
  }
  const s = String(v).trim();
  return s === '' ? null : s;
}

function toBool(v) {
  if (v == null) return null;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 't', 'тийм', 'да'].includes(s)) return true;
  if (['0', 'false', 'no', 'n', 'f', 'үгүй', 'нет'].includes(s)) return false;
  return null;
}

// Ангилал/төлөв кодыг стандарт утга руу буулгана
function toEnum(v, values, fallback) {
  const s = toStr(v);
  if (s == null) return fallback == null ? null : fallback;
  if (!values) return s;

  const norm = s.toLowerCase().replace(/[\s\-]+/g, '_');
  if (values[s] != null) return values[s];
  if (values[norm] != null) return values[norm];
  if (values[s.toUpperCase()] != null) return values[s.toUpperCase()];

  // A/B/C/D/E өөрөө зөв утга байж болно
  if (/^[A-E]$/i.test(s)) return s.toUpperCase();
  return fallback != null ? fallback : s;
}

// ═══════════════════════════════════════════════════════════════
// 5️⃣ НЭГ ТАЛБАРЫГ ХӨРВҮҮЛЭХ
// ═══════════════════════════════════════════════════════════════
function coerce(value, spec, opts = {}) {
  const type = (spec && spec.type) || 'str';
  let out;
  switch (type) {
    case 'num':   out = toNumber(value); break;
    case 'int':   out = toInt(value); break;
    case 'date':  out = toDate(value, { order: opts.dateOrder }); break;
    case 'phone': out = toPhone(value); break;
    case 'bool':  out = toBool(value); break;
    case 'enum':  out = toEnum(value, spec.values, spec.default); break;
    default:      out = toStr(value);
  }
  if (out == null && spec && spec.default !== undefined) return spec.default;
  return out;
}

module.exports = {
  LOAN_FIELDS, CUSTOMER_FIELDS,
  toNumber, toInt, toDate, toPhone, toStr, toBool, toEnum,
  coerce, numericDate, expandYear
};
