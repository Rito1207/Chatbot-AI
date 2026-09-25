// ═══════════════════════════════════════════════════════════════
// 🟦 C# / .NET ГҮҮР — chatbot ба таны системийн хооронд
// ═══════════════════════════════════════════════════════════════
//
// БАЙГУУЛАХ:
//   dotnet new console -o Bridge && cd Bridge
//   dotnet add package Microsoft.Data.SqlClient
//   (энэ файлыг Program.cs болгож хуулна)
//   dotnet publish -c Release
//
// ТУРШИХ:
//   echo {"operation":"searchCustomer","params":{"query":"99112233"}} | dotnet run
//
// CHATBOT-Д БҮРТГЭХ:
//   { "type": "exec", "command": "dotnet", "args": ["/opt/Bridge.dll"] }
//
// ⚠️ Delphi, VB6, FoxPro зэрэг хуучин системийн MSSQL/Access сантай
//    ажиллахад энэ загвар тохиромжтой.
// ═══════════════════════════════════════════════════════════════

using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;

class Bridge
{
    // ── Таны сангийн тохиргоо ─────────────────────────────────
    // ⚠️ chatbot_readonly — ЗӨВХӨН УНШИХ эрхтэй хэрэглэгч байх
    const string ConnStr =
        "Server=10.0.0.5;Database=LoanDB;User Id=chatbot_readonly;" +
        "Password=нууц-үг;TrustServerCertificate=True;Connect Timeout=8";

