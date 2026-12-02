import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Check, Plus, X } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, Th, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDate, LEAVE_LABEL, todayISO } from '../lib/format';
import type { Leave, LeaveBalance, LeaveStatus } from '../types';

export const LeavesPage = () => {
  const { hasRole } = useAuth();
  const canApprove = hasRole('admin', 'hr', 'manager');
  // The tab lives in the URL (?tab=approvals) so the dashboard can link straight to it.
  const [params, setParams] = useSearchParams();
  const tab = canApprove && params.get('tab') === 'approvals' ? 'approvals' : 'mine';
  const [applying, setApplying] = useState(false);

  return (
    <>
      <PageHeader
        title="Leaves"
        subtitle="Apply for time off and track your requests."
        actions={
          <Button onClick={() => setApplying(true)}>
            <Plus className="h-4 w-4" /> Apply for leave
          </Button>
        }
      />

      {canApprove && (
        <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Leave view">
          {(['mine', 'approvals'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setParams(t === 'mine' ? {} : { tab: t })}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {t === 'mine' ? 'My leaves' : 'Approvals'}
            </button>
          ))}
        </div>
      )}

      {tab === 'mine' ? <MyLeaves /> : <Approvals />}
      {applying && <ApplyLeaveModal onClose={() => setApplying(false)} />}
    </>
  );
};

const leaveDates = (l: Leave) => (l.startDate === l.endDate ? formatDate(l.startDate) : `${formatDate(l.startDate)} – ${formatDate(l.endDate)}`);

