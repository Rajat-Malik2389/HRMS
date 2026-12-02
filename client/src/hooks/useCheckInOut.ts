import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '../api/client';

/**
 * Check-in / check-out actions shared by the dashboard and attendance page.
 * After either action, cached attendance and dashboard data are refetched.
 */
export const useCheckInOut = () => {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const checkIn = useMutation({
    mutationFn: () => api.post('/attendance/check-in'),
    onSuccess: () => {
      toast.success('Checked in. Have a great day!');
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const checkOut = useMutation({
    mutationFn: () => api.post('/attendance/check-out'),
    onSuccess: () => {
      toast.success('Checked out. See you tomorrow!');
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return { checkIn, checkOut };
};
