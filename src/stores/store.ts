import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import ApiService from '@/core/ApiService'
import { linePicks, roundMoney, roundQty, sumItems } from '@/core/helpers'
import type { CartItem, CustomerSummary, DiscountHolder, LineExtras, OrderType, Product, ProductCategory, ProductUnit, SaleCustomerResult, Transaction } from '@/core/types'
import { saleTotals } from '@/core/discounts'
import { registerProfile } from '@/core/shopTypes'
import { useShop } from '@/stores/shop'

export type { LineExtras }

/** Lines merge only when product, unit, add-ons and note all match */
export const lineKey = (item: Pick<CartItem, 'product_id' | 'unit_id' | 'modifier_ids' | 'note'>) =>
  [item.product_id, item.unit_id, [...(item.modifier_ids ?? [])].sort().join('+'), item.note ?? ''].join('|')

export const useStore = defineStore('useStore', () => {
  const isLoading = ref(false),
    loaded = ref(false),
    products = ref<Product[]>([]),
    categories = ref<ProductCategory[]>([]),
    /** IDs of the last 30 days' best sellers, most sold first (from the server) */
    topSellerIds = ref<string[]>([]),
    selectedProducts = ref<CartItem[]>([]),
    paymentAmount = ref<number | null>(null),
    filter = ref<{ keyword: string; category: string | null }>({ keyword: '', category: null }),
    /** Restaurants and cafés: how this order is served, and the table (dine-in) */
    orderType = ref<OrderType | null>(null),
    tableNo = ref<string | null>(null),
    /** Senior citizen / PWD cardholders on this sale, and (restaurants) the diners sharing the bill */
    discountHolders = ref<DiscountHolder[]>([]),
    partySize = ref<number | null>(null),
    /** The line just added, highlighted in the cart so a scan can be checked at a glance */
    lastAddedKey = ref<string | null>(null),
    /** The customer this sale is for (optional): their history and stamp card */
    customer = ref<CustomerSummary | null>(null)

  const shop = useShop()
  /** How the register works for the current shop (shop type and onboarding details) */
  const profile = computed(() => registerProfile(shop.current))
  /** The order type in effect: the only one offered, or the one picked (default: the first) */
  const activeOrderType = computed<OrderType | null>(() => {
    const types = profile.value.orderTypes
    if (!types.length) return null
    return orderType.value && types.includes(orderType.value) ? orderType.value : types[0]!
  })

  async function getData() {
    isLoading.value = true
    try {
      const res = await ApiService.get<{ products: Product[]; categories: ProductCategory[]; top_sellers?: string[] }>(
        '/store/get/data'
      )
      products.value = res.data.products ?? []
      categories.value = res.data.categories ?? []
      topSellerIds.value = res.data.top_sellers ?? []
    } catch (e) {
      console.error(e)
    } finally {
      isLoading.value = false
      loaded.value = true
    }
  }

  /** Best sellers still on the register with a price, for the quick row (up to 8) */
  const topSellers = computed(() => {
    const byId = new Map(products.value.map((p) => [p.ID, p]))
    return topSellerIds.value
      .map((id) => byId.get(id))
      .filter((p): p is Product => !!p && p.units.length > 0)
      .slice(0, 8)
  })

  const filteredProducts = computed(() => {
    const keyword = filter.value.keyword.trim().toLowerCase()
    const category = filter.value.category
    if (!keyword && !category) return products.value
    return products.value.filter(
      (item) =>
        (!category || String(item.category_id) === category) &&
        (!keyword ||
          item.name.toLowerCase().includes(keyword) ||
          item.barcode?.toLowerCase().includes(keyword) ||
          item.units.some((u) => u.barcode?.toLowerCase() === keyword))
    )
  })

  /** Exact barcode match: a product's own barcode (its default unit) or a unit's barcode (e.g. a box) */
  function findBarcode(code: string): { product: Product; unit: ProductUnit } | null {
    const key = code.trim().toLowerCase()
    if (!key) return null
    for (const product of products.value) {
      const unit = product.units.find((u) => u.barcode?.toLowerCase() === key)
      if (unit) return { product, unit }
    }
    const product = products.value.find((p) => p.barcode?.toLowerCase() === key)
    const unit = product?.units[0]
    return product && unit ? { product, unit } : null
  }

  /** Restaurants and cafés split a senior / PWD discount by headcount */
  const groupMeal = computed(() => profile.value.orderTypes.length > 0)
  /** Items, senior / PWD discount, dine-in service charge (the server works it out the same way) */
  const totals = computed(() =>
    saleTotals({
      subtotal: sumItems(selectedProducts.value),
      holders: discountHolders.value.length,
      partySize: groupMeal.value ? (partySize.value ?? discountHolders.value.length) : null,
      vatRegistered: !!Number(shop.current?.vat_registered),
      serviceChargeRate: activeOrderType.value === 'dine_in' ? profile.value.serviceCharge : 0
    })
  )
  const subtotal = computed(() => totals.value.subtotal)
  const vatExempt = computed(() => totals.value.vatExempt)
  const discount = computed(() => totals.value.discount)
  const serviceCharge = computed(() => totals.value.serviceCharge)
  const total = computed(() => totals.value.total)
  /** Number of lines' quantities; a line sold by weight counts as one item */
  const itemCount = computed(() =>
    selectedProducts.value.reduce((count, item) => count + (item.allow_decimal ? 1 : item.quantity), 0)
  )
  const change = computed(() => roundMoney((paymentAmount.value ?? 0) - total.value))
  const canCheckout = computed(
    () => selectedProducts.value.length > 0 && (paymentAmount.value ?? 0) >= total.value
  )

  function addItem(product: Product, unit: ProductUnit, quantity = 1, extras?: LineExtras) {
    const picked = linePicks(extras?.picks ?? [])
    const line: CartItem = {
      product_id: product.ID,
      product_name: unit.is_default ? product.name : `${product.name} (${unit.name})`,
      unit_id: unit.ID,
      unit_name: unit.name,
      // The server prices it the same way: unit price + add-ons
      price: roundMoney(Number(unit.price) + picked.extra),
      quantity,
      allow_decimal: !!Number(product.allow_decimal),
      modifier_ids: picked.modifier_ids,
      modifiers: picked.modifiers,
      note: extras?.note || null
    }
    const existing = selectedProducts.value.find((item) => lineKey(item) === lineKey(line))
    lastAddedKey.value = lineKey(line)
    if (existing) {
      existing.quantity = roundQty(existing.quantity + quantity)
      existing.price = line.price
      return
    }
    selectedProducts.value.push(line)
  }

  function removeItem(index: number) {
    selectedProducts.value.splice(index, 1)
  }

  function clearCart() {
    selectedProducts.value = []
    paymentAmount.value = null
    tableNo.value = null
    lastAddedKey.value = null
    discountHolders.value = []
    partySize.value = null
    customer.value = null
  }

  /** Drops everything loaded for the current shop (used when switching shops or signing out). */
  function resetShopData() {
    clearCart()
    products.value = []
    categories.value = []
    topSellerIds.value = []
    filter.value = { keyword: '', category: null }
    orderType.value = null
    loaded.value = false
  }

  async function checkout() {
    const res = await ApiService.post<{ message: string; transaction: Transaction; customer: SaleCustomerResult | null; low_stock?: { name: string; stock: number }[] }>(
      '/transaction',
      {
        amount_paid: paymentAmount.value,
        order_type: activeOrderType.value,
        table_no: activeOrderType.value === 'dine_in' ? tableNo.value || null : null,
        discount_holders: discountHolders.value,
        party_size: groupMeal.value && discountHolders.value.length ? (partySize.value ?? discountHolders.value.length) : null,
        customer_id: customer.value?.ID ?? null,
        products: selectedProducts.value.map(({ product_id, unit_id, quantity, modifier_ids, note }) => ({
          product_id,
          unit_id,
          quantity,
          modifiers: modifier_ids ?? [],
          note: note ?? ''
        }))
      }
    )
    // Keep the on-screen counts in step with what the server just took
    for (const item of selectedProducts.value) {
      const product = products.value.find((p) => p.ID === item.product_id)
      const unit = product?.units.find((u) => u.ID === item.unit_id)
      if (product && Number(product.track_stock))
        product.stock = roundQty(Number(product.stock) - item.quantity * Number(unit?.units_per ?? 1))
    }
    return res.data
  }

  return {
    isLoading,
    loaded,
    products,
    categories,
    selectedProducts,
    paymentAmount,
    filter,
    orderType,
    tableNo,
    lastAddedKey,
    customer,
    profile,
    activeOrderType,
    filteredProducts,
    topSellers,
    discountHolders,
    partySize,
    groupMeal,
    subtotal,
    vatExempt,
    discount,
    serviceCharge,
    total,
    itemCount,
    change,
    canCheckout,
    getData,
    findBarcode,
    addItem,
    removeItem,
    clearCart,
    resetShopData,
    checkout
  }
})
