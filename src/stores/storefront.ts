import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import ApiService from '@/core/ApiService'
import { linePicks, roundMoney } from '@/core/helpers'
import type { CatalogProduct, LineExtras, OrderItem, PickedModifier, ProductCategory, PublicShop } from '@/core/types'

type CatalogUnit = CatalogProduct['units'][number]

export interface StoreCartLine {
  product_id: string
  unit_id: string
  name: string
  unit_name: string
  /** Base units per 1 of this line (for stock checks) */
  units_per: number
  is_default: boolean
  /** Unit price plus add-ons */
  price: number
  quantity: number
  /** Add-on option IDs (sent to the server) and what they are, for showing */
  modifier_ids?: string[]
  modifiers?: PickedModifier[]
  note?: string
}

/** Lines merge only when product, unit, add-ons and note all match */
export const storeLineKey = (l: Pick<StoreCartLine, 'product_id' | 'unit_id' | 'modifier_ids' | 'note'>) =>
  [l.product_id, l.unit_id, [...(l.modifier_ids ?? [])].sort().join('+'), l.note ?? ''].join('|')

/**
 * Re-reads a line's add-ons from the catalog: current names and prices.
 * Returns null when an add-on is gone or sold out, or a required one is missing (the line is dropped).
 */
const refreshModifiers = (product: CatalogProduct, ids: string[] = []) => {
  const modifiers: PickedModifier[] = []
  // An ID repeated is that many of the option (3× Extra rice)
  const count = (id: string) => ids.filter((x) => x === id).length
  let found = 0
  for (const group of product.modifier_groups ?? []) {
    const options = group.options.filter((o) => ids.includes(o.ID))
    const total = options.reduce((n, o) => n + count(o.ID), 0)
    if (options.some((o) => !o.available || count(o.ID) > (o.max_quantity ?? 1)) || total < group.min_select) return null
    if (group.max_select && total > group.max_select) return null
    found += total
    modifiers.push(...options.map((o) => ({ group: group.name, name: o.name, price: o.price, quantity: count(o.ID) })))
  }
  return found === ids.length ? modifiers : null
}

const cartKey = (slug: string) => `cart:${slug}`
const ordersKey = 'my_orders'

/** Orders this browser placed, so customers can find them again without an account. */
export interface SavedOrder {
  token: string
  number: number
  slug: string
  shop: string
  date: string
}

