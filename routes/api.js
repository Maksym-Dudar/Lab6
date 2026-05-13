const express = require('express');
const bcrypt = require('bcrypt');
const fs = require('fs');
const { body, param, validationResult } = require('express-validator');
const {
  users,
  auditLog,
  safeUser,
  findUserByEmail,
  findUserById,
  createUser,
  updateUserRole,
  deleteUser,
  addReport,
  getReportsFor,
  findReportById,
  addEnergyReading,
  getEnergyReadingsFor,
  addUploadedReport,
  logAction
} = require('../models/store');
const { isAuthenticated, hasRole } = require('../middleware/auth');
const { sanitizeText, normalizeRole, uploadPdf, verifyPdfMagic } = require('../middleware/security');
const {
  buildAuditReportPdf,
  reportPdfFilename,
  attachmentDisposition
} = require('../services/pdfReport');

const router = express.Router();

function rejectInvalid(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ errors: errors.array() });
    return true;
  }
  return false;
}

function canReadReport(user, report) {
  return user.role !== 'client' || report.clientId === user.id;
}

router.get('/me', isAuthenticated, (req, res) => {
  res.json({ user: safeUser(req.user) });
});

router.post('/energy/consumption',
  isAuthenticated,
  hasRole('auditor', 'admin'),
  body('clientEmail').isEmail().normalizeEmail(),
  body('buildingName').trim().isLength({ min: 2, max: 120 }).escape(),
  body('period').trim().isLength({ min: 4, max: 40 }).escape(),
  body('kwh').isFloat({ min: 0 }),
  body('notes').optional({ checkFalsy: true }).trim().isLength({ max: 500 }).escape(),
  (req, res) => {
    if (rejectInvalid(req, res)) return;
    const client = findUserByEmail(req.body.clientEmail);
    if (!client || client.role !== 'client') return res.status(404).json({ error: 'Клієнта не знайдено.' });

    const reading = addEnergyReading({
      clientId: client.id,
      clientEmail: client.email,
      buildingName: sanitizeText(req.body.buildingName, 120),
      period: sanitizeText(req.body.period, 40),
      kwh: Number(req.body.kwh),
      notes: sanitizeText(req.body.notes, 500),
      createdBy: req.user.id
    });

    logAction(req.user, 'energy.create', { readingId: reading.id, clientId: client.id });
    res.status(201).json({ message: 'Дані енергоспоживання збережено.', reading });
  }
);

router.get('/energy/consumption', isAuthenticated, hasRole('client', 'auditor', 'admin'), (req, res) => {
  res.json({ readings: getEnergyReadingsFor(req.user) });
});

router.post('/audit/report',
  isAuthenticated,
  hasRole('auditor'),
  body('clientEmail').isEmail().normalizeEmail(),
  body('buildingName').trim().isLength({ min: 2, max: 120 }).escape(),
  body('period').trim().isLength({ min: 4, max: 40 }).escape(),
  body('energyKwh').isFloat({ min: 0 }),
  body('summary').trim().isLength({ min: 10, max: 2000 }).escape(),
  body('recommendations').trim().isLength({ min: 10, max: 2000 }).escape(),
  (req, res) => {
    if (rejectInvalid(req, res)) return;
    const client = findUserByEmail(req.body.clientEmail);
    if (!client || client.role !== 'client') return res.status(404).json({ error: 'Клієнта не знайдено.' });

    const report = addReport({
      auditorId: req.user.id,
      auditorEmail: req.user.email,
      clientId: client.id,
      clientEmail: client.email,
      buildingName: sanitizeText(req.body.buildingName, 120),
      period: sanitizeText(req.body.period, 40),
      energyKwh: Number(req.body.energyKwh),
      summary: sanitizeText(req.body.summary, 2000),
      recommendations: sanitizeText(req.body.recommendations, 2000)
    });

    logAction(req.user, 'report.create', { reportId: report.id, clientId: client.id });
    res.status(201).json({ message: 'Аудиторський звіт створено.', report });
  }
);

router.get('/audit/reports', isAuthenticated, hasRole('client', 'auditor', 'admin'), (req, res) => {
  res.json({ reports: getReportsFor(req.user) });
});

