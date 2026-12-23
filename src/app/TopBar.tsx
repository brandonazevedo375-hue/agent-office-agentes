import { useMemo, useRef } from 'react';
import { goToLanding } from '../Router.tsx';
import { useT } from '../i18n/index.ts';
import { useOfficeStore, type Locale } from '../state/store.ts';
import { isActive, secondsUntil } from './format.ts';
import { useNow, useOutsideClick } from './hooks.ts';
import { IconCollapse, IconExpand, IconSettings, IconSidebar, LogoMark } from './icons.tsx';
import { SettingsPopover } from './SettingsPopover.tsx';
import { cx, IconButton, Segmented } from './ui.tsx';

export type OpenMenu = 'settings' | 'liveInfo' | null;

interface TopBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  openMenu: OpenMenu;
  setOpenMenu: (m: OpenMenu) => void;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
}

export function TopBar({ sidebarOpen, onToggleSidebar, openMenu, setOpenMenu, fullscreen }: TopBarProps) {
  const t = useT();
  const locale = useOfficeStore((s) => s.settings.locale);
  const updateSettings = useOfficeStore((s) => s.updateSettings);
  const settingsBtn = useRef<HTMLDivElement>(null);
  const settingsPanel = useRef<HTMLDivElement>(null);

  useOutsideClick([settingsBtn, settingsPanel], openMenu === 'settings', () => setOpenMenu(null));

  return (
    <header className="relative z-50 flex h-14 shrink-0 items-center gap-2 border-b border-ink-700 bg-ink-950 px-2 sm:gap-3 sm:px-3">
      <IconButton
        label={sidebarOpen ? t('app.sidebar.hide') : t('app.sidebar.show')}
        shortcut="["
        onClick={onToggleSidebar}
        active={sidebarOpen}
        expanded={sidebarOpen}
        controls="office-sidebar"
      >
        <IconSidebar />
      </IconButton>

      <a
        href="#/"
        onClick={(e) => {
          e.preventDefault();
          goToLanding();
        }}
        className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1"
        aria-label={t('app.backToSite')}
        title={t('app.backToSite')}
      >
        <LogoMark />
        <span className="hidden truncate font-semibold tracking-tight text-ink-100 md:inline">{t('brand.name')}</span>
      </a>

      <ConnectionIndicator />

      <div className="min-w-0 flex-1" />

      <AgentCounter />

      <div className="hidden sm:block">
        <Segmented<Locale>
          label={t('app.language')}
          value={locale}
          onChange={(l) => updateSettings({ locale: l })}
          options={[
            { value: 'en', label: 'EN', title: 'English' },
            { value: 'pt-BR', label: 'PT-BR', title: 'Português (BR)' },
          ]}
        />
      </div>

      {fullscreen.supported && (
        <IconButton
          className="hidden sm:grid"
          label={fullscreen.active ? t('app.fullscreen.exit') : t('app.fullscreen.enter')}
          shortcut="Shift+F"
          onClick={fullscreen.toggle}
          pressed={fullscreen.active}
        >
          {fullscreen.active ? <IconCollapse /> : <IconExpand />}
        </IconButton>
      )}

      <div ref={settingsBtn}>
        <IconButton
          label={t('app.settings.title')}
          onClick={() => setOpenMenu(openMenu === 'settings' ? null : 'settings')}
          active={openMenu === 'settings'}
          expanded={openMenu === 'settings'}
          controls="office-settings"
        >
          <IconSettings />
        </IconButton>
      </div>
      {openMenu === 'settings' && (
        <div ref={settingsPanel} className="absolute right-2 top-full z-50 mt-2 sm:right-3">
          <SettingsPopover onClose={() => setOpenMenu(null)} />
        </div>
      )}
    </header>
  );
}


function ConnectionIndicator() {
  const t = useT();
  const connection = useOfficeStore((s) => s.connection);
  const now = useNow(1000);

  const secs = secondsUntil(connection.nextRetryAt, now);
  let dot = 'bg-state-waiting';
  let label: string;
  /** Status word only (no countdown): the only text inside the live region. */
  let status: string;
  let pulse = false;
  switch (connection.status) {
    case 'open':
      dot = 'bg-brand';
      label = status = t('app.conn.connected');
      pulse = true;
      break;
    case 'reconnecting':
      status = t('app.conn.reconnecting');
      label = connection.nextRetryAt ? t('app.conn.reconnectingIn', { s: secs }) : status;
      break;
    case 'offline':
      dot = 'bg-state-error';
      status = t('app.conn.offline');
      label = connection.nextRetryAt ? t('app.conn.offlineRetry', { s: secs }) : status;
      break;
    default:
      label = status = t('app.conn.connecting');
      pulse = true;
  }

  return (
    <span
      className="inline-flex min-w-0 shrink items-center gap-1.5 rounded border border-ink-700 px-1.5 py-1 font-mono text-[11px] text-ink-200"
      title={connection.serverVersion ? `${label} · v${connection.serverVersion}` : label}
    >
      <span className="relative inline-flex size-2 shrink-0" aria-hidden="true">
        {pulse && <span className={cx('absolute inset-0 animate-ping rounded-full opacity-50', dot)} />}
        <span className={cx('relative inline-flex size-2 rounded-full', dot)} />
      </span>
      {connection.status === 'open' && (
        <span className="text-brand" aria-hidden="true">
          [{t('app.conn.liveTag')}]
        </span>
      )}
      {/* The countdown changes every second, so it stays out of the live region. */}
      <span className={cx('truncate', connection.status === 'open' && 'hidden md:inline')} aria-hidden="true">
        {label}
      </span>
      <span role="status" className="sr-only">
        {status}
      </span>
    </span>
  );
}

function AgentCounter() {
  const t = useT();
  const agents = useOfficeStore((s) => s.agents);
  const { active, total } = useMemo(() => {
    const list = Object.values(agents);
    return { active: list.filter((a) => isActive(a.state)).length, total: list.length };
  }, [agents]);
  const full = t('app.counter', { active, total });
  return (
    <span className="shrink-0 font-mono text-[11px] text-ink-300" title={full} aria-label={full}>
      <span className="hidden md:inline">{full}</span>
      <span className="md:hidden" aria-hidden="true">
        <span className="text-brand">{active}</span>/{total}
      </span>
    </span>
  );
}
