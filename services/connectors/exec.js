// ═══════════════════════════════════════════════════════════════
// 🔌 EXEC ХОЛБОГЧ — ЖИНХЭНЭ "ЯМАР Ч ХЭЛ" ГҮҮР
// ═══════════════════════════════════════════════════════════════
//
// ЭНЭ БОЛ ХАМГИЙН ЧУХАЛ ХОЛБОГЧ.
//
//   REST байхгүй. SQL руу оруулахгүй. Систем нь 15 жилийн настай
//   Delphi. Програмист нь зөвхөн PHP мэднэ. Ийм газар маш олон.
//
//   Шийдэл: тэдний програмист ӨӨРИЙН мэддэг хэлээр 30 мөр скрипт
//   бичнэ. Тэр скрипт:
//        stdin-ээс JSON уншина  →  stdout руу JSON хэвлэнэ
//
//   Ингээд л боллоо. Хэл нь ХАМААРАЛГҮЙ.
//
// ───────────────────────────────────────────────────────────────
// 📥 ОРОЛТ (stdin руу очих JSON)
//   { "operation": "searchCustomer", "params": { "query": "99112233" } }
//
// 📤 ГАРАЛТ (stdout-оос уншина)
//   { "ok": true, "data": { "name": "Батболд", "phone": "99112233" } }
//   эсвэл алдаа:
//   { "ok": false, "error": "тайлбар" }
//
//   `ok` талбар байхгүй бол буцаасан JSON-ыг шууд өгөгдөл гэж үзнэ.
//
// ───────────────────────────────────────────────────────────────
// 🐘 PHP ЖИШЭЭ (bridge.php)
//
//   <?php
//   $in = json_decode(file_get_contents('php://stdin'), true);
//   $db = new PDO('mysql:host=localhost;dbname=loans', 'u', 'p');
//   if ($in['operation'] === 'searchCustomer') {
//       $st = $db->prepare('SELECT * FROM clients WHERE utas = ?');
//       $st->execute([$in['params']['query']]);
//       echo json_encode(['ok'=>true, 'data'=>$st->fetch(PDO::FETCH_ASSOC)]);
//   }
//
// 🐍 PYTHON ЖИШЭЭ (bridge.py)
//
//   import sys, json, pyodbc
//   req = json.load(sys.stdin)
//   cn = pyodbc.connect(...)
//   ...
//   print(json.dumps({"ok": True, "data": rows}))
//
// ☕ JAVA, 🟦 C#, 🐹 GO — яг ижил зарчим.
//
// ───────────────────────────────────────────────────────────────
// ⚠️ АЮУЛГҮЙ БАЙДЛЫН АНХААРУУЛГА
//
//   Энэ холбогч сервер дээр КОМАНД АЖИЛЛУУЛНА. Тиймээс:
//
//   1. Анхдагчаар УНТРААЛТТАЙ. Асаахын тулд .env-д
//         ALLOW_EXEC_CONNECTOR=true
//      гэж бичнэ. Санамсаргүй асахаас сэргийлнэ.
//
//   2. Зөвшөөрөгдсөн командыг EXEC_ALLOWED_COMMANDS-д заана:
//         EXEC_ALLOWED_COMMANDS=php,python,python3,node,java
//
//   3. Хэрэглэгчийн бичсэн текст ХЭЗЭЭ Ч командын аргумент болохгүй
//      — зөвхөн stdin дэх JSON-оор дамжина. Shell ашиглахгүй
//      (shell: false) тул тэмдэгт нэвтрэх боломжгүй.
//
//   4. Хугацаа, санах ойн хязгаартай. Гацсан скрипт серверийг
//      унагаахгүй.
// ═══════════════════════════════════════════════════════════════

const { spawn } = require('child_process');
const path = require('path');
const mapping = require('./mapping');
const schema = require('./schema');

function isEnabled() {
  return String(process.env.ALLOW_EXEC_CONNECTOR || '').toLowerCase() === 'true';
}

