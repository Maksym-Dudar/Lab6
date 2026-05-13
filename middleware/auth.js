const crypto = require('crypto');
const { findUserById } = require('../models/store');

const authCookieName = 'energy_audit_token';

function getTokenSecret() {
  return process.env.AUTH_TOKEN_SECRET || process.env.SESSION_SECRET || 'dev-only-change-this-secret';
}

function getTokenLifetimeMs() {
  return 1000 * 60 * 60 * 2;
}

function attachAuthUser(req, _res, next) {
  const token = parseCookies(req.headers.cookie || '')[authCookieName];
  if (!token) {
    req.user = null;
    return next();
  }

  const payload = verifyAuthToken(token);
  if (!payload?.sub) {
    req.user = null;
    return next();
  }

  const user = findUserById(payload.sub);
  req.user = user || null;
  return next();
}

function isAuthenticated(req, res, next) {
  if (req.user) return next();
  return res.status(401).json({ error: 'Потрібна автентифікація.' });
}

function hasRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Потрібна автентифікація.' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Недостатньо прав доступу.' });
    }

    return next();
  };
}

function issueAuthCookie(res, user) {
  const maxAge = getTokenLifetimeMs();
  const token = createAuthToken(user, maxAge);

  res.cookie(authCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge,
    path: '/'
  });

  return token;
}

function clearAuthCookie(res) {
  res.clearCookie(authCookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/'
  });
}

function createAuthToken(user, maxAge) {
  const expiresAt = Date.now() + maxAge;
  const payload = {
    sub: user.id,
    role: user.role,
    exp: expiresAt
  };

  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signValue(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

function verifyAuthToken(token) {
  const [encodedPayload, signature] = String(token || '').split('.');
  if (!encodedPayload || !signature) return null;
  if (!timingSafeEqual(signature, signValue(encodedPayload))) return null;

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (!payload?.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function signValue(value) {
  return crypto
    .createHmac('sha256', getTokenSecret())
    .update(value)
    .digest('base64url');
}

function parseCookies(header) {
  return header
    .split(';')
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .reduce((cookies, chunk) => {
      const index = chunk.indexOf('=');
      if (index === -1) return cookies;
      const key = chunk.slice(0, index);
      const value = chunk.slice(index + 1);
      cookies[key] = decodeURIComponent(value);
      return cookies;
    }, {});
}

function base64UrlEncode(value) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function base64UrlDecode(value) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function timingSafeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

module.exports = {
  attachAuthUser,
  isAuthenticated,
  hasRole,
  issueAuthCookie,
  clearAuthCookie
};
