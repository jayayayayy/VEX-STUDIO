import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { IconName } from './shell/Icon';
import type { WorkspaceId } from './state/store';

export interface WorkspaceModule {
  Main: ComponentType;
  /** Contextual section shown in the sidebar under the workspace list. */
  Sidebar?: ComponentType;
  /** Actions shown at the right of the toolbar while this workspace is active. */
  Toolbar?: ComponentType;
}

export interface WorkspaceDef {
  id: WorkspaceId | 'compete' | 'engineer';
  label: string;
  icon: IconName;
  placement: 'top' | 'bottom';
  /** Only workspaces with a loader are shown. Reserved ones stay hidden until they are built. */
  load?: () => Promise<WorkspaceModule>;
}

/**
 * The single place workspaces are declared. Adding one later (Compete,
 * Engineer) means adding a loader here; the shell needs no changes.
 */
export const WORKSPACES: readonly WorkspaceDef[] = [
  {
    id: 'home',
    label: 'Home',
    icon: 'home',
    placement: 'top',
    load: () => import('./workspaces/home/Home'),
  },
  {
    id: 'develop',
    label: 'Develop',
    icon: 'code',
    placement: 'top',
    load: () => import('./workspaces/develop/Develop'),
  },
  {
    id: 'compete',
    label: 'Compete',
    icon: 'trophy',
    placement: 'top',
    load: () => import('./workspaces/compete/Compete'),
  },
  { id: 'engineer', label: 'Engineer', icon: 'settings', placement: 'top' },
  {
    id: 'tools',
    label: 'Settings',
    icon: 'settings',
    placement: 'bottom',
    load: () => import('./workspaces/tools/Settings'),
  },
];

export interface LoadedWorkspace extends WorkspaceDef {
  id: WorkspaceId;
  Main: LazyExoticComponent<ComponentType>;
  Sidebar: LazyExoticComponent<ComponentType>;
  Toolbar: LazyExoticComponent<ComponentType>;
}

const Empty = () => null;

export const ACTIVE_WORKSPACES: readonly LoadedWorkspace[] = WORKSPACES.filter((w) => w.load).map(
  (w) => {
    let cached: Promise<WorkspaceModule> | undefined;
    const load = () => (cached ??= w.load!());
    const part = (key: keyof WorkspaceModule) =>
      lazy(() => load().then((m) => ({ default: m[key] ?? Empty })));
    return {
      ...w,
      id: w.id as WorkspaceId,
      Main: part('Main'),
      Sidebar: part('Sidebar'),
      Toolbar: part('Toolbar'),
    };
  },
);
