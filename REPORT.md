# Звіт до практичної роботи №6

## Титульна сторінка

- Дисципліна: Основи веб-програмування
- Тема: Безпека веб-додатків
- Варіант: 7
- Об'єкт: Портал енергоаудиту будівель
- Студент: ____________________
- Група: ____________________
- Викладач: ____________________
- Дата виконання: ____________________

## Мета роботи

Реалізувати захищений веб-додаток з автентифікацією, авторизацією, роботою з сесіями, CSRF-захистом, XSS-захистом, captcha для реєстрації та безпечним завантаженням PDF-звітів.

## Теоретична частина

Об'єкт автоматизації: комерційні будівлі з системами енергоменеджменту. Система дозволяє аудиторам збирати дані енергоспоживання, створювати аудиторські звіти, клієнтам переглядати власні звіти, а адміністратору керувати користувачами.

Основні загрози:

- XSS у текстових полях звітів.
- CSRF для форм реєстрації, логіну, створення звітів та upload.
- Brute-force атаки на форму логіну.
- Небезпечне завантаження файлів замість PDF.
- Несанкціонований доступ клієнта до чужих звітів.
- Компрометація паролів при зберіганні у відкритому вигляді.

Обрані методи захисту:

- PassportJS Local Strategy для автентифікації.
- `express-session` для сесій з `httpOnly`, `sameSite=lax`, production `secure` cookie.
- bcrypt для хешування паролів.
- RBAC middleware для ролей `auditor`, `client`, `admin`.
- Session-based CSRF token для mutating-запитів.
- Captcha для реєстрації.
- Helmet CSP та escape/sanitize для XSS-захисту.
- Multer upload limits, MIME/extension check, magic-byte `%PDF` check.
- Login rate limiting: 5 спроб за 15 хвилин.

## Опис реалізації

### Архітектура додатку

Технологічний стек:

- Node.js
- Express
- PassportJS
- express-session
- bcrypt
- express-validator
- Helmet
- Multer
- svg-captcha

Структура проєкту:

```text
lab7/
├── config/passport.js
├── middleware/auth.js
├── middleware/security.js
├── models/store.js
├── public/
│   ├── app.js
│   ├── dashboard.html
│   ├── index.html
│   ├── login.html
│   ├── register.html
│   └── styles.css
├── routes/api.js
├── routes/auth.js
├── uploads/.gitkeep
├── server.js
├── package.json
└── README.md
```

### Модель даних

Проєкт використовує in-memory сховище для демонстраційної практичної роботи.

Колекції:

- `users`: користувачі з ролями та bcrypt-хешем пароля.
- `reports`: аудиторські звіти.
- `energyReadings`: записи енергоспоживання.
- `uploadedReports`: метадані завантажених PDF.
- `auditLog`: журнал подій.

Приклад користувача:

```json
{
  "id": "usr_uuid",
  "email": "client@example.com",
  "name": "Client One",
  "role": "client",
  "createdAt": "2026-05-13T13:00:00.000Z"
}
```

### Автентифікація

Файл `config/passport.js` налаштовує Passport Local Strategy. Для входу використовується email та password. Пароль порівнюється через `bcrypt.compare`. У сесію серіалізується тільки `user.id`.

### Авторизація

Файл `middleware/auth.js` містить:

- `isAuthenticated` для перевірки активної сесії.
- `hasRole(...roles)` для RBAC-доступу.

Ролі:

| Роль | Права |
| --- | --- |
| `auditor` | створення звітів, збір даних, upload PDF, перегляд усіх звітів |
| `client` | перегляд тільки власних звітів і власних даних |
| `admin` | керування користувачами, перегляд логів, перегляд усіх звітів |

### Захист від загроз

XSS:

- Вхідні текстові поля проходять `express-validator` та escaping.
- Helmet встановлює CSP.
- PDF-генерація екранує небезпечні символи PDF-рядків.

CSRF:

- Middleware `csrfProtection` створює session token.
- Усі `POST`, `PUT`, `PATCH`, `DELETE` запити мають передати token у заголовку `CSRF-Token`, `X-CSRF-Token`, полі `_csrf` або query `_csrf`.

