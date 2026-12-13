import { useToast } from 'primevue/usetoast'
import type { LineExtras, PickedModifier, Severity } from '@/core/types'

export const useToastService = () => {
  const toast = useToast()

  const showToast = (severity: Severity, summary: string, detail: string) => {
    toast.add({ severity, summary, detail, life: 3000 })
  }

  return { showToast }
}

const currencyFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2
})

export const formatCurrency = (value: number | null | undefined) =>
  currencyFormatter.format(Number(value ?? 0))

const dateFormatter = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
})

export const formatDate = (date: Date | string) =>
  dateFormatter.format(typeof date === 'string' ? new Date(date) : date)

/** Rounds to centavos so float sums like 0.1 + 0.2 display and compare correctly. */
export const roundMoney = (value: number) => Math.round(value * 100) / 100

export const sumItems = (items: { price: number; quantity?: number }[] = []) =>
  roundMoney(items.reduce((sum, item) => sum + Number(item.price) * (item.quantity ?? 1), 0))

const dayFormatter = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })

/** Date without the time, e.g. "Jan 9, 2027" */
export const formatDay = (date: Date | string) =>
  dayFormatter.format(typeof date === 'string' ? new Date(date) : date)

/** Whole days from now until the date (negative once it has passed) */
export const daysUntil = (date: Date | string) =>
  Math.ceil(((typeof date === 'string' ? new Date(date) : date).getTime() - Date.now()) / 86400000)

/** Rounds to 3 decimal places (quantities sold by weight or volume) */
export const roundQty = (value: number) => Math.round(value * 1000) / 1000

const qtyFormatter = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 3 })

/** 2 → "2", 0.25 → "0.25", 1500 → "1,500" */
export const formatQty = (value: number | string | null | undefined) => qtyFormatter.format(Number(value ?? 0))

export const BASE_UNITS = [
  { value: 'pc', label: 'Pieces', short: 'pc' },
  { value: 'kg', label: 'Kilograms', short: 'kg' },
  { value: 'g', label: 'Grams', short: 'g' },
  { value: 'L', label: 'Liters', short: 'L' },
  { value: 'ml', label: 'Milliliters', short: 'ml' },
  { value: 'm', label: 'Meters', short: 'm' }
] as const

/** Stock amount with its unit: "12" for pieces, "2.5 kg" otherwise */
export const formatStock = (value: number | string, baseUnit: string = 'pc') =>
  baseUnit === 'pc' ? formatQty(value) : `${formatQty(value)} ${baseUnit}`

/** Full address of a product photo stored by the API, or null when there's none */
export const productImageUrl = (file: string | null | undefined) =>
  file ? `${String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')}/uploads/products/${encodeURIComponent(file)}` : null

/**
 * Prepares a product photo in the browser before upload. Returns a data: URL.
 *  - At most `max` px on the longest side. Photos appear at most ~250 px wide (storefront
 *    cards), so 600 px stays sharp on high-density screens.
 *  - Downscaled in halving steps with high-quality smoothing, so big phone photos don't come out jagged.
 *  - Saved as WebP (about a third smaller than JPEG), or JPEG where the browser can't make WebP (older Safari).
 *  - Re-drawing drops all metadata, including the GPS location phone cameras put in photos.
 * A 4000 px phone photo (3–6 MB) ends up around 20–60 KB.
 */
export const resizeImage = (file: File, max = 600, quality = 0.8) =>
  new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
      const width = Math.max(1, Math.round(img.naturalWidth * scale))
      const height = Math.max(1, Math.round(img.naturalHeight * scale))

      // Halve in steps until within 2× of the target, then draw the final size
      let source: CanvasImageSource = img
      let sw = img.naturalWidth,
        sh = img.naturalHeight
      while (sw / 2 >= width * 2) {
        const step = document.createElement('canvas')
        step.width = Math.round(sw / 2)
        step.height = Math.round(sh / 2)
        const sctx = step.getContext('2d')
        if (!sctx) break
        sctx.imageSmoothingQuality = 'high'
        sctx.drawImage(source, 0, 0, step.width, step.height)
        source = step
        sw = step.width
        sh = step.height
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('Could not read the photo'))
      // Transparent PNGs get a white background instead of black
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(source, 0, 0, width, height)

      const webp = canvas.toDataURL('image/webp', quality)
      resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('That file is not a photo the browser can open'))
    }
    img.src = url
  })

/** Short text of a line's add-ons and note, e.g. "Large, Oat milk, 3× Extra rice · no ice" */
export const modifiersLabel = (modifiers?: { name: string; quantity?: number }[] | null, note?: string | null) =>
  [(modifiers ?? []).map((m) => ((m.quantity ?? 1) > 1 ? `${m.quantity}× ${m.name}` : m.name)).join(', '), note ?? '']
    .filter(Boolean)
    .join(' · ')

/** Add-ons picked in the chooser → what a cart line keeps: the IDs sent to the server (one per piece), the sold copy and their total */
export const linePicks = (picks: LineExtras['picks']) => ({
  modifier_ids: picks.flatMap((p) => Array<string>(p.quantity).fill(p.option.ID)),
  modifiers: picks.map((p): PickedModifier => ({ group: p.group.name, name: p.option.name, price: p.option.price, quantity: p.quantity })),
  extra: roundMoney(picks.reduce((sum, p) => sum + p.option.price * p.quantity, 0))
})
