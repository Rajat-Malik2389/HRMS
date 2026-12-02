import { Router } from 'express';
import { z } from 'zod';
import { authorize } from '../../middleware/auth.js';
import { input, validate } from '../../middleware/validate.js';
import { Department } from '../../models/Department.js';
import { User } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';

export const departmentsRouter = Router();

const departmentSchema = z.object({
  name: z.string().trim().min(2, 'Department name must be at least 2 characters').max(60),
  description: z.string().trim().max(300).optional().default(''),
});

/** GET /api/departments — list with employee count (everyone can read). */
departmentsRouter.get('/', async (_req, res) => {
  // One aggregation instead of N count queries: join active users per department.
  const departments = await Department.aggregate([
    { $sort: { name: 1 } },
    {
      $lookup: {
        from: 'users',
        let: { deptId: '$_id' },
        pipeline: [{ $match: { $expr: { $eq: ['$department', '$$deptId'] }, status: 'active' } }, { $count: 'n' }],
        as: 'count',
      },
    },
    { $addFields: { employeeCount: { $ifNull: [{ $first: '$count.n' }, 0] } } },
    { $project: { count: 0, __v: 0 } },
  ]);
  res.json({ departments });
});

/** POST /api/departments */
departmentsRouter.post('/', authorize('admin', 'hr'), validate(departmentSchema), async (_req, res) => {
  const department = await Department.create(input<z.infer<typeof departmentSchema>>(res));
  res.status(201).json({ department });
});

/** PATCH /api/departments/:id */
departmentsRouter.patch('/:id', authorize('admin', 'hr'), validate(departmentSchema.partial()), async (req, res) => {
  const department = await Department.findByIdAndUpdate(req.params.id, input(res), { new: true, runValidators: true });
  if (!department) throw AppError.notFound('Department');
  res.json({ department });
});

/** DELETE /api/departments/:id — only allowed when no employee is assigned to it. */
departmentsRouter.delete('/:id', authorize('admin', 'hr'), async (req, res) => {
  const assigned = await User.countDocuments({ department: req.params.id });
  if (assigned > 0) {
    throw AppError.conflict(`Move the ${assigned} employee(s) in this department to another department first`);
  }
  const deleted = await Department.findByIdAndDelete(req.params.id);
  if (!deleted) throw AppError.notFound('Department');
  res.status(204).end();
});
