import { useCallback, useRef } from 'react';
import { uuid } from '../utils/format';

/**
 * One key per logical submission. The same key is reused when the user retries
 * after a network failure (so the server can never apply it twice), and a fresh
 * key is issued after a success or whenever the form contents change.
 */
export function useIdempotencyKey() {
  const ref = useRef(uuid());
  const current = useCallback(() => ref.current, []);
  const renew = useCallback(() => {
    ref.current = uuid();
  }, []);
  return { current, renew };
}
