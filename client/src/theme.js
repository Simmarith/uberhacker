const STORAGE_KEY = 'uberhacker.theme';

export const THEMES = [
  { id: 'matrix', label: 'Matrix', swatch: '#33ff66' },
  { id: 'amber', label: 'Amber', swatch: '#ffb833' },
  { id: 'ice', label: 'Ice', swatch: '#38e8ff' },
  { id: 'synth', label: 'Synth', swatch: '#ff4fd8' },
];

export function getInitialTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (THEMES.some((t) => t.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'matrix';
}

export function applyTheme(themeId) {
  const id = THEMES.some((t) => t.id === themeId) ? themeId : 'matrix';
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', id);
  }
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore
  }
  return id;
}
