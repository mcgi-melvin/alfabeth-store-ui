import type { WeekHours } from './hours'

/** Stock is counted in this unit */
export type BaseUnit = 'pc' | 'kg' | 'g' | 'L' | 'ml' | 'm'

/** One way to sell a product (Piece, Pack, Dozen, Box, kg …) */
export interface ProductUnit {
  ID: string
  name: string
  /** Base units taken from stock per 1 sold */
  units_per: number
  price: number
  barcode: string | null
  is_default: boolean
  sort: number
}

/** One choice in an add-on group, e.g. "Oat milk" +25 */
export interface ModifierOption {
  ID: string
  name: string
  price: number
  /** How many of it one item can have (1 = pick once) */
  max_quantity: number
  /** Picked in advance */
  is_default: boolean
  /** false = sold out for now */
  available: boolean
  /** Manage screen only: which of the group's products offer it ('all', 'only' product_ids, or 'except' product_ids) */
  show_on?: ShowOn
  product_ids?: string[]
}

export type ShowOn = 'all' | 'only' | 'except'

/** Add-ons shared by products (size, sugar level, extra shot, toppings …) */
export interface ModifierGroup {
  ID: string
  name: string
  /** 0 = optional */
  min_select: number
  /** 0 = no limit */
  max_select: number
  /** e.g. "Pick 1", "Optional, up to 3" */
  rule: string
  options: ModifierOption[]
  /** Manage screen only: products that offer this group */
  product_ids?: string[]
}

/** Add-ons and note picked for one cart line (register or online shop) */
export interface LineExtras {
  picks: { group: ModifierGroup; option: ModifierOption; quantity: number }[]
  note: string
}

/** A product that can be added to a cart (register product or online catalog product) */
export interface AddableProduct {
  name: string
  /** What's included, ingredients … (line breaks kept), null when none */
  description?: string | null
  /** kcal per serving, null when not set */
  calories?: number | null
  base_unit: BaseUnit
  allow_decimal: boolean | number
  units: Pick<ProductUnit, 'ID' | 'name' | 'units_per' | 'price' | 'is_default'>[]
  modifier_groups: ModifierGroup[]
}

/** An add-on as sold (copied onto the sale line) */
export interface PickedModifier {
  group: string
  name: string
  /** Price of one */
  price: number
  /** e.g. 3 for 3× Extra rice; missing on carts saved before quantities existed */
  quantity?: number
}

/** A unit being edited (no ID yet when new) */
export type ProductUnitDraft = Omit<ProductUnit, 'ID' | 'sort' | 'price'> & { ID?: string; price: number | null }

export type ShopRole = 'owner' | 'manager' | 'cashier'

/* ---------- Shop types (onboarding) ---------- */

export type ShopTypeFieldKind = 'text' | 'number' | 'boolean' | 'select' | 'multiselect'
export type BusinessDetailValue = string | number | boolean | string[]
export type BusinessDetails = Record<string, BusinessDetailValue>

export interface ShopTypeField {
  key: string
  label: string
  kind: ShopTypeFieldKind
  required?: boolean
  hint?: string
  min?: number
  max?: number
  decimals?: number
  options?: { value: string; label: string }[]
}

export interface ShopType {
  code: string
  name: string
  description: string
  icon: string
  fields: ShopTypeField[]
  starter_categories: string[]
}

