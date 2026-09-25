// ═══════════════════════════════════════════════════════════════
// 📄 XML — SOAP ба хуучин системүүдийн хариуг унших
// ═══════════════════════════════════════════════════════════════
//
// ЯАГААД ӨӨРСДӨӨ БИЧСЭН БЭ:
//   Монголын зээлийн газруудын нэлээд нь 2010-аад оны .NET, Java,
//   Delphi систем ашигладаг. Тэд JSON биш XML/SOAP буцаадаг.
//   Гуравдагч сангаас хамаарахгүйн тулд шаардлагатай хэсгийг нь
//   өөрсдөө бичив (~150 мөр).
//
// ⚠️ ХЯЗГААР — энэ бол БҮРЭН XML задлагч БИШ:
//   • DTD, entity тодорхойлолтыг УНШИХГҮЙ (XXE халдлагаас сэргийлнэ)
//   • Namespace-ийн угтварыг хасна (soap:Body → Body)
//   • Processing instruction, comment-ийг алгасна
//   Гаднын өгөгдлийг задлах тул энэ хязгаарлалт нь давуу тал.
// ═══════════════════════════════════════════════════════════════

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '
};

function decodeEntities(s) {
  return String(s).replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (m, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X'
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code] != null ? ENTITIES[code] : m;
  });
}

// Namespace угтварыг хасна:  soap:Envelope → Envelope,  ns2:Loan → Loan
function stripNs(name) {
  const i = name.indexOf(':');
  return i > 0 ? name.slice(i + 1) : name;
}

// ═══════════════════════════════════════════════════════════════
// Гол задлагч
// ═══════════════════════════════════════════════════════════════
// Буцаах хэлбэр:
//   <a><b>1</b><b>2</b><c x="9">т</c></a>
//   → { a: { b: ['1','2'], c: { '@x': '9', '#text': 'т' } } }
//
// Нэг л удаагийн хүүхэд бол массив болгохгүй — mapping.js хоёуланг
// нь зохицуулна.
function parse(xml) {
  if (typeof xml !== 'string') return null;

  // XXE-ээс хамгаалж DOCTYPE/DTD-г бүхэлд нь хаяна
  let s = xml
    .replace(/<\?[\s\S]*?\?>/g, '')            // <?xml ... ?>
    .replace(/<!--[\s\S]*?-->/g, '')           // тайлбар
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')       // DTD — УНШИХГҮЙ
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => escapeText(c));

  const root = { children: [], name: '#root' };
  const stack = [root];

  const tagRe = /<\s*(\/?)\s*([\w.\-:]+)((?:\s+[\w.\-:]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)\s*>/g;
  let last = 0;
  let m;

  while ((m = tagRe.exec(s)) !== null) {
    const [full, closing, rawName, rawAttrs, selfClose] = m;

    // Тагуудын хоорондох текст
    const text = s.slice(last, m.index);
    if (text.trim()) {
      const top = stack[stack.length - 1];
      top.text = (top.text || '') + decodeEntities(text);
    }
    last = m.index + full.length;

    const name = stripNs(rawName);

    if (closing) {
      // Хаах таг — стекээс тааруулж буцаана
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].name === name) { stack.length = i; break; }
      }
      continue;
    }

    const node = { name, children: [], attrs: parseAttrs(rawAttrs) };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }

  const tail = s.slice(last);
  if (tail.trim()) {
    const top = stack[stack.length - 1];
    top.text = (top.text || '') + decodeEntities(tail);
  }

  return toObject(root);
}

function escapeText(c) {
  return String(c).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseAttrs(raw) {
  const attrs = {};
  if (!raw) return attrs;
  const re = /([\w.\-:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    attrs[stripNs(m[1])] = decodeEntities(m[2] !== undefined ? m[2] : m[3]);
  }
  return attrs;
}

function toObject(node) {
  const hasChildren = node.children.length > 0;
  const hasAttrs = node.attrs && Object.keys(node.attrs).length > 0;
  const text = node.text != null ? node.text.trim() : '';

  if (!hasChildren && !hasAttrs) return text === '' ? null : text;

  const out = {};
  if (hasAttrs) for (const [k, v] of Object.entries(node.attrs)) out['@' + k] = v;
  if (text) out['#text'] = text;

  for (const child of node.children) {
    const v = toObject(child);
    if (out[child.name] === undefined) {
      out[child.name] = v;
    } else if (Array.isArray(out[child.name])) {
      out[child.name].push(v);
    } else {
      out[child.name] = [out[child.name], v];
    }
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// SOAP дугтуйг задлах — Body доторхыг шууд буцаана
// ═══════════════════════════════════════════════════════════════
function unwrapSoap(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const env = obj.Envelope || obj.envelope;
  if (!env) return obj;
  const body = env.Body || env.body;
  if (!body) return obj;

  // Fault ирсэн эсэх
  const fault = body.Fault || body.fault;
  if (fault) {
    const msg = (fault.faultstring || fault.Reason || fault.detail || 'SOAP Fault');
    const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 200));
    err.soapFault = fault;
    throw err;
  }

  // Body дотор ганц хүүхэд байвал түүнийг буцаана
  const keys = Object.keys(body).filter(k => !k.startsWith('@') && k !== '#text');
  if (keys.length === 1) return body[keys[0]];
  return body;
}

// ═══════════════════════════════════════════════════════════════
// SOAP хүсэлт үүсгэх
// ═══════════════════════════════════════════════════════════════
function buildSoap(operation, params, opts = {}) {
  const ns = opts.namespace || 'http://tempuri.org/';
  const prefix = opts.version === '1.2'
    ? 'http://www.w3.org/2003/05/soap-envelope'
    : 'http://schemas.xmlsoap.org/soap/envelope/';

  const body = Object.entries(params || {})
    .map(([k, v]) => `      <${k}>${esc(v)}</${k}>`)
    .join('\n');

  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="${prefix}">
  <soap:Body>
    <${operation} xmlns="${ns}">
${body}
    </${operation}>
  </soap:Body>
</soap:Envelope>`;
}

function esc(v) {
  if (v == null) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

module.exports = { parse, unwrapSoap, buildSoap, stripNs, decodeEntities };
