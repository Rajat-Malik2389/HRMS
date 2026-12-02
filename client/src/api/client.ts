import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { Employee } from '../types';

/**
 * Shared axios instance.
 *
 * The access token is kept in memory only (not localStorage), so a malicious
 * script cannot read it from storage. When the page reloads or the token
 * expires, we get a new one from /auth/refresh using the httpOnly cookie.
 */
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true, // send the refresh cookie
});

let accessToken: string | null = null;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

/** Called when refreshing fails, so the app can send the user to the login page. */
let onSessionExpired: () => void = () => {};
export const setSessionExpiredHandler = (fn: () => void) => {
  onSessionExpired = fn;
};

// Attach the token to every request.
api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

/**
 * If several requests fail with 401 at the same moment, they all wait for ONE
 * refresh call instead of each starting their own.
 */
let refreshing: Promise<string> | null = null;

export const refreshSession = async (): Promise<{ accessToken: string; user: Employee }> => {
  const { data } = await axios.post(`${api.defaults.baseURL}/auth/refresh`, null, { withCredentials: true });
  setAccessToken(data.accessToken);
  return data;
};

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = original?.url?.startsWith('/auth/');

    // On the first 401, refresh the token and retry the original request once.
    if (error.response?.status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      try {
        refreshing ??= refreshSession().then((d) => d.accessToken);
        await refreshing;
        return api(original);
      } catch {
        setAccessToken(null);
        onSessionExpired();
      } finally {
        refreshing = null;
      }
    }
    return Promise.reject(error);
  },
);

/** Turns any API error into a message we can show in a toast. */
export const errorMessage = (err: unknown): string => {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string } | undefined)?.message;
    if (msg) return msg;
    if (!err.response) return 'Cannot reach the server. Check your connection.';
  }
  return 'Something went wrong. Please try again.';
};