function allowedCommands() {
  const raw = process.env.EXEC_ALLOWED_COMMANDS || 'php,python,python3,node,java,ruby,perl,dotnet';
  return raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

// Командын үндсэн нэрийг гаргана: /usr/bin/php3 → php3, C:\php\php.exe → php
function baseName(cmd) {
  return path.basename(String(cmd)).replace(/\.(exe|cmd|bat|sh)$/i, '').toLowerCase();
}

class ExecConnector {
  constructor(config = {}) {
    this.config = config;
    this.type = 'exec';
    this.name = config.name || ('exec/' + (config.command || '?'));
    this.map = config.map || {};
    this.dateOrder = config.dateOrder || 'DMY';
    this.timeout = config.timeout || 15000;
    this.maxOutput = config.maxOutput || 8 * 1024 * 1024;   // 8 МБ
    this.lastReport = null;
    this.lastStderr = null;

    if (!config.command) throw new Error('exec холбогчид command шаардлагатай');

    if (!isEnabled()) {
      throw new Error(
        'exec холбогч унтраалттай байна. Асаахын тулд .env-д ' +
        'ALLOW_EXEC_CONNECTOR=true гэж бичнэ үү.');
    }

    const base = baseName(config.command);
    const allowed = allowedCommands();
    if (!allowed.includes(base)) {
      throw new Error(
        `"${base}" команд зөвшөөрөгдөөгүй. EXEC_ALLOWED_COMMANDS-д нэмнэ үү. ` +
        `Одоогийн жагсаалт: ${allowed.join(', ')}`);
    }

    this.command = config.command;
    this.args = Array.isArray(config.args) ? config.args : [];
  }

  // ── Скрипт дуудах ───────────────────────────────────────────
  run(operation, params) {
    return new Promise((resolve, reject) => {
      const payload = JSON.stringify({ operation, params: params || {} });

      // ⚠️ shell: false — хэрэглэгчийн текст тэмдэгт нэвтрэх боломжгүй
      const child = spawn(this.command, this.args, {
        shell: false,
        cwd: this.config.cwd || undefined,
        env: { ...process.env, ...(this.config.env || {}) },
        windowsHide: true
      });

      let out = '';
      let errOut = '';
      let size = 0;
      let done = false;

      const finish = (err, value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { child.kill(); } catch (e) { /* аль хэдийн дууссан */ }
        err ? reject(err) : resolve(value);
      };

      const timer = setTimeout(() => {
        const e = new Error(`Гүүр скрипт ${this.timeout}мс дотор хариулсангүй`);
        e.code = 'timeout';
        finish(e);
      }, this.timeout);

      child.stdout.on('data', chunk => {
        size += chunk.length;
        if (size > this.maxOutput) {
          const e = new Error('Гүүр скриптийн хариу хэт том байна');
          e.code = 'too_large';
          return finish(e);
        }
        out += chunk;
      });

      child.stderr.on('data', chunk => {
        if (errOut.length < 8000) errOut += chunk;
      });

      child.on('error', err => {
        const e = new Error(
          `Гүүр скриптийг ажиллуулж чадсангүй: ${err.message}. ` +
          `"${this.command}" суулгасан эсэхийг шалгана уу.`);
        e.code = 'unavailable';
        finish(e);
      });

      child.on('close', code => {
        this.lastStderr = errOut.trim() || null;

        if (code !== 0) {
          const e = new Error(
            `Гүүр скрипт ${code} кодоор дуусав` +
            (errOut.trim() ? ': ' + errOut.trim().slice(0, 300) : ''));
          e.code = 'bad_request';
          return finish(e);
        }

        const text = out.trim();
        if (!text) {
          const e = new Error(
            'Гүүр скрипт хоосон хариу буцаалаа. stdout руу JSON хэвлэх ёстой.' +
            (errOut.trim() ? ' stderr: ' + errOut.trim().slice(0, 200) : ''));
          e.code = 'bad_request';
          return finish(e);
        }

        // Скрипт нь бүртгэлийн мөр хэвлэсэн байж болно — JSON-ыг олно
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch (e1) {
          const start = text.search(/[[{]/);
          const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
          if (start >= 0 && end > start) {
            try { parsed = JSON.parse(text.slice(start, end + 1)); } catch (e2) { /* доор */ }
          }
          if (!parsed) {
            const e = new Error(
              'Гүүр скриптийн хариу JSON биш байна: ' + text.slice(0, 200));
            e.code = 'bad_request';
            return finish(e);
          }
        }

        if (parsed && typeof parsed === 'object' && parsed.ok === false) {
          const e = new Error(String(parsed.error || 'Гүүр скрипт алдаа мэдэгдлээ'));
          e.code = parsed.code || 'bad_request';
          return finish(e);
        }

        // { ok:true, data:… } эсвэл шууд өгөгдөл
        const data = (parsed && typeof parsed === 'object' && 'data' in parsed)
          ? parsed.data : parsed;
        finish(null, data);
      });

      child.stdin.on('error', () => { /* скрипт stdin уншаагүй байж болно */ });
      child.stdin.end(payload, 'utf8');
    });
  }

  // ═══════════════════════════════════════════════════════════
  // СТАНДАРТ ҮЙЛДЛҮҮД
  // ═══════════════════════════════════════════════════════════
  async searchCustomer(query) {
    const data = await this.run('searchCustomer', { query });
    if (!data) return null;

    const raw = mapping.extractObject(data, this.config.resultPath?.searchCustomer);
    if (!raw) return null;

    const { value, report } = mapping.mapObject(
      raw, schema.CUSTOMER_FIELDS, this.map.customer || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'searchCustomer', raw, report };
    return (value.name || value.customer_id) ? value : null;
  }

  async getCustomerLoans(customerId) {
    const data = await this.run('customerLoans', { customerId });
    if (!data) return [];

    const rawList = mapping.extractList(data, this.config.resultPath?.customerLoans);
    const { values, reports } = mapping.mapList(
      rawList, schema.LOAN_FIELDS, this.map.loan || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'customerLoans', raw: rawList[0], report: reports[0] };
    return values;
  }

  async getLoanDetails(loanNumber) {
    const data = await this.run('loanDetail', { loanNumber });
    if (!data) return null;

    const raw = mapping.extractObject(data, this.config.resultPath?.loanDetail);
    if (!raw) return null;

    const { value, report } = mapping.mapObject(
      raw, schema.LOAN_FIELDS, this.map.loan || this.map,
      { dateOrder: this.dateOrder }
    );
    this.lastReport = { operation: 'loanDetail', raw, report };
    return value.loan_number ? value : null;
  }

  async submitExtension(data)    { return this.run('submitExtension', data); }
  async submitClosure(data)      { return this.run('submitClosure', data); }
  async submitApplication(data)  { return this.run('submitApplication', data); }

  async getOrganizationProfile() {
    try { return await this.run('organization', {}); }
    catch (err) { return null; }
  }

  async healthCheck() {
    try {
      const d = await this.run('health', {});
      return { healthy: true, detail: d };
    } catch (err) {
      return { healthy: false, error: err.message, stderr: this.lastStderr };
    }
  }
}

module.exports = { ExecConnector, isEnabled, allowedCommands, baseName };
