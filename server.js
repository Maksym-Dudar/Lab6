require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const bcrypt = require('bcrypt');
const passport = require('./config/passport');
const { createUser, findUserByEmail, logAction } = require('./models/store');
const { csrfProtection } = require('./middleware/security');
const { attachAuthUser } = require('./middleware/auth');

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https:'],
      fontSrc: ["'self'", 'https:', 'data:'],
      imgSrc: ["'self'", 'data:', 'https:'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  }
}));

app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

app.use(session({
  name: 'energy_audit_sid',
  secret: process.env.SESSION_SECRET || 'dev-only-change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 2
  }
}));

app.use(passport.initialize());
app.use(attachAuthUser);
app.use(csrfProtection);

app.use(express.static(path.join(__dirname, 'public')));
app.use('/auth', require('./routes/auth'));
app.use('/api', require('./routes/api'));

app.get('/health', (_req, res) => res.json({ ok: true }));

app.use((error, _req, res, next) => {
  if (error.message === 'Дозволено завантажувати лише PDF-файли.') {
    return res.status(400).json({ error: error.message });
  }
  if (error.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Завантажений PDF-файл завеликий.' });
  }
  return next(error);
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Внутрішня помилка сервера.' });
});

async function seedAdmin() {
  const email = String(process.env.ADMIN_EMAIL || 'admin@audit.local').toLowerCase();
  if (findUserByEmail(email)) return;

  const password = process.env.ADMIN_PASSWORD || 'AdminPass123';
  const rounds = Number(process.env.BCRYPT_ROUNDS || 10);
  const passwordHash = await bcrypt.hash(password, rounds);
  const admin = createUser({
    email,
    passwordHash,
    name: 'Системний адміністратор',
    role: 'admin'
  });
  logAction(admin, 'system.seed-admin');
}

if (require.main === module) {
  seedAdmin().then(() => {
    app.listen(port, () => {
      console.log(`Портал енергоаудиту запущено на http://localhost:${port}`);
      console.log(`Тестовий адміністратор: ${process.env.ADMIN_EMAIL || 'admin@audit.local'} / ${process.env.ADMIN_PASSWORD || 'AdminPass123'}`);
    });
  }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = app;
