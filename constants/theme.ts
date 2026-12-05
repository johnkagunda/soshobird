/**
 * KagundaFlash theme tokens.
 * Import ACCENT for the brand yellow everywhere instead of hardcoding hex.
 * Import theme colors from useTheme() for dark/light switching.
 */

// ── Brand colour — yellow ──────────────────────────────────
export const ACCENT       = '#f5c518';   // IMDb-style bold yellow
export const ACCENT_LIGHT = '#f7d44c';   // lighter tint
export const ACCENT_DARK  = '#d4a800';   // darker shade

// ── Dark theme ─────────────────────────────────────────────
export const DARK = {
  bg:         '#0a0a0a',
  bg2:        '#0d0d0d',
  card:       '#111111',
  border:     '#1e1e1e',
  border2:    '#2a2a2a',
  text:       '#f4f4f4',
  text2:      '#9ca3af',
  muted:      '#6b7280',
  accent:     ACCENT,
  accentText: '#000',       // text ON the accent colour
};

// ── Light theme ────────────────────────────────────────────
export const LIGHT = {
  bg:         '#f9f9f9',
  bg2:        '#f1f1f1',
  card:       '#ffffff',
  border:     '#e5e7eb',
  border2:    '#d1d5db',
  text:       '#111827',
  text2:      '#374151',
  muted:      '#6b7280',
  accent:     ACCENT,
  accentText: '#000',
};
