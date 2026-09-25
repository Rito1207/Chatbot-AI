# 🔌 Гүүр скриптүүд — ямар ч хэлээр

Байгууллагын систем **API-гүй**, эсвэл **өгөгдлийн сан руу оруулах
боломжгүй** үед энэ арга ажиллана.

Компанийн програмист өөрийн мэддэг хэлээр **30 мөр** скрипт бичнэ.
Хэл нь хамаарахгүй.

## Ажиллах зарчим

```
chatbot ──stdin: JSON──► таны скрипт ──► таны сан
                              │
        ◄──stdout: JSON───────┘
```

**Оролт** (stdin):
```json
{ "operation": "searchCustomer", "params": { "query": "99112233" } }
```

**Гаралт** (stdout):
```json
{ "ok": true, "data": { "customer_id": "77", "name": "Батболд" } }
```

Алдаа гарвал:
```json
{ "ok": false, "error": "Сан хариу өгөхгүй байна" }
```

## Үйлдлүүд

| operation | params | буцаах утга | Заавал уу |
|---|---|---|---|
| `searchCustomer` | `query` | харилцагч эсвэл `null` | ✅ |
| `customerLoans` | `customerId` | зээлийн массив | ✅ |
| `loanDetail` | `loanNumber` | зээл эсвэл `null` | — |
| `organization` | — | дүрэм журам | ⭐ маш чухал |
| `submitExtension` | зээлийн мэдээлэл | үр дүн | — |
| `submitClosure` | зээлийн мэдээлэл | үр дүн | — |
| `submitApplication` | хүсэлтийн мэдээлэл | үр дүн | — |
| `health` | — | `{"status":"ok"}` | — |

## Загварууд

| Файл | Хэл | Сан |
|---|---|---|
| [bridge.php](bridge.php) | PHP | MySQL (PDO) |
| [bridge.py](bridge.py) | Python | MSSQL (pyodbc) |
| [Bridge.cs](Bridge.cs) | C# / .NET | MSSQL |
| [Bridge.java](Bridge.java) | Java | JDBC (ямар ч сан) |
| [bridge.go](bridge.go) | Go | PostgreSQL |

Драйверийг солиход л өөр сантай ажиллана — SQL нь ижил хэвээр.

## Туршихдаа

Chatbot-гүйгээр шууд туршиж болно:

```bash
echo '{"operation":"searchCustomer","params":{"query":"99112233"}}' | php bridge.php
```

## Бүртгэх

```bash
curl -X PUT https://chatbot-домэйн/api/tenants/таны-нэр/connector \
  -H "x-admin-key: $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"type":"exec","command":"php","args":["/opt/bridge.php"]}'
```

Сервер дээр `.env`-д:
```
ALLOW_EXEC_CONNECTOR=true
EXEC_ALLOWED_COMMANDS=php,python3,java,dotnet
```

## ⚠️ Анхаарах зүйлс

**1. Талбарын нэрээ өөрчлөх шаардлагагүй.**
Chatbot 200+ түгээмэл нэрийг өөрөө таьна — `zeeliin_dun`, `loan_amount`,
`PrincipalAmount`, `СуммаКредита` бүгд ажиллана. Танихгүй нэрийг
`map` тохиргоогоор зааж өгнө.

**2. Огноог ISO хэлбэрээр (`2024-01-15`) буцаа.**
`03/04/2024` гэдэг нь 3-р сарын 4 эсвэл 4-р сарын 3 гэдэг нь тодорхойгүй.
Буруу уншвал chatbot "таны төлбөр хэтэрсэн" гэж **худал** хэлнэ.

**3. Алдааг битгий нуу.**
Сан унтарсан үед хоосон буцаавал chatbot жинхэнэ харилцагчид
"та манай харилцагч биш" гэж **худал** хэлнэ. `{"ok":false,"error":"..."}`
буцаа — chatbot "систем түр завгүй байна" гэж үнэнээр хэлнэ.

**4. Зөвхөн УНШИХ эрхтэй хэрэглэгч ашигла.**
Бид таны санг өөрчлөхгүй. Бичих эрх шаардлагагүй.

**5. Хэрэглэгчийн бичсэн текстийг SQL дотор шууд бүү нийлүүл.**
Заавал параметрээр дамжуул (`?`, `:name`, `@name`).
