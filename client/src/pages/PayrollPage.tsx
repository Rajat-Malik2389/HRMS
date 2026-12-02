import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, Mail, PlayCircle } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Badge, Button, Card, EmptyState, ErrorState, Modal, PageHeader, Spinner, Table, Td, Th } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { currentMonth, inr, monthLabel } from '../lib/format';
import type { Payslip } from '../types';

/** Previous month is the usual one to run payroll for. */
const lastMonth = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const PayrollPage = () => {
  const { hasRole } = useAuth();
  const isHr = hasRole('admin', 'hr');
  const queryClient = useQueryClient();
  // HR works month by month; employees see their latest payslips.
  const [month, setMonth] = useState(isHr ? lastMonth() : '');
  const [viewing, setViewing] = useState<Payslip | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['payroll', month],
    queryFn: async () => (await api.get<{ payslips: Payslip[]; emailEnabled: boolean }>('/payroll', { params: { month: month || undefined } })).data,
  });

  const generate = useMutation({
    mutationFn: () => api.post<{ generated: number; skipped: number; workingDays: number }>('/payroll/generate', { month }),
    onSuccess: ({ data: r }) => {
      toast.success(`Generated ${r.generated} payslip(s) for ${monthLabel(month)}${r.skipped ? ` · ${r.skipped} skipped (no salary set)` : ''}`);
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const email = useMutation({
    mutationFn: (id: string) => api.post<{ emailEnabled: boolean }>(`/payroll/${id}/email`),
    onSuccess: ({ data: r }) => {
      toast.success(r.emailEnabled ? 'Payslip emailed' : 'Email logged on the server (SMTP is not configured)');
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  /**
   * Downloads the PDF through axios (so the auth header is sent), then saves
   * it with a temporary object URL. A plain <a href> could not send the token.
   */
  const download = async (p: Payslip) => {
    try {
      const res = await api.get(`/payroll/${p._id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payslip-${p.employee.employeeCode}-${p.month}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const totalNet = data?.payslips.reduce((sum, p) => sum + p.netPay, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Payroll"
        subtitle={isHr ? 'Generate monthly payslips and send them to employees.' : 'Download your monthly payslips.'}
        actions={
          <>
            <input
              type="month"
              aria-label="Month"
              value={month}
              max={currentMonth()}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {isHr && (
              <Button onClick={() => generate.mutate()} loading={generate.isPending} disabled={!month}>
                <PlayCircle className="h-4 w-4" /> Run payroll
              </Button>
            )}
          </>
        }
      />

      {isHr && data && data.payslips.length > 0 && (
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">Payslips for {monthLabel(month)}</p>
            <p className="mt-1 text-2xl font-semibold">{data.payslips.length}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-slate-500">Total net pay</p>
            <p className="mt-1 text-2xl font-semibold">{inr(totalNet)}</p>
          </Card>
        </div>
      )}

      <Card>
        {isLoading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
        ) : !data?.payslips.length ? (
          <EmptyState
            title={month ? `No payslips for ${monthLabel(month)}` : 'No payslips yet'}
            description={isHr ? 'Click “Run payroll” to generate them.' : 'Your payslips will appear here once HR runs payroll.'}
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Month</Th>
                <Th>Employee</Th>
                <Th className="text-right">Gross</Th>
                <Th className="text-right">Deductions</Th>
                <Th className="text-right">Net pay</Th>
                <Th>LOP days</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.payslips.map((p) => (
                <tr key={p._id}>
                  <Td>{monthLabel(p.month)}</Td>
                  <Td>
                    <span className="font-medium text-slate-900">{p.employee.name}</span>
                    <span className="block text-xs text-slate-500">{p.employee.employeeCode}</span>
                  </Td>
                  <Td className="text-right">{inr(p.gross)}</Td>
                  <Td className="text-right text-rose-600">−{inr(p.totalDeductions)}</Td>
                  <Td className="text-right font-semibold text-slate-900">{inr(p.netPay)}</Td>
                  <Td>{p.lopDays}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setViewing(p)}>
                        View
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void download(p)} aria-label={`Download payslip for ${p.employee.name}`}>
                        <Download className="h-3.5 w-3.5" /> PDF
                      </Button>
                      {isHr &&
                        (p.emailedAt ? (
                          <Badge tone="green">Sent</Badge>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => email.mutate(p._id)} disabled={email.isPending}>
                            <Mail className="h-3.5 w-3.5" /> Email
                          </Button>
                        ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {viewing && <PayslipModal payslip={viewing} onClose={() => setViewing(null)} />}
    </>
  );
};

/** On-screen breakdown of one payslip. */
const PayslipModal = ({ payslip: p, onClose }: { payslip: Payslip; onClose: () => void }) => {
  const Row = ({ label, value, negative }: { label: string; value: number; negative?: boolean }) => (
    <div className="flex justify-between py-1.5 text-sm">
      <span className="text-slate-600">{label}</span>
      <span className={negative ? 'text-rose-600' : 'text-slate-900'}>
        {negative && value > 0 ? '−' : ''}
        {inr(value)}
      </span>
    </div>
  );
  return (
    <Modal title={`${p.employee.name} · ${monthLabel(p.month)}`} onClose={onClose}>
      <p className="mb-3 text-xs text-slate-500">
        Paid days {p.workingDays - p.lopDays} of {p.workingDays} · LOP {p.lopDays}
      </p>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Earnings</h3>
      <Row label="Basic" value={p.earnings.basic} />
      <Row label="HRA" value={p.earnings.hra} />
      <Row label="Other allowances" value={p.earnings.allowances} />
      <div className="my-2 border-t border-slate-100" />
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Deductions</h3>
      <Row label="Provident fund (12%)" value={p.deductions.pf} negative />
      <Row label="Professional tax" value={p.deductions.professionalTax} negative />
      <Row label="Loss of pay" value={p.deductions.lop} negative />
      <div className="mt-3 flex justify-between rounded-xl bg-indigo-600 px-4 py-3 text-white">
        <span className="font-medium">Net pay</span>
        <span className="text-lg font-semibold">{inr(p.netPay)}</span>
      </div>
    </Modal>
  );
};
