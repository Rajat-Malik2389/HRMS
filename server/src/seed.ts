/**
 * Fills the database with demo data so the app can be tried immediately:
 *   npm run seed
 *
 * ⚠️ It DELETES all existing HRMS data in the database first.
 * All demo users share the password "Password@123".
 */
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { Attendance } from './models/Attendance.js';
import { Department } from './models/Department.js';
import { Leave } from './models/Leave.js';
import { Payslip } from './models/Payslip.js';
import { User, type Role } from './models/User.js';
import { nextEmployeeCode } from './models/Counter.js';
import { addDays, countWorkingDays, isWeekend, todayIn } from './utils/dates.js';

const PASSWORD = 'Password@123';

const run = async () => {
  if (env.NODE_ENV === 'production') throw new Error('Refusing to seed a production database');
  await connectDB(env.MONGODB_URI);

  // Start from a clean database (including the employee code counter).
  await mongoose.connection.dropDatabase();
  await Promise.all([User.init(), Attendance.init(), Leave.init(), Payslip.init(), Department.init()]); // rebuild indexes

  const [engineering, design, hr, sales] = await Department.create([
    { name: 'Engineering', description: 'Product development' },
    { name: 'Design', description: 'UI/UX and brand' },
    { name: 'Human Resources', description: 'People operations' },
    { name: 'Sales', description: 'Revenue and partnerships' },
  ]);

  // Users are created one by one (not insertMany) so the password hashing hook runs.
  const make = async (
    name: string,
    email: string,
    role: Role,
    department: mongoose.Types.ObjectId,
    designation: string,
    salary: { basic: number; hra: number; allowances: number },
    manager?: mongoose.Types.ObjectId,
  ) =>
    User.create({
      employeeCode: await nextEmployeeCode(),
      name,
      email,
      password: PASSWORD,
      role,
      department,
      designation,
      salary,
      manager,
      phone: '+91 98765 43210',
      dateOfJoining: '2024-04-01',
    });

  const admin = await make('Aarav Sharma', 'admin@hrms.dev', 'admin', engineering!._id, 'CTO', { basic: 90000, hra: 36000, allowances: 24000 });
  const hrUser = await make('Neha Gupta', 'hr@hrms.dev', 'hr', hr!._id, 'HR Manager', { basic: 45000, hra: 18000, allowances: 9000 }, admin._id);
  const manager = await make('Rohan Verma', 'manager@hrms.dev', 'manager', engineering!._id, 'Engineering Manager', { basic: 70000, hra: 28000, allowances: 14000 }, admin._id);
  const employees = await Promise.all([
    make('Priya Singh', 'employee@hrms.dev', 'employee', engineering!._id, 'Frontend Developer', { basic: 30000, hra: 12000, allowances: 6000 }, manager._id),
    make('Karan Mehta', 'karan@hrms.dev', 'employee', engineering!._id, 'Backend Developer', { basic: 32000, hra: 12800, allowances: 6400 }, manager._id),
    make('Ananya Iyer', 'ananya@hrms.dev', 'employee', design!._id, 'UI Designer', { basic: 28000, hra: 11200, allowances: 5600 }, manager._id),
    make('Vikram Rao', 'vikram@hrms.dev', 'employee', sales!._id, 'Sales Executive', { basic: 22000, hra: 8800, allowances: 4400 }, hrUser._id),
  ]);
  const everyone = [admin, hrUser, manager, ...employees];

  // Attendance for the last 14 days (weekdays only), with a few gaps and short days.
  const today = todayIn(env.TIME_ZONE);
  const records = [];
  for (let i = 14; i >= 1; i--) {
    const date = addDays(today, -i);
    if (isWeekend(date)) continue;
    for (const [idx, user] of everyone.entries()) {
      if ((i + idx) % 7 === 0) continue; // occasional absence
      const checkIn = new Date(`${date}T09:${String(10 + idx * 3).padStart(2, '0')}:00+05:30`);
      const hours = (i + idx) % 5 === 0 ? 4.5 : 8.5; // some half days
      const checkOut = new Date(checkIn.getTime() + hours * 3600_000);
      const workMinutes = Math.round(hours * 60);
      records.push({ employee: user._id, date, checkIn, checkOut, workMinutes, status: hours >= 6 ? 'present' : 'half-day' });
    }
  }
  await Attendance.insertMany(records);

  // A few leave requests in different states.
  const nextMon = (() => {
    let d = addDays(today, 7);
    while (isWeekend(d)) d = addDays(d, 1);
    return d;
  })();
  const priya = employees[0]!;
  const karan = employees[1]!;
  await Leave.create([
    { employee: priya._id, type: 'casual', startDate: nextMon, endDate: addDays(nextMon, 1), days: countWorkingDays(nextMon, addDays(nextMon, 1)), reason: 'Family function in Jaipur' },
    { employee: karan._id, type: 'sick', startDate: addDays(today, 2), endDate: addDays(today, 2), days: Math.max(countWorkingDays(addDays(today, 2), addDays(today, 2)), 1), reason: 'Doctor appointment' },
    { employee: employees[2]!._id, type: 'earned', startDate: addDays(today, -10), endDate: addDays(today, -9), days: countWorkingDays(addDays(today, -10), addDays(today, -9)) || 1, reason: 'Short trip', status: 'approved', decidedBy: manager._id, decidedAt: new Date() },
  ]);

  console.log('\n✅ Demo data created. Log in with any of these (password: Password@123):');
  console.table(everyone.map((u) => ({ role: u.role, email: u.email, name: u.name })));
  await disconnectDB();
};

run().catch(async (err) => {
  console.error('❌ Seeding failed:', err);
  await disconnectDB();
  process.exit(1);
});
