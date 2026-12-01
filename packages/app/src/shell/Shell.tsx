import {
  Component,
  Suspense,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { findCommandForEvent, formatShortcut } from '../commands';
import { mark } from '../perf';
import {
  NARROW_QUERY,
  SOLID_QUERIES,
  applyGlass,
  flushDraft,
  navigate,
  report,
  safely,
  setHomeFilter,
  showCompeteStart,
  setPaletteOpen,
  syncFromHash,
  toggleSidebar,
  updateSettings,
} from '../state/actions';
import { SIDEBAR_MAX, SIDEBAR_MIN, applyPreferences } from '../state/settings';
import { useApp } from '../state/store';
import { ACTIVE_WORKSPACES, type LoadedWorkspace } from '../workspaces';
import { Icon } from './Icon';
import { MenuBar } from './MenuBar';
import { EasterEggs } from './EasterEggs';
import { ContextMenuHost, DialogHost, PaletteHost, Toasts } from './Overlays';

class ErrorBoundary extends Component<
  { children: ReactNode; scope: string },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Error in ${this.props.scope}`, error, info.componentStack);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page" role="alert">
        <h1 className="large-title">This view stopped working</h1>
        <p className="muted">
          Your saved projects are not affected. Unsaved edits are kept as a draft and offered for
          restore when the project is next opened.
        </p>
        <pre className="error-detail">{this.state.error.message}</pre>
        <div>
          <button className="btn primary" onClick={() => this.setState({ error: null })}>
            Try Again
          </button>
        </div>
      </div>
    );
  }
}

function NavItem({
  ws,
  active,
  detail,
}: {
  ws: LoadedWorkspace;
  active: boolean;
  detail?: string;
}) {
  return (
    <button
      className="nav-item"
      aria-current={active ? 'page' : undefined}
      onClick={() =>
        ws.id === 'home'
          ? setHomeFilter('all')
          : ws.id === 'compete'
            ? showCompeteStart()
            : navigate(ws.id)
      }
      title={detail ? `${ws.label} — ${detail}` : ws.label}
    >
      <Icon name={ws.icon} />
      <span className="nav-label">{ws.label}</span>
      {detail && <span className="nav-detail">{detail}</span>}
    </button>
  );
}

function Sidebar({ ws }: { ws: LoadedWorkspace }) {
  const active = useApp((s) => s.workspace);
  const projectName = useApp((s) => s.project?.manifest.name);
  const homeFilter = useApp((s) => s.homeFilter);
  const competeView = useApp((s) => s.compete.route.view);
  const top = ACTIVE_WORKSPACES.filter((w) => w.placement === 'top');
  const bottom = ACTIVE_WORKSPACES.filter((w) => w.placement === 'bottom');
  return (
    <aside className="sidebar" aria-label="Sidebar">
      {/* Lines the sidebar up with the toolbar; in the macOS app it holds the window controls. */}
      <div className="sidebar-head" data-tauri-drag-region />
      <nav className="nav" aria-label="Workspaces">
        {top.map((w) => (
          <NavItem
            key={w.id}
            ws={w}
            active={
              active === w.id &&
              (w.id !== 'home' || homeFilter === 'all') &&
              (w.id !== 'compete' || competeView === 'start')
            }
            detail={w.id === 'develop' ? projectName : undefined}
          />
        ))}
      </nav>
      <div className="sidebar-section">
        <ErrorBoundary key={ws.id} scope={`${ws.id} sidebar`}>
          <Suspense fallback={null}>
            <ws.Sidebar />
          </Suspense>
        </ErrorBoundary>
      </div>
      <nav className="nav nav-bottom" aria-label="App">
        {bottom.map((w) => (
          <NavItem key={w.id} ws={w} active={active === w.id} />
        ))}
      </nav>
    </aside>
  );
}

function Toolbar({ ws, sidebarShown }: { ws: LoadedWorkspace; sidebarShown: boolean }) {
  return (
    <header className="toolbar" data-tauri-drag-region>
      <button
        className="tool-btn"
        aria-label={sidebarShown ? 'Hide sidebar' : 'Show sidebar'}
        aria-pressed={sidebarShown}
        title={`${sidebarShown ? 'Hide' : 'Show'} sidebar (${formatShortcut('mod+b')})`}
        onClick={toggleSidebar}
      >
        <Icon name="sidebar" size={17} />
      </button>
      <MenuBar />
      <ToolbarTitle ws={ws} />
      <div className="toolbar-spacer" data-tauri-drag-region />
      <Suspense fallback={null}>
        <ws.Toolbar />
      </Suspense>
      <button
        className="search-field"
        onClick={() => setPaletteOpen(true)}
        aria-label="Search commands"
      >
        <Icon name="search" size={14} />
        <span>Search</span>
        <kbd>{formatShortcut('mod+k')}</kbd>
      </button>
    </header>
  );
}

function ToolbarTitle({ ws }: { ws: LoadedWorkspace }) {
  const projectName = useApp((s) => s.project?.manifest.name);
  const activeFile = useApp((s) => s.activeFile);
  const inProject = ws.id === 'develop' && projectName !== undefined;
  return (
    <nav aria-label="Breadcrumb" className="crumbs" data-tauri-drag-region>
      <ol>
        <li aria-current={inProject ? undefined : 'page'}>{inProject ? projectName : ws.label}</li>
        {inProject && activeFile && <li aria-current="page">{activeFile}</li>}
      </ol>
    </nav>
  );
}

function Resizer({ hidden }: { hidden: boolean }) {
  const width = useApp((s) => s.settings.sidebarWidth);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const clamp = (w: number) => Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w)));
  return (
    <div
      className="resizer"
      inert={hidden}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, w: width };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        // Follow the pointer 1:1 through a CSS variable; settings are saved once on release.
        const w = clamp(drag.current.w + e.clientX - drag.current.x);
        e.currentTarget
          .closest<HTMLElement>('.window')
          ?.style.setProperty('--sidebar-width', `${w}px`);
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        const w = clamp(drag.current.w + e.clientX - drag.current.x);
        drag.current = null;
        updateSettings({ sidebarWidth: w });
      }}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0;
        if (!step) return;
        e.preventDefault();
        updateSettings({ sidebarWidth: clamp(width + step) });
      }}
    />
  );
}

function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia?.(NARROW_QUERY);
      mq?.addEventListener?.('change', cb);
      return () => mq?.removeEventListener?.('change', cb);
    },
    () => window.matchMedia?.(NARROW_QUERY).matches ?? false,
  );
}

export function Shell() {
  const workspaceId = useApp((s) => s.workspace);
  const narrow = useNarrow();
  const savedCollapsed = useApp((s) => s.settings.sidebarCollapsed);
  const narrowOpen = useApp((s) => s.narrowSidebarOpen);
  const collapsed = narrow ? !narrowOpen : savedCollapsed;
  const width = useApp((s) => s.settings.sidebarWidth);
  const ws = ACTIVE_WORKSPACES.find((w) => w.id === workspaceId) ?? ACTIVE_WORKSPACES[0]!;

  useEffect(() => {
    mark('shell-ready');
    const onKey = (e: KeyboardEvent) => {
      const state = useApp.getState();
      if (state.dialog) return; // dialogs own the keyboard
      const cmd = findCommandForEvent(e, state);
      if (!cmd) return;
      e.preventDefault();
      safely(cmd.run)();
    };
    const onHidden = () => {
      if (document.visibilityState === 'hidden') flushDraft().catch(() => undefined);
    };
    const onRejection = (e: PromiseRejectionEvent) => report(e.reason);
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMotion = () => applyPreferences(useApp.getState().settings);
    window.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', syncFromHash);
    window.addEventListener('unhandledrejection', onRejection);
    document.addEventListener('visibilitychange', onHidden);
    motion?.addEventListener?.('change', onMotion);
    const solid = SOLID_QUERIES.map((q) => window.matchMedia?.(q));
    const onSolid = () => void applyGlass();
    for (const mq of solid) mq?.addEventListener?.('change', onSolid);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', syncFromHash);
      window.removeEventListener('unhandledrejection', onRejection);
      document.removeEventListener('visibilitychange', onHidden);
      motion?.removeEventListener?.('change', onMotion);
      for (const mq of solid) mq?.removeEventListener?.('change', onSolid);
    };
  }, []);

  return (
    <div
      className="window"
      data-sidebar={collapsed ? 'hidden' : 'shown'}
      style={{ ['--sidebar-width' as string]: `${width}px` }}
    >
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {narrow && (
        <div
          className={collapsed ? 'sidebar-scrim' : 'sidebar-scrim on'}
          aria-hidden="true"
          onClick={toggleSidebar}
        />
      )}
      <div className="sidebar-slot" inert={collapsed}>
        <Sidebar ws={ws} />
      </div>
      {!narrow && <Resizer hidden={collapsed} />}
      <div className="content">
        <Toolbar ws={ws} sidebarShown={!collapsed} />
        <main id="main" tabIndex={-1} data-workspace={ws.id}>
          <ErrorBoundary key={ws.id} scope={`${ws.id} workspace`}>
            <Suspense fallback={<div className="page muted">Loading…</div>}>
              <ws.Main />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <DialogHost />
      <PaletteHost />
      <ContextMenuHost />
      <Toasts />
      <EasterEggs />
    </div>
  );
}
