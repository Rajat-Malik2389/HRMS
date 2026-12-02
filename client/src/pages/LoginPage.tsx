import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { errorMessage } from '../api/client';
import { Button, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const schema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
type FormValues = z.infer<typeof schema>;

/** Demo accounts created by `npm run seed` — one click fills the form. */
const DEMO = [
  { role: 'Admin', email: 'admin@hrms.dev' },
  { role: 'HR', email: 'hr@hrms.dev' },
  { role: 'Manager', email: 'manager@hrms.dev' },
  { role: 'Employee', email: 'employee@hrms.dev' },
];

export const LoginPage = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, setValue, formState } = useForm<FormValues>({ resolver: zodResolver(schema) });

  if (user) return <Navigate to="/" replace />;

  const onSubmit = async ({ email, password }: FormValues) => {
    setSubmitting(true);
    try {
      await login(email, password);
      // Go back to the page the user originally asked for.
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-indigo-600 p-12 text-white lg:flex">
        <div className="flex items-center gap-2 text-lg font-bold">
          <img src="/favicon.svg" alt="" className="h-8 w-8 rounded-lg ring-2 ring-white/30" /> PeoplePortal
        </div>
        <div>
          <h2 className="text-3xl font-semibold leading-tight">Attendance, leave and payroll in one place.</h2>
          <p className="mt-3 max-w-md text-indigo-100">
            Check in from anywhere, apply for leave in seconds and download your payslip whenever you need it.
          </p>
        </div>
        <p className="text-sm text-indigo-200">MongoDB · Express · React · Node.js</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold text-slate-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Use your work email and password.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            <Input label="Email" type="email" autoComplete="email" {...register('email')} error={formState.errors.email?.message} />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
              error={formState.errors.password?.message}
            />
            <Button type="submit" className="w-full" loading={submitting}>
              Sign in
            </Button>
          </form>

          <div className="mt-8 rounded-xl border border-dashed border-slate-300 p-4">
            <p className="text-xs font-medium text-slate-600">Demo accounts (password: Password@123)</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {DEMO.map((d) => (
                <button
                  key={d.email}
                  type="button"
                  onClick={() => {
                    setValue('email', d.email);
                    setValue('password', 'Password@123');
                  }}
                  className="rounded-lg bg-slate-100 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  {d.role}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
