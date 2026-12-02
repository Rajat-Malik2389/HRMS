# PeoplePortal — HRMS (MERN + TypeScript)

A Human Resource Management System for small and mid-size companies: employees, departments, attendance, leave approvals and payroll with PDF payslips. Built with **MongoDB, Express, React and Node.js**, in **TypeScript** end to end.

> **Live demo:** _add your link here_ · Demo password for all seeded users: `Password@123`

![Dashboard](docs/dashboard.png)

## Features

| Module | What it does |
| --- | --- |
| **Auth** | JWT access token (15 min, kept in memory) + refresh token in an httpOnly cookie (7 days, rotated). Logout and password change sign the user out of every device. Login attempts are rate-limited. |
| **Roles (RBAC)** | Admin, HR, Manager and Employee. Admin and HR see everyone, a manager sees their direct reports, and an employee sees only their own data. The rule lives in one helper (`utils/scope.ts`). |
| **Employees** | Create, edit, search and filter. Employee codes (`EMP0001`) come from an atomic MongoDB counter. Employees are deactivated, never deleted, so their payroll history stays intact. |
| **Departments** | CRUD with employee counts. A department that still has employees cannot be deleted. |
| **Attendance** | One check-in and one check-out per day, enforced by a unique index. Half or full day is worked out from hours worked. Includes a monthly summary per employee. |
| **Leave** | Apply → manager/HR approves or rejects. Only working days are counted, overlapping requests are blocked, the balance is checked, and it is deducted exactly once even if two approvals arrive together. Cancelling an approved future leave refunds the balance. |
| **Payroll** | Generates all payslips for a month in one `bulkWrite`, with PF, professional tax and loss of pay for unpaid leave. Payslips can be downloaded as PDF or emailed. |
| **Dashboard** | Headcount, present today, on leave today, pending approvals, a 7-day attendance chart and headcount by department, filtered to what each role is allowed to see. |

## Tech stack

- **Backend:** Node.js, Express 5, MongoDB with Mongoose 8, Zod validation, JWT, bcrypt, PDFKit, Nodemailer, Helmet, express-rate-limit
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, TanStack Query, React Hook Form + Zod, Recharts, React Router
- **Testing:** Vitest + Supertest (API integration tests against a real MongoDB), unit tests for payroll and date logic
- **CI:** GitHub Actions with a MongoDB service container

## Project structure

```
hrms/
├── server/
│   └── src/
│       ├── config/        # env validation (Zod), MongoDB connection
│       ├── models/        # Mongoose schemas: User, Department, Attendance, Leave, Payslip, Counter
│       ├── middleware/    # authenticate/authorize, validate, sanitize, error handler
│       ├── modules/       # one folder per feature: routes (+ service for leave and payroll)
│       ├── utils/         # dates, payroll maths, PDF, mailer, access scope
│       ├── app.ts         # Express app (used by the server and the tests)
│       ├── index.ts       # starts the server
│       └── seed.ts        # demo data
└── client/
    └── src/
        ├── api/           # axios instance with automatic token refresh
        ├── context/       # AuthContext
        ├── components/    # Layout, RequireAuth, shared UI
        └── pages/         # Dashboard, Employees, Attendance, Leaves, Payroll, Departments, Profile
```

## Getting started

**Requirements:** Node.js 20+ and a MongoDB database (local MongoDB or a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster).

```bash
# 1. Install everything (root + server + client)
npm install

# 2. Configure the server
cp server/.env.example server/.env
#    → set MONGODB_URI and two long random JWT secrets

# 3. Add demo data (departments, 7 users, attendance, leave)
npm run seed

# 4. Start the API (http://localhost:5000) and the app (http://localhost:5173)
npm run dev
```

### Demo accounts

All use the password `Password@123`.

| Role | Email |
| --- | --- |
| Admin | admin@hrms.dev |
| HR | hr@hrms.dev |
| Manager | manager@hrms.dev |
| Employee | employee@hrms.dev |

## Testing

```bash
npm test                    # unit tests (server + client)

# API integration tests need a MongoDB. ⚠️ The test database is wiped.
MONGODB_TEST_URI=mongodb://127.0.0.1:27017/hrms_test npm test -w server
```

GitHub Actions runs type checks, all tests (with a MongoDB container) and both builds on every push.

## Payroll rules (simplified)

- **Gross** = Basic + HRA + Other allowances
- **PF** = 12% of Basic, with Basic capped at ₹15,000
- **Professional tax** = ₹200 per month when gross is ₹10,000 or more
- **Loss of pay** = (Gross ÷ working days in the month) × approved unpaid leave days
- **Net pay** = Gross − PF − Professional tax − Loss of pay

## API overview

All routes are under `/api`. Every route except login and refresh needs `Authorization: Bearer <token>`.

| Method | Route | Who |
| --- | --- | --- |
| POST | `/auth/login`, `/auth/refresh`, `/auth/logout` | anyone / logged in |
| GET, PATCH | `/auth/me`, `/auth/password` | logged in |
| GET | `/employees`, `/employees/:id` | admin, hr, manager (team only) |
| POST, PATCH | `/employees`, `/employees/:id`, `/employees/:id/status` | admin, hr |
| GET, POST, PATCH, DELETE | `/departments` | read: all · write: admin, hr |
| POST | `/attendance/check-in`, `/attendance/check-out` | self |
| GET | `/attendance`, `/attendance/today`, `/attendance/summary` | scoped by role |
| POST, GET | `/leaves`, `/leaves/mine`, `/leaves/approvals` | self / approvers |
| PATCH | `/leaves/:id/decision`, `/leaves/:id/cancel` | approver / owner |
| POST | `/payroll/generate` | admin, hr |
| GET, POST | `/payroll`, `/payroll/:id/pdf`, `/payroll/:id/email` | scoped by role |
| GET | `/dashboard` | scoped by role |

## Deployment

- **API:** Render or Railway. Set the variables from `server/.env.example`, with `NODE_ENV=production` and `CLIENT_URL` set to the frontend URL.
- **Frontend:** Vercel. Set `VITE_API_URL` to the API URL ending in `/api`. Build command `npm run build -w client`, output directory `client/dist`.
- **Database:** MongoDB Atlas (free M0 cluster).
