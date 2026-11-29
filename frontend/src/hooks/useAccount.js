import { useCallback, useEffect, useState } from 'react';
import { accountApi } from '../api/client';
import { errorMessage } from '../utils/format';

/** Loads the user's primary account. `refresh()` re-reads it from the server. */
export function useAccount() {
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const accounts = await accountApi.list();
      setAccount(accounts[0] || null);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { account, setAccount, loading, error, refresh };
}
