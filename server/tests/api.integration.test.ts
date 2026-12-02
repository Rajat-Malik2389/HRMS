/**
 * End-to-end API tests against a real MongoDB.
 * They run only when MONGODB_TEST_URI is set (GitHub Actions starts a MongoDB
 * service for this). Locally:
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017/hrms_test npm test
 *
 * ⚠️ The test database is wiped before the run.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { nextEmployeeCode } from '../src/models/Counter.js';
import { Department } from '../src/models/Department.js';
import { User } from '../src/models/User.js';
import { addDays, isWeekend, todayIn } from '../src/utils/dates.js';

const uri = process.env.MONGODB_TEST_URI;
const app = createApp();
const PASSWORD = 'Password@123';

/** Next weekday at least `minDays` from today, so leave dates are valid. */
const nextWeekday = (minDays: number) => {
  let d = addDays(todayIn('Asia/Kolkata'), minDays);
  while (isWeekend(d)) d = addDays(d, 1);
  return d;
};

const login = async (email: string) => {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return { token: res.body.accessToken as string, cookie: res.headers['set-cookie'] as unknown as string[] };
};

describe.skipIf(!uri)('HRMS API (integration)', () => {
  let ids: Record<'admin' | 'hr' | 'manager' | 'employee' | 'other' | 'dept', string>;
  let tokens: Record<'admin' | 'hr' | 'manager' | 'employee' | 'other', string>;

  beforeAll(async () => {
    await mongoose.connect(uri!);
    await mongoose.connection.dropDatabase();
    await User.init(); // make sure unique indexes exist before the tests

    const dept = await Department.create({ name: 'Engineering' });
    const make = async (email: string, role: 'admin' | 'hr' | 'manager' | 'employee', manager?: mongoose.Types.ObjectId) =>
      User.create({
        employeeCode: await nextEmployeeCode(),
        name: email.split('@')[0],
        email,
        password: PASSWORD,
        role,
        department: dept._id,
        manager,
        dateOfJoining: '2024-01-01',
        salary: { basic: 30000, hra: 12000, allowances: 6000 },
      });
    const admin = await make('admin@test.dev', 'admin');
    const hr = await make('hr@test.dev', 'hr', admin._id);
    const manager = await make('manager@test.dev', 'manager', admin._id);
    const employee = await make('employee@test.dev', 'employee', manager._id);
    const other = await make('other@test.dev', 'employee', hr._id); // not in the manager's team

    ids = {
      admin: String(admin._id),
      hr: String(hr._id),
      manager: String(manager._id),
      employee: String(employee._id),
      other: String(other._id),
      dept: String(dept._id),
    };
    tokens = {
      admin: (await login('admin@test.dev')).token,
      hr: (await login('hr@test.dev')).token,
      manager: (await login('manager@test.dev')).token,
      employee: (await login('employee@test.dev')).token,
      other: (await login('other@test.dev')).token,
    };
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const as = (who: keyof typeof tokens) => ({ Authorization: `Bearer ${tokens[who]}` });

  describe('auth', () => {
    it('rejects a wrong password with a generic message', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'admin@test.dev', password: 'wrong-pass' });
      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('never returns the password hash', async () => {
      const res = await request(app).get('/api/auth/me').set(as('employee'));
      expect(res.status).toBe(200);
      expect(res.body.user.password).toBeUndefined();
      expect(res.body.user.email).toBe('employee@test.dev');
    });

    it('issues a new access token from the refresh cookie, and logout revokes it', async () => {
      const { cookie, token } = await login('hr@test.dev');
      const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', cookie);
      expect(refreshed.status).toBe(200);
      expect(refreshed.body.accessToken).toBeTruthy();

      await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`).expect(204);
      const afterLogout = await request(app).post('/api/auth/refresh').set('Cookie', cookie);
      expect(afterLogout.status).toBe(401);
      tokens.hr = (await login('hr@test.dev')).token; // log back in for later tests
    });
  });

  describe('employees and RBAC', () => {
    it('lets HR create an employee with an auto-generated code', async () => {
      const res = await request(app)
        .post('/api/employees')
        .set(as('hr'))
        .send({
          name: 'New Joiner',
          email: 'new@test.dev',
          password: PASSWORD,
          department: ids.dept,
          manager: ids.manager,
          dateOfJoining: '2026-01-15',
          designation: 'Intern',
        });
      expect(res.status).toBe(201);
      expect(res.body.employee.employeeCode).toMatch(/^EMP\d{4}$/);
      expect(res.body.employee.leaveBalance).toEqual({ casual: 12, sick: 8, earned: 15 });
    });

    it('rejects a duplicate email with 409', async () => {
      const res = await request(app)
        .post('/api/employees')
        .set(as('hr'))
        .send({ name: 'Dup', email: 'employee@test.dev', password: PASSWORD, department: ids.dept, dateOfJoining: '2026-01-01' });
      expect(res.status).toBe(409);
    });

    it('does not let HR create an admin', async () => {
      const res = await request(app)
        .post('/api/employees')
        .set(as('hr'))
        .send({ name: 'Boss', email: 'boss@test.dev', password: PASSWORD, role: 'admin', department: ids.dept, dateOfJoining: '2026-01-01' });
      expect(res.status).toBe(403);
    });

    it('blocks employees from the employee list', async () => {
      await request(app).get('/api/employees').set(as('employee')).expect(403);
    });

    it('shows managers only their own team', async () => {
      const res = await request(app).get('/api/employees').set(as('manager'));
      expect(res.status).toBe(200);
      const emails = res.body.employees.map((e: { email: string }) => e.email);
      expect(emails).toContain('employee@test.dev');
      expect(emails).not.toContain('other@test.dev');
    });

    it("blocks reading another employee's profile", async () => {
      await request(app).get(`/api/employees/${ids.other}`).set(as('employee')).expect(403);
    });
  });

  describe('attendance', () => {
    it('allows one check-in per day and computes the day on check-out', async () => {
      await request(app).post('/api/attendance/check-out').set(as('employee')).expect(400); // not checked in yet
      await request(app).post('/api/attendance/check-in').set(as('employee')).expect(201);
      await request(app).post('/api/attendance/check-in').set(as('employee')).expect(409);

      const out = await request(app).post('/api/attendance/check-out').set(as('employee'));
      expect(out.status).toBe(200);
      expect(out.body.record.status).toBe('half-day'); // worked only a few milliseconds
      await request(app).post('/api/attendance/check-out').set(as('employee')).expect(409);
    });

    it("hides other employees' attendance", async () => {
      const res = await request(app).get('/api/attendance').query({ employee: ids.other }).set(as('employee'));
      expect(res.status).toBe(403);
    });
  });

  describe('leave workflow', () => {
    let leaveId: string;
    const start = nextWeekday(10);

    it('applies for leave and counts working days only', async () => {
      const res = await request(app)
        .post('/api/leaves')
        .set(as('employee'))
        .send({ type: 'casual', startDate: start, endDate: start, reason: 'Family function' });
      expect(res.status).toBe(201);
      expect(res.body.leave.days).toBe(1);
      expect(res.body.leave.status).toBe('pending');
      leaveId = res.body.leave._id;
    });

    it('rejects overlapping requests', async () => {
      const res = await request(app)
        .post('/api/leaves')
        .set(as('employee'))
        .send({ type: 'sick', startDate: start, endDate: start, reason: 'Overlap' });
      expect(res.status).toBe(409);
    });

    it('rejects requests larger than the balance', async () => {
      const far = nextWeekday(40);
      const res = await request(app)
        .post('/api/leaves')
        .set(as('employee'))
        .send({ type: 'sick', startDate: far, endDate: addDays(far, 30), reason: 'Too long' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Not enough sick leave/);
    });

    it('does not let a manager decide leave for someone outside their team', async () => {
      const day = nextWeekday(20);
      const other = await request(app)
        .post('/api/leaves')
        .set(as('other'))
        .send({ type: 'casual', startDate: day, endDate: day, reason: 'Personal work' });
      await request(app)
        .patch(`/api/leaves/${other.body.leave._id}/decision`)
        .set(as('manager'))
        .send({ decision: 'approved' })
        .expect(403);
    });

    it('lets the reporting manager approve and deducts the balance once', async () => {
      const res = await request(app)
        .patch(`/api/leaves/${leaveId}/decision`)
        .set(as('manager'))
        .send({ decision: 'approved', note: 'Enjoy' });
      expect(res.status).toBe(200);
      expect(res.body.leave.status).toBe('approved');

      // A second decision on the same request is rejected.
      await request(app)
        .patch(`/api/leaves/${leaveId}/decision`)
        .set(as('hr'))
        .send({ decision: 'rejected' })
        .expect(409);

      const mine = await request(app).get('/api/leaves/mine').set(as('employee'));
      expect(mine.body.balance.casual).toBe(11);
    });

    it('refunds the balance when an approved future leave is cancelled', async () => {
      const res = await request(app).patch(`/api/leaves/${leaveId}/cancel`).set(as('employee'));
      expect(res.status).toBe(200);
      expect(res.body.leave.status).toBe('cancelled');
      const mine = await request(app).get('/api/leaves/mine').set(as('employee'));
      expect(mine.body.balance.casual).toBe(12);
    });

    it('does not let employees approve their own leave', async () => {
      const day = nextWeekday(25);
      const own = await request(app)
        .post('/api/leaves')
        .set(as('manager'))
        .send({ type: 'casual', startDate: day, endDate: day, reason: 'Own leave' });
      await request(app).patch(`/api/leaves/${own.body.leave._id}/decision`).set(as('manager')).send({ decision: 'approved' }).expect(403);
    });
  });

  describe('payroll', () => {
    it('generates payslips, lets employees download only their own PDF', async () => {
      const gen = await request(app).post('/api/payroll/generate').set(as('hr')).send({ month: '2026-11' });
      expect(gen.status).toBe(200);
      expect(gen.body.generated).toBeGreaterThanOrEqual(5);

      await request(app).post('/api/payroll/generate').set(as('employee')).send({ month: '2026-11' }).expect(403);

      const mine = await request(app).get('/api/payroll').query({ month: '2026-11' }).set(as('employee'));
      expect(mine.body.payslips).toHaveLength(1);
      const slip = mine.body.payslips[0];
      expect(slip.gross).toBe(48000);
      expect(slip.netPay).toBe(48000 - 1800 - 200);

      const pdf = await request(app).get(`/api/payroll/${slip._id}/pdf`).set(as('employee'));
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');

      const others = await request(app).get('/api/payroll').query({ month: '2026-11' }).set(as('other'));
      await request(app).get(`/api/payroll/${others.body.payslips[0]._id}/pdf`).set(as('employee')).expect(403);
    });

    it('regenerating payroll updates instead of duplicating', async () => {
      await request(app).post('/api/payroll/generate').set(as('hr')).send({ month: '2026-11' }).expect(200);
      const all = await request(app).get('/api/payroll').query({ month: '2026-11' }).set(as('hr'));
      const codes = all.body.payslips.map((p: { employee: { employeeCode: string } }) => p.employee.employeeCode);
      expect(new Set(codes).size).toBe(codes.length);
    });
  });

  describe('dashboard', () => {
    it('returns company scope for HR and self scope for employees', async () => {
      const hr = await request(app).get('/api/dashboard').set(as('hr'));
      expect(hr.body.scope).toBe('company');
      expect(hr.body.stats.headcount).toBeGreaterThanOrEqual(6);
      expect(hr.body.attendanceTrend).toHaveLength(7);

      const emp = await request(app).get('/api/dashboard').set(as('employee'));
      expect(emp.body.scope).toBe('self');
      expect(emp.body.stats.headcount).toBe(1);
      expect(emp.body.me.checkedIn).toBe(true);
    });
  });
});
