#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# ═══════════════════════════════════════════════════════════════
# 🐍 PYTHON ГҮҮР — chatbot ба таны системийн хооронд
# ═══════════════════════════════════════════════════════════════
#
# ТУРШИХ:
#   echo '{"operation":"searchCustomer","params":{"query":"99112233"}}' | python3 bridge.py
#
# CHATBOT-Д БҮРТГЭХ:
#   PUT /api/tenants/<таны-нэр>/connector
#   { "type": "exec", "command": "python3", "args": ["/opt/bridge.py"] }
#
# ⚠️ MSSQL / Oracle / MySQL — драйвераа солиход л хангалттай.
#    Доор pyodbc (MSSQL) жишээ. MySQL бол pymysql, Oracle бол
#    oracledb ашиглана — SQL нь ижил хэвээр.
# ═══════════════════════════════════════════════════════════════

import sys
import json
import decimal
import datetime

# ── Таны сангийн тохиргоо ──────────────────────────────────────
CONN_STR = (
    "DRIVER={ODBC Driver 17 for SQL Server};"
    "SERVER=10.0.0.5;"
    "DATABASE=LoanDB;"
    "UID=chatbot_readonly;"          # ⚠️ ЗӨВХӨН УНШИХ эрхтэй байх
    "PWD=нууц-үг"
)


# ═══════════════════════════════════════════════════════════════
def encode(o):
    """Decimal, datetime зэргийг JSON болгоно.

    ⚠️ Decimal-ийг float болгож болохгүй — мөнгөн дүнд алдаа гарна.
       Текст болгоно. Chatbot "1500000.00"-г зөв уншина.
    """
    if isinstance(o, decimal.Decimal):
        return str(o)
    if isinstance(o, (datetime.date, datetime.datetime)):
        return o.isoformat()          # ISO — хоёрдмол утгагүй
    if isinstance(o, bytes):
        return o.decode("utf-8", "replace")
    return str(o)


def reply(data):
    print(json.dumps({"ok": True, "data": data},
                     ensure_ascii=False, default=encode))
    sys.exit(0)


def fail(msg):
    # ⚠️ Алдааг НУУХГҮЙ. Хоосон буцаавал chatbot жинхэнэ харилцагчид
    #    "та манай харилцагч биш" гэж ХУДЛА хэлнэ.
    print(json.dumps({"ok": False, "error": str(msg)}, ensure_ascii=False))
    sys.exit(0)


def rows_to_dicts(cursor):
    cols = [c[0] for c in cursor.description]
    return [dict(zip(cols, row)) for row in cursor.fetchall()]


# ═══════════════════════════════════════════════════════════════
def main():
    try:
        req = json.load(sys.stdin)
    except Exception as e:
        fail(f"Хүсэлт JSON биш байна: {e}")

    op = req.get("operation", "")
    params = req.get("params") or {}

    try:
        import pyodbc
        cn = pyodbc.connect(CONN_STR, timeout=8)
    except ImportError:
        fail("pyodbc суулгаагүй байна: pip install pyodbc")
    except Exception as e:
        fail(f"Өгөгдлийн санд холбогдож чадсангүй: {e}")

    cur = cn.cursor()

    # ─────────────────────────────────────────────────────────
    # 1. Харилцагч хайх
    # ─────────────────────────────────────────────────────────
    if op == "searchCustomer":
        q = str(params.get("query", "")).strip()
        if not q:
            reply(None)

        # ⚠️ ЗААВАЛ параметрээр (?) дамжуулна — SQL injection-оос хамгаална
        cur.execute("""
            SELECT TOP 1
                   CustomerId    AS customer_id,
                   FullName      AS name,
                   RegisterNo    AS register_number,
                   PhoneNumber   AS phone,
                   RiskClass     AS classification
            FROM   Customers
            WHERE  PhoneNumber = ? OR RegisterNo = ? OR CustomerId = ?
        """, q, q, q)

        rows = rows_to_dicts(cur)
        reply(rows[0] if rows else None)     # олдоогүй бол None

    # ─────────────────────────────────────────────────────────
    # 2. Харилцагчийн бүх зээл
    # ─────────────────────────────────────────────────────────
    elif op == "customerLoans":
        cid = str(params.get("customerId", "")).strip()
        if not cid:
            reply([])

        cur.execute("""
            SELECT LoanNumber        AS loan_number,
                   CustomerId        AS customer_id,
                   PrincipalAmount   AS amount,
                   OutstandingAmount AS remaining_balance,
                   InstallmentAmount AS monthly_payment,
                   InterestRate      AS monthly_rate,
                   TermMonths        AS total_months,
                   PaidInstallments  AS paid_months,
                   DaysPastDue       AS overdue_days,
                   RiskClass         AS classification,
                   LoanStatus        AS status,
                   DisbursementDate  AS start_date,
                   MaturityDate      AS due_date,
                   NextDueDate       AS next_payment_date,
                   BankName          AS payment_bank
            FROM   Loans
            WHERE  CustomerId = ?
            ORDER  BY DisbursementDate DESC
        """, cid)

        reply(rows_to_dicts(cur))            # зээлгүй бол [] — алдаа БИШ

    # ─────────────────────────────────────────────────────────
    elif op == "loanDetail":
        cur.execute("SELECT TOP 1 * FROM Loans WHERE LoanNumber = ?",
                    str(params.get("loanNumber", "")))
        rows = rows_to_dicts(cur)
        reply(rows[0] if rows else None)

    # ─────────────────────────────────────────────────────────
    # 3. Байгууллагын дүрэм журам (МАШ ЧУХАЛ)
    # ─────────────────────────────────────────────────────────
    # Энд бичсэн дүрмээр chatbot хариулна. Бичээгүй зүйлийг
    # ЗОХИОХГҮЙ — "байгууллагаас тодруулна уу" гэж хэлнэ.
    elif op == "organization":
        reply({
            "name": "Жишээ Зээл ХХК",
            "products": [{
                "name": "Хэрэглээний зээл",
                "monthly_rate": 2.5,
                "min_amount": 100000, "max_amount": 10000000,
                "min_months": 3, "max_months": 24
            }],
            "policies": {
                "age.min": 21,
                "age.max": 60,
                "extension.maxOverdueDays": 30,
                "extension.maxTimes": 2,
                "penalty.dailyPercent": 0.5,
                "payment.accounts": [
                    {"bank": "Хаан банк", "account": "5xxxxxxxxx",
                     "name": "Жишээ Зээл ХХК"}
                ]
            }
        })

    # ─────────────────────────────────────────────────────────
    # 4. Бичих үйлдэл (заавал биш)
    # ─────────────────────────────────────────────────────────
    # Бичих эрх өгөхгүй бол алгасаж болно. Тэр үед хүсэлт
    # chatbot-ийн санд бүртгэгдэж, ажилтан харна — алдагдахгүй.
    elif op == "submitExtension":
        cur.execute("""
            INSERT INTO ExtensionRequests
                   (LoanNumber, Months, Reason, Channel, CreatedAt)
            VALUES (?, ?, ?, ?, GETDATE())
        """, params.get("loan_number", ""), params.get("months", 1),
             params.get("reason", ""), params.get("channel", "chatbot"))
        cn.commit()
        reply({"success": True, "status": "pending"})

    elif op == "health":
        cur.execute("SELECT 1")
        cur.fetchall()
        reply({"status": "ok"})

    else:
        fail(f"Танихгүй үйлдэл: {op}")


if __name__ == "__main__":
    main()
