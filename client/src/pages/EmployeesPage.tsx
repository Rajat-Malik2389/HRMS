import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pencil, Plus, Search } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, Select, Spinner, Table, Td, Th, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useDebounce } from '../hooks/useDebounce';
import { formatDate, inr, ROLE_LABEL, todayISO } from '../lib/format';
import type { Department, Employee, Ref, Role } from '../types';

interface ListResponse {
  employees: Employee[];
  total: number;
  page: number;
  pages: number;
}

export const EmployeesPage = () => {
  const { hasRole, user } = useAuth();
  const canEdit = hasRole('admin', 'hr');
  // The server enforces the same rules; hiding the buttons just avoids actions that would fail.
  // HR cannot edit admins, and nobody can deactivate their own account.
  const canEditRow = (e: Employee) => user?.role === 'admin' || e.role !== 'admin';
  const canToggleRow = (e: Employee) => canEditRow(e) && e._id !== user?._id;
  const queryClient = useQueryClient();

  // Filters. Search is debounced so we don't call the API on every keystroke.
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 300);

  // undefined = closed, null = "add new", Employee = "edit this one"
  const [editing, setEditing] = useState<Employee | null | undefined>(undefined);

  const params = { search: debouncedSearch || undefined, department: department || undefined, status, page };
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['employees', params],
    queryFn: async () => (await api.get<ListResponse>('/employees', { params })).data,
    placeholderData: keepPreviousData, // keep the old page visible while the next one loads
  });

  const { data: departments } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get<{ departments: Department[] }>('/departments')).data.departments,
  });

  const toggleStatus = useMutation({
    mutationFn: (e: Employee) => api.patch(`/employees/${e._id}/status`, { status: e.status === 'active' ? 'inactive' : 'active' }),
    onSuccess: () => {
      toast.success('Status updated');
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader
        title="Employees"
        subtitle={data ? `${data.total} ${status === 'all' ? '' : status} employee${data.total === 1 ? '' : 's'}` : undefined}
        actions={
          canEdit && (
            <Button onClick={() => setEditing(null)}>
              <Plus className="h-4 w-4" /> Add employee
            </Button>
          )
        }
      />

      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-200 p-4">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, code or designation"
              aria-label="Search employees"
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <select
            aria-label="Filter by department"
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All departments</option>
            {departments?.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="all">All</option>
          </select>
        </div>

        {isLoading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
        ) : !data?.employees.length ? (
          <EmptyState title="No employees found" description="Try a different search or filter." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Employee</Th>
                <Th>Department</Th>
                <Th>Role</Th>
                <Th>Manager</Th>
                <Th>Joined</Th>
                <Th>Status</Th>
                {canEdit && <Th className="text-right">Actions</Th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.employees.map((e) => (
                <tr key={e._id} className="hover:bg-slate-50/60">
                  <Td>
                    <p className="font-medium text-slate-900">{e.name}</p>
                    <p className="text-xs text-slate-500">
                      {e.employeeCode} · {e.designation || '—'}
                    </p>
                  </Td>
                  <Td>{e.department?.name ?? '—'}</Td>
                  <Td>
                    <Badge tone={e.role === 'employee' ? 'gray' : 'indigo'}>{ROLE_LABEL[e.role]}</Badge>
                  </Td>
                  <Td>{e.manager?.name ?? '—'}</Td>
                  <Td>{formatDate(e.dateOfJoining)}</Td>
                  <Td>
                    <Badge tone={statusTone(e.status)}>{e.status}</Badge>
                  </Td>
                  {canEdit && (
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        {canEditRow(e) && (
                        <Button variant="ghost" size="sm" onClick={() => setEditing(e)} aria-label={`Edit ${e.name}`}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        )}
                        {canToggleRow(e) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleStatus.mutate(e)}
                          disabled={toggleStatus.isPending}
                          className={e.status === 'active' ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-700 hover:bg-emerald-50'}
                        >
                          {e.status === 'active' ? 'Deactivate' : 'Activate'}
                        </Button>
                        )}
                      </div>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}

        {data && data.pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <span>
              Page {data.page} of {data.pages}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      {editing !== undefined && <EmployeeForm employee={editing} departments={departments ?? []} onClose={() => setEditing(undefined)} />}
    </>
  );
};

// ---------- Add / edit form ----------

const money = z.coerce.number<string>().min(0, 'Cannot be negative');

const formSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().email('Enter a valid email'),
  // Required when adding; optional (reset) when editing — checked in onSubmit.
  password: z.string().refine((v) => v === '' || v.length >= 8, 'At least 8 characters'),
  role: z.enum(['admin', 'hr', 'manager', 'employee']),
  phone: z.string().trim(),
  designation: z.string().trim(),
  department: z.string().min(1, 'Choose a department'),
  manager: z.string(),
  dateOfJoining: z.string().min(1, 'Choose a date'),
  basic: money,
  hra: money,
  allowances: money,
});
type FormInput = z.input<typeof formSchema>;
type FormOutput = z.output<typeof formSchema>;

const EmployeeForm = ({ employee, departments, onClose }: { employee: Employee | null; departments: Department[]; onClose: () => void }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isNew = employee === null;

  const { data: managers } = useQuery({
    queryKey: ['employee-options'],
    queryFn: async () => (await api.get<{ options: (Ref & { role: Role })[] }>('/employees/options')).data.options,
  });

  const { register, handleSubmit, setError, formState } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: employee?.name ?? '',
      email: employee?.email ?? '',
      password: '',
      role: employee?.role ?? 'employee',
      phone: employee?.phone ?? '',
      designation: employee?.designation ?? '',
      department: employee?.department?._id ?? '',
      manager: employee?.manager?._id ?? '',
      dateOfJoining: employee?.dateOfJoining ?? todayISO(),
      basic: String(employee?.salary.basic ?? 0),
      hra: String(employee?.salary.hra ?? 0),
      allowances: String(employee?.salary.allowances ?? 0),
    },
  });

  const save = useMutation({
    mutationFn: (v: FormOutput) => {
      const body = {
        name: v.name,
        email: v.email,
        role: v.role,
        phone: v.phone,
        designation: v.designation,
        department: v.department,
        manager: v.manager,
        dateOfJoining: v.dateOfJoining,
        salary: { basic: v.basic, hra: v.hra, allowances: v.allowances },
        ...(v.password ? { password: v.password } : {}),
      };
      return isNew ? api.post('/employees', body) : api.patch(`/employees/${employee._id}`, body);
    },
    onSuccess: () => {
      toast.success(isNew ? 'Employee added' : 'Employee updated');
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['employee-options'] });
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const onSubmit = (values: FormOutput) => {
    if (isNew && !values.password) {
      setError('password', { message: 'Set an initial password' });
      return;
    }
    save.mutate(values);
  };

  const errors = formState.errors;
  // HR cannot create or promote admins (the API enforces this too).
  const roleOptions = (['employee', 'manager', 'hr', 'admin'] as const).filter((r) => r !== 'admin' || user?.role === 'admin');

  return (
    <Modal title={isNew ? 'Add employee' : `Edit ${employee.name}`} onClose={onClose} wide>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Personal details</legend>
          <Input label="Full name" {...register('name')} error={errors.name?.message} />
          <Input label="Work email" type="email" {...register('email')} error={errors.email?.message} />
          <Input label="Phone" {...register('phone')} error={errors.phone?.message} placeholder="+91 98765 43210" />
          <Input
            label={isNew ? 'Initial password' : 'Reset password'}
            type="password"
            autoComplete="new-password"
            {...register('password')}
            error={errors.password?.message}
            hint={isNew ? 'The employee can change it after logging in.' : 'Leave empty to keep the current password.'}
          />
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Job</legend>
          <Input label="Designation" {...register('designation')} placeholder="e.g. Frontend Developer" />
          <Select label="Role (access level)" {...register('role')}>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
          <Select label="Department" {...register('department')} error={errors.department?.message}>
            <option value="">Choose…</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name}
              </option>
            ))}
          </Select>
          <Select label="Reporting manager" {...register('manager')}>
            <option value="">None</option>
            {managers
              ?.filter((m) => m.role !== 'employee' && m._id !== employee?._id)
              .map((m) => (
                <option key={m._id} value={m._id}>
                  {m.name} ({ROLE_LABEL[m.role]})
                </option>
              ))}
          </Select>
          <Input label="Date of joining" type="date" {...register('dateOfJoining')} error={errors.dateOfJoining?.message} />
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold text-slate-900">Monthly salary (₹)</legend>
          <Input label="Basic" type="number" min={0} {...register('basic')} error={errors.basic?.message} />
          <Input label="HRA" type="number" min={0} {...register('hra')} error={errors.hra?.message} />
          <Input label="Other allowances" type="number" min={0} {...register('allowances')} error={errors.allowances?.message} />
        </fieldset>
        {!isNew && <p className="text-xs text-slate-500">Current gross: {inr(employee.salary.basic + employee.salary.hra + employee.salary.allowances)}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {isNew ? 'Add employee' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