Captcha:

- `GET /auth/captcha` генерує SVG captcha.
- `POST /auth/register` перевіряє captcha та видаляє її із сесії після спроби.

File upload security:

- Приймається тільки `.pdf` з MIME `application/pdf`.
- Максимальний розмір задається `MAX_UPLOAD_MB`, за замовчуванням 2 MB.
- Після upload перевіряються перші байти файлу: `%PDF`.
- Ім'я файлу очищується та доповнюється випадковим префіксом.

Rate limiting:

- `POST /auth/login` обмежено 5 спробами за 15 хвилин.

## API Endpoints

| Метод | URL | Ролі | Опис | Захист |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | public | Реєстрація auditor/client | CSRF, captcha, validation, bcrypt |
| POST | `/auth/login` | public | Вхід | CSRF, PassportJS, rate limit |
| POST | `/auth/logout` | authenticated | Вихід | CSRF, session destroy |
| GET | `/auth/status` | public | Статус сесії | session |
| POST | `/api/audit/report` | auditor | Створення звіту | CSRF, auth, RBAC, validation, XSS escaping |
| GET | `/api/audit/reports` | client, auditor, admin | Перегляд звітів | auth, RBAC, ownership check |
| GET | `/api/audit/reports/:id/pdf` | client, auditor, admin | Завантаження PDF | auth, RBAC, PDF escaping |
| POST | `/api/reports/upload` | auditor | Upload PDF | CSRF, auth, RBAC, file validation |
| POST | `/api/energy/consumption` | auditor, admin | Додавання даних енергоспоживання | CSRF, auth, RBAC, validation |
| GET | `/api/energy/consumption` | client, auditor, admin | Перегляд даних енергоспоживання | auth, RBAC, ownership check |
| GET | `/api/admin/users` | admin | Список користувачів | auth, RBAC |
| POST | `/api/admin/users` | admin | Створення користувача | CSRF, auth, RBAC, validation, bcrypt |
| PATCH | `/api/admin/users/:id/role` | admin | Зміна ролі | CSRF, auth, RBAC, validation |
| DELETE | `/api/admin/users/:id` | admin | Видалення користувача | CSRF, auth, RBAC |
| GET | `/api/logs` | admin | Журнал подій | auth, RBAC |

## Тестування

Виконані перевірки:

```bash
npm run check
npm audit --omit=dev
```

Результат:

- Синтаксис усіх JS-файлів коректний.
- Production audit: `found 0 vulnerabilities`.

End-to-end smoke-тест:

- Запущено сервер на `PORT=3100`.
- Отримано CSRF token.
- Успішний login seed-адміна.
- Адмін створив auditor та client.
- Auditor створив audit report з XSS-подібним input у назві будівлі.
- Client успішно побачив 1 власний report.

Результат smoke-тесту:

```text
adminLogin: Login successful.
auditorCreate: User created.
clientCreate: User created.
auditorLogin: Login successful.
reportCreate: Audit report created.
clientLogin: Login successful.
clientReports: 1 report(s)
```

## Результати роботи

Було реалізовано повний портал енергоаудиту для варіанту 7 з реєстрацією аудиторів та клієнтів, ролями `auditor`, `client`, `admin`, створенням і переглядом звітів, збором даних енергоспоживання, безпечним upload PDF та адміністративним керуванням користувачами.

## Висновки

У роботі реалізовано типові механізми захисту веб-додатків: автентифікацію, авторизацію, CSRF-захист, XSS-захист, captcha, rate limiting, hashing паролів і перевірку upload-файлів. Отриманий застосунок демонструє практичне використання RBAC і session-based security у Node.js/Express.

## Список використаних джерел

- PassportJS: https://www.passportjs.org
- Express Security Best Practices: https://expressjs.com/en/advanced/best-practice-security.html
- OWASP Top 10: https://owasp.org/www-project-top-ten
- Helmet: https://helmetjs.github.io
- Express Validator: https://express-validator.github.io
- bcrypt: https://www.npmjs.com/package/bcrypt
- Express Rate Limit: https://www.npmjs.com/package/express-rate-limit