export interface Shop {
  ID: string
  name: string
  slug: string
  owner_id: string
  /** The kind of shop picked during onboarding; null for shops made before onboarding existed */
  business_type: string | null
  business_details: BusinessDetails | null
  address: string | null
  phone: string | null
  receipt_footer: string | null
  /** Prices include 12% VAT; senior / PWD sales are VAT-exempt */
  vat_registered?: number | boolean
  tin?: string | null
  online_enabled: number
  pickup_enabled: number
  delivery_enabled: number
  delivery_fee: number | string
  /** When set, the delivery fee depends on the customer's area */
  delivery_zones?: DeliveryZone[] | null
  min_order: number | string
  /** Free-text note shown with the hours (e.g. "Closed on holidays") */
  opening_hours: string | null
  /** Weekly hours (core/hours.ts); null = always open */
  hours?: WeekHours | null
  /** Usual minutes to prepare an order */
  prep_minutes?: number
  /** Customers may schedule orders for later */
  order_ahead?: number
  /** Facebook page username for the Message button */
  messenger?: string | null
  viber?: string | null
  /** QR payment (GCash, Maya, banks) checked by the shop */
  qr_enabled?: number
  qr_codes?: QrCode[] | null
  /** Logo file name (uploads/logos) */
  logo?: string | null
  /** Color theme name (core/branding.ts); null = default teal */
  accent?: string | null
  hide_out_of_stock: number
  payments_enabled: number
  paymongo_connected: boolean
  paymongo_mode: 'test' | 'live' | null
  notify_email: string | null
  role: ShopRole
  plan_code: string
  plan_expires: string | null
  /** The plan the shop runs on right now (an expired paid plan falls back to free) */
  plan: Plan
  plan_expired: boolean
  status: 'active' | 'suspended'
  suspended_reason: string | null
  date_created: string
}

/* ---------- Plans ---------- */

export type PlanFeature = 'online_orders' | 'online_payments' | 'exports' | 'loyalty'

export interface Plan {
  code: string
  name: string
  description: string
  price: number
  period_days: number
  /** null = unlimited */
  max_products: number | null
  max_staff: number | null
  online_orders: boolean
  online_payments: boolean
  exports: boolean
  /** Stamp card, rewards and customer emails */
  loyalty: boolean
}

export interface PlanPayment {
  ID: string
  shop_id: string
  plan_code: string
  amount: number
  days: number
  method: 'paymongo' | 'manual'
  status: 'pending' | 'paid' | 'expired' | 'failed'
  checkout_url?: string | null
  period_end: string | null
  note: string | null
  paid_at: string | null
  date_created: string
}

export interface ShopPlanState {
  plan: Plan
  assigned_plan: string
  plan_expires: string | null
  expired: boolean
  usage: { products: number; staff: number }
  plans: Plan[]
  can_pay_online: boolean
  contact_email: string | null
  payments: PlanPayment[]
}

/* ---------- Platform admin ---------- */

export interface AdminShop {
  ID: string
  name: string
  slug: string
  owner_id: string
  owner_username: string
  owner_email: string
  owner_first_name: string
  owner_last_name: string
  plan_code: string
  plan_expires: string | null
  plan: { code: string; name: string }
  plan_expired: boolean
  status: 'active' | 'suspended'
  suspended_reason: string | null
  suspended_at: string | null
  online_enabled: boolean
  payments_enabled: boolean
  products: number
  staff: number
  sales_30d: number
  revenue_30d: number
  last_sale: string | null
  date_created: string
}

export interface AdminUser {
  ID: string
  username: string
  email: string
  first_name: string
  last_name: string
  role: string
  is_admin: boolean
  suspended_at: string | null
  suspended_reason: string | null
  last_login: string | null
  shops_owned: number
  staff_of: number
  date_created: string
}

export interface AdminLogItem {
  ID: string
  action: string
  entity?: string
  entity_id?: string | null
  summary: string
  admin_username: string | null
  date_created: string
}

export interface AdminOverview {
  shops: { total: number; suspended: number; new_30d: number; by_plan: { code: string; name: string; count: number }[] }
  users: { total: number; suspended: number; new_30d: number }
  sales_30d: { count: number; total: number }
  orders_30d: number
  plan_revenue: { last_30d: number; all_time: number }
  expiring: { ID: string; name: string; plan_code: string; plan_expires: string }[]
  recent_shops: { ID: string; name: string; date_created: string; owner_username: string }[]
  online_plan_payments: boolean
}

export type AdminPlan = Plan & { sort: number; shops: number }

