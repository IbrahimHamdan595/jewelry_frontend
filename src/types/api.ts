/**
 * A monetary amount as the API sends it (NEX-54): an exact decimal string
 * ("1234.56") from a backend that serialises Decimals, a JSON number from one
 * that still sends floats. Never do arithmetic or call `.toFixed` on it —
 * format it with `formatUSD` / `formatRate`, or convert it once with
 * `toFiniteNumber` (src/lib/utils.ts) where it enters a calculation.
 */
export type Money = string | number;

export type Karat = "K18" | "K21" | "K22" | "K24";
export type LotSource = "BUYBACK" | "MELT" | "SUPPLIER" | "SEED" | "ADJUSTMENT";
export type AdjustmentTarget = "LOT" | "PRODUCT" | "COIN_STOCK" | "OUNCE_STOCK";
export type AdjustmentReason = "LOSS" | "THEFT" | "GIFT" | "SAMPLE" | "CORRECTION";

export interface Category {
  id: string;
  name_en: string;
  name_ar: string;
  slug: string;
  is_active: boolean;
  created_at: string;
}
/**
 * PENDING: created on the POS (showroom), stock reserved, not yet paid.
 * COMPLETED: paid at the cashier — shown as "Paid".
 * CANCELLED: a pending order closed without payment (stock returned).
 */
export type OrderStatus = "PENDING" | "COMPLETED" | "REFUNDED" | "PARTIALLY_REFUNDED" | "VOIDED" | "CANCELLED";
/**
 * Mirrors the backend PaymentMethod enum (app/models/__init__.py). CREDIT is a
 * sale on account (accounts receivable): the till never offers it, but an order
 * recorded that way comes back from the API like any other.
 */
export type PaymentMethod = "CASH" | "CARD" | "MIXED" | "CREDIT";
/**
 * Mirrors the backend Role enum (jewelry_backend/app/models/__init__.py).
 * MANAGER is reserved there for a future approvals role and has no screens.
 * SALES is showroom staff: they build orders on the POS and the cashier takes
 * the money. See src/lib/access.ts for what each role may open.
 */
export type Role = "ADMIN" | "CASHIER" | "ACCOUNTANT" | "MANAGER" | "SALES";

export type ProductStatus = "AVAILABLE" | "SOLD" | "MELTED" | "RESERVED" | "INACTIVE";

