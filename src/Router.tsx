/**
 * Roteador minimo: o app e so o escritorio (sempre ao vivo, com os agentes de verdade).
 * Nao existe landing de demonstracao nem modo de simulacao.
 */
import { lazy, Suspense } from 'react';
import { translate } from './i18n/index.ts';
import { useOfficeStore, type DataMode } from './state/store.ts';

const OfficeApp = lazy(() => import('./app/OfficeApp.tsx'));

export interface Route {
  name: 'office';
  mode: DataMode;
}

export const IS_PAGES_BUILD = false;

export function parseHash(_hash: string): Route {
  return { name: 'office', mode: 'live' };
}

export function goToOffice(): void {
  window.location.hash = '#/office';
}

export function goToLanding(): void {
  window.location.hash = '#/office';
}

function Splash() {
  const locale = useOfficeStore((s) => s.settings.locale);
  return (
    <div className="grid h-dvh place-items-center bg-ink-950 font-mono text-sm text-ink-300">
      <span>
        <span className="text-brand">&gt;</span> {translate(locale, 'app.splash.loading')}<span className="animate-pulse">_</span>
      </span>
    </div>
  );
}

export function Router() {
  return (
    <Suspense fallback={<Splash />}>
      <OfficeApp mode="live" />
    </Suspense>
  );
}
