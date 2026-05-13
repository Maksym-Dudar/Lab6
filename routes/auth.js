const express = require('express');
const bcrypt = require('bcrypt');
const passport = require('passport');
const rateLimit = require('express-rate-limit');
const svgCaptcha = require('svg-captcha');
const { body, validationResult } = require('express-validator');
const { createUser, findUserByEmail, safeUser, logAction } = require('../models/store');
const { normalizeRole, validateCaptcha, sanitizeText } = require('../middleware/security');
const { issueAuthCookie, clearAuthCookie } = require('../middleware/auth');

const router = express.Router();
const loginLimitMax = Number(process.env.LOGIN_LIMIT_MAX || 5);
const loginWindowMinutes = Number(process.env.LOGIN_LIMIT_WINDOW_MINUTES || 15);

const loginLimiter = rateLimit({
  windowMs: loginWindowMinutes * 60 * 1000,
  max: loginLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Забагато спроб входу. Спробуйте пізніше.' }
});

router.get('/csrf-token', (req, res) => {
  res.json({ csrfToken: req.csrfToken() });
});

router.get('/captcha', (req, res) => {
  const captcha = svgCaptcha.create({
    size: 5,
    noise: 3,
    color: true,
    background: '#f7f9fc'
  });

  req.session.captcha = captcha.text.toLowerCase();
  res.type('svg').send(captcha.data);
});

router.post('/register',
  validateCaptcha,
  body('email').isEmail().normalizeEmail(),
  body('password')
    .isLength({ min: 8 })
    .matches(/[A-Z]/)
    .matches(/[0-9]/),
  body('name').trim().isLength({ min: 2, max: 80 }).escape(),
  body('role').custom((value) => Boolean(normalizeRole(value))),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const role = normalizeRole(req.body.role);
      const email = req.body.email;
      if (findUserByEmail(email)) return res.status(409).json({ error: 'Користувач уже існує.' });

      const rounds = Number(process.env.BCRYPT_ROUNDS || 10);
      const passwordHash = await bcrypt.hash(req.body.password, rounds);
      const user = createUser({
        email,
        passwordHash,
        name: sanitizeText(req.body.name, 80),
        role
      });

      issueAuthCookie(res, user);
      logAction(user, 'auth.register', { role });
      res.status(201).json({ message: 'Реєстрація успішна. Токен записано в cookie.', user: safeUser(user) });
    } catch (error) {
      next(error);
    }
  }
);

router.post('/login', loginLimiter, (req, res, next) => {
  passport.authenticate('local', (error, user, info) => {
    if (error) return next(error);
    if (!user) return res.status(401).json({ error: info?.message || 'Не вдалося увійти.' });

    issueAuthCookie(res, user);
    logAction(user, 'auth.login');
    return res.json({ message: 'Вхід успішний. Токен записано в cookie.', user: safeUser(user) });
  })(req, res, next);
});

router.post('/logout', (req, res) => {
  const user = req.user;
  clearAuthCookie(res);
  logAction(user, 'auth.logout');
  req.session.destroy(() => {
    res.clearCookie('energy_audit_sid');
    res.json({ message: 'Вихід успішний. Cookie очищено.' });
  });
});

router.get('/status', (req, res) => {
  res.json({ authenticated: Boolean(req.user), user: safeUser(req.user) });
});

module.exports = router;
