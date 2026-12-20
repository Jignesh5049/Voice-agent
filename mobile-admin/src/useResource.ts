import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { errorNote } from './utils';

export function useResource<T>(load: () => Promise<T>, interval?: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const busy = useRef(false);

  const reload = useCallback(
    async (mode: 'load' | 'refresh' | 'silent' = 'refresh') => {
      const seq = ++generation.current;
      busy.current = true;
      if (mode === 'load') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      setError('');
      try {
        const result = await load();
        if (seq === generation.current) setData(result);
      } catch (e) {
        if (seq === generation.current) setError(errorNote(e));
      } finally {
        if (seq === generation.current) {
          busy.current = false;
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [load],
  );

  const invalidate = useCallback(() => {
    generation.current++;
  }, []);

  useEffect(() => {
    setData(null);
    reload('load');
    const ticker = interval
      ? setInterval(() => {
          if (AppState.currentState === 'active' && !busy.current) {
            reload('silent');
          }
        }, interval)
      : undefined;
    return () => {
      invalidate();
      clearInterval(ticker);
    };
  }, [reload, interval, invalidate]);

  return { data, loading, refreshing, error, reload };
}
