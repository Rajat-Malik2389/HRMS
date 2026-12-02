import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, Spinner, Textarea } from '../components/ui';
import type { Department } from '../types';

const schema = z.object({
  name: z.string().trim().min(2, 'At least 2 characters').max(60),
  description: z.string().trim().max(300),
});
type Values = z.infer<typeof schema>;

export const DepartmentsPage = () => {
  const queryClient = useQueryClient();
  // undefined = closed, null = new, Department = editing
  const [editing, setEditing] = useState<Department | null | undefined>(undefined);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get<{ departments: Department[] }>('/departments')).data.departments,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/departments/${id}`),
    onSuccess: () => {
      toast.success('Department deleted');
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader
        title="Departments"
        subtitle="Teams that employees belong to."
        actions={
          <Button onClick={() => setEditing(null)}>
            <Plus className="h-4 w-4" /> Add department
          </Button>
        }
      />
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <Card>
          <EmptyState title="No departments yet" description="Add one to start assigning employees." />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((d) => (
            <Card key={d._id} className="flex flex-col p-5">
              <h2 className="font-semibold text-slate-900">{d.name}</h2>
              <p className="mt-1 flex-1 text-sm text-slate-500">{d.description || 'No description'}</p>
              <div className="mt-4 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
                  <Users className="h-4 w-4" /> {d.employeeCount} active
                </span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditing(d)} aria-label={`Edit ${d.name}`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50"
                    aria-label={`Delete ${d.name}`}
                    onClick={() => window.confirm(`Delete the ${d.name} department?`) && remove.mutate(d._id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {editing !== undefined && <DepartmentForm department={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
};

const DepartmentForm = ({ department, onClose }: { department: Department | null; onClose: () => void }) => {
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: department?.name ?? '', description: department?.description ?? '' },
  });

  const save = useMutation({
    mutationFn: (v: Values) => (department ? api.patch(`/departments/${department._id}`, v) : api.post('/departments', v)),
    onSuccess: () => {
      toast.success(department ? 'Department updated' : 'Department added');
      void queryClient.invalidateQueries({ queryKey: ['departments'] });
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <Modal title={department ? 'Edit department' : 'Add department'} onClose={onClose}>
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        <Input label="Name" {...register('name')} error={formState.errors.name?.message} />
        <Textarea label="Description" rows={3} {...register('description')} error={formState.errors.description?.message} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
};
