import { useCallback, useEffect, useRef, useState } from 'react';

/** Loads something for a room page, with its loading and error states. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState('');
  const current = useRef(load);
  current.current = load;
  const reload = useCallback(async () => {
    try {
      setData(await current.current());
      setProblem('');
    } catch (error) {
      setProblem(
        error instanceof Error && error.message
          ? error.message
          : 'This didn’t load. Check your connection.'
      );
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  return { data, problem, reload, setData };
}
