let csrfToken = "";

async function refreshCsrf() {
  const response = await fetch("/auth/csrf-token");
  const data = await response.json();
  csrfToken = data.csrfToken;
  return csrfToken;
}

async function api(path, options = {}) {
  if (!csrfToken) {
    await refreshCsrf();
  }

  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}), "CSRF-Token": csrfToken }
    : { "Content-Type": "application/json", "CSRF-Token": csrfToken, ...(options.headers || {}) };

  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();

  if (!response.ok) {
    throw new Error(extractMessage(data));
  }

  await refreshCsrf();
  return data;
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function extractMessage(payload) {
  if (!payload) return "Сталася неочікувана помилка.";
  if (typeof payload === "string") return payload;
  if (payload.error) return payload.error;
  if (Array.isArray(payload.errors) && payload.errors.length) {
    return payload.errors
      .map((item) => {
        const fieldName = getFieldLabel(item.path || item.param);
        const message = item.msg || item.message || "Помилка валідації.";
        return fieldName ? `Поле "${fieldName}": ${message}` : message;
      })
      .join("\n");
  }
  if (payload.message) return payload.message;
  return "Сталася неочікувана помилка.";
}

function getFieldLabel(fieldName) {
  const labels = {
    name: "Ім'я",
    email: "Електронна пошта",
    password: "Пароль",
    role: "Роль",
    captcha: "Капча",
    clientEmail: "Електронна пошта клієнта",
    buildingName: "Назва будівлі",
    period: "Період",
    kwh: "кВт·год",
    notes: "Примітки",
    energyKwh: "Споживання, кВт·год",
    summary: "Підсумок",
    recommendations: "Рекомендації",
    report: "PDF-файл"
  };

  return labels[fieldName] || fieldName || "";
}

function notify(message) {
  window.alert(message);
}

function bindForm(id, handler, options = {}) {
  const form = document.getElementById(id);
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
      const result = await handler(form);
      if (options.successMessage) {
        notify(options.successMessage(result));
      }
      if (options.resetForm) {
        form.reset();
      }
      if (options.afterSuccess) {
        await options.afterSuccess(result, form);
      }
    } catch (error) {
      notify(error.message || "Сталася неочікувана помилка.");
      if (options.afterError) {
        await options.afterError(error, form);
      }
    }
  });
}

async function loadCaptcha() {
  const box = document.getElementById("captchaBox");
  if (!box) return;

  const response = await fetch(`/auth/captcha?ts=${Date.now()}`);
  box.innerHTML = await response.text();
}

function renderReports(reports) {
  const container = document.getElementById("reportsList");
  if (!container) return;

  if (!reports.length) {
    container.innerHTML = '<div class="report-card"><h3>Звітів поки немає</h3><p>Створіть звіт як аудитор або увійдіть як клієнт, якому вже призначено аудит.</p></div>';
    return;
  }

  container.innerHTML = reports.map((report) => `
    <article class="report-card">
      <h3>${escapeHtml(report.buildingName)}</h3>
      <p><strong>Період:</strong> ${escapeHtml(report.period)}</p>
      <p><strong>Клієнт:</strong> ${escapeHtml(report.clientEmail)}</p>
      <p><strong>Аудитор:</strong> ${escapeHtml(report.auditorEmail)}</p>
      <p><strong>Споживання:</strong> ${report.energyKwh} кВт·год</p>
      <p><strong>Підсумок:</strong> ${escapeHtml(report.summary)}</p>
      <div class="inline-actions">
        <a class="button" href="/api/audit/reports/${encodeURIComponent(report.id)}/pdf">Завантажити PDF</a>
      </div>
    </article>
  `).join("");
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function initReportsPage() {
  const reportsList = document.getElementById("reportsList");
  if (!reportsList) return;

  try {
    const response = await fetch("/api/audit/reports");
    const data = await response.json();
    if (!response.ok) {
      throw new Error(extractMessage(data));
    }
    renderReports(data.reports || []);
  } catch (error) {
    notify(error.message || "Не вдалося завантажити звіти.");
  }
}

async function init() {
  await refreshCsrf();
  await loadCaptcha();

  bindForm("registerForm", (form) => api("/auth/register", {
    method: "POST",
    body: JSON.stringify(formData(form))
  }), {
    successMessage: (result) => result.message || "Реєстрація успішна.",
    afterSuccess: async () => {
      window.location.href = "/";
    },
    afterError: async () => {
      await loadCaptcha();
    }
  });

  bindForm("loginForm", (form) => api("/auth/login", {
    method: "POST",
    body: JSON.stringify(formData(form))
  }), {
    successMessage: (result) => result.message || "Вхід успішний.",
    afterSuccess: async () => {
      window.location.href = "/";
    }
  });

  bindForm("energyForm", (form) => api("/api/energy/consumption", {
    method: "POST",
    body: JSON.stringify(formData(form))
  }), {
    successMessage: (result) => result.message || "Дані енергоспоживання збережено.",
    resetForm: true
  });

  bindForm("reportForm", (form) => api("/api/audit/report", {
    method: "POST",
    body: JSON.stringify(formData(form))
  }), {
    successMessage: (result) => result.message || "Аудиторський звіт створено.",
    resetForm: true
  });

  bindForm("uploadForm", (form) => api("/api/reports/upload", {
    method: "POST",
    body: new FormData(form)
  }), {
    successMessage: (result) => result.message || "PDF-звіт завантажено.",
    resetForm: true
  });

  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    try {
      const result = await api("/auth/logout", { method: "POST", body: "{}" });
      notify(result.message || "Вихід успішний.");
      window.location.href = "/";
    } catch (error) {
      notify(error.message || "Не вдалося вийти з системи.");
    }
  });

  document.getElementById("refreshCaptcha")?.addEventListener("click", loadCaptcha);

  await initReportsPage();
}

document.addEventListener("DOMContentLoaded", init);
