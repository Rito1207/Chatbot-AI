# 🔗 ХОЛБОЛТЫН ГАРЫН АВЛАГА

> Ямар ч хэлээр бичигдсэн, ямар ч технологитой зээлийн системтэй
> холбогдох заавар.

---

## 🎯 Гол зарчим

Chatbot **таны системийг өөрчлөхийг шаардахгүй.** Таны юу ч байсан —
2010 оны Delphi, PHP 5.6, Java 8, эсвэл ганц Excel файл — chatbot
түүнд тохирно.

```
       ТАНЫ СИСТЕМ                    ХОЛБОГЧ            CHATBOT
  ┌──────────────────┐
  │ PHP + MySQL      │──────┐
  │ C# + MSSQL       │──────┤
  │ Java + Oracle    │──────┼──► нэгдсэн загвар ──►  ижил ухаалаг
  │ Python + Postgres│──────┤     (хөрвүүлэлт)        хариултууд
  │ Delphi + Firebird│──────┤
  │ Excel файл       │──────┘
  └──────────────────┘
```

---

## 1️⃣ Аль холболтыг сонгох вэ

Дараах асуултуудад дарааллаар нь хариулна уу:

```
Танд вэб API байгаа юу?
├── ТИЙМ, JSON буцаадаг ────────────────────► type: "rest"
├── ТИЙМ, XML/SOAP буцаадаг ───────────────► type: "soap"
└── ҮГҮЙ
    │
    Өгөгдлийн санд гаднаас холбогдож болох уу?
    ├── ТИЙМ (MSSQL/MySQL/Oracle/Postgres) ─► type: "sql"
    └── ҮГҮЙ
        │
        Сервер дээр скрипт ажиллуулж болох уу?
        ├── ТИЙМ (програмисттай) ───────────► type: "exec"
        └── ҮГҮЙ
            │
            Өдөр бүр Excel экспортлож чадах уу?
            ├── ТИЙМ ───────────────────────► type: "file"
            └── ҮГҮЙ → ярилцах шаардлагатай
```

| Төрөл | Хэнд тохирох | Хүчин чадал |
|---|---|---|
| `rest` | API-тай орчин үеийн систем | ⭐⭐⭐⭐⭐ бүрэн |
| `soap` | Хуучин .NET / Java | ⭐⭐⭐⭐⭐ бүрэн |
| `sql` | API-гүй ч сантай | ⭐⭐⭐⭐ (бичих нь тохиргооноос) |
| `exec` | Ямар ч зүйл — гүүр скрипт | ⭐⭐⭐⭐⭐ бүрэн |
| `file` | Excel л байдаг | ⭐⭐ зөвхөн унших |
| `native` | Энэ төслийн стандарт API | ⭐⭐⭐⭐⭐ бүрэн |

---

## 2️⃣ Ажлын урсгал

```
1. Тохиргоо бичих
        ↓
2. POST /api/connectors/test  ← ЮУ ТААРСНЫГ ХАРНА
        ↓
3. Дутуу талбарт `map` нэмэх
        ↓
4. Дахин турших → бүх чухал талбар ✅
        ↓
5. PUT /api/tenants/:slug/connector  ← хадгална
```

### ⚠️ 2-р алхам бол хамгийн чухал нь

`/api/connectors/test` хаяг **таамаглахгүй** — яг юу болж байгааг харуулна:

```bash
curl -X POST https://chatbot-домэйн/api/connectors/test \
  -H "x-admin-key: $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "query": "99112233",
    "config": {
      "type": "rest",
      "baseUrl": "https://api.таны-систем.mn",
      "auth": { "type": "bearer", "token": "..." }
    }
  }'
```

Хариулт:

```jsonc
{
  "ok": true,
  "steps": [
    { "step": "холболт", "ok": true },
    {
      "step": "зээл татах",
      "raw":     { "creditNo": "L-1", "principal": "3,000,000", ... },  // ← тэднийх
      "mapped":  { "loan_number": "L-1", "amount": 3000000, ... },      // ← бидний ойлголт
      "matched": { "amount": "авто: principal" },                        // ← НОТОЛГОО
      "missing": [ "payment_bank", "next_payment_date" ]                 // ← засах жагсаалт
    }
  ],
  "readiness": {
    "ready": false,
    "missingCritical": ["due_date"],
    "note": "Эдгээр талбаргүйгээр chatbot зарим асуултад хариулж чадахгүй."
  }
}
```