export interface Product {
  ID: string
  shop_id: string
  /** Optional: coffee shops, eateries etc. sell items without barcodes */
  barcode: string | null
  name: string
  /** Optional: what's included, ingredients, allergens … (line breaks kept) */
  description: string | null
  /** Optional: kcal per serving */
  calories: number | null
  /** Photo file name (see productImageUrl), null when none */
  image: string | null
  category_id: string | number | null
  base_unit: BaseUnit
  allow_decimal: number
  /** Cost per base unit, for profit reports */
  cost: number | null
  archived: number
  track_stock: number
  stock: number
  low_stock_threshold: number
  user_id: string
  date_created: string
  /** Active selling units, default first */
  units: ProductUnit[]
  /** Add-on groups this product offers, in order (only groups with options) */
  modifier_groups: ModifierGroup[]
}

export interface ProductCategory {
  ID: string | number
  name: string
  description: string | null
  product_count?: number
}

export interface ShopMember {
  user_id: string
  username: string
  email: string
  first_name: string
  last_name: string
  role: ShopRole
  date_created: string
}

export interface SalesReport {
  from: string
  to: string
  totals: {
    sales: number
    transactions: number
    items: number
    average: number
    /** Cost and profit only cover lines whose product had a cost */
    cost: number
    profit: number
    costed_sales: number
    /** Dine-in service charges collected (not part of item sales) */
    service_charge?: number
    /** Senior / PWD discounts and VAT exemptions given, and on how many sales */
    discounts?: number
    discounted_sales?: number
  }
  days: { day: string; transactions: number; sales: number }[]
  by_source: { source: 'pos' | 'online'; transactions: number; sales: number }[]
  top_products: { product_id: string; name: string; quantity: number; sales: number }[]
}

export interface CartItem {
  product_id: string
  product_name: string
  unit_id: string
  unit_name: string
  price: number
  quantity: number
  /** Quantity can have decimals (sold by weight/volume) */
  allow_decimal?: boolean
  /** Add-ons picked; price already includes them */
  modifiers?: PickedModifier[]
  /** Option IDs sent to the server, an ID repeated once per extra (3× Extra rice = its ID 3 times) */
  modifier_ids?: string[]
  note?: string | null
}

export interface TransactionItem extends CartItem {
  ID?: string
  transaction_id?: string
}

export interface Transaction {
  ID: string
  receipt_no: number | null
  public_token: string | null
  shop_id: string
  user_id: string
  amount_paid: number
  source?: 'pos' | 'online'
  /** Restaurants and cafés: how the order was served */
  order_type?: OrderType | null
  table_no?: string | null
  /** Added on top of the items (dine-in service charge); DECIMAL columns may arrive as strings */
  service_charge?: number | string
  /** Senior / PWD cardholders the discount was given to */
  discount_holders?: DiscountHolder[] | null
  /** Restaurants: diners sharing the bill */
  party_size?: number | null
  vat_exempt?: number | string
  discount?: number | string
  date_created: string
  items: TransactionItem[]
}

export interface DiscountHolder {
  kind: 'senior' | 'pwd'
  name: string
  id_no: string
}

export type OrderType = 'dine_in' | 'takeout' | 'delivery'

export interface User {
  ID: string
  email: string
  username: string
  first_name: string
  last_name: string
  role: string
  date_created: string
}

export interface UserSession {
  ID: string
  token: string
  user_id: string
  expires: number
  date_created: string
}

export type Severity = 'success' | 'info' | 'warn' | 'error' | 'secondary' | 'contrast'

/* ---------- Online orders ---------- */

export type StockReason = 'sale' | 'online_order' | 'order_cancelled' | 'restock' | 'adjustment' | 'damaged' | 'return' | 'initial'

export interface StockMovement {
  ID: string
  quantity_change: number
  stock_after: number
  reason: StockReason
  note: string | null
  user_name: string | null
  date_created: string
}

export interface ActivityItem {
  ID: string
  action: string
  entity: 'product' | 'category' | 'modifier' | 'shop' | 'user' | 'order' | 'export' | 'customer'
  entity_id: string | null
  summary: string
  user_name: string | null
  username: string | null
  date_created: string
}