export const useStorefront = defineStore('useStorefront', () => {
  const slug = ref<string | null>(null),
    shop = ref<PublicShop | null>(null),
    products = ref<CatalogProduct[]>([]),
    categories = ref<Pick<ProductCategory, 'ID' | 'name'>[]>([]),
    /** Best sellers (product IDs), most popular first */
    popular = ref<string[]>([]),
    /** The owner's Featured row (product IDs), in their order */
    featured = ref<string[]>([]),
    loading = ref(false),
    error = ref(''),
    cart = ref<StoreCartLine[]>([]),
    /** Set when the slug opened is a shop's old link: the shop's current slug */
    movedTo = ref<string | null>(null)

  /** force: reload the catalog even if this shop is already open (e.g. after an out-of-stock error) */
  async function open(nextSlug: string, force = false) {
    if (slug.value === nextSlug && shop.value && !force) return
    slug.value = nextSlug
    shop.value = null
    error.value = ''
    movedTo.value = null
    loading.value = true
    try {
      // Carts saved before selling units have no unit_id; they are dropped below
      cart.value = (JSON.parse(localStorage.getItem(cartKey(nextSlug)) || '[]') as StoreCartLine[]).filter((l) => l && l.unit_id)
    } catch {
      cart.value = []
    }
    try {
      const [s, c] = await Promise.all([
        ApiService.get<PublicShop>(`/public/shops/${encodeURIComponent(nextSlug)}`),
        ApiService.get<{ products: CatalogProduct[]; categories: ProductCategory[]; popular?: string[]; featured?: string[] }>(
          `/public/shops/${encodeURIComponent(nextSlug)}/catalog`
        )
      ])
      shop.value = s.data
      products.value = c.data.products ?? []
      categories.value = c.data.categories ?? []
      popular.value = c.data.popular ?? []
      featured.value = c.data.featured ?? []
      // Drop cart lines for products, units or add-ons that disappeared; refresh names and prices
      cart.value = cart.value
        .map((line): StoreCartLine | null => {
          const p = products.value.find((x) => x.ID === line.product_id)
          const unit = p?.units.find((u) => u.ID === line.unit_id)
          const modifiers = p && refreshModifiers(p, line.modifier_ids)
          return p && unit && modifiers
            ? {
                ...line,
                name: p.name,
                unit_name: unit.name,
                units_per: Number(unit.units_per),
                is_default: unit.is_default,
                modifiers,
                price: roundMoney(Number(unit.price) + modifiers.reduce((s, m) => s + m.price * (m.quantity ?? 1), 0))
              }
            : null
        })
        .filter((l): l is StoreCartLine => !!l)
      // Trim lines to what's in stock now
      for (let i = cart.value.length - 1; i >= 0; i--) {
        const line = cart.value[i]!
        const max = maxQuantity(line.product_id, line.unit_id, i)
        if (max <= 0) cart.value.splice(i, 1)
        else if (line.quantity > max) line.quantity = max
      }
    } catch (e) {
      // An old shop link: the layout sends the customer to the current one (keeping their cart)
      const moved = isAxiosError<{ moved_to?: string }>(e) ? e.response?.data?.moved_to : undefined
      if (moved) {
        if (!localStorage.getItem(cartKey(moved)) && cart.value.length) localStorage.setItem(cartKey(moved), JSON.stringify(cart.value))
        movedTo.value = moved
        return
      }
      error.value = "This shop isn't taking online orders right now."
    } finally {
      loading.value = false
    }
  }

  watch(cart, (value) => slug.value && localStorage.setItem(cartKey(slug.value), JSON.stringify(value)), { deep: true })

  const unitsPer = (product: CatalogProduct | undefined, unitId: string) =>
    Number(product?.units.find((u) => u.ID === unitId)?.units_per ?? 1)

  /**
   * Most of this line the shop can supply, after the cart's other lines of the same product.
   * exceptIndex: the cart line being changed (its own quantity doesn't count against it).
   */
  function maxQuantity(productId: string, unitId: string, exceptIndex = -1) {
    const product = products.value.find((p) => p.ID === productId)
    if (!product || product.stock == null) return 999
    const usedElsewhere = cart.value.reduce(
      (n, l, i) =>
        i === exceptIndex || (l.product_id === productId && l.unit_id === unitId && exceptIndex === -1)
          ? n
          : l.product_id === productId
            ? n + l.quantity * unitsPer(product, l.unit_id)
            : n,
      0
    )
    return Math.min(999, Math.floor((product.stock - usedElsewhere + 1e-9) / unitsPer(product, unitId)))
  }

  /** How many more of this product and unit can be added (all its lines, whatever their add-ons) */
  function remaining(product: CatalogProduct, unit: CatalogUnit) {
    const inCart = cart.value
      .filter((l) => l.product_id === product.ID && l.unit_id === unit.ID)
      .reduce((n, l) => n + l.quantity, 0)
    return maxQuantity(product.ID, unit.ID) - inCart
  }

  /** Returns false when there isn't enough stock */
  function add(product: CatalogProduct, unit: CatalogUnit, quantity = 1, extras?: LineExtras) {
    if (remaining(product, unit) < quantity) return false
    const picked = linePicks(extras?.picks ?? [])
    const next: StoreCartLine = {
      product_id: product.ID,
      unit_id: unit.ID,
      name: product.name,
      unit_name: unit.name,
      units_per: Number(unit.units_per),
      is_default: unit.is_default,
      price: roundMoney(Number(unit.price) + picked.extra),
      quantity,
      modifier_ids: picked.modifier_ids,
      modifiers: picked.modifiers,
      note: extras?.note || ''
    }
    const line = cart.value.find((l) => storeLineKey(l) === storeLineKey(next))
    if (line) line.quantity = Math.min(999, line.quantity + quantity)
    else cart.value.push(next)
    return true
  }

  function setQuantity(index: number, quantity: number) {
    const line = cart.value[index]
    if (!line) return
    if (quantity < 1) cart.value.splice(index, 1)
    else line.quantity = Math.min(maxQuantity(line.product_id, line.unit_id, index), quantity)
  }

  const clear = () => (cart.value = [])

  /** Index of the newest cart line for this product and unit, or -1 */
  function lastLineIndex(productId: string, unitId: string) {
    for (let i = cart.value.length - 1; i >= 0; i--) if (cart.value[i]!.product_id === productId && cart.value[i]!.unit_id === unitId) return i
    return -1
  }

  /** One less of the most recently added line (removed at zero) */
  function decrement(productId: string, unitId: string) {
    const i = lastLineIndex(productId, unitId)
    if (i !== -1) setQuantity(i, cart.value[i]!.quantity - 1)
  }

  /** One more of the most recently added line, with the same add-ons. Returns false when there isn't enough stock. */
  function repeatLast(productId: string, unitId: string) {
    const i = lastLineIndex(productId, unitId)
    const line = cart.value[i]
    if (!line || line.quantity + 1 > maxQuantity(productId, unitId, i)) return false
    line.quantity += 1
    return true
  }

  /**
   * Puts a past order's items back in the cart, matched to today's menu by product, unit and add-on names.
   * Returns the names of items that couldn't be added (gone, sold out, or their add-ons changed).
   */
  function reorder(items: OrderItem[]) {
    const skipped: string[] = []
    for (const item of items) {
      const product = products.value.find((p) => p.ID === item.product_id)
      const unit = product?.units.find((u) => u.ID === item.unit_id) ?? product?.units.find((u) => u.is_default)
      if (!product || !unit) {
        skipped.push(item.product_name)
        continue
      }
      const picks: LineExtras['picks'] = []
      let ok = true
      for (const m of item.modifiers ?? []) {
        const group = product.modifier_groups?.find((g) => g.name === m.group)
        const option = group?.options.find((o) => o.name === m.name && o.available)
        const quantity = m.quantity ?? 1
        if (!group || !option || quantity > (option.max_quantity ?? 1)) ok = false
        else picks.push({ group, option, quantity })
      }
      // Add-on groups' pick limits must still be met
      for (const group of product.modifier_groups ?? []) {
        const total = picks.filter((p) => p.group.ID === group.ID).reduce((n, p) => n + p.quantity, 0)
        if (total < group.min_select || (group.max_select && total > group.max_select)) ok = false
      }
      const quantity = product.allow_decimal ? item.quantity : Math.max(1, Math.round(item.quantity))
      if (!ok || !add(product, unit, Math.min(quantity, Math.max(0, remaining(product, unit))) || quantity, { picks, note: item.note ?? '' }))
        skipped.push(item.product_name)
    }
    return skipped
  }

  const count = computed(() => cart.value.reduce((n, l) => n + l.quantity, 0))
  const subtotal = computed(() => roundMoney(cart.value.reduce((s, l) => s + l.price * l.quantity, 0)))

  function savedOrders(): SavedOrder[] {
    try {
      return JSON.parse(localStorage.getItem(ordersKey) || '[]')
    } catch {
      return []
    }
  }
  function saveOrder(order: SavedOrder) {
    localStorage.setItem(ordersKey, JSON.stringify([order, ...savedOrders().filter((o) => o.token !== order.token)].slice(0, 20)))
  }

  return {
    slug,
    movedTo,
    shop,
    products,
    categories,
    popular,
    featured,
    loading,
    error,
    cart,
    open,
    add,
    remaining,
    maxQuantity,
    setQuantity,
    clear,
    decrement,
    repeatLast,
    reorder,
    count,
    subtotal,
    savedOrders,
    saveOrder
  }
})
