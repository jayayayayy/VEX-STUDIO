import type { CompeteRoute } from './store';

/**
 * Compete pages live in the address (e.g. #/compete/event/64654/excellence),
 * so reloading the app or pressing Back returns to the same page and tab.
 */

const TEAM = /^\d{1,6}[A-Z]?$/;
const TAB = /^[a-z]{1,20}$/;

export function competeHash(route: CompeteRoute): string {
  const tab = 'tab' in route && route.tab ? `/${route.tab}` : '';
  switch (route.view) {
    case 'team':
      return `#/compete/team/${encodeURIComponent(route.number)}${tab}`;
    case 'event':
      return `#/compete/event/${route.id}${tab}`;
    case 'events':
      return '#/compete/events';
    case 'teams':
      return '#/compete/teams';
    case 'org':
      return `#/compete/org/${encodeURIComponent(route.name)}`;
    case 'skills':
      return '#/compete/skills';
    case 'rules':
      return '#/compete/rules';
    case 'calculator':
      return '#/compete/calculator';
    case 'timer':
      return '#/compete/timer';
    case 'compare':
      return `#/compete/compare${route.teams.length ? `/${route.teams.join(',')}` : ''}`;
    default:
      return '#/compete';
  }
}

/** Reads a Compete page from the address. Anything unexpected is the start page. */
export function competeRouteFromHash(hash: string): CompeteRoute {
  const parts = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (parts[0] !== 'compete') return { view: 'start' };
  const [, view, arg, tabPart] = parts;
  const tab = tabPart && TAB.test(tabPart) ? tabPart : undefined;
  if (view === 'team' && arg && TEAM.test(arg.toUpperCase()))
    return { view: 'team', number: arg.toUpperCase(), ...(tab ? { tab } : {}) };
  if (view === 'event' && arg && /^\d{1,9}$/.test(arg))
    return { view: 'event', id: Number(arg), ...(tab ? { tab } : {}) };
  if (view === 'events') return { view: 'events' };
  if (view === 'teams') return { view: 'teams' };
  if (view === 'org' && arg && arg.length <= 160) return { view: 'org', name: arg };
  if (view === 'skills') return { view: 'skills' };
  if (view === 'rules') return { view: 'rules' };
  if (view === 'calculator') return { view: 'calculator' };
  if (view === 'timer') return { view: 'timer' };
  if (view === 'compare') {
    const teams = (arg ?? '')
      .split(',')
      .map((t) => t.trim().toUpperCase())
      .filter((t) => TEAM.test(t))
      .slice(0, 4);
    return { view: 'compare', teams };
  }
  return { view: 'start' };
}
