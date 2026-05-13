const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const escapeHtml = require('escape-html');

const allowedRoles = new Set(['auditor', 'client']);
const adminRoles = new Set(['auditor', 'client', 'admin']);
const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || 2);

function sanitizeText(value, maxLength = 1000) {
  return escapeHtml(String(value ?? '').trim().slice(0, maxLength));
}

function normalizeRole(role, allowAdmin = false) {
  const value = String(role || '').toLowerCase();
  const roles = allowAdmin ? adminRoles : allowedRoles;
  return roles.has(value) ? value : null;
}

function validateCaptcha(req, res, next) {
  const expected = req.session.captcha;
  const received = String(req.body.captcha || '').trim().toLowerCase();

  delete req.session.captcha;

  if (!expected || expected !== received) {
    return res.status(400).json({ error: 'Перевірка captcha не пройдена.' });
  }

  return next();
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfSecret) {
    req.session.csrfSecret = crypto.randomBytes(32).toString('hex');
  }

  req.csrfToken = () => req.session.csrfSecret;

  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return next();
  }

  const provided = req.get('csrf-token')
    || req.get('x-csrf-token')
    || req.body?._csrf
    || req.query?._csrf;

  if (!provided || !safeCompare(provided, req.session.csrfSecret)) {
    return res.status(403).json({ error: 'CSRF-токен відсутній або некоректний.' });
  }

  return next();
}

function safeCompare(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, path.join(process.cwd(), 'uploads')),
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9_.-]/g, '_');
    cb(null, `${Date.now()}-${cryptoRandom()}-${safeName}`);
  }
});

function cryptoRandom() {
  return crypto.randomBytes(6).toString('hex');
}

const uploadPdf = multer({
  storage,
  limits: { fileSize: maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isPdf = ext === '.pdf' && file.mimetype === 'application/pdf';
    cb(isPdf ? null : new Error('Дозволено завантажувати лише PDF-файли.'), isPdf);
  }
});

function verifyPdfMagic(req, res, next) {
  if (!req.file) return res.status(400).json({ error: 'Потрібно вибрати PDF-файл.' });

  const fd = fs.openSync(req.file.path, 'r');
  const buffer = Buffer.alloc(4);
  fs.readSync(fd, buffer, 0, 4, 0);
  fs.closeSync(fd);

  if (buffer.toString() !== '%PDF') {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ error: 'Завантажений файл не є коректним PDF.' });
  }

  return next();
}

module.exports = {
  sanitizeText,
  normalizeRole,
  validateCaptcha,
  csrfProtection,
  uploadPdf,
  verifyPdfMagic,
  maxUploadMb
};