export interface Product {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  category: string;
  category_id: string | null;
  karat: Karat;
  weight_grams: number;
  margin_percent: number;
  making_charge: number;
  photos: { url: string; isHero: boolean; order: number }[];
  is_active: boolean;
  // Phase 3 — product quantity
  on_hand_qty: number;
  /** Pieces unpaid orders took off on_hand_qty. */
  held_qty?: number;
  min_stock_qty: number | null;
  // Phase 4
  is_used: boolean;
  cost_basis_usd: number | string | null;
  status: ProductStatus;
  source_ref_type: string | null;
  source_ref_id: string | null;
  // Diamond / stone fields (feat/diamond-products)
  /** A Decimal: a string on the wire ("0.00" included, which is truthy). */
  stone_value_usd: Money | null;
  stone_cost_usd: number | null;
  stone_carats: number | null;
  stone_count: number | null;
  stone_cert: string | null;
  stone_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProductLookup extends Product {
  gold_rate_24k: Money;
  /** Decimal columns: strings on the wire. */
  purity_rate: Money;
  final_price: Money;
  photo_url: string | null;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
}

export type OrderItemKind = "PRODUCT" | "COIN" | "OUNCE";

export interface OrderItem {
  id: string;
  item_kind: OrderItemKind;
  product_id: string | null;
  coin_type_id: string | null;
  ounce_type_id: string | null;
  quantity: number;
  product_code: string;
  product_name: string;
  /** The item's Arabic name today; null when it has none. */
  product_name_ar?: string | null;
  karat: Karat;
  weight_grams: number;
  gold_rate_at_sale: number;
  margin_percent: number;
  making_charge: number;
  final_price: number;
  // Phase 1 — per-item refunds
  refunded_qty: number;
  refunded_amount: number | string;
  refunded_at: string | null;
}

export interface Cashier {
  id: string;
  name: string;
  email: string;
}

export interface Order {
  id: string;
  order_number: string;
  status: OrderStatus;
  /** null until the cashier collects payment. */
  payment_method: PaymentMethod | null;
  customer_name: string | null;
  /** Who created the order (the showroom / POS user). */
  cashier_id: string;
  cashier: Cashier;
  subtotal: number;
  vat_percent: number;
  vat_amount: number;
  discount_percent: number | string;
  discount_amount: number | string;
  total_usd: number;
  total_lbp: number;
  lbp_exchange_rate: number;
  voided_at: string | null;
  voided_by: string | null;
  void_reason: string | null;
  /** When / by whom the money was taken (null while PENDING). */
  paid_at?: string | null;
  paid_by?: string | null;
  paid_by_user?: Cashier | null;
  /** The customer the showroom captured (null for an anonymous till sale). */
  customer_id?: string | null;
  customer?: CustomerBrief | null;
  created_at: string;
  items: OrderItem[];
}

export interface CustomerBrief {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

/** POS: a returning customer matched by phone (GET /customers/lookup). */
export interface CustomerLookup extends CustomerBrief {
  paid_orders: number;
}

/** The customer details the showroom sends with a new order. */
export interface CustomerInput {
  name: string;
  phone: string;
  email?: string | null;
  notes?: string | null;
}

export interface CustomerStats {
  paid_orders: number;
  pending_orders: number;
  cancelled_orders: number;
  total_spent: Money;
  avg_order_value: Money;
  last_order_at: string | null;
}

export interface CustomerRow extends CustomerBrief, CustomerStats {
  created_at: string;
}

export interface CustomerListResponse {
  items: CustomerRow[];
  total: number;
}

/** A product the customer ordered: `orders` counts every order it was on
 *  (interest); `bought_qty` what they paid for and kept; `not_bought_qty`
 *  what sat on pending or cancelled orders. */
export interface CustomerInterestItem {
  product_code: string;
  product_name: string;
  item_kind: OrderItemKind;
  karat: Karat;
  orders: number;
  bought_qty: number;
  not_bought_qty: number;
  last_at: string | null;
}

export interface CustomerInterestBucket {
  key: string;
  label_en: string;
  label_ar: string | null;
  bought_qty: number;
  not_bought_qty: number;
}

export interface CustomerOrderRow {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_method: PaymentMethod | null;
  total_usd: Money;
  item_count: number;
  created_at: string;
  paid_at: string | null;
}

export interface CustomerDetail extends CustomerBrief {
  notes: string | null;
  created_at: string;
  created_by_name: string | null;
  stats: CustomerStats;
  top_items: CustomerInterestItem[];
  categories: CustomerInterestBucket[];
  karats: CustomerInterestBucket[];
  orders: CustomerOrderRow[];
}

export interface OrderSummary {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_method: PaymentMethod | null;
  customer_name: string | null;
  cashier: Cashier;
  total_usd: number;
  total_lbp: number;
  item_count: number;
  created_at: string;
  paid_at?: string | null;
}

export interface OrderListResponse {
  items: OrderSummary[];
  total: number;
  /** Decimal strings ("20572.48"): never JSON numbers, on either backend. */
  total_revenue: string;
  avg_order_value: string;
}

export interface GoldRate {
  rate_24k: Money;
  rate_22k: Money;
  rate_21k: Money;
  rate_18k: Money;
  source: string;
  fetched_at: string;
  is_stale: boolean;
  // Phase 6 — sustained feed staleness → "market closed" banner
  market_closed: boolean;
}

export interface GoldRateHistoryPoint {
  rate_24k: Money;
  rate_22k: Money;
  rate_21k: Money;
  rate_18k: Money;
  per_karat_backfilled: boolean;
  fetched_at: string;
}

export interface Settings {
  id: string;
  store_name: string;
  store_name_ar: string | null;
  logo_url: string | null;
  address: string;
  phone: string;
  vat_number: string | null;
  default_margin_pct: number;
  default_making_charge: number;
  markup_k18: number;
  markup_k21: number;
  markup_k24: number;
  vat_percent: number;
  lbp_exchange_rate: number;
  receipt_footer: string | null;
  gold_refresh_minutes: number;
  default_buyback_margin_mode: "USD_PER_GRAM" | "PERCENT";
  default_buyback_margin_value: number | string;
  buyback_rate_drift_pct_max: number | string;
  nisab_grams: number | string;
  max_discount_percent: number | string;
  /**
   * Whether sales/purchases/payments post to the general ledger. Optional
   * until the backend exposes it on GET/PATCH /settings (NEX-52); the UI
   * treats "absent" as unknown, never as off.
   */
  accounting_auto_post_enabled?: boolean;
  updated_at: string;
}

/** GET /accounting/ledger/verify — the GL hash chain and its head row. */
export interface LedgerVerify {
  status: "empty" | "intact" | "broken" | string;
  head_matches: boolean;
  head_row_count: number;
}

export interface Staff {
  id: string;
  email: string;
  name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

/**
 * GET /reports/dashboard. Money is `Money` (a decimal string once the backend
 * serialises exactly, a number before that); counts, gram weights and
 * percentages are plain numbers.
 */
export interface DashboardData {
  today_orders: number;
  today_revenue: Money;
  week_revenue: Money;
  prev_week_revenue: Money;
  gold_rate_24k: Money | null;
  chart_data: { date: string; revenue: Money; is_today: boolean }[];
  top_sellers: { code: string; name: string; karat: Karat; units: number; revenue: Money }[];
  recent_orders: { id: string; order_number: string; status: OrderStatus; total_usd: Money; cashier: string; created_at: string }[];
  // Phase 4 — recent supplier purchases (dashboard receipt links)
  recent_purchases?: { id: string; supplier: string; occurred_at: string; total_cash_due: Money; item_count: number }[];
  // Phase 7 — inventory pulse
  inventory?: {
    pure_gold_by_karat: { karat: Karat; grams_remaining: number; lot_count: number }[];
    coins: { on_hand_total: number; distinct_types: number };
    ounces: { on_hand_total: number; distinct_types: number };
    low_stock_alerts: number;
  };