/** Balance tiles + the caller's own requests. */
const MyLeaves = () => {
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['leaves', 'mine'],
    queryFn: async () => (await api.get<{ leaves: Leave[]; balance: LeaveBalance }>('/leaves/mine')).data,
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.patch(`/leaves/${id}/cancel`),
    onSuccess: () => {
      toast.success('Leave cancelled');
      void queryClient.invalidateQueries({ queryKey: ['leaves'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />;

  const today = todayISO();
  // Pending requests, and approved ones that have not started, can be cancelled.
  const cancellable = (l: Leave) => l.status === 'pending' || (l.status === 'approved' && l.startDate > today);

  return (
    <>
      <div className="mb-6 grid grid-cols-3 gap-4">
        {(['casual', 'sick', 'earned'] as const).map((t) => (
          <Card key={t} className="p-4">
            <p className="text-xs font-medium text-slate-500">{LEAVE_LABEL[t]} leave</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {data.balance[t]} <span className="text-sm font-normal text-slate-500">days left</span>
            </p>
          </Card>
        ))}
      </div>

      <Card>
        {!data.leaves.length ? (
          <EmptyState title="No leave requests yet" description="Use “Apply for leave” to request time off." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Dates</Th>
                <Th>Type</Th>
                <Th>Days</Th>
                <Th>Reason</Th>
                <Th>Status</Th>
                <Th className="text-right">Action</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.leaves.map((l) => (
                <tr key={l._id}>
                  <Td>{leaveDates(l)}</Td>
                  <Td>{LEAVE_LABEL[l.type]}</Td>
                  <Td>{l.days}</Td>
                  <Td className="max-w-64 truncate">
                    {l.reason}
                    {l.decisionNote && <span className="block text-xs text-slate-500">Note: {l.decisionNote}</span>}
                  </Td>
                  <Td>
                    <Badge tone={statusTone(l.status)}>{l.status}</Badge>
                    {l.decidedBy && <span className="block text-xs text-slate-500">by {l.decidedBy.name}</span>}
                  </Td>
                  <Td className="text-right">
                    {cancellable(l) && (
                      <Button variant="ghost" size="sm" onClick={() => cancel.mutate(l._id)} disabled={cancel.isPending}>
                        Cancel
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
};

/** Requests the caller can approve or reject. */
const Approvals = () => {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LeaveStatus>('pending');
  const [rejecting, setRejecting] = useState<Leave | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['leaves', 'approvals', status],
    queryFn: async () => (await api.get<{ leaves: Leave[] }>('/leaves/approvals', { params: { status } })).data.leaves,
  });

  const decide = useMutation({
    mutationFn: ({ id, decision, note }: { id: string; decision: 'approved' | 'rejected'; note?: string }) =>
      api.patch(`/leaves/${id}/decision`, { decision, note }),
    onSuccess: (_res, vars) => {
      toast.success(vars.decision === 'approved' ? 'Leave approved' : 'Leave rejected');
      setRejecting(null);
      void queryClient.invalidateQueries({ queryKey: ['leaves'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Card>
      <div className="flex items-center justify-between border-b border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-900">Team requests</p>
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as LeaveStatus)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <EmptyState title={status === 'pending' ? 'Nothing to approve 🎉' : `No ${status} requests`} />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Employee</Th>
              <Th>Dates</Th>
              <Th>Type</Th>
              <Th>Days</Th>
              <Th>Reason</Th>
              <Th className="text-right">{status === 'pending' ? 'Decision' : 'Status'}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((l) => (
              <tr key={l._id}>
                <Td>
                  <span className="font-medium text-slate-900">{l.employee.name}</span>
                  <span className="block text-xs text-slate-500">{l.employee.employeeCode}</span>
                </Td>
                <Td>{leaveDates(l)}</Td>
                <Td>{LEAVE_LABEL[l.type]}</Td>
                <Td>{l.days}</Td>
                <Td className="max-w-64 truncate">{l.reason}</Td>
                <Td className="text-right">
                  {l.status === 'pending' ? (
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" onClick={() => decide.mutate({ id: l._id, decision: 'approved' })} disabled={decide.isPending}>
                        <Check className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setRejecting(l)} disabled={decide.isPending}>
                        <X className="h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  ) : (
                    <Badge tone={statusTone(l.status)}>{l.status}</Badge>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {rejecting && (
        <RejectModal
          leave={rejecting}
          loading={decide.isPending}
          onClose={() => setRejecting(null)}
          onConfirm={(note) => decide.mutate({ id: rejecting._id, decision: 'rejected', note })}
        />
      )}
    </Card>
  );
};

/** Asks for an optional reason before rejecting, so the employee knows why. */
const RejectModal = ({ leave, loading, onClose, onConfirm }: { leave: Leave; loading: boolean; onClose: () => void; onConfirm: (note: string) => void }) => {
  const [note, setNote] = useState('');
  return (
    <Modal title={`Reject ${leave.employee.name}'s leave?`} onClose={onClose}>
      <Textarea label="Reason (shown to the employee)" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" loading={loading} onClick={() => onConfirm(note.trim())}>
          Reject leave
        </Button>
      </div>
    </Modal>
  );
};

// ---------- Apply form ----------

const applySchema = z
  .object({
    type: z.enum(['casual', 'sick', 'earned', 'unpaid']),
    startDate: z.string().min(1, 'Choose a start date'),
    endDate: z.string().min(1, 'Choose an end date'),
    reason: z.string().trim().min(3, 'Please add a short reason').max(500),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'End date must be on or after the start date', path: ['endDate'] });
type ApplyValues = z.infer<typeof applySchema>;

const ApplyLeaveModal = ({ onClose }: { onClose: () => void }) => {
  const queryClient = useQueryClient();
  const today = todayISO();
  const { register, handleSubmit, formState } = useForm<ApplyValues>({
    resolver: zodResolver(applySchema),
    defaultValues: { type: 'casual', startDate: today, endDate: today, reason: '' },
  });

  const apply = useMutation({
    mutationFn: (v: ApplyValues) => api.post('/leaves', v),
    onSuccess: () => {
      toast.success('Leave request sent to your manager');
      void queryClient.invalidateQueries({ queryKey: ['leaves'] });
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const errors = formState.errors;
  return (
    <Modal title="Apply for leave" onClose={onClose}>
      <form onSubmit={handleSubmit((v) => apply.mutate(v))} className="space-y-4" noValidate>
        <Select label="Leave type" {...register('type')}>
          <option value="casual">Casual</option>
          <option value="sick">Sick</option>
          <option value="earned">Earned</option>
          <option value="unpaid">Unpaid (loss of pay)</option>
        </Select>
        <div className="grid grid-cols-2 gap-3">
          <Input label="From" type="date" min={today} {...register('startDate')} error={errors.startDate?.message} />
          <Input label="To" type="date" min={today} {...register('endDate')} error={errors.endDate?.message} />
        </div>
        <Textarea label="Reason" rows={3} {...register('reason')} error={errors.reason?.message} />
        <p className="text-xs text-slate-500">Weekends are not counted. Paid leave is deducted from your balance when approved.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={apply.isPending}>
            Send request
          </Button>
        </div>
      </form>
    </Modal>
  );
};
