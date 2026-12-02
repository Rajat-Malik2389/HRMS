import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarCheck, CalendarDays, ClipboardList, LogIn, LogOut, Users } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner, StatCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCheckInOut } from '../hooks/useCheckInOut';
import { formatDate, LEAVE_LABEL, shortDay } from '../lib/format';
import type { DashboardData } from '../types';

const SCOPE_LABEL = { company: 'Company overview', team: 'Your team', self: 'Your summary' };

export const DashboardPage = () => {
  const { user } = useAuth();
  const { checkIn, checkOut } = useCheckInOut();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get<DashboardData>('/dashboard')).data,
  });

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />;

  const { stats, me, scope } = data;
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <>
      <PageHeader
        title={`${greeting}, ${user?.name.split(' ')[0]}`}
        subtitle={`${SCOPE_LABEL[scope]} · ${formatDate(data.today)}`}
        actions={
          // Today's attendance action: check in → check out → done.
          !me.checkedIn ? (
            <Button onClick={() => checkIn.mutate()} loading={checkIn.isPending}>
              <LogIn className="h-4 w-4" /> Check in
            </Button>
          ) : !me.checkedOut ? (
            <Button variant="secondary" onClick={() => checkOut.mutate()} loading={checkOut.isPending}>
              <LogOut className="h-4 w-4" /> Check out
            </Button>
          ) : (
            <Badge tone="green">Day complete</Badge>
          )
        }
      />

      {/* Stat tiles. Employees see personal numbers; others see team/company numbers. */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {scope === 'self' ? (
          <>
            <StatCard label="Days present this month" value={me.daysPresentThisMonth} icon={<CalendarCheck className="h-5 w-5" />} tone="green" />
            <StatCard label="Casual leave left" value={me.leaveBalance?.casual ?? 0} icon={<CalendarDays className="h-5 w-5" />} />
            <StatCard label="Sick leave left" value={me.leaveBalance?.sick ?? 0} icon={<CalendarDays className="h-5 w-5" />} tone="amber" />
            <StatCard label="Earned leave left" value={me.leaveBalance?.earned ?? 0} icon={<CalendarDays className="h-5 w-5" />} tone="rose" />
          </>
        ) : (
          <>
            <StatCard label={scope === 'team' ? 'Team size' : 'Active employees'} value={stats.headcount} icon={<Users className="h-5 w-5" />} />
            <StatCard label="Present today" value={stats.presentToday} icon={<CalendarCheck className="h-5 w-5" />} tone="green" />
            <StatCard label="On leave today" value={stats.onLeaveToday} icon={<CalendarDays className="h-5 w-5" />} tone="amber" />
            <Link to="/leaves?tab=approvals" className="rounded-2xl focus-visible:outline-2 focus-visible:outline-indigo-500">
              <StatCard label="Pending approvals" value={stats.pendingApprovals} icon={<ClipboardList className="h-5 w-5" />} tone="rose" />
            </Link>
          </>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900">Attendance — last 7 days</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.attendanceTrend.map((d) => ({ ...d, day: shortDay(d.date) }))} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={28} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="present" name="Full day" stackId="a" fill="#4f46e5" radius={[0, 0, 0, 0]} />
                <Bar dataKey="halfDay" name="Half day" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900">Upcoming leave</h2>
          {data.upcomingLeaves.length === 0 ? (
            <EmptyState title="No upcoming leave" />
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {data.upcomingLeaves.map((l) => (
                <li key={l._id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{l.employee.name}</p>
                    <p className="text-xs text-slate-500">
                      {formatDate(l.startDate)}
                      {l.endDate !== l.startDate && ` – ${formatDate(l.endDate)}`}
                    </p>
                  </div>
                  <Badge tone="indigo">{LEAVE_LABEL[l.type]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {scope !== 'self' && data.departments.length > 0 && (
        <Card className="mt-6 p-5">
          <h2 className="text-sm font-semibold text-slate-900">Headcount by department</h2>
          <div className="mt-4 space-y-3">
            {data.departments.map((d) => (
              <div key={d.name}>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-700">{d.name}</span>
                  <span className="font-medium text-slate-900">{d.count}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-slate-100">
                  <div className="h-2 rounded-full bg-indigo-500" style={{ width: `${(d.count / stats.headcount) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
};
