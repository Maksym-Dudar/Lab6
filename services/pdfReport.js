const fs = require('fs');
const PDFDocument = require('pdfkit');

const FONT_CANDIDATES = [
  process.env.PDF_FONT_PATH,
  '/Library/Fonts/Arial Unicode.ttf',
  '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf'
].filter(Boolean);

function buildAuditReportPdf(report) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      bufferPages: true,
      info: {
        Title: `Звіт з енергоаудиту ${plain(report.id)}`,
        Author: plain(report.auditorEmail),
        Subject: plain(report.buildingName),
        Keywords: 'energy audit, report, pdf'
      }
    });

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    const fontPath = findFont();
    if (fontPath) {
      doc.registerFont('ReportRegular', fontPath);
      doc.font('ReportRegular');
    } else {
      doc.font('Helvetica');
    }

    drawReport(doc, report);
    addPageNumbers(doc);
    doc.end();
  });
}

function drawReport(doc, report) {
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const accent = '#2563eb';
  const text = '#1f2937';
  const muted = '#6b7280';
  const panel = '#f8fafc';
  const line = '#dbe3ef';

  doc.rect(0, 0, doc.page.width, 92).fill('#eef4ff');
  doc.rect(0, 0, 8, 92).fill(accent);
  doc.fillColor(accent).fontSize(10).text('Портал енергоаудиту', 48, 32, {
    width: contentWidth,
    characterSpacing: 0
  });
  doc.fillColor(text).fontSize(24).text('Звіт з енергоаудиту', 48, 48, {
    width: contentWidth,
    characterSpacing: 0
  });

  doc.y = 122;
  drawMetaGrid(doc, [
    ['ID звіту', report.id],
    ['Дата формування', formatDate(new Date())],
    ['Будівля', report.buildingName],
    ['Період', report.period],
    ['Клієнт', report.clientEmail],
    ['Аудитор', report.auditorEmail],
    ['Споживання', `${formatNumber(report.energyKwh)} кВт·год`]
  ], { panel, line, text, muted });

  section(doc, 'Підсумок аудиту', report.summary, { text, accent, line });
  section(doc, 'Рекомендації', report.recommendations, { text, accent, line });
}

function drawMetaGrid(doc, rows, colors) {
  const x = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const labelWidth = 126;
  const rowHeight = 28;
  const paddingX = 14;
  const top = doc.y;

  doc.roundedRect(x, top, width, rows.length * rowHeight + 16, 6).fill(colors.panel);
  doc.y = top + 8;

  rows.forEach(([label, value], index) => {
    ensureSpace(doc, rowHeight + 20);
    const rowY = doc.y;

    if (index > 0) {
      doc.strokeColor(colors.line).lineWidth(0.6).moveTo(x + paddingX, rowY - 5).lineTo(x + width - paddingX, rowY - 5).stroke();
    }

    doc.fillColor(colors.muted).fontSize(9).text(label, x + paddingX, rowY, {
      width: labelWidth,
      characterSpacing: 0
    });
    doc.fillColor(colors.text).fontSize(10.5).text(plain(value), x + paddingX + labelWidth, rowY, {
      width: width - labelWidth - paddingX * 2,
      characterSpacing: 0
    });
    doc.y = rowY + rowHeight;
  });

  doc.y += 20;
}

function section(doc, title, body, colors) {
  ensureSpace(doc, 120);
  const x = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc.strokeColor(colors.line).lineWidth(1).moveTo(x, doc.y).lineTo(x + width, doc.y).stroke();
  doc.moveDown(0.9);
  doc.fillColor(colors.accent).fontSize(13).text(title, {
    width,
    characterSpacing: 0
  });
  doc.moveDown(0.45);
  doc.fillColor(colors.text).fontSize(11).lineGap(4).text(plain(body), {
    width,
    align: 'justify',
    characterSpacing: 0
  });
  doc.moveDown(1.2);
}

function addPageNumbers(doc) {
  const pages = doc.bufferedPageRange();
  for (let index = pages.start; index < pages.start + pages.count; index += 1) {
    doc.switchToPage(index);
    const label = `Сторінка ${index + 1} з ${pages.count}`;
    doc.fontSize(8).fillColor('#6b7280').text(label, doc.page.margins.left, doc.page.height - 34, {
      width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
      align: 'right',
      characterSpacing: 0
    });
  }
}

function ensureSpace(doc, height) {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + height > bottom) {
    doc.addPage();
  }
}

function findFont() {
  return FONT_CANDIDATES.find((fontPath) => fs.existsSync(fontPath));
}

function formatDate(date) {
  return new Intl.DateTimeFormat('uk-UA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function formatNumber(value) {
  return new Intl.NumberFormat('uk-UA', {
    maximumFractionDigits: 2
  }).format(Number(value) || 0);
}

function plain(value) {
  let text = String(value ?? '');
  for (let i = 0; i < 3; i += 1) {
    const decoded = text
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    if (decoded === text) break;
    text = decoded;
  }
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
}

function reportPdfFilename(report) {
  const base = [plain(report.buildingName), plain(report.period)]
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .replace(/[^a-zа-яіїєґ0-9]+/giu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return `${base || plain(report.id) || 'audit-report'}.pdf`;
}

function attachmentDisposition(filename) {
  let fallback = filename
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/[^a-zA-Z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'audit-report.pdf';

  if (!/[a-zA-Z0-9]/.test(fallback) || fallback === '.pdf') {
    fallback = 'audit-report.pdf';
  }

  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

module.exports = {
  buildAuditReportPdf,
  reportPdfFilename,
  attachmentDisposition
};