  // ── Jeweler dashboard (Phases A–E) ──────────────────────────────────────────
  // Phase A — headline KPIs
  gold_weight_sold_today_by_karat: { karat: Karat; grams: number }[];
  gold_weight_sold_week_by_karat: { karat: Karat; grams: number }[];
  avg_invoice_value_today: Money;
  making_charges_today: Money;
  making_charges_week: Money;
  gold_rate_is_stale: boolean;
  gold_rate_fetched_at: string | null;
  // Phase B — money pulse (cash & VAT are null until the GL is live)
  receivables: { total: Money; b0_30: Money; b31_60: Money; b61_90: Money; b90_plus: Money };
  payables_aging: {
    cash_total: Money; b0_30: Money; b31_60: Money; b61_90: Money; b90_plus: Money;
    /** Grams, not money. */
    metal_owed_by_karat: Record<string, number>;
  };
  cash_bank_balance: Money | null;
  vat_position: { net_payable: Money; direction: string; period_label: string } | null;
  // Phase C — profitability (null until cost-captured sales exist; go-forward)
  profitability: { gross_profit: Money; gross_margin_pct: number | null; profit_per_gram: Money | null; since: string } | null;
  // Phase D — inventory health
  inventory_value: {
    total_usd: Money; pure_gold_usd: Money; coins_usd: Money; ounces_usd: Money;
    products_usd: Money; rate_24k: Money | null; method: string;
  };
  inventory_aging: { d0_90: number; d90_180: number; d180_365: number; d365_plus: number };
  dead_stock_count: number;
  // Phase E — loss-prevention
  loss_prevention: { order_voids: number; rate_overrides: number; excess_discount_orders: number };
}

// ── Inventory layer (Phases 1-7) ─────────────────────────────────────────────

export interface Lot {
  id: string;
  karat: Karat;
  weight_grams: string;
  weight_remaining_grams: string;
  source: LotSource;
  source_ref_type: string | null;
  source_ref_id: string | null;
  cost_basis_usd: number;
  acquired_at: string;
  notes: string | null;
  /** The owner's name for the lot; null when none was given. */
  label: string | null;
  is_depleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface LotListResponse {
  items: Lot[];
  total: number;
  page: number;
  page_size: number;
}

export interface LotKaratTotal {
  karat: Karat;
  total_remaining_grams: number;
  total_original_grams: number;
  lot_count: number;
  cost_basis_remaining_usd: number;
}

export interface LotTotalsResponse {
  by_karat: LotKaratTotal[];
  grand_total_remaining_grams: number;
}

export interface ManualAdjustment {
  id: string;
  target_type: AdjustmentTarget;
  target_id: string;
  delta: number;
  reason: AdjustmentReason;
  notes: string;
  occurred_at: string;
  actor_user_id: string;
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  event_type: string;
  actor_user_id: string;
  /** The actor's name, null when the user is gone. */
  actor_name: string | null;
  occurred_at: string;
  ref_type: string;
  ref_id: string;
  /** A readable name for the referenced row (product, lot, supplier…), null when it has none. */
  ref_label: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface LedgerListResponse {
  items: LedgerEntry[];
  total: number;
  page: number;
  page_size: number;
}

export interface InventoryAlertRow {
  kind: "COIN" | "OUNCE" | "PRODUCT";
  id: string;
  code: string;
  name_en: string;
  on_hand_qty: number;
  min_stock_qty: number;
}

export interface InventoryAlertsResponse {
  below_threshold: InventoryAlertRow[];
  total: number;
}

export type MarginMode = "USD" | "PERCENT";

export interface UnitType {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  karat: Karat;
  weight_grams: number;
  markup_per_gram: number;
  margin_mode: MarginMode;
  margin_value: number;
  on_hand_qty: number;
  /** Pieces unpaid orders took off on_hand_qty. */
  held_qty?: number;
  min_stock_qty: number | null;
  photo_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** GET /inventory/holdings: one row per piece on hand (a lot or a used piece has no code; a lot has no qty). */
export interface HoldingItem {
  source: "products" | "coins" | "ounces" | "lots" | "used";
  karat: Karat;
  group_en: string | null;
  group_ar: string | null;
  id: string;
  code: string | null;
  name_en: string | null;
  name_ar: string | null;
  qty: number | null;
  grams: string;
}

export interface UnitTypeListResponse {
  items: UnitType[];
  total: number;
  page: number;
  page_size: number;
}

export interface UnitPrice {
  type_id: string;
  code: string;
  gold_rate_24k: Money;
  /** Decimal columns: strings on the wire. */
  effective_rate: Money;
  metal_value: Money;
  margin_amount: Money;
  final_price: Money;
  on_hand_qty: number;
  rate_source: string;
  rate_is_stale: boolean;
}

// ── Suppliers + AP (Phase 5) ─────────────────────────────────────────────────

export type SupplierPurchaseMode = "CASH" | "GOLD" | "MIXED";
export type SupplierItemKind = "PRODUCT" | "COIN" | "OUNCE" | "PURE_GOLD";
export type DebtUnit = "CASH" | "GOLD";

export interface Supplier {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  default_currency: string;
  payment_terms: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SupplierListResponse {
  items: Supplier[];
  total: number;
  page: number;
  page_size: number;
}

export interface SupplierBalance {
  unit: DebtUnit;
  karat: string | null;
  balance: number;
}

export interface SupplierPurchaseItem {
  id: string;
  item_kind: SupplierItemKind;
  product_id: string | null;
  coin_type_id: string | null;
  ounce_type_id: string | null;
  lot_id: string | null;
  quantity: number | null;
  weight_grams: number | null;
  karat: Karat | null;
  unit_cost_usd: number;
  notes: string | null;
}

export interface SupplierPurchase {
  id: string;
  supplier_id: string;
  occurred_at: string;
  payment_mode: SupplierPurchaseMode;
  trade_markup_per_gram: number | null;
  total_cash_due: number;
  total_grams_due_by_karat: Record<string, string>;
  cash_paid_at_creation: number;
  grams_paid_at_creation_by_karat: Record<string, string>;
  notes: string | null;
  created_by_user_id: string;
  created_at: string;
  items: SupplierPurchaseItem[];
}

// Phase 5 — store-wide supplier purchase list (unified orders page)
export interface PurchaseListItem {
  id: string;
  supplier_id: string;
  supplier_name: string;
  occurred_at: string;
  payment_mode: SupplierPurchaseMode;
  total_cash_due: number | string;
  total_grams_due_by_karat: Record<string, string>;
  item_count: number;
  notes: string | null;
}

export interface PurchaseListResponse {
  items: PurchaseListItem[];
  total: number;
  page: number;
  page_size: number;
}

export interface SupplierPayment {
  id: string;
  supplier_id: string;
  paid_at: string;
  unit: DebtUnit;
  karat: Karat | null;
  amount: number;
  source_lot_ids: string[] | null;
  paid_by_user_id: string;
  notes: string | null;
}

export interface SupplierDetail {
  supplier: Supplier;
  balances: SupplierBalance[];
  purchases: SupplierPurchase[];
  payments: SupplierPayment[];
}

export interface APSupplierRow {
  supplier_id: string;
  supplier_name: string;
  balances: SupplierBalance[];
}

export interface AccountsPayable {
  total_cash_owed: number;
  total_grams_owed_by_karat: Record<string, number>;
  suppliers: APSupplierRow[];
}

export interface ReconcileDrift {
  supplier_id: string;
  supplier_name?: string;
  unit: DebtUnit;
  karat: string | null;
  /** Decimal-as-string fields */
  stored: string;
  computed: string;
  drift: string;
}

export interface ReconcileResponse {
  supplier_balance_drifts: ReconcileDrift[];
  drift_count: number;
  discord_alerted: boolean;
}

// ── Walk-in buybacks (Phase 3) ────────────────────────────────────────────────

export type BuybackKind = "PURE_GOLD" | "COIN" | "OUNCE" | "USED_PRODUCT";
export type BuybackMarginMode = "USD_PER_GRAM" | "PERCENT";
export type BuybackPriceMode = "FORMULA" | "MANUAL";

export interface WalkinBuyback {
  id: string;
  occurred_at: string;
  seller_name: string;
  seller_phone: string;
  cashier_id: string;
  kind: BuybackKind;
  karat: Karat | null;
  weight_grams: number | string | null;
  quantity: number | null;
  coin_type_id: string | null;
  ounce_type_id: string | null;
  result_lot_id: string | null;
  product_id: string | null;
  buy_price_usd: number | string;
  gold_rate_at_buy: number | string;
  buyback_margin_mode: BuybackMarginMode | null;
  buyback_margin_value: number | string | null;
  price_mode: BuybackPriceMode;
  notes: string | null;
}

export interface BuybackListResponse {
  items: WalkinBuyback[];
  total: number;
  page: number;
  page_size: number;
}

// ── Shared receipt shape (Phase 0) — mirrors backend app/schemas/receipt.py ──
export type ReceiptType = "SALE" | "SUPPLIER_PURCHASE" | "BUYBACK";

export interface ReceiptStore {
  name: string;
  name_ar: string | null;
  logo_url: string | null;
  address: string;
  phone: string;
  vat_number: string | null;
  footer: string | null;
}

export interface ReceiptParty {
  role: "customer" | "supplier" | "seller";
  name: string | null;
  phone: string | null;
}

export interface ReceiptLine {
  description: string;
  description_ar: string | null;
  code: string | null;
  karat: string | null;
  weight_grams: number | string | null;
  quantity: number | string | null;
  unit_price: number | string | null;
  line_total: number | string;
  /** A Decimal: a string on the wire, like the other amounts on a line. */
  stone_value?: Money | null;
  /** Units of this line already refunded (sale receipts only). */
  refunded_qty?: number;
}

export interface ReceiptTotals {
  subtotal: number | string;
  discount_percent: number | string | null;
  discount_amount: number | string | null;
  vat_percent: number | string | null;
  vat_amount: number | string | null;
  total_usd: number | string;
  total_lbp: number | string | null;
  lbp_exchange_rate: number | string | null;
}

export interface Receipt {
  type: ReceiptType;
  reference: string;
  issued_at: string;
  store: ReceiptStore;
  cashier_name: string | null;
  party: ReceiptParty;
  lines: ReceiptLine[];
  totals: ReceiptTotals;
  payment_method: string | null;
  notes: string | null;
  /** The order's status (sale receipts only; buyback and purchase receipts carry none). */
  status?: "COMPLETED" | "PARTIALLY_REFUNDED" | "REFUNDED" | "VOIDED" | null;
}

// ── Stale gold rate guard (see backend app/core/gold_guard.py) ───────────────

/** Cashier's acceptance of one specific stale rate, sent with a sale/buyback. */
export interface StaleRateAck {
  rate_fetched_at: string;
}

export type StaleRateErrorCode = "STALE_RATE_ACK_REQUIRED" | "STALE_RATE_ACK_MISMATCH";

export interface StaleRateErrorDetail {
  code: StaleRateErrorCode;
  message: string;
  /**
   * Display only. The acknowledgement a client sends back is `StaleRateAck`:
   * the rate's timestamp, never the rate.
   */
  rate_24k: Money;
  rate_fetched_at: string;
  age_minutes: number;
}