export interface PublicReceipt {
  receipt_no: number
  amount_paid: number
  source: 'pos' | 'online'
  order_type?: OrderType | null
  table_no?: string | null
  service_charge?: number
  vat_exempt?: number
  discount?: number
  discount_holders?: DiscountHolder[] | null
  vat_registered?: number
  tin?: string | null
  date_created: string
  shop_name: string
  shop_address: string | null
  shop_phone: string | null
  shop_logo?: string | null
  shop_accent?: string | null
  receipt_footer: string | null
  items: { product_name: string; quantity: number; price: number; modifiers?: PickedModifier[]; note?: string | null }[]
}

export type OrderStatus = 'pending' | 'confirmed' | 'ready' | 'completed' | 'cancelled'
export type Fulfillment = 'pickup' | 'delivery'
export type PaymentMethod = 'cash' | 'online' | 'qr'

export interface DeliveryZone {
  name: string
  fee: number
}

/** How customers reach a shop */
export interface ShopContacts {
  phone: string | null
  messenger: string | null
  viber: string | null
}

/** A payment QR a shop shows at checkout */
export interface QrCode {
  id: string
  /** GCash, Maya, BPI … (core/qrCodes.ts) */
  provider: string
  /** Account name and number */
  label: string | null
  /** File name in uploads/qr */
  image: string
}
export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed'

export interface OrderItem {
  product_id?: string
  unit_id?: string | null
  product_name: string
  unit_name: string | null
  price: number
  quantity: number
  modifiers?: PickedModifier[]
  note?: string | null
}

export interface Order {
  ID: string
  number: number
  token: string
  status: OrderStatus
  fulfillment: Fulfillment
  /** null = as soon as possible */
  scheduled_for: string | null
  /** When the shop expects it ready, set when accepting */
  ready_at: string | null
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  /** QR payment: which code the customer used (e.g. "BPI") */
  payment_channel: string | null
  /** QR payment reference number from the customer */
  payment_ref: string | null
  /** QR payment screenshot (staff only) */
  payment_proof?: string | null
  paid_at?: string | null
  customer_name: string
  customer_phone: string
  customer_email: string | null
  address: string | null
  landmark: string | null
  delivery_zone: string | null
  latitude?: number | null
  longitude?: number | null
  note: string | null
  subtotal: number
  delivery_fee: number
  total: number
  cancel_reason: string | null
  cancelled_by: 'customer' | 'shop' | 'system' | null
  transaction_id: string | null
  date_created: string
  date_updated: string
  items: OrderItem[]
}

export type PublicOrder = Omit<Order, 'ID' | 'transaction_id' | 'customer_email' | 'paid_at' | 'payment_proof' | 'latitude' | 'longitude'> & {
  checkout_url: string | null
  shop: ShopContacts & { name: string; slug: string; address: string | null; qr_codes: QrCode[] }
}

export interface PublicShop extends ShopContacts {
  name: string
  slug: string
  address: string | null
  opening_hours: string | null
  hours: WeekHours | null
  prep_minutes: number
  order_ahead: boolean
  /** Products listed under category headings (the owner's choice) */
  menu_grouped?: boolean
  logo?: string | null
  accent?: string | null
  pickup_enabled: boolean
  delivery_enabled: boolean
  delivery_fee: number
  delivery_zones: DeliveryZone[]
  min_order: number
  online_payment: boolean
  /** The shop's payment QR codes; empty when QR payment is off */
  qr_codes: QrCode[]
  /** The stamp card, when the shop runs one */
  loyalty: PublicLoyalty | null
}

export interface CatalogProduct {
  ID: string
  name: string
  description: string | null
  calories: number | null
  image: string | null
  category_id: string | number | null
  base_unit: BaseUnit
  allow_decimal: boolean
  units: Pick<ProductUnit, 'ID' | 'name' | 'units_per' | 'price' | 'is_default'>[]
  /** Add-on groups (size, sugar level …), only those with options */
  modifier_groups: ModifierGroup[]
  /** Base units available, or null when the shop doesn't track this product's stock */
  stock: number | null
  low_stock: boolean
}

