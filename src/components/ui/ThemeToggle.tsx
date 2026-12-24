import { useLayoutEffect, useState } from 'react';
import { Check, ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import { THEME_STORAGE_KEY } from '../../config/browserStore';
import { SettingsMenu } from './SettingsDisclosure';

const themes = {
  system: { label: 'System', Icon: Monitor },
  light: { label: 'Light', Icon: Sun },
  dark: { label: 'Dark', Icon: Moon },
};
type Theme = keyof typeof themes;

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Keep using the system preference when storage is unavailable.
  }
  return 'system';
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(readTheme);
  const { label, Icon } = themes[theme];

  useLayoutEffect(() => {
    const media = theme === 'system' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined;
    const apply = () => document.documentElement.classList.toggle('dark', theme === 'dark' || media?.matches === true);
    apply();
    media?.addEventListener('change', apply);
    return () => media?.removeEventListener('change', apply);
  }, [theme]);

  function choose(next: Theme) {
    setTheme(next);
    try {
      if (next === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Keep the visible theme when the browser refuses the write.
    }
  }

  return (
    <SettingsMenu ariaLabel={`Theme: ${label}`}
      label={<><Icon size={17} aria-hidden="true" /><ChevronDown size={12} aria-hidden="true" /></>}>
      {(Object.keys(themes) as Theme[]).map(value =>
        <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}
          className="flex items-center justify-between gap-2 aria-pressed:bg-soft aria-pressed:font-semibold">
          {themes[value].label}
          {theme === value && <Check size={14} aria-hidden="true" />}
        </button>
      )}
    </SettingsMenu>
  );
}

