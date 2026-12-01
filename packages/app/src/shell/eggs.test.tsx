// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EasterEggs } from './EasterEggs';
import { KONAMI, konamiMatcher, playEgg, secretCommand } from './eggs';
import { BODY, WHEELS } from './PixelRobot';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete document.documentElement.dataset.reducedMotion;
});

const enter = (target: Element | Window = window) => {
  for (const key of KONAMI) fireEvent.keyDown(target, { key });
};

describe('easter eggs', () => {
  it('the Konami code is recognised, once, even after wrong keys and with Caps Lock', () => {
    const press = konamiMatcher();
    press('x');
    press('ArrowUp');
    const results = KONAMI.map((k) => press(k.length === 1 ? k.toUpperCase() : k));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.at(-1)).toBe(true);
    expect(press('a')).toBe(false);
  });

  it('secret palette commands need the whole word', () => {
    expect(secretCommand('beep')?.id).toBe('egg.robot');
    expect(secretCommand(' SPIN ')?.id).toBe('egg.spin');
    expect(secretCommand('bee')).toBeNull();
    expect(secretCommand('constructor')).toBeNull();
    expect(secretCommand('')).toBeNull();
  });

  it('the code starts a bean bag shower that cleans itself up', () => {
    vi.useFakeTimers();
    render(<EasterEggs />);
    act(() => enter());
    expect(document.querySelectorAll('.egg-bag').length).toBeGreaterThan(20);
    act(() => vi.advanceTimersByTime(5000));
    expect(document.querySelector('.egg-layer')).toBeNull();
  });

  it('typing in a text box never triggers it', () => {
    render(
      <>
        <textarea />
        <EasterEggs />
      </>,
    );
    act(() => enter(document.querySelector('textarea')!));
    expect(document.querySelector('.egg-layer')).toBeNull();
  });

  it('the pixel robot is a complete grid, and it drives out', () => {
    expect(BODY.every((row) => row.length === 24)).toBe(true);
    expect(WHEELS.flat().every((row) => row.length === 6)).toBe(true);
    render(<EasterEggs />);
    act(() => playEgg('robot'));
    expect(document.querySelectorAll('.egg-robot rect').length).toBeGreaterThan(40);
  });

  it('draws no animation when less motion is asked for', () => {
    document.documentElement.dataset.reducedMotion = 'true';
    render(<EasterEggs />);
    act(() => playEgg('robot'));
    act(() => playEgg('spin'));
    expect(document.querySelector('.egg-layer')).toBeNull();
    expect(document.documentElement.classList.contains('egg-spin')).toBe(false);
  });
});
