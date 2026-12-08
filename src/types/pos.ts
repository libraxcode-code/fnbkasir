export type PeriodStatus = 'ACTIVE' | 'CLOSED';
export type ProductType = 'MENU' | 'RAW_MATERIAL';
export type TransactionType = 'SALE' | 'STAFF_MEAL' | 'WASTE';
export type StockLogType = 'OPENING_BALANCE' | 'IN' | 'SALE' | 'STAFF_MEAL' | 'WASTE' | 'ADJUSTMENT';
export type PaymentMethod = 'CASH' | 'QRIS' | 'TRANSFER' | 'DEBIT' | 'INTERNAL';
export type NavTab = 'pos' | 'inventory' | 'reports' | 'closing' | 'settings';

export interface Period {
  id: number;
  periodCode: string; // e.g. "2026-12"
  periodLabel: string; // e.g. "Desember 2026"
  dbFilename: string; // e.g. "pos_2026_12.db"
  status: PeriodStatus;
  openedAt: string;
  closedAt: string | null;
}

export interface MonthlySummary {
  id: number;
  periodCode: string;
  totalSalesRevenue: number;
  totalHpp: number;
  totalGrossProfit: number;
  totalStaffMealHpp: number;
  totalWasteHpp: number;
  closingInventoryValue: number;
  transactionCount: number;
  createdAt: string;
}

export interface StoreSettings {
  id: number;
  storeName: string;
  address: string;
  phone: string;
  receiptFooter: string;
}

export interface Category {
  id: number;
  name: string;
  createdAt: string;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  categoryId: number;
  categoryName: string;
  productType: ProductType;
  buyPrice: number;
  sellPrice: number;
  stock: number;
  minStock: number;
  unit: string;
  updatedAt: string;
}

export interface ProductRecipe {
  id: number;
  menuProductId: number;
  ingredientProductId: number;
  ingredientName: string;
  ingredientUnit: string;
  ingredientBuyPrice: number;
  qtyNeeded: number;
}

export interface TransactionRecord {
  id: number;
  periodCode: string;
  invoiceNumber: string;
  transactionType: TransactionType;
  totalAmount: number;
  totalHpp: number;
  totalProfit: number;
  discount: number;
  paymentMethod: PaymentMethod | string;
  cashReceived: number;
  changeAmount: number;
  notes: string;
  createdAt: string;
  itemCount: number;
}

export interface TransactionItem {
  id: number;
  transactionId: number;
  productId: number;
  productNameSnapshot: string;
  qty: number;
  buyPriceSnapshot: number;
  sellPriceSnapshot: number;
  subtotal: number;
}

export interface TransactionDetail {
  transaction: TransactionRecord;
  items: TransactionItem[];
  storeSettings: StoreSettings;
}

export interface StockLog {
  id: number;
  periodCode: string;
  productId: number;
  productSku: string;
  productName: string;
  productUnit: string;
  logType: StockLogType;
  qtyChange: number;
  stockBefore: number;
  stockAfter: number;
  notes: string;
  createdAt: string;
}

export interface CartItem {
  product: Product;
  qty: number;
}

export interface CheckoutItemInput {
  productId: number;
  qty: number;
}

export interface CheckoutRequest {
  transactionType: TransactionType;
  items: CheckoutItemInput[];
  discount: number;
  paymentMethod: PaymentMethod;
  cashReceived: number;
  notes: string;
}

export interface ProductInput {
  id: number | null;
  sku: string;
  name: string;
  categoryId: number;
  productType: ProductType;
  buyPrice: number;
  sellPrice: number;
  stock: number;
  minStock: number;
  unit: string;
}

export interface RecipeItemInput {
  ingredientProductId: number;
  qtyNeeded: number;
}

export interface StockAdjustmentRequest {
  productId: number;
  logType: 'IN' | 'ADJUSTMENT' | 'WASTE';
  qtyChange: number;
  notes: string;
}

export interface MonthEndClosingPreview {
  activePeriod: Period;
  nextPeriodCode: string;
  nextPeriodLabel: string;
  nextDbFilename: string;
  totalSalesRevenue: number;
  totalHpp: number;
  totalGrossProfit: number;
  totalStaffMealHpp: number;
  totalWasteHpp: number;
  closingInventoryValue: number;
  transactionCount: number;
  productsToCarryOver: number;
  lowStockCount: number;
}

export interface MonthEndClosingResult {
  closedPeriod: Period;
  newActivePeriod: Period;
  backupFilename: string;
  backupFullPath: string;
  summary: MonthlySummary;
  carriedOverProducts: number;
}

export interface PeriodBreakdownRow {
  periodCode: string;
  periodLabel: string;
  status: PeriodStatus;
  totalSalesRevenue: number;
  totalHpp: number;
  totalGrossProfit: number;
  totalStaffMealHpp: number;
  totalWasteHpp: number;
  transactionCount: number;
}

export interface CrossPeriodReport {
  scope: string;
  totalSalesRevenue: number;
  totalHpp: number;
  totalGrossProfit: number;
  totalStaffMealHpp: number;
  totalWasteHpp: number;
  netOperationalProfit: number;
  transactionCount: number;
  saleCount: number;
  staffMealCount: number;
  wasteCount: number;
  periodBreakdowns: PeriodBreakdownRow[];
  transactions: TransactionRecord[];
}

export interface BackupFileInfo {
  filename: string;
  fullPath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface SystemPathsInfo {
  appLocalDataDir: string;
  dataDir: string;
  backupsDir: string;
  masterIndexPath: string;
  activeDbPath: string;
}

export interface BootstrapState {
  activePeriod: Period;
  periods: Period[];
  storeSettings: StoreSettings;
  categories: Category[];
  products: Product[];
  recipes: ProductRecipe[];
  systemPaths: SystemPathsInfo;
  autostartEnabled: boolean;
}
