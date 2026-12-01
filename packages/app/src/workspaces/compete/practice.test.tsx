import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialState, useApp } from '../../state/store';
import { DEFAULT_SETTINGS } from '../../state/settings';
import { events } from './data';
import { PracticeTimer } from './PracticeTimer';
import { ScoreCalculator } from './ScoreCalculator';
import { TeamPage } from './TeamPage';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  events.clearCache();
  useApp.setState(initialState());
});

describe('score calculator', () => {
  const score = () => screen.getByRole('status', { name: 'Score' }).textContent;
  const more = (name: string) => screen.getByRole('button', { name: `One more on ${name}` });

  it('adds up both colours and L4, and clears', () => {
    render(<ScoreCalculator />);
    fireEvent.click(more('L4 Goals'));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Bean bags on Blue L2' }), {
      target: { value: '3' },
    });
    fireEvent.click(more('Red L3'));
    expect(score()).toBe('46');
    // Taps arriving before the screen redraws all count.
    act(() => {
      more('Red Floor Goal').click();
      more('Red Floor Goal').click();
    });
    expect(score()).toBe('48');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(score()).toBe('0');
  });

  it('counts the two skills matches apart from teamwork and adds them up', () => {
    render(<ScoreCalculator />);
    fireEvent.click(more('Blue L3'));
    fireEvent.click(screen.getByRole('radio', { name: 'Skills' }));
    expect(score()).toBe('0');
    expect(screen.getByText('0 of 29 bean bags')).toBeTruthy();
    fireEvent.click(more('Red L2'));
    fireEvent.click(screen.getByRole('button', { name: /^Autonomous Coding/ }));
    expect(score()).toBe('0');
    fireEvent.click(more('Red L1'));
    expect(screen.getByText('Combined').parentElement?.textContent).toBe('Combined9');
    fireEvent.click(screen.getByRole('radio', { name: 'Teamwork' }));
    expect(score()).toBe('12');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  });
});

describe('practice timer screen', () => {
  it('counts in, runs, pauses and resets', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    render(<PracticeTimer />);
    const clock = () => screen.getByRole('timer').textContent;
    expect(clock()).toBe('1:00');
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(clock()).toBe('3');
    act(() => vi.advanceTimersByTime(3000 + 30_000));
    expect(clock()).toBe('0:30');
    expect(screen.getByText('Switch drivers')).toBeTruthy();
    // The phase must not share a class with another control, such as the toggle switch.
    const stage = screen.getByRole('region', { name: 'Match clock' });
    expect([...stage.classList]).toEqual(['timer', 'phase-switch']);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(clock()).toBe('0:30');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    act(() => vi.advanceTimersByTime(31_000));
    expect(clock()).toBe('0:00');
    expect(screen.getByText('Time')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(clock()).toBe('1:00');
  });

  it('fills the screen and comes back with Escape', () => {
    render(<PracticeTimer />);
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Full screen' })).toBeTruthy();
  });

  it('starts and resets from the keyboard', () => {
    render(<PracticeTimer />);
    fireEvent.keyDown(document.body, { code: 'Space' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
    fireEvent.keyDown(document.body, { code: 'KeyR' });
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });
});

describe('trophy on a team’s events', () => {
  it('says where the team finished in the finals', async () => {
    const team = { id: 7, number: '1234A', team_name: 'Owls' };
    const event = {
      id: 500,
      sku: 'RE-1',
      name: 'Jeju Open',
      start: '2026-10-09',
      end: '2026-10-09',
    };
    const row = { event: { id: 500, name: 'Jeju Open' }, division: { id: 1, name: 'A' } };
    const answer = (path: string): unknown[] => {
      if (path === '/seasons') return [{ id: 1, name: 'Level Up', years_start: 2026 }];
      if (path === '/teams') return [team];
      if (path === '/teams/7/events') return [event];
      if (path === '/teams/7/rankings')
        return [{ ...row, rank: 5, team: { id: 7, name: '1234A' } }];
      if (path === '/events/500/divisions/1/finalistRankings')
        return [{ ...row, rank: 2, team: { id: 7, name: '1234A' } }];
      if (path === '/teams/7/awards')
        return [
          {
            id: 1,
            title: 'Design Award',
            qualifications: [],
            individualWinners: [],
            event: { id: 500, name: 'Jeju Open' },
          },
        ];
      return [];
    };
    vi.stubGlobal('fetch', async (input: string) => {
      const path = new URL(input).pathname.replace('/api/v2', '');
      const body = path.startsWith('/api/')
        ? []
        : { meta: { current_page: 1, last_page: 1 }, data: answer(path) };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    useApp.setState({ settings: { ...DEFAULT_SETTINGS, eventsApiKey: 'test-key' } });
    render(<TeamPage number="1234A" />);
    const badge = await screen.findByText('Finals 2nd', { exact: false });
    expect(badge.getAttribute('title')).toBe('Finished 2nd in the finals');
    expect(screen.getByText('Rank 5')).toBeTruthy();
  });
});