`matched` талбар нь **талбар бүр хаанаас ирснийг** харуулна. Ингэснээр
"зөв уншиж байна гэж бодож байсан" гэсэн алдаа гарахгүй.

---

## 3️⃣ Талбарын нэр таарахгүй бол

**Эхлээд юу ч бүү бич.** Chatbot **200+ түгээмэл нэрийг өөрөө таьна**:

| Стандарт | Автоматаар танигдах нэрсийн жишээ |
|---|---|
| `amount` | `loan_amount`, `principal`, `PrincipalAmount`, `PRINCIPAL_AMT`, `zeeliin_dun`, `зээлийн_дүн`, `СуммаКредита` |
| `remaining_balance` | `balance`, `outstanding`, `OutstandingBalance`, `uldegdel`, `үлдэгдэл`, `ОстатокДолга` |
| `overdue_days` | `dpd`, `days_past_due`, `DaysOverdue`, `delay_days`, `хэтэрсэн_хоног`, `ДнейПросрочки` |

Том/жижиг үсэг, зураас, доогуур зураас, camelCase — **бүгд хамаагүй**.

### Танихгүй нэр гарвал

```jsonc
{
  "map": {
    "loan": {
      "amount":       "SUMMA_KRED",                              // энгийн
      "start_date":   { "from": "DAT_VYD", "type": "date" },     // төрөл заах
      "due_date":     { "from": "DAT_OK", "type": "date",
                        "order": "MDY" },                        // огнооны дараалал
      "classification": { "from": "KLASS",
                          "values": { "N": "A", "P": "B" } },    // код хөрвүүлэх
      "amount_cents": { "from": "amt", "scale": 0.01 }           // мөнгөн нэгж
    }
  }
}
```

### Систем тухайн талбарыг хадгалдаггүй бол — **тооцоолно**

```jsonc
{
  "map": {
    "loan": {
      "remaining_balance": { "expr": "{{amount}} - {{totalPaid}}" },
      "remainingMonths":   { "expr": "{{total_months}} - {{paid_months}}" }
    }
  }
}
```

Зөвшөөрөгдөх үйлдэл: `+ - * / ( )`. Код гүйцэтгэхгүй — аюулгүй.

---

## 4️⃣ Тохиргооны лавлах

### REST / HTTP

```jsonc
{
  "type": "rest",
  "baseUrl": "https://api.company.mn",
  "format": "json",                 // json | xml | soap | form
  "dateOrder": "DMY",               // огноо хоёрдмол үед: DMY | MDY
  "timeout": 8000,

  "auth": { "type": "bearer", "token": "..." },

  "endpoints": {
    "searchCustomer": {
      "method": "GET",
      "path": "/v2/clients",
      "query": { "search": "{{query}}" },
      "resultPath": "data.items"    // хариултын аль хэсэгт өгөгдөл байна вэ
    },
    "customerLoans": {
      "method": "GET",
      "path": "/v2/clients/{{customerId}}/credits",
      "resultPath": "data.items"
    },
    "submitExtension": { "method": "POST", "path": "/v2/extensions" }
  },

  "map": { "customer": { }, "loan": { } }
}
```

`resultPath` бичихгүй бол chatbot **өөрөө олно** — `data`, `items`,
`results`, `content`, `records`, `rows` зэрэг түгээмэл нэрсийг үзнэ.

#### Нэвтрэлтийн бүх хэлбэр

```jsonc
{ "type": "bearer", "token": "..." }
{ "type": "apikey", "header": "X-API-Key", "value": "..." }
{ "type": "apikey", "in": "query", "name": "api_key", "value": "..." }
{ "type": "basic",  "username": "u", "password": "p" }
{ "type": "header", "headers": { "X-Token": "...", "X-Client": "..." } }
{ "type": "hmac",   "key": "...", "secret": "...", "algorithm": "sha256" }
{ "type": "oauth2", "tokenUrl": "...", "clientId": "...", "clientSecret": "..." }
```

### SOAP / XML

