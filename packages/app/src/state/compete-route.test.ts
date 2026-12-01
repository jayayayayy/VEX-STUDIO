import { describe, expect, it } from 'vitest';
import { competeHash, competeRouteFromHash } from './compete-route';
import type { CompeteRoute } from './store';

describe('Compete addresses', () => {
  const routes: CompeteRoute[] = [
    { view: 'start' },
    { view: 'team', number: '1234A' },
    { view: 'team', number: '81777A', tab: 'notes' },
    { view: 'event', id: 64654 },
    { view: 'event', id: 64654, tab: 'excellence' },
    { view: 'events' },
    { view: 'teams' },
    { view: 'skills' },
    { view: 'rules' },
    { view: 'compare', teams: ['1A', '2B'] },
    { view: 'compare', teams: [] },
  ];

  it('round-trips every page through the address', () => {
    for (const r of routes) expect(competeRouteFromHash(competeHash(r))).toEqual(r);
  });

  it('reads typed or odd addresses safely', () => {
    expect(competeRouteFromHash('#/compete/team/1234a')).toEqual({ view: 'team', number: '1234A' });
    expect(competeRouteFromHash('#/compete/team/<script>')).toEqual({ view: 'start' });
    expect(competeRouteFromHash('#/compete/event/abc')).toEqual({ view: 'start' });
    expect(competeRouteFromHash('#/compete/event/5/Not-A-Tab')).toEqual({ view: 'event', id: 5 });
    expect(competeRouteFromHash('#/compete/compare/1A,bad!,2B,3C,4D,5E')).toEqual({
      view: 'compare',
      teams: ['1A', '2B', '3C', '4D'],
    });
    expect(competeRouteFromHash('#/home')).toEqual({ view: 'start' });
  });
});
