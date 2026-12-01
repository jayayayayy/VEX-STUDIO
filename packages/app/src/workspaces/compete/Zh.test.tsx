import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useApp } from '../../state/store';
import { DEFAULT_SETTINGS } from '../../state/settings';
import { Zh, hasChinese } from './Zh';

afterEach(() => {
  cleanup();
  useApp.setState({ settings: DEFAULT_SETTINGS });
});

describe('Pinyin for Chinese names', () => {
  it('spots Chinese text', () => {
    expect(hasChinese('北京市第四中学')).toBe(true);
    expect(hasChinese('Beijing No. 4 School')).toBe(false);
    expect(hasChinese('Team 机器人 7')).toBe(true);
  });

  it('shows names as written when the setting is off, and never loads anything', () => {
    render(<Zh text="北京市第四中学" />);
    expect(screen.getByText('北京市第四中学')).toBeTruthy();
    expect(document.querySelector('.pinyin')).toBeNull();
  });

  it('adds the Pinyin after the name when it is on, and leaves other names alone', async () => {
    useApp.setState({ settings: { ...DEFAULT_SETTINGS, pinyinNames: true } });
    render(
      <>
        <Zh text="长沙 Robots 7" />
        <Zh text="Night Owls" />
      </>,
    );
    expect((await screen.findByText('Chang Sha Robots 7')).className).toBe('pinyin');
    expect(document.querySelectorAll('.pinyin')).toHaveLength(1);
  });
});