router.get('/audit/reports/:id/pdf',
  isAuthenticated,
  hasRole('client', 'auditor', 'admin'),
  param('id').isString().isLength({ min: 5 }),
  async (req, res, next) => {
    try {
      if (rejectInvalid(req, res)) return;
      const report = findReportById(req.params.id);
      if (!report) return res.status(404).json({ error: 'Звіт не знайдено.' });
      if (!canReadReport(req.user, report)) return res.status(403).json({ error: 'Недостатньо прав доступу.' });

      const pdf = await buildAuditReportPdf(report);
      const filename = reportPdfFilename(report);
      logAction(req.user, 'report.pdf.download', { reportId: report.id });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', pdf.length);
      res.setHeader('Content-Disposition', attachmentDisposition(filename));
      res.send(pdf);
    } catch (error) {
      next(error);
    }
  }
);

router.post('/reports/upload',
  isAuthenticated,
  hasRole('auditor'),
  uploadPdf.single('report'),
  verifyPdfMagic,
  body('clientEmail').isEmail().normalizeEmail(),
  (req, res) => {
    if (rejectInvalid(req, res)) {
      cleanupUploadedFile(req.file);
      return;
    }
    const client = findUserByEmail(req.body.clientEmail);
    if (!client || client.role !== 'client') {
      cleanupUploadedFile(req.file);
      return res.status(404).json({ error: 'Клієнта не знайдено.' });
    }

    const upload = addUploadedReport({
      auditorId: req.user.id,
      clientId: client.id,
      clientEmail: client.email,
      originalName: sanitizeText(req.file.originalname, 180),
      storedName: req.file.filename,
      size: req.file.size,
      mimeType: req.file.mimetype
    });

    logAction(req.user, 'report.upload', { uploadId: upload.id, clientId: client.id });
    res.status(201).json({ message: 'PDF-звіт завантажено.', upload });
  }
);

router.get('/admin/users', isAuthenticated, hasRole('admin'), (_req, res) => {
  res.json({ users: users.map(safeUser) });
});

router.post('/admin/users',
  isAuthenticated,
  hasRole('admin'),
  body('email').isEmail().normalizeEmail(),
  body('password')
    .isLength({ min: 8 })
    .matches(/[A-Z]/)
    .matches(/[0-9]/),
  body('name').trim().isLength({ min: 2, max: 80 }).escape(),
  body('role').custom((value) => Boolean(normalizeRole(value, true))),
  async (req, res, next) => {
    try {
      if (rejectInvalid(req, res)) return;
      if (findUserByEmail(req.body.email)) return res.status(409).json({ error: 'Користувач уже існує.' });

      const rounds = Number(process.env.BCRYPT_ROUNDS || 10);
      const passwordHash = await bcrypt.hash(req.body.password, rounds);
      const role = normalizeRole(req.body.role, true);
      const user = createUser({
        email: req.body.email,
        passwordHash,
        name: sanitizeText(req.body.name, 80),
        role
      });

      logAction(req.user, 'admin.user.create', { targetUserId: user.id, role });
      res.status(201).json({ message: 'Користувача створено.', user: safeUser(user) });
    } catch (error) {
      next(error);
    }
  }
);

router.patch('/admin/users/:id/role',
  isAuthenticated,
  hasRole('admin'),
  param('id').isString().isLength({ min: 5 }),
  body('role').custom((value) => Boolean(normalizeRole(value, true))),
  (req, res) => {
    if (rejectInvalid(req, res)) return;
    const role = normalizeRole(req.body.role, true);
    const user = updateUserRole(req.params.id, role);
    if (!user) return res.status(404).json({ error: 'Користувача не знайдено.' });
    logAction(req.user, 'admin.user.role', { targetUserId: user.id, role });
    res.json({ message: 'Роль оновлено.', user: safeUser(user) });
  }
);

router.delete('/admin/users/:id',
  isAuthenticated,
  hasRole('admin'),
  param('id').isString().isLength({ min: 5 }),
  (req, res) => {
    if (rejectInvalid(req, res)) return;
    if (req.params.id === req.user.id) return res.status(400).json({ error: 'Адміністратор не може видалити власний акаунт.' });
    const target = findUserById(req.params.id);
    if (!target) return res.status(404).json({ error: 'Користувача не знайдено.' });
    deleteUser(target.id);
    logAction(req.user, 'admin.user.delete', { targetUserId: target.id });
    res.json({ message: 'Користувача видалено.' });
  }
);

router.get('/logs', isAuthenticated, hasRole('admin'), (_req, res) => {
  res.json({ logs: auditLog });
});

function cleanupUploadedFile(file) {
  if (file?.path) fs.unlink(file.path, () => {});
}

module.exports = router;
