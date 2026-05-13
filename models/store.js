const crypto = require('crypto');

const users = [];
const reports = [];
const energyReadings = [];
const uploadedReports = [];
const auditLog = [];

function createId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function safeUser(user) {
  if (!user) return null;
  const { passwordHash, ...publicUser } = user;
  return publicUser;
}

function findUserByEmail(email) {
  return users.find((user) => user.email === String(email).toLowerCase());
}

function findUserById(id) {
  return users.find((user) => user.id === id);
}

function createUser({ email, passwordHash, name, role }) {
  const user = {
    id: createId('usr'),
    email: String(email).toLowerCase(),
    passwordHash,
    name,
    role,
    createdAt: new Date().toISOString()
  };
  users.push(user);
  return user;
}

function updateUserRole(id, role) {
  const user = findUserById(id);
  if (!user) return null;
  user.role = role;
  user.updatedAt = new Date().toISOString();
  return user;
}

function deleteUser(id) {
  const index = users.findIndex((user) => user.id === id);
  if (index === -1) return false;
  users.splice(index, 1);
  return true;
}

function addReport(report) {
  const entry = {
    id: createId('rep'),
    createdAt: new Date().toISOString(),
    ...report
  };
  reports.push(entry);
  return entry;
}

function getReportsFor(user) {
  if (user.role === 'client') {
    return reports.filter((report) => report.clientId === user.id);
  }
  return reports;
}

function findReportById(id) {
  return reports.find((report) => report.id === id);
}

function addEnergyReading(reading) {
  const entry = {
    id: createId('enr'),
    createdAt: new Date().toISOString(),
    ...reading
  };
  energyReadings.push(entry);
  return entry;
}

function getEnergyReadingsFor(user) {
  if (user.role === 'client') {
    return energyReadings.filter((reading) => reading.clientId === user.id);
  }
  return energyReadings;
}

function addUploadedReport(upload) {
  const entry = {
    id: createId('upl'),
    uploadedAt: new Date().toISOString(),
    ...upload
  };
  uploadedReports.push(entry);
  return entry;
}

function logAction(user, action, details = {}) {
  auditLog.push({
    id: createId('log'),
    userId: user?.id || null,
    role: user?.role || 'anonymous',
    action,
    details,
    createdAt: new Date().toISOString()
  });
}

module.exports = {
  users,
  reports,
  uploadedReports,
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
};
