export const PET_THEME_COLORS = [
  '#b91c1c', '#b23c08', '#86520b', '#42651b', '#167044', '#086766',
  '#075d84', '#2256aa', '#483797', '#773891', '#a02c66', '#475569',
];

export function isPetColor(color?: string | null): color is string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/.test(color);
}

export function derive(primary: string | null | undefined, isDark: boolean) {
  if (!isPetColor(primary)) return;
  const channels = [1, 3, 5].map(i => parseInt(primary.slice(i, i + 2), 16));
  const mix = (base: number, fraction: number) => '#' + channels.map(channel =>
    Math.round(base + (channel - base) * fraction).toString(16).padStart(2, '0')
  ).join('');
  return {
    background: isDark ? mix(0, 0.12) : mix(255, 0.09),
    card: isDark ? mix(18, 0.17) : '#ffffff',
    primaryLight: primary + '1a',
    primaryMedium: primary + '33',
    accent: isDark ? mix(255, 0.35) : primary,
    text: isDark ? mix(255, 0.06) : mix(10, 0.16),
    secondaryText: isDark ? mix(255, 0.32) : mix(76, 0.2),
  };
}
