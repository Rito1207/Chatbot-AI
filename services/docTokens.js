// ═══════════════════════════════════════════════════
// 📄 БАРИМТЫН ТҮР ХОЛБООС (signed token)
// ═══════════════════════════════════════════════════
// Web дээр гэрээний PDF-ийг шууд URL-аар өгч болохгүй —
// хэн ч зээлийн дугаар таамаглаад татчих эрсдэлтэй.
// Тиймээс баталгаажсан хэрэглэгчид 10 минутын хугацаатай,
// HMAC гарын үсэгтэй нэг удаагийн холбоос үүсгэж өгнө.
// Token-ыг зөвхөн chat flow-ийн баталгаажуулалт давсан
// цэгээс л үүсгэдэг тул холбоос өөрөө эрхийн нотолгоо болно.
// ═══════════════════════════════════════════════════
const crypto = require('crypto');

// SESSION_SECRET-тэй ижил дүрэм: тохируулаагүй бол түр secret
// (restart бүрт хуучин холбоосууд хүчингүй болно — баримтад асуудалгүй,
// учир нь холбоос 10 минутын л насалдаг)
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 10 * 60 * 1000;

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}

// token = base64url(JSON{l,t,e}) + '.' + hmac
function createDocToken(loanNumber, type) {
  const payload = b64url(JSON.stringify({
    l: loanNumber,
    t: type,
    e: Date.now() + TOKEN_TTL_MS
  }));
  return `${payload}.${sign(payload)}`;
}

// Буцаана: { loanNumber, type } эсвэл null (хугацаа дууссан/хуурамч)
function verifyDocToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expected = sign(payload);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  } catch (e) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.l || !data.t || Date.now() > data.e) return null;
    return { loanNumber: data.l, type: data.t };
  } catch (e) {
    return null;
  }
}

module.exports = { createDocToken, verifyDocToken };
