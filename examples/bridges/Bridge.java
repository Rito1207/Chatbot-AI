// ═══════════════════════════════════════════════════════════════
// ☕ JAVA ГҮҮР — chatbot ба таны системийн хооронд
// ═══════════════════════════════════════════════════════════════
//
// БАЙГУУЛАХ (гуравдагч сангүй — зөвхөн JDK):
//   javac Bridge.java
//   # драйверийг classpath-д нэмнэ:
//   java -cp .:ojdbc11.jar Bridge          # Oracle
//   java -cp .:mssql-jdbc.jar Bridge       # MSSQL
//   java -cp .:mysql-connector-j.jar Bridge # MySQL
//
// ТУРШИХ:
//   echo '{"operation":"searchCustomer","params":{"query":"99112233"}}' \
//     | java -cp .:ojdbc11.jar Bridge
//
// CHATBOT-Д БҮРТГЭХ:
//   { "type": "exec", "command": "java",
//     "args": ["-cp", "/opt/bridge:/opt/ojdbc11.jar", "Bridge"] }
//
// ⚠️ JSON санг зориуд ашиглаагүй — Jackson/Gson суулгах шаардлагагүй
//    байхаар бичив. Том системд Jackson ашиглавал илүү цэвэр болно.
// ═══════════════════════════════════════════════════════════════

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.PrintStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.util.*;

public class Bridge {

    // ── Таны сангийн тохиргоо ─────────────────────────────────
    // ⚠️ chatbot_readonly — ЗӨВХӨН УНШИХ эрхтэй хэрэглэгч байх
    static final String URL  = "jdbc:oracle:thin:@10.0.0.5:1521/LOANDB";
    static final String USER = "chatbot_readonly";
    static final String PASS = "нууц-үг";

    static PrintStream out;

    public static void main(String[] args) throws Exception {
        // Кирилл үсэг зөв хэвлэгдэхийн тулд
        out = new PrintStream(System.out, true, "UTF-8");

        String raw = readAll(System.in);
        String op = jsonString(raw, "operation");
        String query      = jsonString(raw, "query");
        String customerId = jsonString(raw, "customerId");
        String loanNumber = jsonString(raw, "loanNumber");

        if (op == null) { fail("operation байхгүй байна"); return; }

        try (Connection cn = DriverManager.getConnection(URL, USER, PASS)) {

            switch (op) {

                // ─────────────────────────────────────────────
                // 1. Харилцагч хайх
                // ─────────────────────────────────────────────
                case "searchCustomer": {
                    if (query == null || query.isEmpty()) { reply("null"); return; }

                    // ⚠️ ЗААВАЛ параметрээр (?) — SQL injection-оос хамгаална
                    List<Map<String, Object>> rows = query(cn,
                        "SELECT customer_id, full_name AS name, register_no AS register_number, " +
                        "       phone, risk_class AS classification " +
                        "FROM   customers " +
                        "WHERE  phone = ? OR register_no = ? OR customer_id = ? " +
                        "FETCH FIRST 1 ROWS ONLY",
                        query, query, query);

                    reply(rows.isEmpty() ? "null" : toJson(rows.get(0)));
                    return;
                }

                // ─────────────────────────────────────────────
                // 2. Харилцагчийн бүх зээл
                // ─────────────────────────────────────────────
                case "customerLoans": {
                    if (customerId == null || customerId.isEmpty()) { reply("[]"); return; }

                    List<Map<String, Object>> rows = query(cn,
                        "SELECT loan_number, customer_id, " +
                        "       principal_amt   AS amount, " +
                        "       outstanding_amt AS remaining_balance, " +
                        "       installment_amt AS monthly_payment, " +
                        "       interest_rate   AS monthly_rate, " +
                        "       term_months     AS total_months, " +
                        "       paid_months, " +
                        "       days_past_due   AS overdue_days, " +
                        "       risk_class      AS classification, " +
                        "       loan_status     AS status, " +
                        "       dt_start        AS start_date, " +
                        "       dt_end          AS due_date, " +
                        "       dt_next_due     AS next_payment_date, " +
                        "       bank_name       AS payment_bank " +
                        "FROM   loans WHERE customer_id = ? ORDER BY dt_start DESC",
                        customerId);

                    reply(toJsonList(rows));   // зээлгүй бол [] — алдаа БИШ
                    return;
                }

                // ─────────────────────────────────────────────
                case "loanDetail": {
                    List<Map<String, Object>> rows = query(cn,
                        "SELECT * FROM loans WHERE loan_number = ? FETCH FIRST 1 ROWS ONLY",
                        loanNumber);
                    reply(rows.isEmpty() ? "null" : toJson(rows.get(0)));
                    return;
                }

                // ─────────────────────────────────────────────
                // 3. Байгууллагын дүрэм журам (МАШ ЧУХАЛ)
                // ─────────────────────────────────────────────
                // Энд бичсэн дүрмээр chatbot хариулна. Бичээгүй
                // зүйлийг ЗОХИОХГҮЙ — "тодруулна уу" гэж хэлнэ.
                case "organization": {
                    reply("{"
                        + "\"name\":\"Жишээ Зээл ХХК\","
                        + "\"products\":[{\"name\":\"Хэрэглээний зээл\","
                        + "\"monthly_rate\":2.5,\"min_amount\":100000,"
                        + "\"max_amount\":10000000,\"min_months\":3,\"max_months\":24}],"
                        + "\"policies\":{"
                        + "\"age.min\":21,\"age.max\":60,"
                        + "\"extension.maxOverdueDays\":30,"
                        + "\"extension.maxTimes\":2,"
                        + "\"penalty.dailyPercent\":0.5,"
                        + "\"payment.accounts\":[{\"bank\":\"Хаан банк\","
                        + "\"account\":\"5xxxxxxxxx\",\"name\":\"Жишээ Зээл ХХК\"}]"
                        + "}}");
                    return;
                }

                // ─────────────────────────────────────────────
                // 4. Бичих үйлдэл (заавал биш)
                // ─────────────────────────────────────────────
                case "submitExtension": {
                    try (PreparedStatement ps = cn.prepareStatement(
                            "INSERT INTO extension_requests " +
                            "(loan_number, months, reason, channel, created_at) " +
                            "VALUES (?, ?, ?, ?, SYSDATE)")) {
                        ps.setString(1, jsonString(raw, "loan_number"));
                        ps.setString(2, jsonString(raw, "months"));
                        ps.setString(3, jsonString(raw, "reason"));
                        ps.setString(4, jsonString(raw, "channel"));
                        ps.executeUpdate();
                    }
                    reply("{\"success\":true,\"status\":\"pending\"}");
                    return;
                }

                case "health": {
                    try (Statement st = cn.createStatement()) {
                        st.executeQuery("SELECT 1 FROM DUAL").close();
                    }
                    reply("{\"status\":\"ok\"}");
                    return;
                }

                default:
                    fail("Танихгүй үйлдэл: " + op);
            }

        } catch (Exception e) {
            // ⚠️ Алдааг НУУХГҮЙ. Хоосон буцаавал chatbot жинхэнэ
            //    харилцагчид "та манай харилцагч биш" гэж ХУДЛА хэлнэ.
            fail("Өгөгдлийн сангийн алдаа: " + e.getMessage());
        }
    }

