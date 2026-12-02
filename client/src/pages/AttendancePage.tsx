import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LogIn, LogOut } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Spinner, Table, Td, Th, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useCheckInOut } from '../hooks/useCheckInOut';
import { currentMonth, formatDate, formatMinutes, formatTime, monthLabel } from '../lib/format';
import type { AttendanceRecord, Ref } from '../types';

type Tab = 'log' | 'summary';

export const AttendancePage = () => {
  const { hasRole } = useAuth();
  const isLead = hasRole('admin', 'hr', 'manager'); // can see other people's attendance
  const [tab, setTab] = useState<Tab>('log');

  return (
    <>
      <PageHeader title="Attendance" subtitle="Check in when you start work and check out when you finish." />
      <TodayCard />

      {isLead && (
        <div className="mt-6 inline-flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Attendance view">
          {(['log', 'summary'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {t === 'log' ? 'Daily log' : 'Monthly summary'}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4">{tab === 'log' ? <AttendanceLog showEmployee={isLead} /> : <MonthlySummary />}</div>
    </>
  );
};

/** Today's status with the check-in / check-out button. */
const TodayCard = () => {
  const { checkIn, checkOut } = useCheckInOut();
  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'today'],
    queryFn: async () => (await api.get<{ record: AttendanceRecord | null }>('/attendance/today')).data.record,
  });

  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <p className="text-sm font-semibold text-slate-900">Today</p>
        {isLoading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : !data ? (
          <p className="text-sm text-slate-500">You have not checked in yet.</p>
        ) : (
          <p className="text-sm text-slate-600">
            In at <strong>{formatTime(data.checkIn)}</strong>
            {data.checkOut ? (
              <>
                {' '}· Out at <strong>{formatTime(data.checkOut)}</strong> · {formatMinutes(data.workMinutes)} worked
              </>
            ) : (
              ' · Currently working'
            )}
          </p>
        )}
      </div>
      {!isLoading &&
        (!data ? (
          <Button onClick={() => checkIn.mutate()} loading={checkIn.isPending}>
            <LogIn className="h-4 w-4" /> Check in
          </Button>
        ) : !data.checkOut ? (
          <Button variant="secondary" onClick={() => checkOut.mutate()} loading={checkOut.isPending}>
            <LogOut className="h-4 w-4" /> Check out
          </Button>
        ) : (
          <Badge tone={statusTone(data.status)}>{data.status === 'present' ? 'Full day' : 'Half day'}</Badge>
        ))}
    </Card>
  );
};

/** Day-by-day records with a date range and (for leads) an employee filter. */
const AttendanceLog = ({ showEmployee }: { showEmployee: boolean }) => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [employee, setEmployee] = useState('');

  const { data: options } = useQuery({
    queryKey: ['employee-options'],
    queryFn: async () => (await api.get<{ options: Ref[] }>('/employees/options')).data.options,
    enabled: showEmployee,
  });

  const params = { from: from || undefined, to: to || undefined, employee: employee || undefined };
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['attendance', 'log', params],
    queryFn: async () => (await api.get<{ records: AttendanceRecord[]; from: string; to: string }>('/attendance', { params })).data,
  });

  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 p-4">
        <label className="text-xs font-medium text-slate-600">
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </label>
        <label className="text-xs font-medium text-slate-600">
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        </label>
        {showEmployee && (
          <label className="text-xs font-medium text-slate-600">
            Employee
            <select value={employee} onChange={(e) => setEmployee(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
              <option value="">Everyone I can see</option>
              {options?.map((o) => (
                <option key={o._id} value={o._id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {data && (
          <p className="ml-auto text-xs text-slate-500">
            Showing {formatDate(data.from)} – {formatDate(data.to)}
          </p>
        )}
      </div>

      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data?.records.length ? (
        <EmptyState title="No attendance records in this period" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Date</Th>
              {showEmployee && <Th>Employee</Th>}
              <Th>Check in</Th>
              <Th>Check out</Th>
              <Th>Worked</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.records.map((r) => (
              <tr key={r._id}>
                <Td>{formatDate(r.date)}</Td>
                {showEmployee && <Td>{typeof r.employee === 'object' ? r.employee.name : '—'}</Td>}
                <Td>{formatTime(r.checkIn)}</Td>
                <Td>{formatTime(r.checkOut)}</Td>
                <Td>{r.checkOut ? formatMinutes(r.workMinutes) : '—'}</Td>
                <Td>
                  <Badge tone={statusTone(r.status)}>{r.checkOut ? r.status : 'working'}</Badge>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
};

interface SummaryRow {
  employee: Ref;
  presentDays: number;
  halfDays: number;
  workMinutes: number;
}

/** Per-employee totals for one month. */
const MonthlySummary = () => {
  const [month, setMonth] = useState(currentMonth());
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['attendance', 'summary', month],
    queryFn: async () => (await api.get<{ summary: SummaryRow[] }>('/attendance/summary', { params: { month } })).data.summary,
  });

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-900">{monthLabel(month)}</p>
        <input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <EmptyState title="No attendance for this month" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Employee</Th>
              <Th>Full days</Th>
              <Th>Half days</Th>
              <Th>Total hours</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((row) => (
              <tr key={row.employee._id}>
                <Td>
                  <span className="font-medium text-slate-900">{row.employee.name}</span>
                  <span className="ml-2 text-xs text-slate-500">{row.employee.employeeCode}</span>
                </Td>
                <Td>{row.presentDays}</Td>
                <Td>{row.halfDays}</Td>
                <Td>{formatMinutes(row.workMinutes)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
};
