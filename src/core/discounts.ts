/**
 * Senior citizen (RA 9994) and PWD (RA 10754) discounts — mirrors server/core/discounts.js,
 * which decides the real amounts; this keeps the register showing the same total.
 *
 * - 20% off. VAT-registered shops take the 12% VAT out first, then 20% off the VAT-exclusive price.
 * - Restaurants and cafés: with others at the table, only the cardholders' share is discounted.
 * - Dine-in service charge is worked out on the bill after the discount.
 */
import { roundMoney } from '@/core/helpers'
import type { DiscountHolder } from '@/core/types'

const RATE = 0.2
const VAT = 0.12

export const DISCOUNT_KINDS: { value: DiscountHolder['kind']; label: string; short: string }[] = [
  { value: 'senior', label: 'Senior citizen', short: 'SC' },
  { value: 'pwd', label: 'PWD', short: 'PWD' }
]
export const kindShort = (kind: DiscountHolder['kind']) => DISCOUNT_KINDS.find((k) => k.value === kind)?.short ?? kind

export interface SaleTotals {
  subtotal: number
  vatExempt: number
  discount: number
  serviceCharge: number
  total: number
}

export function saleTotals(input: {
  subtotal: number
  holders?: number
  partySize?: number | null
  vatRegistered?: boolean
  serviceChargeRate?: number
}): SaleTotals {
  const subtotal = roundMoney(input.subtotal)
  const holders = input.holders ?? 0
  let vatExempt = 0,
    discount = 0
  if (holders > 0) {
    const share = input.partySize ? Math.min(1, holders / input.partySize) : 1
    const base = roundMoney(subtotal * share)
    if (input.vatRegistered) {
      const net = base / (1 + VAT)
      vatExempt = roundMoney(base - net)
      discount = roundMoney(net * RATE)
    } else {
      discount = roundMoney(base * RATE)
    }
  }
  const due = roundMoney(subtotal - vatExempt - discount)
  const serviceCharge = roundMoney((due * (input.serviceChargeRate ?? 0)) / 100)
  return { subtotal, vatExempt, discount, serviceCharge, total: roundMoney(due + serviceCharge) }
}
