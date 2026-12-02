import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { api, errorMessage, setAccessToken } from '../api/client';
import { Badge, Button, Card, Input, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDate, initials, inr, ROLE_LABEL } from '../lib/format';

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z
      .string()
      .min(8, 'At least 8 characters')
      .regex(/[A-Za-z]/, 'Must contain a letter')
      .regex(/\d/, 'Must contain a number'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] });
type PasswordValues = z.infer<typeof passwordSchema>;

export const ProfilePage = () => {
  const { user, setUser } = useAuth();
  const { register, handleSubmit, reset, formState } = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema) });

  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }: PasswordValues) => api.patch('/auth/password', { currentPassword, newPassword }),
    onSuccess: ({ data }) => {
      // The server signs out other devices and returns a fresh session for this one.
      setAccessToken(data.accessToken);
      setUser(data.user);
      reset();
      toast.success('Password changed. Other devices have been signed out.');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (!user) return null;
  const details: [string, string][] = [
    ['Employee code', user.employeeCode],
    ['Email', user.email],
    ['Phone', user.phone || '—'],
    ['Department', user.department?.name ?? '—'],
    ['Reporting manager', user.manager?.name ?? '—'],
    ['Date of joining', formatDate(user.dateOfJoining)],
  ];
  const gross = user.salary.basic + user.salary.hra + user.salary.allowances;

  return (
    <>
      <PageHeader title="My profile" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-lg font-semibold text-white">{initials(user.name)}</span>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{user.name}</h2>
              <p className="text-sm text-slate-500">
                {user.designation || '—'} · <Badge tone="indigo">{ROLE_LABEL[user.role]}</Badge>
              </p>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-medium text-slate-500">{label}</dt>
                <dd className="mt-0.5 text-sm text-slate-900">{value}</dd>
              </div>
            ))}
            <div>
              <dt className="text-xs font-medium text-slate-500">Monthly gross salary</dt>
              <dd className="mt-0.5 text-sm text-slate-900">{gross ? inr(gross) : '—'}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-6">
          <h2 className="font-semibold text-slate-900">Change password</h2>
          <form onSubmit={handleSubmit((v) => change.mutate(v))} className="mt-4 space-y-4" noValidate>
            <Input label="Current password" type="password" autoComplete="current-password" {...register('currentPassword')} error={formState.errors.currentPassword?.message} />
            <Input label="New password" type="password" autoComplete="new-password" {...register('newPassword')} error={formState.errors.newPassword?.message} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" {...register('confirmPassword')} error={formState.errors.confirmPassword?.message} />
            <Button type="submit" className="w-full" loading={change.isPending}>
              Update password
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
};
