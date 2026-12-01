import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryPlatform } from '@viq/platform/testing';
import { init, updateSettings } from './actions';
import { initialState, useApp } from './store';

const root = () => document.documentElement.dataset;
const memory = () => createMemoryPlatform().platform;

afterEach(() => {
  vi.unstubAllGlobals();
  useApp.setState(initialState());
  delete root().glass;
  delete root().glassWindow;
});

describe('Liquid Glass', () => {
  it('is on by default and asks the window for its material', async () => {
    const windowGlass = vi.fn(async (on: boolean) => on);
    await init({ ...memory(), windowGlass });
    await vi.waitFor(() => expect(root().glassWindow).toBe('true'));
    expect(root().glass).toBe('on');
    expect(windowGlass).toHaveBeenLastCalledWith(true, 'dark');

    updateSettings({ liquidGlass: false });
    // The window is solid at once, before the system answers.
    expect(root().glass).toBe('off');
    expect(root().glassWindow).toBeUndefined();
    expect(windowGlass).toHaveBeenLastCalledWith(false, 'dark');
  });

  it('stays solid with High Contrast', async () => {
    await init(memory());
    updateSettings({ themeId: 'high-contrast', seasonalThemes: false });
    await vi.waitFor(() => expect(root().glass).toBe('off'));
  });

  it('stays solid when the system asks for less transparency', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-transparency'),
    }));
    await init(memory());
    await vi.waitFor(() => expect(root().glass).toBe('off'));
  });

  it('keeps a solid background where the window cannot show through', async () => {
    await init({ ...memory(), windowGlass: async () => Promise.reject(new Error()) });
    await vi.waitFor(() => expect(root().glass).toBe('on'));
    expect(root().glassWindow).toBeUndefined();
  });
});
