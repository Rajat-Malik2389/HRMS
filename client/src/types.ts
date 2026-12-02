/** Shapes of the JSON returned by the API. Kept in one place for the whole app. */

export type Role = 'admin' | 'hr' | 'manager' | 'employee';
export type LeaveType = 'casual' | 'sick' | 'earned' | 'unpaid';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface Ref {
  _id: string;
  name: string;
  email?: string;
  employeeCode?: string;
}

export interface LeaveBalance {
  casual: number;
  sick: number;
  earned: number;
}

export interface Salary {
  basic: number;
  hra: number;
  allowances: number;
}

export interface Employee {
  _id: string;
  employeeCode: string;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  designation: string;
  department?: { _id: string; name: string } | null;
  manager?: Ref | null;
  dateOfJoining: string;
  status: 'active' | 'inactive';
  salary: Salary;
  leaveBalance: LeaveBalance;
}

export interface Department {
  _id: string;
  name: string;
  description: string;
  employeeCount: number;
}

export interface AttendanceRecord {
  _id: string;
  employee: Ref | string;
  date: string;
  checkIn: string;
  checkOut?: string;
  workMinutes: number;
  status: 'present' | 'half-day';
}

export interface Leave {
  _id: string;
  employee: Ref;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  decidedBy?: Ref;
  decidedAt?: string;
  decisionNote?: string;
  createdAt: string;
}

export interface Payslip {
  _id: string;
  employee: Ref;
  month: string;
  earnings: Salary;
  gross: number;
  deductions: { pf: number; professionalTax: number; lop: number };
  totalDeductions: number;
  netPay: number;
  workingDays: number;
  lopDays: number;
  emailedAt?: string;
}

export interface DashboardData {
  scope: 'company' | 'team' | 'self';
  today: string;
  stats: { headcount: number; presentToday: number; onLeaveToday: number; pendingApprovals: number };
  attendanceTrend: { date: string; present: number; halfDay: number }[];
  departments: { name: string; count: number }[];
  upcomingLeaves: Leave[];
  me: { leaveBalance?: LeaveBalance; checkedIn: boolean; checkedOut: boolean; daysPresentThisMonth: number };
}
