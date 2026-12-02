import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authorize, currentUser } from '../../middleware/auth.js';
import { input, validate } from '../../middleware/validate.js';
import { nextEmployeeCode } from '../../models/Counter.js';
import { Department } from '../../models/Department.js';
import { ROLES, User, type Role } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { DATE_RE } from '../../utils/dates.js';
import { assertCanAccess, visibleEmployeeIds } from '../../utils/scope.js';

export const employeesRouter = Router();

// ---------- Validation schemas ----------

const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid id');
const money = z.coerce.number().min(0, 'Amount cannot be negative').max(10_000_000);

const salarySchema = z.object({ basic: money, hra: money, allowances: money });

const baseEmployeeSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  role: z.enum(ROLES).default('employee'),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s-]{7,14}$/, 'Enter a valid phone number')
    .optional()
    .or(z.literal('')),
  designation: z.string().trim().max(80).default(''),
  department: objectId,
  // Empty string from a form means "no manager".
  manager: objectId.optional().or(z.literal('')).transform((v) => v || undefined),
  dateOfJoining: z.string().regex(DATE_RE, 'Use YYYY-MM-DD'),
  salary: salarySchema.default({ basic: 0, hra: 0, allowances: 0 }),
});

const createEmployeeSchema = baseEmployeeSchema.extend({
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const updateEmployeeSchema = baseEmployeeSchema.partial().extend({
  // Optional password reset by HR/admin.
  password: z.string().min(8, 'Password must be at least 8 characters').optional(),
  leaveBalance: z
    .object({ casual: z.coerce.number().min(0), sick: z.coerce.number().min(0), earned: z.coerce.number().min(0) })
    .optional(),
});

const listQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  department: objectId.optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(['active', 'inactive', 'all']).default('active'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------- Helpers ----------

/** Escapes user text before using it inside a RegExp (so "a.b" does not match "axb"). */
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** HR can manage everyone except admins, and cannot create new admins. */
const assertCanManageRole = (callerRole: Role, targetRole: Role) => {
  if (callerRole === 'hr' && targetRole === 'admin') throw AppError.forbidden('HR cannot manage admin accounts');
};

/** Checks that the department and manager referenced in the form really exist. */
const assertReferences = async (data: { department?: string; manager?: string }, selfId?: string) => {
  if (data.department && !(await Department.exists({ _id: data.department }))) {
    throw AppError.badRequest('Department does not exist');
  }
  if (data.manager) {
    if (data.manager === selfId) throw AppError.badRequest('An employee cannot be their own manager');
    const manager = await User.findById(data.manager).select('role status').lean();
    if (!manager || manager.status !== 'active') throw AppError.badRequest('Manager not found or inactive');
    if (manager.role === 'employee') throw AppError.badRequest('Reporting manager must have the manager, HR or admin role');
  }
};

const populateRefs = [
  { path: 'department', select: 'name' },
  { path: 'manager', select: 'name email employeeCode' },
];

// ---------- Routes ----------

/**
 * GET /api/employees — paginated, searchable list.
 * Admin/HR see everyone; managers see only their team.
 */
employeesRouter.get('/', authorize('admin', 'hr', 'manager'), validate(listQuerySchema, 'query'), async (req, res) => {
  const q = input<z.infer<typeof listQuerySchema>>(res, 'query');
  const visible = await visibleEmployeeIds(currentUser(req));

  const filter: Record<string, unknown> = {};
  if (visible) filter._id = { $in: visible };
  if (q.status !== 'all') filter.status = q.status;
  if (q.department) filter.department = q.department;
  if (q.role) filter.role = q.role;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { employeeCode: rx }, { designation: rx }];
  }

  // Run the page query and the total count in parallel.
  const [employees, total] = await Promise.all([
    User.find(filter)
      .populate(populateRefs)
      .sort({ employeeCode: 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    User.countDocuments(filter),
  ]);

  res.json({ employees, total, page: q.page, pages: Math.max(Math.ceil(total / q.limit), 1) });
});

/**
 * GET /api/employees/options — small {id, name} list for dropdowns
 * (choosing a manager, filtering attendance by employee...).
 */
employeesRouter.get('/options', authorize('admin', 'hr', 'manager'), async (req, res) => {
  const visible = await visibleEmployeeIds(currentUser(req));
  const filter: Record<string, unknown> = { status: 'active' };
  if (visible) filter._id = { $in: visible };
  const options = await User.find(filter).select('name employeeCode role').sort({ name: 1 }).lean();
  res.json({ options });
});

/** GET /api/employees/:id — anyone can see their own profile; managers their team. */
employeesRouter.get('/:id', async (req, res) => {
  await assertCanAccess(currentUser(req), req.params.id);
  const employee = await User.findById(req.params.id).populate(populateRefs);
  if (!employee) throw AppError.notFound('Employee');
  res.json({ employee });
});

/** POST /api/employees — add a new employee (admin/HR). */
employeesRouter.post('/', authorize('admin', 'hr'), validate(createEmployeeSchema), async (req, res) => {
  const data = input<z.infer<typeof createEmployeeSchema>>(res);
  assertCanManageRole(currentUser(req).role, data.role);
  await assertReferences(data);

  const employee = await User.create({ ...data, phone: data.phone || undefined, employeeCode: await nextEmployeeCode() });
  await employee.populate(populateRefs);
  res.status(201).json({ employee });
});

/** PATCH /api/employees/:id — edit details, salary, leave balance or reset password. */
employeesRouter.patch('/:id', authorize('admin', 'hr'), validate(updateEmployeeSchema), async (req, res) => {
  const data = input<z.infer<typeof updateEmployeeSchema>>(res);
  const caller = currentUser(req);

  const employee = await User.findById(req.params.id);
  if (!employee) throw AppError.notFound('Employee');

  assertCanManageRole(caller.role, employee.role); // existing role
  if (data.role) assertCanManageRole(caller.role, data.role); // new role
  if (caller.id === String(employee._id) && data.role && data.role !== employee.role) {
    throw AppError.badRequest('You cannot change your own role');
  }
  await assertReferences(data, String(employee._id));

  const { password, ...fields } = data;
  employee.set({ ...fields, phone: fields.phone === '' ? undefined : fields.phone });
  if (password) {
    employee.password = password; // re-hashed by the pre-save hook
    employee.tokenVersion += 1; // sign the employee out everywhere
  }
  await employee.save();
  await employee.populate(populateRefs);
  res.json({ employee });
});

/**
 * PATCH /api/employees/:id/status — activate / deactivate.
 * We never hard-delete employees: their attendance and payslips must stay for records.
 */
employeesRouter.patch(
  '/:id/status',
  authorize('admin', 'hr'),
  validate(z.object({ status: z.enum(['active', 'inactive']) })),
  async (req, res) => {
    const caller = currentUser(req);
    if (caller.id === req.params.id) throw AppError.badRequest('You cannot change your own status');

    const employee = await User.findById(req.params.id);
    if (!employee) throw AppError.notFound('Employee');
    assertCanManageRole(caller.role, employee.role);

    employee.status = input<{ status: 'active' | 'inactive' }>(res).status;
    if (employee.status === 'inactive') employee.tokenVersion += 1; // end their sessions
    await employee.save();
    res.json({ employee });
  },
);