    // ── Query ─────────────────────────────────────────────────
    static List<Map<String, Object>> query(Connection cn, String sql, String... params)
            throws SQLException {
        List<Map<String, Object>> out = new ArrayList<>();
        try (PreparedStatement ps = cn.prepareStatement(sql)) {
            for (int i = 0; i < params.length; i++) ps.setString(i + 1, params[i]);
            try (ResultSet rs = ps.executeQuery()) {
                ResultSetMetaData md = rs.getMetaData();
                while (rs.next()) {
                    Map<String, Object> row = new LinkedHashMap<>();
                    for (int i = 1; i <= md.getColumnCount(); i++) {
                        Object v = rs.getObject(i);
                        // ⚠️ BigDecimal-ийг double болгож болохгүй — мөнгөнд
                        //    алдаа гарна. Текст болгоно.
                        if (v instanceof BigDecimal) v = v.toString();
                        // Огноог ISO хэлбэрээр — хоёрдмол утгагүй
                        if (v instanceof java.sql.Date) v = v.toString();
                        if (v instanceof Timestamp)
                            v = ((Timestamp) v).toLocalDateTime().toLocalDate().toString();
                        row.put(md.getColumnLabel(i).toLowerCase(), v);
                    }
                    out.add(row);
                }
            }
        }
        return out;
    }

    // ── JSON ──────────────────────────────────────────────────
    static void reply(String dataJson) {
        out.println("{\"ok\":true,\"data\":" + dataJson + "}");
        System.exit(0);
    }

    static void fail(String msg) {
        out.println("{\"ok\":false,\"error\":\"" + esc(msg) + "\"}");
        System.exit(0);
    }

    static String toJsonList(List<Map<String, Object>> rows) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < rows.size(); i++) {
            if (i > 0) sb.append(',');
            sb.append(toJson(rows.get(i)));
        }
        return sb.append(']').toString();
    }

    static String toJson(Map<String, Object> row) {
        StringBuilder sb = new StringBuilder("{");
        boolean first = true;
        for (Map.Entry<String, Object> e : row.entrySet()) {
            if (!first) sb.append(',');
            first = false;
            sb.append('"').append(esc(e.getKey())).append("\":");
            Object v = e.getValue();
            if (v == null) sb.append("null");
            else if (v instanceof Number || v instanceof Boolean) sb.append(v);
            else sb.append('"').append(esc(String.valueOf(v))).append('"');
        }
        return sb.append('}').toString();
    }

    static String esc(String s) {
        StringBuilder sb = new StringBuilder();
        for (char c : s.toCharArray()) {
            switch (c) {
                case '"':  sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n");  break;
                case '\r': sb.append("\\r");  break;
                case '\t': sb.append("\\t");  break;
                default:
                    if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                    else sb.append(c);
            }
        }
        return sb.toString();
    }

    // Энгийн JSON утга сугалагч (гуравдагч сангүй байхын тулд).
    // ⚠️ Бодит төсөлд Jackson/Gson ашиглавал илүү найдвартай.
    static String jsonString(String json, String key) {
        String needle = "\"" + key + "\"";
        int i = json.indexOf(needle);
        if (i < 0) return null;
        i = json.indexOf(':', i + needle.length());
        if (i < 0) return null;
        i++;
        while (i < json.length() && Character.isWhitespace(json.charAt(i))) i++;
        if (i >= json.length()) return null;

        if (json.charAt(i) == '"') {
            StringBuilder sb = new StringBuilder();
            for (i++; i < json.length(); i++) {
                char c = json.charAt(i);
                if (c == '\\' && i + 1 < json.length()) { sb.append(json.charAt(++i)); continue; }
                if (c == '"') break;
                sb.append(c);
            }
            return sb.toString();
        }
        int end = i;
        while (end < json.length() && ",}] \n\r\t".indexOf(json.charAt(end)) < 0) end++;
        String v = json.substring(i, end).trim();
        return v.equals("null") ? null : v;
    }

    static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }
}
