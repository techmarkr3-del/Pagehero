import { useEffect, useState } from 'react';

const isDark = () => document.documentElement.classList.contains('dark');

/** Light or dark theme. Follows the system until the person picks one, then remembers the choice. */
export function useTheme() {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      if (localStorage.theme) return;
      document.documentElement.classList.toggle('dark', e.matches);
      setDark(e.matches);
    };
    mq.addEventListener('change', onChange);
    const sync = () => setDark(isDark());
    window.addEventListener('pagehero:theme', sync);
    return () => { mq.removeEventListener('change', onChange); window.removeEventListener('pagehero:theme', sync); };
  }, []);
  const toggle = () => {
    const d = !isDark();
    document.documentElement.classList.toggle('dark', d);
    localStorage.theme = d ? 'dark' : 'light';
    setDark(d);
    window.dispatchEvent(new Event('pagehero:theme'));
  };
  return { dark, toggle };
}