/* ---------- Customers and the stamp card ---------- */

export interface PublicLoyalty {
  stamps_needed: number
  stamp_min_spend: number
  stamp_reward: string
  birthday_reward: string | null
  welcome_reward: string | null
}

export interface LoyaltySettings {
  enabled: boolean
  /** The shop's plan includes rewards */
  allowed: boolean
  /** Running: enabled, allowed and a reward set */
  active: boolean
  stamps_needed: number
  stamp_min_spend: number
  stamp_reward: string
  birthday_reward: string
  welcome_reward: string
  stamps_given_30?: number
  rewards_given_30?: number
}

export type RewardType = 'stamps' | 'birthday' | 'welcome'
export interface CustomerReward {
  type: RewardType
  reward: string
}

export interface CustomerSummary {
  ID: string
  name: string
  phone: string
  email: string | null
  tags: string[]
  stamps: number
  birthday: string | null
  has_account: boolean
  marketing_opt_in: boolean
  orders: number
  spent: number
  last_seen: string | null
  date_created: string
  /** Lookup results (register) */
  rewards?: CustomerReward[]
}

export interface CustomerDetail extends CustomerSummary {
  address: string | null
  landmark: string | null
  delivery_zone: string | null
  note: string | null
  first_seen: string
  average: number
  account_email: string | null
}

export interface LoyaltyEvent {
  ID: string
  type: 'earn' | 'adjust' | RewardType
  stamps: number
  reward: string | null
  note: string | null
  user_name: string | null
  date_created: string
}

export interface CustomerHistory {
  customer: CustomerDetail
  top_items: { name: string; quantity: number; times: number }[]
  sales: { ID: string; receipt_no: number | null; source: 'pos' | 'online'; date_created: string; total: number; lines: number }[]
  open_orders: { ID: string; number: number; status: OrderStatus; fulfillment: Fulfillment; total: number; date_created: string }[]
  events: LoyaltyEvent[]
  rewards: CustomerReward[]
  loyalty: LoyaltySettings
}

export interface Campaign {
  ID: string
  subject: string
  audience: string
  recipients: number
  sent: number
  status: 'sending' | 'sent' | 'stopped'
  user_name: string | null
  date_created: string
}

export type CampaignAudience = { who: 'all' | 'inactive' | 'tag' | 'birthday' | 'new' | 'regulars'; days?: number; tag?: string }

/** A customer's own account on a shop's page */
export interface CustomerAccount {
  profile: {
    name: string
    phone: string
    email: string
    address: string
    landmark: string
    delivery_zone: string
    birthday: string | null
    marketing_opt_in: boolean
  }
  stamps: number
  loyalty: PublicLoyalty | null
  rewards: CustomerReward[]
  orders: { number: number; token: string; status: OrderStatus; fulfillment: Fulfillment; total: number; date_created: string; items: OrderItem[] }[]
  receipts: { token: string; receipt_no: number | null; total: number; date_created: string }[]
}

/** The stamp card after a register sale */
export interface SaleCustomerResult {
  ID: string
  name: string
  stamps: number
  stamped: number
  stamps_needed: number | null
  stamp_reward: string | null
  rewards: CustomerReward[]
}

/** One product as the online menu editor sees it (GET /menu) */
export interface MenuProduct {
  ID: string
  name: string
  image: string | null
  category_id: string | null
  sort: number
  featured_rank: number | null
  online_hidden: boolean
  price: number | null
  unit: string | null
  /** Sales in the last 30 days */
  sales: number
}
export interface MenuCategory {
  ID: string
  name: string
  sort: number
  product_count: number
}
export interface OnlineMenu {
  menu_grouped: boolean
  categories: MenuCategory[]
  products: MenuProduct[]
}
