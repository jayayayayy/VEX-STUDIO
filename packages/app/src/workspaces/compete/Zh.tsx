import { useEffect, useState } from 'react';
import { useApp } from '../../state/store';

/** True when the text has Chinese characters. */
export const hasChinese = (text: string): boolean => /[㐀-鿿]/.test(text);

type Romanizer = (text: string) => string;
let loading: Promise<Romanizer> | null = null;

/**
 * Loads the Pinyin dictionary the first time it is needed (it is large, and many
 * people never turn the setting on). It works offline and sends nothing anywhere.
 */
function loadRomanizer(): Promise<Romanizer> {
  loading ??= import('pinyin-pro').then(
    ({ pinyin }) =>
      (text: string) =>
        // Each run of Chinese characters becomes capitalised syllables ("Bei Jing Shi"); other text stays.
        text
          .replace(
            /[㐀-鿿]+/g,
            (run) =>
              pinyin(run, { toneType: 'none', type: 'array' })
                .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
                .join(' ') + ' ',
          )
          .replace(/\s+/g, ' ')
          .trim(),
  );
  return loading;
}

/** The Pinyin for a text, or null when the setting is off, the text has no Chinese, or it is still loading. */
export function usePinyin(text: string | null | undefined): string | null {
  const on = useApp((s) => s.settings.pinyinNames);
  const wanted = on && !!text && hasChinese(text);
  const [fn, setFn] = useState<Romanizer | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    loadRomanizer().then(
      (r) => live && setFn(() => r),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [wanted]);
  return wanted && fn && text ? fn(text) : null;
}

/**
 * A name as written, followed by its Pinyin when the setting is on. Pinyin is how the
 * name sounds in Latin letters; it is not a translation of what the name means.
 */
export function Zh({ text }: { text: string | null | undefined }) {
  const py = usePinyin(text);
  if (!text) return null;
  return (
    <>
      {text}
      {py && <span className="pinyin"> {py}</span>}
    </>
  );
}
