import { useEffect, useState } from 'react';

/** Returns `value` only after it has stopped changing for `delay` ms (used for search boxes). */
export const useDebounce = <T,>(value: T, delay: number): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer); // restart the timer on every change
  }, [value, delay]);
  return debounced;
};