```jsonc
{
  "type": "soap",
  "baseUrl": "https://service.company.mn",
  "namespace": "http://tempuri.org/",
  "soapVersion": "1.1",
  "endpoints": {
    "searchCustomer": {
      "method": "POST", "path": "/Service.asmx",
      "operation": "SearchCustomer",
      "body": { "phone": "{{query}}" },
      "resultPath": "Customer"
    }
  }
}
```

`soap:Envelope` автоматаар үүсгэгдэж, задлагдана. `soap:Fault`
ирвэл ойлгомжтой алдаа болж хувирна.

### Шууд өгөгдлийн сан

```jsonc
{
  "type": "sql",
  "driver": "mssql",              // postgres|mysql|mssql|oracle|sqlite
  "connection": {
    "host": "10.0.0.5", "port": 1433, "database": "LoanDB",
    "user": "chatbot_readonly", "password": "...",
    "encrypt": true, "trustServerCertificate": true
  },
  "allowWrites": false,           // ⚠️ анхдагчаар ХОРИГЛОГДСОН

  "queries": {
    "searchCustomer": "SELECT TOP 1 * FROM Customers WHERE Phone = :query OR RegNo = :query",
    "customerLoans":  "SELECT * FROM Loans WHERE CustomerId = :customerId",
    "loanDetail":     "SELECT TOP 1 * FROM Loans WHERE LoanNo = :loanNumber"
  }
}
```

Параметрийг бүх сангийн хувьд **ижил** `:нэр` хэлбэрээр бичнэ —
драйверийн хэлбэрт (`$1`, `?`, `@нэр`) автоматаар хөрвөнө.

**Драйвер суулгах:**
```bash
npm i mysql2      # MySQL / MariaDB
npm i mssql       # SQL Server
npm i oracledb    # Oracle
# pg аль хэдийн суулгагдсан
```

**Боломжтой параметрүүд:** `:query`, `:phone`, `:register`,
`:customerId`, `:loanNumber`

> ⚠️ Хэрэглэгчийн бичсэн текст **хэзээ ч** query дотор нийлдэггүй —
> зөвхөн параметрээр дамжина.

### Гүүр скрипт (ямар ч хэл)

```jsonc
{
  "type": "exec",
  "command": "php",
  "args": ["/opt/bridge.php"],
  "timeout": 15000
}
```

Бэлэн загварууд: [`examples/bridges/`](../examples/bridges/) —
PHP, Python, C#, Java, Go.

Сервер дээр `.env`:
```
ALLOW_EXEC_CONNECTOR=true
EXEC_ALLOWED_COMMANDS=php,python3,java,dotnet
```

> ⚠️ Энэ холбогч сервер дээр команд ажиллуулна. Тиймээс анхдагчаар
> **унтраалттай**, зөвшөөрөгдсөн командын жагсаалттай, shell ашигладаггүй.

### Excel / CSV

```jsonc
{
  "type": "file",
  "path": "\\\\server\\share\\loans.xlsx",
  "sheet": "Зээл",
  "headerRow": 1,
  "refreshMs": 300000
}
```

Файл өөрчлөгдөхөд автоматаар дахин уншина. `.csv`, `.xlsx`, `.json`
дэмжинэ. BOM, `;` `\t` `|` тусгаарлагчийг өөрөө таьна.

> ⚠️ Зөвхөн уншина. Сунгалт/хаалтын хүсэлт chatbot-ийн санд
> бүртгэгдэж, ажилтан админ хуудаснаас харна — **алдагдахгүй**.

---

## 5️⃣ Эсрэг чиглэл — та манай стандартыг дагах бол

Хамгийн хялбар зам: [`docs/openapi.yaml`](openapi.yaml)-г хэрэгжүүлэх.
Тэгвэл `{ "type": "native", "baseUrl": "..." }` гэж бичихэд л болно.

Энэ файлаас **50+ хэлний клиент код** автоматаар үүснэ:

```bash
openapi-generator-cli generate -i docs/openapi.yaml -g php    -o ./php-client
openapi-generator-cli generate -i docs/openapi.yaml -g java   -o ./java-client
openapi-generator-cli generate -i docs/openapi.yaml -g csharp -o ./csharp-client
```

**Хамгийн бага шаардлага** — эдгээр 2 хаяг:
* `GET /api/customers/search?q=...`
* `GET /api/loans/customer/{customerId}`

---

## 6️⃣ ⚠️ Хамгийн түгээмэл 5 алдаа

