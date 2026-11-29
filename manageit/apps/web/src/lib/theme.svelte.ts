/**
 * Farbschema: "auto" (wie das System), "dark" oder "light".
 * .svelte.ts-Dateien dürfen Svelte-Runes ($state) benutzen → reaktiver Zustand außerhalb von Komponenten.
 */
export type Theme = 'auto' | 'dark' | 'light';

function read(): Theme {
  try {
    const t = localStorage.getItem('theme');
    return t === 'dark' || t === 'light' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

export const theme = $state({ value: read() });

export function setTheme(t: Theme) {
  theme.value = t;
  try {
    if (t === 'auto') localStorage.removeItem('theme');
    else localStorage.setItem('theme', t);
  } catch {
    /* privater Modus o. Ä. – dann gilt es nur bis zum Neuladen */
  }
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

export function cycleTheme() {
  setTheme(theme.value === 'auto' ? 'dark' : theme.value === 'dark' ? 'light' : 'auto');
}
