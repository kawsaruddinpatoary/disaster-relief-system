const crypto = require('crypto');
const { pool } = require('./db');

const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

function issueToken(userId) {
  const payload = Buffer.from(JSON.stringify({
    userId: Number(userId),
    expiresAt: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function authenticate(req, res, next) {
  const authorization = req.get('authorization') || '';
  const match = authorization.match(/^Bearer ([A-Za-z0-9_.-]+)$/);
  if (!match) return res.status(401).json({ message: 'Authentication required' });

  const [payload, signature, extra] = match[1].split('.');
  if (!payload || !signature || extra) {
    return res.status(401).json({ message: 'Invalid authentication token' });
  }

  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest();
  let actual;
  let claims;
  try {
    actual = Buffer.from(signature, 'base64url');
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (_) {
    return res.status(401).json({ message: 'Invalid authentication token' });
  }

  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected) ||
      !Number.isInteger(claims.userId) || claims.userId <= 0 ||
      !Number.isInteger(claims.expiresAt) || claims.expiresAt <= Math.floor(Date.now() / 1000)) {
    return res.status(401).json({ message: 'Invalid or expired authentication token' });
  }

  req.auth = { userId: claims.userId };
  return next();
}

async function requireAdmin(req, res, next) {
  try {
    const [rows] = await pool.execute('SELECT role FROM users WHERE id = ? LIMIT 1', [req.auth.userId]);
    if (!rows.length || rows[0].role !== 'admin') {
      return res.status(403).json({ message: 'Administrator access required' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { issueToken, authenticate, requireAdmin };