### 1. "Олдсонгүй" ба "Систем унтарсан"-ыг ижилхэн буцаах

```php
// ❌ БУРУУ
catch (Exception $e) { return []; }
```

Ингэвэл сан унтарсан үед chatbot жинхэнэ харилцагчид
**«Та манай харилцагч биш байна»** гэж хэлнэ. Хамгийн муу алдаа.

```php
// ✅ ЗӨВ
catch (Exception $e) { fail('Сан хариу өгөхгүй байна'); }
```

Chatbot тэгвэл «систем түр завгүй байна» гэж **үнэнээр** хэлнэ.

### 2. Хоёрдмол огноо

`03/04/2024` → 3-р сарын 4 үү, 4-р сарын 3 уу? Буруу уншвал chatbot
**«таны төлбөр хэтэрсэн»** гэж худал хэлнэ.

✅ ISO хэлбэр ашигла: `2024-01-15`
✅ Эсвэл `dateOrder` тохиргоог заа.

### 3. Мөнгийг `float` болгох

`decimal(18,2)` → `float` болгоход мөнгөн дүн гажна.
Текст (`"1500000.00"`) эсвэл бүхэл тоогоор буцаа — chatbot зөв уншина.

### 4. Дансны дугаарыг зээлийн мэдээлэлд оруулах

Дансны дугаар **зөвхөн** `organization.policies["payment.accounts"]`-аас
ирнэ. Хуучин, буруу данс тархвал харилцагчийн мөнгө **өөр хүн рүү**
явна.

### 5. Байхгүй дүрмийг chatbot зохионо гэж бодох

Chatbot **зохиохгүй**. `organization.policies`-д бичээгүй дүрмийг
асуувал «байгууллагаас тодруулна уу» гэж хэлнэ.

Жишээ: *«эхний 7 хоногт алданги тооцохгүй»* гэдэг нь Монголын бүх
зээлийн газарт үнэн **биш**. Та бичиж өгөөгүй бол chatbot дуугарахгүй —
энэ бол **зориудын** зан үйл.

---

## 7️⃣ Оношлогооны хаягууд

| Хаяг | Юу хийдэг |
|---|---|
| `GET /api/connectors/types` 🔐 | Боломжтой холболтын төрлүүд |
| `POST /api/connectors/test` 🔐 | Тохиргоог турших, юу таарсныг харах |
| `GET /api/connectors/status` 🔐 | Бүх байгууллагын холболтын төлөв |
| `PUT /api/tenants/:slug/connector` 🔐 | Холболтыг хадгалах |
| `DELETE /api/tenants/:slug/connector` 🔐 | Стандарт горим руу буцаах |

🔐 = `x-admin-key` толгой шаардана.

---

## 8️⃣ Тэсвэрлэх чадвар

Гадны систем унтарч, удааширч **болно**. Chatbot үүнд бэлэн:

| Нөхцөл | Зан үйл |
|---|---|
| Түр алдаа (502/503/timeout) | 2 удаа дахин оролдоно (экспоненциал завсарлагатай) |
| Дараалсан алдаа | Circuit breaker хаагдаж, 30 секунд шууд хариулна — хэрэглэгч хүлээхгүй |
| Нэг байгууллага унах | **Бусад байгууллага хэвийн үргэлжилнэ** (тус бүрд тусдаа breaker) |
| Бичих боломжгүй холболт | Хүсэлт chatbot-ийн санд бүртгэгдэнэ — алдагдахгүй |
| Тохиргоо буруу | Хуучин зам руу **чимээгүй шилжихгүй** — алдааг ил хэлнэ |

---

## 9️⃣ Нотолгоо

`npm run test:connector` — **177 тест**, жинхэнэ HTTP сервер асааж
дараах системүүдийг дуурайж шалгана:

* 🐘 PHP/Laravel (`{data:[...]}`)
* ☕ Java/Spring (`{content:[...]}`)
* 🐍 Python/Django (`{results:[...]}`)
* 🐹 Go/Gin (шууд массив)
* 🟦 C#/.NET SOAP (`<soap:Envelope>`)
* 🗄️ 1C/Delphi (`"1.500.000,00"`, Excel serial огноо)

Бүгдээс **ижил стандарт өгөгдөл** гарч байгааг батална.
