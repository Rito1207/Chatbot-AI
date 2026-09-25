// ═══════════════════════════════════════════════════════════════
// 🐹 GO ГҮҮР — chatbot ба таны системийн хооронд
// ═══════════════════════════════════════════════════════════════
//
// БАЙГУУЛАХ:
//   go mod init bridge
//   go get github.com/lib/pq          // PostgreSQL
//   go build -o bridge bridge.go
//
// ТУРШИХ:
//   echo '{"operation":"searchCustomer","params":{"query":"99112233"}}' | ./bridge
//
// CHATBOT-Д БҮРТГЭХ:
//   { "type": "exec", "command": "/opt/bridge", "args": [] }
//   (.env-д EXEC_ALLOWED_COMMANDS=bridge гэж нэмнэ)
//
// ⚠️ Өөр сан ашиглах бол драйверийг л солино:
//     MySQL   → github.com/go-sql-driver/mysql
//     MSSQL   → github.com/denisenkom/go-mssqldb
//     Oracle  → github.com/sijms/go-ora
//    SQL нь ижил хэвээр.
// ═══════════════════════════════════════════════════════════════

package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

// ⚠️ chatbot_readonly — ЗӨВХӨН УНШИХ эрхтэй хэрэглэгч байх
const connStr = "host=10.0.0.5 port=5432 dbname=loans " +
	"user=chatbot_readonly password=нууц-үг sslmode=disable connect_timeout=8"

type request struct {
	Operation string                 `json:"operation"`
	Params    map[string]interface{} `json:"params"`
}

func reply(data interface{}) {
	out, _ := json.Marshal(map[string]interface{}{"ok": true, "data": data})
	fmt.Println(string(out))
	os.Exit(0)
}

// ⚠️ Алдааг НУУХГҮЙ. Хоосон буцаавал chatbot жинхэнэ харилцагчид
//    "та манай харилцагч биш" гэж ХУДЛА хэлнэ.
func fail(msg string) {
	out, _ := json.Marshal(map[string]interface{}{"ok": false, "error": msg})
	fmt.Println(string(out))
	os.Exit(0)
}

func str(p map[string]interface{}, key string) string {
	if p == nil {
		return ""
	}
	switch v := p[key].(type) {
	case string:
		return strings.TrimSpace(v)
	case float64:
		return strings.TrimSuffix(fmt.Sprintf("%.0f", v), ".0")
	case nil:
		return ""
	default:
		return fmt.Sprintf("%v", v)
	}
}

