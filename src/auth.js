const crypto = require('node:crypto');

const CUSTOMER_COOKIE = 'fc_customer_sid';
const ADMIN_COOKIE = 'fc_admin_sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const candidate = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function cookieNameForRole(role) {
  return role === 'admin' ? ADMIN_COOKIE : CUSTOMER_COOKIE;
}

async function createSession(db, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  await db.run(
    `INSERT INTO sessions (token, user_id, role, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    token,
    user.id,
    user.role,
    expiresAt,
    now.toISOString()
  );

  return {
    token,
    cookieHeader: `${cookieNameForRole(user.role)}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  };
}

async function clearSessionCookie(db, req, role) {
  const cookies = parseCookies(req.headers.cookie);
  const cookieName = cookieNameForRole(role);
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = cookies[cookieName] || bearerToken;
  if (token) {
    await db.run('DELETE FROM sessions WHERE token = ?', token);
  }
  return `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

async function getAuthenticatedUser(db, req, requiredRole, queryToken = '') {
  const cookies = parseCookies(req.headers.cookie);
  const cookieName = cookieNameForRole(requiredRole);
  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = cookies[cookieName] || bearerToken || queryToken;
  if (!token) return null;

  const row = await db.get(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.default_address, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.role = ? AND u.role = ?`,
    token,
    requiredRole,
    requiredRole
  );

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.run('DELETE FROM sessions WHERE token = ?', token);
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    defaultAddress: row.default_address || ''
  };
}

module.exports = {
  CUSTOMER_COOKIE,
  ADMIN_COOKIE,
  hashPassword,
  verifyPassword,
  parseCookies,
  createSession,
  clearSessionCookie,
  getAuthenticatedUser
};
