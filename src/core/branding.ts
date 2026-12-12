import { updatePrimaryPalette } from '@primeuix/themes'

/**
 * Shop color themes: each swaps the app's primary palette (buttons, highlights, prices) for one of
 * PrimeVue's built-in palettes. The server keeps the same list of names (server/core/branding.js).
 */
export const ACCENTS: { value: string; label: string; swatch: string }[] = [
  { value: 'teal', label: 'Teal', swatch: '#0d9488' },
  { value: 'emerald', label: 'Emerald', swatch: '#059669' },
  { value: 'green', label: 'Green', swatch: '#16a34a' },
  { value: 'sky', label: 'Sky', swatch: '#0284c7' },
  { value: 'blue', label: 'Blue', swatch: '#2563eb' },
  { value: 'indigo', label: 'Indigo', swatch: '#4f46e5' },
  { value: 'violet', label: 'Violet', swatch: '#7c3aed' },
  { value: 'purple', label: 'Purple', swatch: '#9333ea' },
  { value: 'pink', label: 'Pink', swatch: '#db2777' },
  { value: 'rose', label: 'Rose', swatch: '#e11d48' },
  { value: 'red', label: 'Red', swatch: '#dc2626' },
  { value: 'orange', label: 'Orange', swatch: '#ea580c' },
  { value: 'amber', label: 'Amber', swatch: '#d97706' },
  { value: 'stone', label: 'Stone', swatch: '#57534e' }
]

export const DEFAULT_ACCENT = 'teal'
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const

let applied = DEFAULT_ACCENT
/** Switches the primary palette; unknown or empty names fall back to the default teal */
export function applyAccent(name: string | null | undefined) {
  const accent = ACCENTS.some((a) => a.value === name) ? name! : DEFAULT_ACCENT
  if (accent === applied) return
  applied = accent
  updatePrimaryPalette(Object.fromEntries(SHADES.map((shade) => [shade, `{${accent}.${shade}}`])))
}

/** Full address of a shop logo stored by the API, or null when there's none */
export const logoUrl = (file: string | null | undefined) =>
  file ? `${String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/uploads/logos/${encodeURIComponent(file)}` : null

/** A payment QR code a shop uploaded (uploads/qr) */
export const qrUrl = (file: string | null | undefined) =>
  file ? `${String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/uploads/qr/${encodeURIComponent(file)}` : null