// Мөрүүдийг map болгоно
func rowsToMaps(rows *sql.Rows) ([]map[string]interface{}, error) {
	cols, err := rows.Columns()
	if err != nil {
		return nil, err
	}

	var out []map[string]interface{}
	for rows.Next() {
		vals := make([]interface{}, len(cols))
		ptrs := make([]interface{}, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			return nil, err
		}

		m := make(map[string]interface{}, len(cols))
		for i, c := range cols {
			v := vals[i]
			switch t := v.(type) {
			case []byte:
				// NUMERIC/DECIMAL нь []byte-аар ирдэг.
				// ⚠️ float болгож болохгүй — мөнгөнд алдаа гарна.
				m[c] = string(t)
			case time.Time:
				// Огноог ISO хэлбэрээр — хоёрдмол утгагүй
				m[c] = t.Format("2006-01-02")
			default:
				m[c] = v
			}
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func query(db *sql.DB, q string, args ...interface{}) []map[string]interface{} {
	// ⚠️ args нь ЗААВАЛ параметрээр очно — SQL injection-оос хамгаална
	rows, err := db.Query(q, args...)
	if err != nil {
		fail("Query алдаа: " + err.Error())
	}
	defer rows.Close()

	res, err := rowsToMaps(rows)
	if err != nil {
		fail("Мөр уншихад алдаа: " + err.Error())
	}
	if res == nil {
		res = []map[string]interface{}{}
	}
	return res
}

func main() {
	raw, err := io.ReadAll(os.Stdin)
	if err != nil {
		fail("stdin уншиж чадсангүй: " + err.Error())
	}

	var req request
	if err := json.Unmarshal(raw, &req); err != nil {
		fail("Хүсэлт JSON биш байна: " + err.Error())
	}

	db, err := sql.Open("postgres", connStr)
	if err != nil {
		fail("Өгөгдлийн санд холбогдож чадсангүй: " + err.Error())
	}
	defer db.Close()
	db.SetMaxOpenConns(2)

	if err := db.Ping(); err != nil {
		fail("Сан хариу өгөхгүй байна: " + err.Error())
	}

	switch req.Operation {

	// ─────────────────────────────────────────────────────────
	// 1. Харилцагч хайх
	// ─────────────────────────────────────────────────────────
	case "searchCustomer":
		q := str(req.Params, "query")
		if q == "" {
			reply(nil)
		}
		rows := query(db, `
			SELECT id            AS customer_id,
			       full_name     AS name,
			       register_no   AS register_number,
			       phone         AS phone,
			       risk_class    AS classification
			FROM   customers
			WHERE  phone = $1 OR register_no = $1 OR id::text = $1
			LIMIT  1`, q)

		if len(rows) == 0 {
			reply(nil) // олдоогүй бол null — хоосон объект БИШ
		}
		reply(rows[0])

	// ─────────────────────────────────────────────────────────
	// 2. Харилцагчийн бүх зээл
	// ─────────────────────────────────────────────────────────
	case "customerLoans":
		cid := str(req.Params, "customerId")
		if cid == "" {
			reply([]interface{}{})
		}
		rows := query(db, `
			SELECT loan_number        AS loan_number,
			       customer_id        AS customer_id,
			       principal          AS amount,
			       outstanding        AS remaining_balance,
			       installment        AS monthly_payment,
			       interest_rate      AS monthly_rate,
			       term_months        AS total_months,
			       paid_months        AS paid_months,
			       days_past_due      AS overdue_days,
			       risk_class         AS classification,
			       status             AS status,
			       disbursed_at       AS start_date,
			       matures_at         AS due_date,
			       next_due_at        AS next_payment_date,
			       bank_name          AS payment_bank
			FROM   loans
			WHERE  customer_id::text = $1
			ORDER  BY disbursed_at DESC`, cid)

		reply(rows) // зээлгүй бол хоосон массив — алдаа БИШ

	// ─────────────────────────────────────────────────────────
	case "loanDetail":
		rows := query(db, "SELECT * FROM loans WHERE loan_number = $1 LIMIT 1",
			str(req.Params, "loanNumber"))
		if len(rows) == 0 {
			reply(nil)
		}
		reply(rows[0])

	// ─────────────────────────────────────────────────────────
	// 3. Байгууллагын дүрэм журам (МАШ ЧУХАЛ)
	// ─────────────────────────────────────────────────────────
	// Энд бичсэн дүрмээр chatbot хариулна. Бичээгүй зүйлийг
	// ЗОХИОХГҮЙ — "байгууллагаас тодруулна уу" гэж хэлнэ.
	case "organization":
		reply(map[string]interface{}{
			"name": "Жишээ Зээл ХХК",
			"products": []map[string]interface{}{{
				"name": "Хэрэглээний зээл", "monthly_rate": 2.5,
				"min_amount": 100000, "max_amount": 10000000,
				"min_months": 3, "max_months": 24,
			}},
			"policies": map[string]interface{}{
				"age.min":                  21,
				"age.max":                  60,
				"extension.maxOverdueDays": 30,
				"extension.maxTimes":       2,
				"penalty.dailyPercent":     0.5,
				"payment.accounts": []map[string]interface{}{{
					"bank": "Хаан банк", "account": "5xxxxxxxxx",
					"name": "Жишээ Зээл ХХК",
				}},
			},
		})

	// ─────────────────────────────────────────────────────────
	// 4. Бичих үйлдэл (заавал биш)
	// ─────────────────────────────────────────────────────────
	case "submitExtension":
		_, err := db.Exec(`
			INSERT INTO extension_requests
			       (loan_number, months, reason, channel, created_at)
			VALUES ($1, $2, $3, $4, NOW())`,
			str(req.Params, "loan_number"),
			str(req.Params, "months"),
			str(req.Params, "reason"),
			str(req.Params, "channel"))
		if err != nil {
			fail("Сунгалт бүртгэхэд алдаа: " + err.Error())
		}
		reply(map[string]interface{}{"success": true, "status": "pending"})

	case "health":
		reply(map[string]interface{}{"status": "ok"})

	default:
		fail("Танихгүй үйлдэл: " + req.Operation)
	}
}