    static readonly JsonSerializerOptions JsonOpts = new()
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder
                    .UnsafeRelaxedJsonEscaping     // кирилл үсэг зөв гарна
    };

    static void Main()
    {
        // Кирилл үсэг зөв хэвлэгдэхийн тулд
        Console.OutputEncoding = new UTF8Encoding(false);

        string raw = Console.In.ReadToEnd();
        JsonElement req;
        try
        {
            req = JsonSerializer.Deserialize<JsonElement>(raw);
        }
        catch (Exception e)
        {
            Fail("Хүсэлт JSON биш байна: " + e.Message);
            return;
        }

        string op = req.TryGetProperty("operation", out var o) ? o.GetString() ?? "" : "";
        JsonElement p = req.TryGetProperty("params", out var pe) ? pe : default;

        try
        {
            using var cn = new SqlConnection(ConnStr);
            cn.Open();

            switch (op)
            {
                // ─────────────────────────────────────────────
                // 1. Харилцагч хайх
                // ─────────────────────────────────────────────
                case "searchCustomer":
                {
                    string q = Str(p, "query");
                    if (q.Length == 0) { Reply(null); return; }

                    // ⚠️ ЗААВАЛ параметрээр — SQL injection-оос хамгаална
                    var rows = Query(cn, @"
                        SELECT TOP 1
                               CustomerId  AS customer_id,
                               FullName    AS name,
                               RegisterNo  AS register_number,
                               PhoneNumber AS phone,
                               RiskClass   AS classification
                        FROM   Customers
                        WHERE  PhoneNumber = @q OR RegisterNo = @q OR CustomerId = @q",
                        ("@q", q));

                    Reply(rows.Count > 0 ? rows[0] : null);   // олдоогүй бол null
                    return;
                }

                // ─────────────────────────────────────────────
                // 2. Харилцагчийн бүх зээл
                // ─────────────────────────────────────────────
                case "customerLoans":
                {
                    string cid = Str(p, "customerId");
                    if (cid.Length == 0) { Reply(new List<Dictionary<string, object?>>()); return; }

                    var rows = Query(cn, @"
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
                        WHERE  CustomerId = @cid
                        ORDER  BY DisbursementDate DESC",
                        ("@cid", cid));

                    Reply(rows);        // зээлгүй бол хоосон массив — алдаа БИШ
                    return;
                }

                // ─────────────────────────────────────────────
                case "loanDetail":
                {
                    var rows = Query(cn,
                        "SELECT TOP 1 * FROM Loans WHERE LoanNumber = @ln",
                        ("@ln", Str(p, "loanNumber")));
                    Reply(rows.Count > 0 ? rows[0] : null);
                    return;
                }

                // ─────────────────────────────────────────────
                // 3. Байгууллагын дүрэм журам (МАШ ЧУХАЛ)
                // ─────────────────────────────────────────────
                // Энд бичсэн дүрмээр chatbot хариулна. Бичээгүй
                // зүйлийг ЗОХИОХГҮЙ — "тодруулна уу" гэж хэлнэ.
                case "organization":
                {
                    Reply(new Dictionary<string, object?>
                    {
                        ["name"] = "Жишээ Зээл ХХК",
                        ["products"] = new[]
                        {
                            new Dictionary<string, object?>
                            {
                                ["name"] = "Хэрэглээний зээл",
                                ["monthly_rate"] = 2.5,
                                ["min_amount"] = 100000, ["max_amount"] = 10000000,
                                ["min_months"] = 3, ["max_months"] = 24
                            }
                        },
                        ["policies"] = new Dictionary<string, object?>
                        {
                            ["age.min"] = 21,
                            ["age.max"] = 60,
                            ["extension.maxOverdueDays"] = 30,
                            ["extension.maxTimes"] = 2,
                            ["penalty.dailyPercent"] = 0.5,
                            ["payment.accounts"] = new[]
                            {
                                new Dictionary<string, object?>
                                {
                                    ["bank"] = "Хаан банк",
                                    ["account"] = "5xxxxxxxxx",
                                    ["name"] = "Жишээ Зээл ХХК"
                                }
                            }
                        }
                    });
                    return;
                }

                // ─────────────────────────────────────────────
                // 4. Бичих үйлдэл (заавал биш)
                // ─────────────────────────────────────────────
                case "submitExtension":
                {
                    using var cmd = cn.CreateCommand();
                    cmd.CommandText = @"
                        INSERT INTO ExtensionRequests
                               (LoanNumber, Months, Reason, Channel, CreatedAt)
                        VALUES (@ln, @m, @r, @ch, GETDATE())";
                    cmd.Parameters.AddWithValue("@ln", Str(p, "loan_number"));
                    cmd.Parameters.AddWithValue("@m", Str(p, "months") is var ms
                        && int.TryParse(ms, out var mi) ? mi : 1);
                    cmd.Parameters.AddWithValue("@r", Str(p, "reason"));
                    cmd.Parameters.AddWithValue("@ch", Str(p, "channel"));
                    cmd.ExecuteNonQuery();

                    Reply(new Dictionary<string, object?>
                        { ["success"] = true, ["status"] = "pending" });
                    return;
                }

                case "health":
                    using (var c = cn.CreateCommand())
                    {
                        c.CommandText = "SELECT 1";
                        c.ExecuteScalar();
                    }
                    Reply(new Dictionary<string, object?> { ["status"] = "ok" });
                    return;

                default:
                    Fail("Танихгүй үйлдэл: " + op);
                    return;
            }
        }
        catch (Exception e)
        {
            // ⚠️ Алдааг НУУХГҮЙ. Хоосон буцаавал chatbot жинхэнэ
            //    харилцагчид "та манай харилцагч биш" гэж ХУДЛА хэлнэ.
            Fail("Өгөгдлийн сангийн алдаа: " + e.Message);
        }
    }

    // ── Туслах ────────────────────────────────────────────────
    static string Str(JsonElement p, string key)
    {
        if (p.ValueKind != JsonValueKind.Object) return "";
        if (!p.TryGetProperty(key, out var v)) return "";
        return v.ValueKind switch
        {
            JsonValueKind.String => v.GetString() ?? "",
            JsonValueKind.Number => v.ToString(),
            _ => ""
        };
    }

    static List<Dictionary<string, object?>> Query(
        SqlConnection cn, string sql, params (string, object)[] ps)
    {
        using var cmd = cn.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (n, v) in ps) cmd.Parameters.AddWithValue(n, v);

        using var r = cmd.ExecuteReader();
        var list = new List<Dictionary<string, object?>>();
        while (r.Read())
        {
            var row = new Dictionary<string, object?>();
            for (int i = 0; i < r.FieldCount; i++)
            {
                object? v = r.IsDBNull(i) ? null : r.GetValue(i);

                // ⚠️ decimal-ийг double болгож болохгүй — мөнгөнд алдаа
                //    гарна. Текст болгоно; chatbot зөв уншина.
                if (v is decimal d) v = d.ToString(CultureInfo.InvariantCulture);
                // Огноог ISO хэлбэрээр — хоёрдмол утгагүй
                if (v is DateTime dt) v = dt.ToString("yyyy-MM-dd");

                row[r.GetName(i)] = v;
            }
            list.Add(row);
        }
        return list;
    }

    static void Reply(object? data)
    {
        Console.WriteLine(JsonSerializer.Serialize(
            new Dictionary<string, object?> { ["ok"] = true, ["data"] = data }, JsonOpts));
    }

    static void Fail(string msg)
    {
        Console.WriteLine(JsonSerializer.Serialize(
            new Dictionary<string, object?> { ["ok"] = false, ["error"] = msg }, JsonOpts));
    }
}
