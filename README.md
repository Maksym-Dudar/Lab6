# Variant 7: Secure Energy Audit Portal

This project implements the practical work requirements for variant 7: a secure portal for energy audits of commercial buildings.

## Features

- PassportJS local authentication with sessions.
- Roles: `auditor`, `client`, `admin`.
- Registration for auditors and clients with captcha.
- bcrypt password hashing.
- CSRF protection for mutating forms and API requests.
- XSS protection through validation, escaping, Helmet CSP and PDF string escaping.
- Secure PDF upload: MIME and extension filter, max size limit, random stored name, magic-byte validation.
- Rate limiting for login: 5 attempts per 15 minutes by default.
- RBAC protected API endpoints.
- In-memory data store for a self-contained lab demo.

## Run

```bash
npm install
cp .env.example .env
npm start
```

Open `http://localhost:3000`.

Default admin account:

```text
admin@audit.local / AdminPass123
```

Change it in `.env` before production-like demos.

## Required Endpoints

| Method | URL | Roles | Protection | Description |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | public | CSRF, captcha, validation, bcrypt | Register `auditor` or `client` |
| POST | `/auth/login` | public | CSRF, PassportJS, rate limit | Login |
| POST | `/auth/logout` | authenticated | CSRF, session destroy | Logout |
| POST | `/api/audit/report` | auditor | CSRF, auth, RBAC, validation, XSS escaping | Create audit report |
| GET | `/api/audit/reports` | client, auditor, admin | auth, RBAC | Client sees own reports, auditor/admin see all |
| GET | `/api/audit/reports/:id/pdf` | client, auditor, admin | auth, RBAC, PDF escaping | Download safe generated PDF |
| POST | `/api/reports/upload` | auditor | CSRF, auth, RBAC, PDF upload security | Upload PDF report |

## Extra Endpoints

| Method | URL | Roles | Description |
| --- | --- | --- | --- |
| POST | `/api/energy/consumption` | auditor, admin | Save building energy consumption reading |
| GET | `/api/energy/consumption` | client, auditor, admin | Client sees own readings, auditor/admin see all |
| GET | `/api/admin/users` | admin | List users |
| POST | `/api/admin/users` | admin | Create a user |
| PATCH | `/api/admin/users/:id/role` | admin | Change user role |
| DELETE | `/api/admin/users/:id` | admin | Delete user |
| GET | `/api/logs` | admin | Audit log |

## Curl Flow

CSRF is session-based, so keep cookies and send the token with each mutating request.

```bash
curl -c cookies.txt http://localhost:3000/auth/csrf-token
curl -b cookies.txt http://localhost:3000/auth/captcha > captcha.svg
```

Read the captcha image, then register:

```bash
TOKEN="paste-token-here"
curl -b cookies.txt -c cookies.txt -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -H "CSRF-Token: $TOKEN" \
  -d '{"name":"Client One","email":"client@example.com","password":"Client123","role":"client","captcha":"paste-captcha"}'
```

For browser testing, the included forms fetch CSRF tokens automatically.
