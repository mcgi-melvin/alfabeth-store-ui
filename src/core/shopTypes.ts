import type { BusinessDetails, OrderType, Shop, ShopTypeField, Transaction } from '@/core/types'
import { roundMoney, sumItems } from '@/core/helpers'

/** Starting values for a shop type's fields (keeps any values already filled in) */
export function defaultDetails(fields: ShopTypeField[], current: BusinessDetails | null = null): BusinessDetails {
  const details: BusinessDetails = {}
  for (const field of fields) {
    const value = current?.[field.key]
    if (value !== undefined && value !== null) details[field.key] = value
    else if (field.kind === 'boolean') details[field.key] = false
    else if (field.kind === 'multiselect') details[field.key] = []
    else if (field.kind === 'number') details[field.key] = 0
    else details[field.key] = ''
  }
  return details
}

/** The label of the first required field left empty, or null when all are filled */
export function firstMissing(fields: ShopTypeField[], details: BusinessDetails): string | null {
  for (const field of fields) {
    if (!field.required) continue
    const value = details[field.key]
    if (value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length))
      return field.label
    if (typeof value === 'string' && !value.trim()) return field.label
  }
  return null
}

export const ORDER_TYPE_LABELS: Record<OrderType, string> = { dine_in: 'Dine-in', takeout: 'Takeout', delivery: 'Delivery' }

/** How the register looks and works for a shop, from its type and the details given at onboarding */
export interface RegisterProfile {
  /** Dine-in / takeout / delivery choices at the register (restaurants, cafés); [] = not asked */
  orderTypes: OrderType[]
  /** Dine-in tables to pick from (0 = type it in, or none) */
  tables: number
  /** Percent added to dine-in orders */
  serviceCharge: number
  /** The counter scans barcodes: scan-first search, compact cards with barcodes shown */
  scanFirst: boolean
  /** Barcodes are worth showing on product cards */
  showBarcodes: boolean
  /** Sells services, not goods (salons, spas, repair …) */
  services: boolean
}

const RESTAURANT_TYPES = ['restaurant', 'cafe']
const NO_BARCODE_TYPES = ['restaurant', 'cafe', 'services']
const ORDER_TYPES: OrderType[] = ['dine_in', 'takeout', 'delivery']

/** Mirrors registerProfile in server/core/shopTypes.js (the server decides order type and service charge) */
export function registerProfile(shop: Shop | null): RegisterProfile {
  const type = shop?.business_type ?? null
  const details = (shop?.business_details ?? {}) as BusinessDetails
  const dining = Array.isArray(details.dining_options) ? (details.dining_options as string[]) : []
  const restaurant = !!type && RESTAURANT_TYPES.includes(type)
  const scanFirst = type === 'grocery' && !!details.uses_barcodes
  return {
    orderTypes: restaurant ? ORDER_TYPES.filter((value) => dining.includes(value)) : [],
    tables: restaurant ? Math.max(0, Math.floor(Number(details.table_count) || 0)) : 0,
    serviceCharge: type === 'restaurant' ? Math.min(30, Math.max(0, Number(details.service_charge) || 0)) : 0,
    scanFirst,
    // Older shops without a type keep everything visible
    showBarcodes: !type || scanFirst || (type !== 'grocery' && !NO_BARCODE_TYPES.includes(type)),
    services: type === 'services'
  }
}

/** How a sale was served, e.g. "Dine-in · Table 3" ('' when not recorded) */
export const servedLabel = (t: { order_type?: OrderType | null; table_no?: string | null } | null | undefined) =>
  t?.order_type ? [ORDER_TYPE_LABELS[t.order_type], t.table_no ? `Table ${t.table_no}` : ''].filter(Boolean).join(' · ') : ''

/** A sale's items, less senior / PWD discount and VAT exemption, plus service charge */
export const transactionTotal = (
  t: Pick<Transaction, 'items' | 'service_charge' | 'discount' | 'vat_exempt'> | null | undefined
) =>
  roundMoney(
    sumItems(t?.items) - Number(t?.vat_exempt ?? 0) - Number(t?.discount ?? 0) + Number(t?.service_charge ?? 0)
  )

/** Total taken off a sale for senior / PWD (discount + VAT exemption) */
export const discountTotal = (t: { discount?: number | string; vat_exempt?: number | string } | null | undefined) =>
  roundMoney(Number(t?.discount ?? 0) + Number(t?.vat_exempt ?? 0))
