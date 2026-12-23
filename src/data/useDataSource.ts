/** Conecta o store ao servico local (WebSocket). Nao existe mais modo de simulacao. */
import { useEffect } from 'react';
import { useOfficeStore, type DataMode } from '../state/store.ts';
import { LiveConnection, liveSocketUrl, setActiveConnection } from './live.ts';

export { liveControls } from './live.ts';

export function useDataSource(mode: DataMode): void {
  useEffect(() => {
    const store = useOfficeStore.getState();
    store.clearAll();
    store.setConnection({
      mode,
      status: 'idle',
      attempts: 0,
      nextRetryAt: undefined,
      lastMessageAt: undefined,
      serverVersion: undefined,
      providers: [],
    });

    const conn = new LiveConnection({ url: liveSocketUrl(), sink: store });
    setActiveConnection(conn);
    conn.start();

    // Coming back to the tab / network: don't wait for the backoff timer.
    const onVisible = () => {
      if (document.visibilityState === 'visible') conn.retryNow();
    };
    const onOnline = () => conn.retryNow();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      conn.stop();
      setActiveConnection(null);
      useOfficeStore.getState().clearAll();
    };
  }, [mode]);
}
