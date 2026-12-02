import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../types';
import { Spinner } from './ui';

/**
 * Route guard. Sends logged-out users to /login (remembering where they were
 * going) and users without the right role back to the dashboard.
 * This only hides pages — the API checks permissions again on every request.
 */
export const RequireAuth = ({ roles, children }: { roles?: Role[]; children: ReactNode }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
};
