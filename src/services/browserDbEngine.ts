import type {
  BackupFileInfo,
  BootstrapState,
  Category,
  CheckoutRequest,
  CrossPeriodReport,
  MonthEndClosingPreview,
  MonthEndClosingResult,
  MonthlySummary,
  Period,
  PeriodBreakdownRow,
  Product,
  ProductInput,
  ProductRecipe,
  RecipeItemInput,
  StockAdjustmentRequest,
  StockLog,
  StoreSettings,
  SystemPathsInfo,
  TransactionDetail,
  TransactionItem,
  TransactionRecord,
} from '../types/pos';
import {
  calculateInventoryValuation,
  calculateUnitHpp,
  computeNextPeriod,
  formatInvoiceNumber,
} from '../utils/posLogic';

interface MonthlyDatabase {
  storeSettings: StoreSettings;
  categories: Category[];
  products: Product[];
  recipes: ProductRecipe[];
  transactions: TransactionRecord[];
  transactionItems: TransactionItem[];
  stockLogs: StockLog[];
  nextCategoryId: number;
  nextProductId: number;
  nextRecipeId: number;
  nextTxId: number;
  nextTxItemId: number;
  nextStockLogId: number;
}

interface PersistedWorkspaceState {
  masterIndex: {
    periods: Period[];
    monthlySummaries: MonthlySummary[];
    nextPeriodId: number;
    nextSummaryId: number;
  };
  monthlyDbs: Record<string, MonthlyDatabase>; // keyed by periodCode, e.g. "2026-12"
  backups: BackupFileInfo[];
  autostartEnabled: boolean;
}

const STORAGE_KEY = 'kasirfnb_pos_multidb_v1';
const BASE_LOCAL_APPDATA = 'C:\\Users\\Kasir01\\AppData\\Local\\com.kasirfnb.pos';

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function createSeedWorkspace(): PersistedWorkspaceState {
  const storeSettings: StoreSettings = {
    id: 1,
    storeName: 'KEDAI KOPI & MIE NUSANTARA',
    address: 'Jl. Panglima Polim No. 48, Jakarta Selatan',
    phone: '021-7288-9040',
    receiptFooter: 'Terima kasih telah berkunjung. Simpan struk sebagai bukti transaksi.',
  };

  const categories: Category[] = [
    { id: 1, name: 'Makanan Berat', createdAt: '2026-11-01 08:00:00' },
    { id: 2, name: 'Kopi & Espresso', createdAt: '2026-11-01 08:00:00' },
    { id: 3, name: 'Minuman Non-Kopi', createdAt: '2026-11-01 08:00:00' },
    { id: 4, name: 'Snack & Pendamping', createdAt: '2026-11-01 08:00:00' },
    { id: 5, name: 'Bahan Baku', createdAt: '2026-11-01 08:00:00' },
  ];

  const baseProductsNov: Product[] = [
    {
      id: 1,
      sku: 'MNU-001',
      name: 'Indomie Goreng Telur Spesial',
      categoryId: 1,
      categoryName: 'Makanan Berat',
      productType: 'MENU',
      buyPrice: 6400,
      sellPrice: 18000,
      stock: 46,
      minStock: 12,
      unit: 'porsi',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 2,
      sku: 'MNU-002',
      name: 'Nasi Goreng Kampung Ayam',
      categoryId: 1,
      categoryName: 'Makanan Berat',
      productType: 'MENU',
      buyPrice: 11500,
      sellPrice: 28000,
      stock: 34,
      minStock: 10,
      unit: 'porsi',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 3,
      sku: 'MNU-003',
      name: 'Rice Bowl Ayam Sambal Matah',
      categoryId: 1,
      categoryName: 'Makanan Berat',
      productType: 'MENU',
      buyPrice: 13200,
      sellPrice: 32000,
      stock: 22,
      minStock: 8,
      unit: 'porsi',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 4,
      sku: 'MNU-004',
      name: 'Es Kopi Susu Gula Aren',
      categoryId: 2,
      categoryName: 'Kopi & Espresso',
      productType: 'MENU',
      buyPrice: 7100,
      sellPrice: 22000,
      stock: 58,
      minStock: 15,
      unit: 'cup',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 5,
      sku: 'MNU-005',
      name: 'Americano Iced 12oz',
      categoryId: 2,
      categoryName: 'Kopi & Espresso',
      productType: 'MENU',
      buyPrice: 4800,
      sellPrice: 18000,
      stock: 40,
      minStock: 10,
      unit: 'cup',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 6,
      sku: 'MNU-006',
      name: 'Caffe Latte Hot',
      categoryId: 2,
      categoryName: 'Kopi & Espresso',
      productType: 'MENU',
      buyPrice: 7800,
      sellPrice: 25000,
      stock: 28,
      minStock: 8,
      unit: 'cup',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 7,
      sku: 'MNU-007',
      name: 'Es Teh Manis Jumbo',
      categoryId: 3,
      categoryName: 'Minuman Non-Kopi',
      productType: 'MENU',
      buyPrice: 2100,
      sellPrice: 8000,
      stock: 72,
      minStock: 20,
      unit: 'cup',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 8,
      sku: 'MNU-008',
      name: 'Matcha Latte Signature',
      categoryId: 3,
      categoryName: 'Minuman Non-Kopi',
      productType: 'MENU',
      buyPrice: 8600,
      sellPrice: 26000,
      stock: 19,
      minStock: 8,
      unit: 'cup',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 9,
      sku: 'MNU-009',
      name: 'Roti Bakar Coklat Keju',
      categoryId: 4,
      categoryName: 'Snack & Pendamping',
      productType: 'MENU',
      buyPrice: 6800,
      sellPrice: 19000,
      stock: 14,
      minStock: 6,
      unit: 'porsi',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 10,
      sku: 'MNU-010',
      name: 'Kentang Goreng Shoestring',
      categoryId: 4,
      categoryName: 'Snack & Pendamping',
      productType: 'MENU',
      buyPrice: 7500,
      sellPrice: 20000,
      stock: 9,
      minStock: 10,
      unit: 'porsi',
      updatedAt: '2026-11-30 22:00:00',
    },
    // Bahan Baku (RAW_MATERIAL)
    {
      id: 11,
      sku: 'RAW-001',
      name: 'Indomie Goreng (Bungkus)',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL',
      buyPrice: 3200,
      sellPrice: 0,
      stock: 96,
      minStock: 24,
      unit: 'bks',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 12,
      sku: 'RAW-002',
      name: 'Telur Ayam Negeri',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL',
      buyPrice: 2400,
      sellPrice: 0,
      stock: 64,
      minStock: 20,
      unit: 'butir',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 13,
      sku: 'RAW-003',
      name: 'Biji Kopi House Blend (Arabica/Robusta)',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL',
      buyPrice: 240,
      sellPrice: 0,
      stock: 2400,
      minStock: 500,
      unit: 'gram',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 14,
      sku: 'RAW-004',
      name: 'Susu UHT Full Cream',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL',
      buyPrice: 19,
      sellPrice: 0,
      stock: 8500,
      minStock: 2000,
      unit: 'ml',
      updatedAt: '2026-11-30 22:00:00',
    },
    {
      id: 15,
      sku: 'RAW-005',
      name: 'Sirup Gula Aren Cair',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL',
      buyPrice: 45,
      sellPrice: 0,
      stock: 420,
      minStock: 500,
      unit: 'ml',
      updatedAt: '2026-11-30 22:00:00',
    },
  ];

  const baseRecipes: ProductRecipe[] = [
    {
      id: 1,
      menuProductId: 1,
      ingredientProductId: 11,
      ingredientName: 'Indomie Goreng (Bungkus)',
      ingredientUnit: 'bks',
      ingredientBuyPrice: 3200,
      qtyNeeded: 1,
    },
    {
      id: 2,
      menuProductId: 1,
      ingredientProductId: 12,
      ingredientName: 'Telur Ayam Negeri',
      ingredientUnit: 'butir',
      ingredientBuyPrice: 2400,
      qtyNeeded: 1,
    },
    {
      id: 3,
      menuProductId: 4,
      ingredientProductId: 13,
      ingredientName: 'Biji Kopi House Blend (Arabica/Robusta)',
      ingredientUnit: 'gram',
      ingredientBuyPrice: 240,
      qtyNeeded: 18,
    },
    {
      id: 4,
      menuProductId: 4,
      ingredientProductId: 14,
      ingredientName: 'Susu UHT Full Cream',
      ingredientUnit: 'ml',
      ingredientBuyPrice: 19,
      qtyNeeded: 120,
    },
    {
      id: 5,
      menuProductId: 4,
      ingredientProductId: 15,
      ingredientName: 'Sirup Gula Aren Cair',
      ingredientUnit: 'ml',
      ingredientBuyPrice: 45,
      qtyNeeded: 25,
    },
    {
      id: 6,
      menuProductId: 5,
      ingredientProductId: 13,
      ingredientName: 'Biji Kopi House Blend (Arabica/Robusta)',
      ingredientUnit: 'gram',
      ingredientBuyPrice: 240,
      qtyNeeded: 18,
    },
  ];

  // Archived November 2026 DB (pos_2026_11.db)
  const novTransactions: TransactionRecord[] = [
    {
      id: 1,
      periodCode: '2026-11',
      invoiceNumber: 'INV-202611-0001',
      transactionType: 'SALE',
      totalAmount: 78000,
      totalHpp: 25145,
      totalProfit: 52855,
      discount: 0,
      paymentMethod: 'QRIS',
      cashReceived: 78000,
      changeAmount: 0,
      notes: 'Meja 04 - Dine In',
      createdAt: '2026-11-18 12:14:22',
      itemCount: 3,
    },
    {
      id: 2,
      periodCode: '2026-11',
      invoiceNumber: 'INV-202611-0002',
      transactionType: 'STAFF_MEAL',
      totalAmount: 0,
      totalHpp: 7700,
      totalProfit: -7700,
      discount: 0,
      paymentMethod: 'INTERNAL',
      cashReceived: 0,
      changeAmount: 0,
      notes: 'Kasir Rina makan Indomie Goreng Telur + Es Teh Manis (Shift Siang)',
      createdAt: '2026-11-22 14:35:10',
      itemCount: 2,
    },
    {
      id: 3,
      periodCode: '2026-11',
      invoiceNumber: 'INV-202611-0003',
      transactionType: 'SALE',
      totalAmount: 114000,
      totalHpp: 39225,
      totalProfit: 74775,
      discount: 4000,
      paymentMethod: 'CASH',
      cashReceived: 120000,
      changeAmount: 6000,
      notes: 'Takeaway rombongan kantor',
      createdAt: '2026-11-28 19:05:41',
      itemCount: 3,
    },
    {
      id: 4,
      periodCode: '2026-11',
      invoiceNumber: 'INV-202611-0004',
      transactionType: 'WASTE',
      totalAmount: 0,
      totalHpp: 15000,
      totalProfit: -15000,
      discount: 0,
      paymentMethod: 'INTERNAL',
      cashReceived: 0,
      changeAmount: 0,
      notes: 'Kentang goreng 2 porsi gosong saat jam sibuk',
      createdAt: '2026-11-29 20:44:00',
      itemCount: 1,
    },
  ];

  const novItems: TransactionItem[] = [
    { id: 1, transactionId: 1, productId: 2, productNameSnapshot: 'Nasi Goreng Kampung Ayam', qty: 2, buyPriceSnapshot: 11500, sellPriceSnapshot: 28000, subtotal: 56000 },
    { id: 2, transactionId: 1, productId: 4, productNameSnapshot: 'Es Kopi Susu Gula Aren', qty: 1, buyPriceSnapshot: 7725, sellPriceSnapshot: 22000, subtotal: 22000 },
    { id: 3, transactionId: 2, productId: 1, productNameSnapshot: 'Indomie Goreng Telur Spesial', qty: 1, buyPriceSnapshot: 5600, sellPriceSnapshot: 0, subtotal: 0 },
    { id: 4, transactionId: 2, productId: 7, productNameSnapshot: 'Es Teh Manis Jumbo', qty: 1, buyPriceSnapshot: 2100, sellPriceSnapshot: 0, subtotal: 0 },
    { id: 5, transactionId: 3, productId: 3, productNameSnapshot: 'Rice Bowl Ayam Sambal Matah', qty: 2, buyPriceSnapshot: 13200, sellPriceSnapshot: 32000, subtotal: 64000 },
    { id: 6, transactionId: 3, productId: 4, productNameSnapshot: 'Es Kopi Susu Gula Aren', qty: 2, buyPriceSnapshot: 7725, sellPriceSnapshot: 22000, subtotal: 44000 },
    { id: 7, transactionId: 3, productId: 7, productNameSnapshot: 'Es Teh Manis Jumbo', qty: 1, buyPriceSnapshot: 2100, sellPriceSnapshot: 8000, subtotal: 8000 },
    { id: 8, transactionId: 4, productId: 10, productNameSnapshot: 'Kentang Goreng Shoestring', qty: 2, buyPriceSnapshot: 7500, sellPriceSnapshot: 0, subtotal: 0 },
  ];

  const novStockLogs: StockLog[] = [
    {
      id: 1,
      periodCode: '2026-11',
      productId: 1,
      productSku: 'MNU-001',
      productName: 'Indomie Goreng Telur Spesial',
      productUnit: 'porsi',
      logType: 'IN',
      qtyChange: 50,
      stockBefore: 0,
      stockAfter: 50,
      notes: 'Restock awal November 2026',
      createdAt: '2026-11-01 09:00:00',
    },
    {
      id: 2,
      periodCode: '2026-11',
      productId: 1,
      productSku: 'MNU-001',
      productName: 'Indomie Goreng Telur Spesial',
      productUnit: 'porsi',
      logType: 'STAFF_MEAL',
      qtyChange: -1,
      stockBefore: 47,
      stockAfter: 46,
      notes: 'STAFF_MEAL INV-202611-0002 - Kasir Rina makan Indomie Goreng Telur',
      createdAt: '2026-11-22 14:35:10',
    },
    {
      id: 3,
      periodCode: '2026-11',
      productId: 11,
      productSku: 'RAW-001',
      productName: 'Indomie Goreng (Bungkus)',
      productUnit: 'bks',
      logType: 'STAFF_MEAL',
      qtyChange: -1,
      stockBefore: 97,
      stockAfter: 96,
      notes: 'Resep Indomie Goreng Telur Spesial (INV-202611-0002)',
      createdAt: '2026-11-22 14:35:10',
    },
    {
      id: 4,
      periodCode: '2026-11',
      productId: 10,
      productSku: 'MNU-010',
      productName: 'Kentang Goreng Shoestring',
      productUnit: 'porsi',
      logType: 'WASTE',
      qtyChange: -2,
      stockBefore: 11,
      stockAfter: 9,
      notes: 'Kentang goreng 2 porsi gosong saat jam sibuk',
      createdAt: '2026-11-29 20:44:00',
    },
  ];

  // Active December 2026 DB (pos_2026_12.db) carrying over Nov ending stock
  const decProducts: Product[] = baseProductsNov.map((p) => ({
    ...p,
    stock:
      p.id === 1
        ? 42
        : p.id === 4
          ? 52
          : p.id === 11
            ? 92
            : p.id === 12
              ? 60
              : p.stock,
    updatedAt: '2026-12-07 14:20:00',
  }));

  const decTransactions: TransactionRecord[] = [
    {
      id: 1,
      periodCode: '2026-12',
      invoiceNumber: 'INV-202612-0001',
      transactionType: 'SALE',
      totalAmount: 82000,
      totalHpp: 26650,
      totalProfit: 55350,
      discount: 0,
      paymentMethod: 'CASH',
      cashReceived: 100000,
      changeAmount: 18000,
      notes: 'Meja 02',
      createdAt: '2026-12-05 11:20:15',
      itemCount: 3,
    },
    {
      id: 2,
      periodCode: '2026-12',
      invoiceNumber: 'INV-202612-0002',
      transactionType: 'STAFF_MEAL',
      totalAmount: 0,
      totalHpp: 5600,
      totalProfit: -5600,
      discount: 0,
      paymentMethod: 'INTERNAL',
      cashReceived: 0,
      changeAmount: 0,
      notes: 'Kasir Andi makan Indomie Goreng Telur (Shift Pagi)',
      createdAt: '2026-12-06 13:12:04',
      itemCount: 1,
    },
    {
      id: 3,
      periodCode: '2026-12',
      invoiceNumber: 'INV-202612-0003',
      transactionType: 'SALE',
      totalAmount: 106000,
      totalHpp: 33250,
      totalProfit: 72750,
      discount: 0,
      paymentMethod: 'QRIS',
      cashReceived: 106000,
      changeAmount: 0,
      notes: 'Order GrabFood Pickup',
      createdAt: '2026-12-07 15:40:18',
      itemCount: 3,
    },
  ];

  const decItems: TransactionItem[] = [
    { id: 1, transactionId: 1, productId: 1, productNameSnapshot: 'Indomie Goreng Telur Spesial', qty: 2, buyPriceSnapshot: 5600, sellPriceSnapshot: 18000, subtotal: 36000 },
    { id: 2, transactionId: 1, productId: 4, productNameSnapshot: 'Es Kopi Susu Gula Aren', qty: 2, buyPriceSnapshot: 7725, sellPriceSnapshot: 22000, subtotal: 44000 },
    { id: 3, transactionId: 2, productId: 1, productNameSnapshot: 'Indomie Goreng Telur Spesial', qty: 1, buyPriceSnapshot: 5600, sellPriceSnapshot: 0, subtotal: 0 },
    { id: 4, transactionId: 3, productId: 4, productNameSnapshot: 'Es Kopi Susu Gula Aren', qty: 3, buyPriceSnapshot: 7725, sellPriceSnapshot: 22000, subtotal: 66000 },
    { id: 5, transactionId: 3, productId: 10, productNameSnapshot: 'Kentang Goreng Shoestring', qty: 2, buyPriceSnapshot: 7500, sellPriceSnapshot: 20000, subtotal: 40000 },
  ];

  const decStockLogs: StockLog[] = [
    {
      id: 1,
      periodCode: '2026-12',
      productId: 1,
      productSku: 'MNU-001',
      productName: 'Indomie Goreng Telur Spesial',
      productUnit: 'porsi',
      logType: 'OPENING_BALANCE',
      qtyChange: 46,
      stockBefore: 0,
      stockAfter: 46,
      notes: 'Saldo awal bawaan dari Tutup Bulan November 2026',
      createdAt: '2026-12-01 00:01:00',
    },
    {
      id: 2,
      periodCode: '2026-12',
      productId: 11,
      productSku: 'RAW-001',
      productName: 'Indomie Goreng (Bungkus)',
      productUnit: 'bks',
      logType: 'OPENING_BALANCE',
      qtyChange: 96,
      stockBefore: 0,
      stockAfter: 96,
      notes: 'Saldo awal bawaan dari Tutup Bulan November 2026',
      createdAt: '2026-12-01 00:01:00',
    },
    {
      id: 3,
      periodCode: '2026-12',
      productId: 1,
      productSku: 'MNU-001',
      productName: 'Indomie Goreng Telur Spesial',
      productUnit: 'porsi',
      logType: 'SALE',
      qtyChange: -2,
      stockBefore: 46,
      stockAfter: 44,
      notes: 'SALE INV-202612-0001 - Meja 02',
      createdAt: '2026-12-05 11:20:15',
    },
    {
      id: 4,
      periodCode: '2026-12',
      productId: 1,
      productSku: 'MNU-001',
      productName: 'Indomie Goreng Telur Spesial',
      productUnit: 'porsi',
      logType: 'STAFF_MEAL',
      qtyChange: -1,
      stockBefore: 44,
      stockAfter: 43,
      notes: 'STAFF_MEAL INV-202612-0002 - Kasir Andi makan Indomie Goreng Telur',
      createdAt: '2026-12-06 13:12:04',
    },
    {
      id: 5,
      periodCode: '2026-12',
      productId: 11,
      productSku: 'RAW-001',
      productName: 'Indomie Goreng (Bungkus)',
      productUnit: 'bks',
      logType: 'STAFF_MEAL',
      qtyChange: -1,
      stockBefore: 94,
      stockAfter: 93,
      notes: 'Resep Indomie Goreng Telur Spesial (INV-202612-0002)',
      createdAt: '2026-12-06 13:12:04',
    },
  ];

  const closingInvNov = baseProductsNov.reduce((s, p) => s + Math.max(0, p.stock) * p.buyPrice, 0);

  return {
    masterIndex: {
      periods: [
        {
          id: 2,
          periodCode: '2026-12',
          periodLabel: 'Desember 2026',
          dbFilename: 'pos_2026_12.db',
          status: 'ACTIVE',
          openedAt: '2026-12-01 00:01:00',
          closedAt: null,
        },
        {
          id: 1,
          periodCode: '2026-11',
          periodLabel: 'November 2026',
          dbFilename: 'pos_2026_11.db',
          status: 'CLOSED',
          openedAt: '2026-11-01 08:00:00',
          closedAt: '2026-11-30 23:59:01',
        },
      ],
      monthlySummaries: [
        {
          id: 1,
          periodCode: '2026-11',
          totalSalesRevenue: 192000,
          totalHpp: 64370,
          totalGrossProfit: 127630,
          totalStaffMealHpp: 7700,
          totalWasteHpp: 15000,
          closingInventoryValue: closingInvNov,
          transactionCount: 4,
          createdAt: '2026-11-30 23:59:01',
        },
      ],
      nextPeriodId: 3,
      nextSummaryId: 2,
    },
    monthlyDbs: {
      '2026-11': {
        storeSettings,
        categories,
        products: baseProductsNov,
        recipes: baseRecipes,
        transactions: novTransactions,
        transactionItems: novItems,
        stockLogs: novStockLogs,
        nextCategoryId: 6,
        nextProductId: 16,
        nextRecipeId: 7,
        nextTxId: 5,
        nextTxItemId: 9,
        nextStockLogId: 5,
      },
      '2026-12': {
        storeSettings,
        categories,
        products: decProducts,
        recipes: baseRecipes,
        transactions: decTransactions,
        transactionItems: decItems,
        stockLogs: decStockLogs,
        nextCategoryId: 6,
        nextProductId: 16,
        nextRecipeId: 7,
        nextTxId: 4,
        nextTxItemId: 6,
        nextStockLogId: 6,
      },
    },
    backups: [
      {
        filename: 'pos_2026_11_closed_20261130_235901.db',
        fullPath: `${BASE_LOCAL_APPDATA}\\backups\\pos_2026_11_closed_20261130_235901.db`,
        sizeBytes: 245760,
        createdAt: '2026-11-30 23:59:01',
      },
    ],
    autostartEnabled: true,
  };
}

export class BrowserMultiDbEngine {
  private state: PersistedWorkspaceState;
  private usePersistence: boolean;

  constructor(usePersistence = true) {
    this.usePersistence = usePersistence;
    this.state = this.loadState();
  }

  private loadState(): PersistedWorkspaceState {
    if (this.usePersistence && typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as PersistedWorkspaceState;
          if (parsed?.masterIndex?.periods?.length && parsed?.monthlyDbs) {
            return parsed;
          }
        }
      } catch {
        // Fallback to clean seed if storage corrupted
      }
    }
    const seed = createSeedWorkspace();
    this.persist(seed);
    return seed;
  }

  private persist(nextState: PersistedWorkspaceState = this.state): void {
    if (this.usePersistence && typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        // Ignore storage quota errors in restricted sandboxes
      }
    }
  }

  private getActivePeriodOrThrow(): Period {
    const active = this.state.masterIndex.periods.find((p) => p.status === 'ACTIVE');
    if (!active) throw new Error('Periode aktif tidak ditemukan.');
    return active;
  }

  private getActiveDb(): MonthlyDatabase {
    const active = this.getActivePeriodOrThrow();
    const db = this.state.monthlyDbs[active.periodCode];
    if (!db) throw new Error(`Database aktif ${active.dbFilename} tidak ditemukan.`);
    return db;
  }

  getSystemPaths(): SystemPathsInfo {
    const active = this.getActivePeriodOrThrow();
    return {
      appLocalDataDir: BASE_LOCAL_APPDATA,
      dataDir: `${BASE_LOCAL_APPDATA}\\data`,
      backupsDir: `${BASE_LOCAL_APPDATA}\\backups`,
      masterIndexPath: `${BASE_LOCAL_APPDATA}\\data\\master_index.db`,
      activeDbPath: `${BASE_LOCAL_APPDATA}\\data\\${active.dbFilename}`,
    };
  }

  getBootstrapState(): BootstrapState {
    const activePeriod = this.getActivePeriodOrThrow();
    const db = this.getActiveDb();
    return {
      activePeriod: { ...activePeriod },
      periods: [...this.state.masterIndex.periods].sort((a, b) =>
        b.periodCode.localeCompare(a.periodCode)
      ),
      storeSettings: { ...db.storeSettings },
      categories: db.categories.map((c) => ({ ...c })),
      products: db.products.map((p) => ({ ...p })),
      recipes: db.recipes.map((r) => ({ ...r })),
      systemPaths: this.getSystemPaths(),
      autostartEnabled: this.state.autostartEnabled,
    };
  }

  processCheckout(request: CheckoutRequest): TransactionDetail {
    if (!request.items.length) {
      throw new Error('Keranjang transaksi tidak boleh kosong.');
    }
    const txType = request.transactionType;
    if ((txType === 'STAFF_MEAL' || txType === 'WASTE') && !request.notes.trim()) {
      throw new Error('Catatan wajib diisi untuk mode Konsumsi Kasir (STAFF_MEAL) maupun Waste.');
    }

    const activePeriod = this.getActivePeriodOrThrow();
    const db = this.getActiveDb();
    const ts = nowTimestamp();
    const invoiceNumber = formatInvoiceNumber(activePeriod.periodCode, db.transactions.length + 1);

    let grossSales = 0;
    let totalHpp = 0;
    const preparedItems: Omit<TransactionItem, 'id' | 'transactionId'>[] = [];

    // Validasi awal: cek stok menu & agregasi total kebutuhan bahan baku (BOM) lintas keranjang
    const ingredientDemand = new Map<
      number,
      { name: string; unit: string; required: number; available: number }
    >();
    for (const item of request.items) {
      if (item.qty <= 0) throw new Error('Qty harus lebih dari 0.');
      const prod = db.products.find((p) => p.id === item.productId);
      if (!prod) throw new Error(`Produk ID ${item.productId} tidak ditemukan.`);
      if (prod.stock < item.qty) {
        throw new Error(
          `Stok menu '${prod.name}' tidak mencukupi (butuh ${item.qty}, tersisa ${prod.stock} ${prod.unit}).`
        );
      }
      const menuRecipes = db.recipes.filter((r) => r.menuProductId === prod.id);
      for (const rec of menuRecipes) {
        const ing = db.products.find((p) => p.id === rec.ingredientProductId);
        const needed = rec.qtyNeeded * item.qty;
        const available = ing ? Math.max(0, ing.stock) : 0;
        const existing = ingredientDemand.get(rec.ingredientProductId);
        if (existing) {
          existing.required += needed;
        } else {
          ingredientDemand.set(rec.ingredientProductId, {
            name: ing?.name ?? rec.ingredientName,
            unit: ing?.unit ?? rec.ingredientUnit,
            required: needed,
            available,
          });
        }
      }
    }

    for (const info of ingredientDemand.values()) {
      if (info.available < info.required) {
        throw new Error(
          `Stok bahan baku '${info.name}' tidak mencukupi (butuh ${info.required} ${info.unit}, tersisa ${info.available} ${info.unit}).`
        );
      }
    }

    for (const item of request.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      if (!prod) throw new Error(`Produk ID ${item.productId} tidak ditemukan.`);

      const unitHpp = calculateUnitHpp(prod, db.recipes);
      const effSell = txType === 'SALE' ? prod.sellPrice : 0;
      const subtotal = effSell * item.qty;

      grossSales += subtotal;
      totalHpp += unitHpp * item.qty;

      const stockBefore = prod.stock;
      const stockAfter = Math.max(0, stockBefore - item.qty);
      prod.stock = stockAfter;
      prod.updatedAt = ts;

      const logNote = request.notes.trim()
        ? `${txType} ${invoiceNumber} - ${request.notes.trim()}`
        : `${txType} ${invoiceNumber}`;

      db.stockLogs.unshift({
        id: db.nextStockLogId++,
        periodCode: activePeriod.periodCode,
        productId: prod.id,
        productSku: prod.sku,
        productName: prod.name,
        productUnit: prod.unit,
        logType: txType,
        qtyChange: -item.qty,
        stockBefore,
        stockAfter,
        notes: logNote,
        createdAt: ts,
      });

      // Deduct recipe ingredients (BOM)
      const menuRecipes = db.recipes.filter((r) => r.menuProductId === prod.id);
      for (const rec of menuRecipes) {
        const ing = db.products.find((p) => p.id === rec.ingredientProductId);
        if (!ing) continue;
        const deduct = rec.qtyNeeded * item.qty;
        const ingBefore = ing.stock;
        const ingAfter = Math.max(0, ingBefore - deduct);
        ing.stock = ingAfter;
        ing.updatedAt = ts;

        db.stockLogs.unshift({
          id: db.nextStockLogId++,
          periodCode: activePeriod.periodCode,
          productId: ing.id,
          productSku: ing.sku,
          productName: ing.name,
          productUnit: ing.unit,
          logType: txType,
          qtyChange: -deduct,
          stockBefore: ingBefore,
          stockAfter: ingAfter,
          notes: `Resep ${prod.name} (${invoiceNumber})`,
          createdAt: ts,
        });
      }

      preparedItems.push({
        productId: prod.id,
        productNameSnapshot: prod.name,
        qty: item.qty,
        buyPriceSnapshot: unitHpp,
        sellPriceSnapshot: effSell,
        subtotal,
      });
    }

    const discount = txType === 'SALE' ? Math.max(0, Math.min(request.discount || 0, grossSales)) : 0;
    const totalAmount = txType === 'SALE' ? Math.max(0, grossSales - discount) : 0;
    const totalProfit = txType === 'SALE' ? totalAmount - totalHpp : -totalHpp;

    if (txType === 'SALE' && request.paymentMethod === 'CASH' && request.cashReceived < totalAmount) {
      throw new Error('Nominal uang tunai kurang dari total pembayaran.');
    }

    const cashReceived =
      txType === 'SALE'
        ? request.paymentMethod === 'CASH'
          ? request.cashReceived
          : totalAmount
        : 0;
    const changeAmount =
      txType === 'SALE' && request.paymentMethod === 'CASH'
        ? Math.max(0, cashReceived - totalAmount)
        : 0;
    const paymentMethod = txType === 'SALE' ? request.paymentMethod : 'INTERNAL';

    const txId = db.nextTxId++;
    const record: TransactionRecord = {
      id: txId,
      periodCode: activePeriod.periodCode,
      invoiceNumber,
      transactionType: txType,
      totalAmount,
      totalHpp,
      totalProfit,
      discount,
      paymentMethod,
      cashReceived,
      changeAmount,
      notes: request.notes.trim(),
      createdAt: ts,
      itemCount: preparedItems.length,
    };

    const createdItems: TransactionItem[] = preparedItems.map((pi) => ({
      ...pi,
      id: db.nextTxItemId++,
      transactionId: txId,
    }));

    db.transactions.unshift(record);
    db.transactionItems.push(...createdItems);
    this.persist();

    return {
      transaction: { ...record },
      items: createdItems,
      storeSettings: { ...db.storeSettings },
    };
  }

  saveProduct(input: ProductInput): Product[] {
    if (!input.sku.trim() || !input.name.trim()) {
      throw new Error('SKU dan nama produk wajib diisi.');
    }
    const activePeriod = this.getActivePeriodOrThrow();
    const db = this.getActiveDb();
    const ts = nowTimestamp();
    const cat = db.categories.find((c) => c.id === input.categoryId);
    const categoryName = cat?.name ?? 'Umum';

    if (input.id !== null) {
      const idx = db.products.findIndex((p) => p.id === input.id);
      if (idx === -1) throw new Error('Produk tidak ditemukan.');
      db.products[idx] = {
        ...db.products[idx],
        sku: input.sku.trim(),
        name: input.name.trim(),
        categoryId: input.categoryId,
        categoryName,
        productType: input.productType,
        buyPrice: Number(input.buyPrice) || 0,
        sellPrice: Number(input.sellPrice) || 0,
        minStock: Number(input.minStock) || 0,
        unit: input.unit.trim() || 'pcs',
        updatedAt: ts,
      };
      // Update cached ingredient info in recipes if this is a raw material
      for (const rec of db.recipes) {
        if (rec.ingredientProductId === input.id) {
          rec.ingredientName = input.name.trim();
          rec.ingredientUnit = input.unit.trim() || 'pcs';
          rec.ingredientBuyPrice = Number(input.buyPrice) || 0;
        }
      }
    } else {
      if (db.products.some((p) => p.sku.toLowerCase() === input.sku.trim().toLowerCase())) {
        throw new Error(`SKU "${input.sku.trim()}" sudah terdaftar.`);
      }
      const newId = db.nextProductId++;
      const stockVal = Math.max(0, Number(input.stock) || 0);
      const newProd: Product = {
        id: newId,
        sku: input.sku.trim(),
        name: input.name.trim(),
        categoryId: input.categoryId,
        categoryName,
        productType: input.productType,
        buyPrice: Number(input.buyPrice) || 0,
        sellPrice: Number(input.sellPrice) || 0,
        stock: stockVal,
        minStock: Number(input.minStock) || 0,
        unit: input.unit.trim() || 'pcs',
        updatedAt: ts,
      };
      db.products.push(newProd);
      if (stockVal > 0) {
        db.stockLogs.unshift({
          id: db.nextStockLogId++,
          periodCode: activePeriod.periodCode,
          productId: newId,
          productSku: newProd.sku,
          productName: newProd.name,
          productUnit: newProd.unit,
          logType: 'IN',
          qtyChange: stockVal,
          stockBefore: 0,
          stockAfter: stockVal,
          notes: 'Stok awal produk baru',
          createdAt: ts,
        });
      }
    }

    this.persist();
    return db.products.map((p) => ({ ...p }));
  }

  deleteProduct(productId: number): Product[] {
    const db = this.getActiveDb();
    db.products = db.products.filter((p) => p.id !== productId);
    db.recipes = db.recipes.filter(
      (r) => r.menuProductId !== productId && r.ingredientProductId !== productId
    );
    this.persist();
    return db.products.map((p) => ({ ...p }));
  }

  saveProductRecipes(menuProductId: number, items: RecipeItemInput[]): ProductRecipe[] {
    const db = this.getActiveDb();
    db.recipes = db.recipes.filter((r) => r.menuProductId !== menuProductId);
    for (const item of items) {
      if (item.qtyNeeded <= 0) continue;
      const ing = db.products.find((p) => p.id === item.ingredientProductId);
      if (!ing) continue;
      db.recipes.push({
        id: db.nextRecipeId++,
        menuProductId,
        ingredientProductId: ing.id,
        ingredientName: ing.name,
        ingredientUnit: ing.unit,
        ingredientBuyPrice: ing.buyPrice,
        qtyNeeded: item.qtyNeeded,
      });
    }
    this.persist();
    return db.recipes.map((r) => ({ ...r }));
  }

  recordStockAdjustment(request: StockAdjustmentRequest): Product[] {
    if (request.logType === 'WASTE' && !request.notes.trim()) {
      throw new Error('Catatan alasan wajib diisi untuk pencatatan Waste.');
    }
    const activePeriod = this.getActivePeriodOrThrow();
    const db = this.getActiveDb();
    const prod = db.products.find((p) => p.id === request.productId);
    if (!prod) throw new Error('Produk tidak ditemukan.');

    const ts = nowTimestamp();
    const delta =
      request.logType === 'WASTE'
        ? -Math.abs(request.qtyChange)
        : request.logType === 'IN'
          ? Math.abs(request.qtyChange)
          : request.qtyChange;

    const stockBefore = prod.stock;
    const stockAfter = Math.max(0, stockBefore + delta);
    prod.stock = stockAfter;
    prod.updatedAt = ts;

    db.stockLogs.unshift({
      id: db.nextStockLogId++,
      periodCode: activePeriod.periodCode,
      productId: prod.id,
      productSku: prod.sku,
      productName: prod.name,
      productUnit: prod.unit,
      logType: request.logType,
      qtyChange: delta,
      stockBefore,
      stockAfter,
      notes: request.notes.trim() || `Mutasi ${request.logType}`,
      createdAt: ts,
    });

    if (request.logType === 'WASTE') {
      const wasteQty = Math.abs(request.qtyChange);
      const unitHpp = calculateUnitHpp(prod, db.recipes);
      const wasteHpp = wasteQty * unitHpp;
      const invoiceNumber = formatInvoiceNumber(
        activePeriod.periodCode,
        db.transactions.length + 1
      );
      const txId = db.nextTxId++;
      db.transactions.unshift({
        id: txId,
        periodCode: activePeriod.periodCode,
        invoiceNumber,
        transactionType: 'WASTE',
        totalAmount: 0,
        totalHpp: wasteHpp,
        totalProfit: -wasteHpp,
        discount: 0,
        paymentMethod: 'INTERNAL',
        cashReceived: 0,
        changeAmount: 0,
        notes: request.notes.trim(),
        createdAt: ts,
        itemCount: 1,
      });
      db.transactionItems.push({
        id: db.nextTxItemId++,
        transactionId: txId,
        productId: prod.id,
        productNameSnapshot: prod.name,
        qty: wasteQty,
        buyPriceSnapshot: unitHpp,
        sellPriceSnapshot: 0,
        subtotal: 0,
      });
    }

    this.persist();
    return db.products.map((p) => ({ ...p }));
  }

  getCrossPeriodReport(scope: string, txTypeFilter?: string): CrossPeriodReport {
    const periods = [...this.state.masterIndex.periods].sort((a, b) =>
      b.periodCode.localeCompare(a.periodCode)
    );
    const targets = scope === 'ALL' ? periods : periods.filter((p) => p.periodCode === scope);

    let totalSalesRevenue = 0;
    let totalHpp = 0;
    let totalGrossProfit = 0;
    let totalStaffMealHpp = 0;
    let totalWasteHpp = 0;
    let saleCount = 0;
    let staffMealCount = 0;
    let wasteCount = 0;

    const periodBreakdowns: PeriodBreakdownRow[] = [];
    const transactions: TransactionRecord[] = [];

    for (const p of targets) {
      const db = this.state.monthlyDbs[p.periodCode];
      if (!db) continue;

      let pRev = 0;
      let pHpp = 0;
      let pGross = 0;
      let pSmHpp = 0;
      let pWasteHpp = 0;

      for (const tx of db.transactions) {
        if (tx.transactionType === 'SALE') {
          pRev += tx.totalAmount;
          pHpp += tx.totalHpp;
          pGross += tx.totalProfit;
          saleCount += 1;
        } else if (tx.transactionType === 'STAFF_MEAL') {
          pSmHpp += tx.totalHpp;
          staffMealCount += 1;
        } else if (tx.transactionType === 'WASTE') {
          pWasteHpp += tx.totalHpp;
          wasteCount += 1;
        }

        if (!txTypeFilter || txTypeFilter === 'ALL' || tx.transactionType === txTypeFilter) {
          transactions.push({ ...tx, periodCode: p.periodCode });
        }
      }

      totalSalesRevenue += pRev;
      totalHpp += pHpp;
      totalGrossProfit += pGross;
      totalStaffMealHpp += pSmHpp;
      totalWasteHpp += pWasteHpp;

      periodBreakdowns.push({
        periodCode: p.periodCode,
        periodLabel: p.periodLabel,
        status: p.status,
        totalSalesRevenue: pRev,
        totalHpp: pHpp,
        totalGrossProfit: pGross,
        totalStaffMealHpp: pSmHpp,
        totalWasteHpp: pWasteHpp,
        transactionCount: db.transactions.length,
      });
    }

    transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);

    return {
      scope,
      totalSalesRevenue,
      totalHpp,
      totalGrossProfit,
      totalStaffMealHpp,
      totalWasteHpp,
      netOperationalProfit: totalGrossProfit - totalStaffMealHpp - totalWasteHpp,
      transactionCount: saleCount + staffMealCount + wasteCount,
      saleCount,
      staffMealCount,
      wasteCount,
      periodBreakdowns,
      transactions,
    };
  }

  getTransactionDetail(periodCode: string, transactionId: number): TransactionDetail {
    const db = this.state.monthlyDbs[periodCode];
    if (!db) throw new Error(`Database periode ${periodCode} tidak ditemukan.`);
    const tx = db.transactions.find((t) => t.id === transactionId);
    if (!tx) throw new Error(`Transaksi #${transactionId} tidak ditemukan di ${periodCode}.`);
    const items = db.transactionItems.filter((ti) => ti.transactionId === transactionId);
    return {
      transaction: { ...tx },
      items: items.map((i) => ({ ...i })),
      storeSettings: { ...db.storeSettings },
    };
  }

  getCrossMonthStockCard(scope: string, productSku?: string): StockLog[] {
    const periods = [...this.state.masterIndex.periods].sort((a, b) =>
      b.periodCode.localeCompare(a.periodCode)
    );
    const targets = scope === 'ALL' ? periods : periods.filter((p) => p.periodCode === scope);
    const logs: StockLog[] = [];

    for (const p of targets) {
      const db = this.state.monthlyDbs[p.periodCode];
      if (!db) continue;
      for (const l of db.stockLogs) {
        if (!productSku || productSku === 'ALL' || l.productSku === productSku) {
          logs.push({ ...l, periodCode: p.periodCode });
        }
      }
    }

    logs.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
    return logs;
  }

  getMonthEndClosingPreview(): MonthEndClosingPreview {
    const activePeriod = this.getActivePeriodOrThrow();
    const db = this.getActiveDb();
    const next = computeNextPeriod(activePeriod.periodCode);

    let totalSalesRevenue = 0;
    let totalHpp = 0;
    let totalGrossProfit = 0;
    let totalStaffMealHpp = 0;
    let totalWasteHpp = 0;

    for (const tx of db.transactions) {
      if (tx.transactionType === 'SALE') {
        totalSalesRevenue += tx.totalAmount;
        totalHpp += tx.totalHpp;
        totalGrossProfit += tx.totalProfit;
      } else if (tx.transactionType === 'STAFF_MEAL') {
        totalStaffMealHpp += tx.totalHpp;
      } else if (tx.transactionType === 'WASTE') {
        totalWasteHpp += tx.totalHpp;
      }
    }

    const closingInventoryValue = calculateInventoryValuation(
      db.products,
      db.recipes
    ).realAssetValue;
    const lowStockCount = db.products.filter((p) => p.stock <= p.minStock).length;

    return {
      activePeriod: { ...activePeriod },
      nextPeriodCode: next.periodCode,
      nextPeriodLabel: next.periodLabel,
      nextDbFilename: next.dbFilename,
      totalSalesRevenue,
      totalHpp,
      totalGrossProfit,
      totalStaffMealHpp,
      totalWasteHpp,
      closingInventoryValue,
      transactionCount: db.transactions.length,
      productsToCarryOver: db.products.length,
      lowStockCount,
    };
  }

  executeMonthEndClosing(cartIsEmpty: boolean): MonthEndClosingResult {
    if (!cartIsEmpty) {
      throw new Error(
        'Keranjang kasir masih berisi item. Selesaikan atau kosongkan keranjang sebelum Tutup Bulan.'
      );
    }

    const preview = this.getMonthEndClosingPreview();
    const oldPeriod = this.getActivePeriodOrThrow();
    const oldDb = this.getActiveDb();
    const ts = nowTimestamp();
    const compactTs = ts.replace(/[-:]/g, '').replace(' ', '_');

    // 1. Create backup metadata
    const backupFilename = `pos_${oldPeriod.periodCode.replace('-', '_')}_closed_${compactTs}.db`;
    const backupFullPath = `${BASE_LOCAL_APPDATA}\\backups\\${backupFilename}`;
    this.state.backups.unshift({
      filename: backupFilename,
      fullPath: backupFullPath,
      sizeBytes: Math.max(184320, JSON.stringify(oldDb).length * 14),
      createdAt: ts,
    });

    // 2. Save monthly_summaries & mark old period CLOSED
    const summary: MonthlySummary = {
      id: this.state.masterIndex.nextSummaryId++,
      periodCode: oldPeriod.periodCode,
      totalSalesRevenue: preview.totalSalesRevenue,
      totalHpp: preview.totalHpp,
      totalGrossProfit: preview.totalGrossProfit,
      totalStaffMealHpp: preview.totalStaffMealHpp,
      totalWasteHpp: preview.totalWasteHpp,
      closingInventoryValue: preview.closingInventoryValue,
      transactionCount: preview.transactionCount,
      createdAt: ts,
    };
    this.state.masterIndex.monthlySummaries.unshift(summary);
    oldPeriod.status = 'CLOSED';
    oldPeriod.closedAt = ts;

    // 3. Create new monthly DB with migrated master data & OPENING_BALANCE stock logs
    const newPeriod: Period = {
      id: this.state.masterIndex.nextPeriodId++,
      periodCode: preview.nextPeriodCode,
      periodLabel: preview.nextPeriodLabel,
      dbFilename: preview.nextDbFilename,
      status: 'ACTIVE',
      openedAt: ts,
      closedAt: null,
    };
    this.state.masterIndex.periods.unshift(newPeriod);

    let nextLogId = 1;
    const carriedProducts = oldDb.products.map((p) => ({ ...p, updatedAt: ts }));
    const openingLogs: StockLog[] = carriedProducts.map((p) => ({
      id: nextLogId++,
      periodCode: newPeriod.periodCode,
      productId: p.id,
      productSku: p.sku,
      productName: p.name,
      productUnit: p.unit,
      logType: 'OPENING_BALANCE',
      qtyChange: p.stock,
      stockBefore: 0,
      stockAfter: p.stock,
      notes: `Saldo awal bawaan dari Tutup Bulan ${oldPeriod.periodLabel}`,
      createdAt: ts,
    }));

    this.state.monthlyDbs[newPeriod.periodCode] = {
      storeSettings: { ...oldDb.storeSettings },
      categories: oldDb.categories.map((c) => ({ ...c })),
      products: carriedProducts,
      recipes: oldDb.recipes.map((r) => ({ ...r })),
      transactions: [],
      transactionItems: [],
      stockLogs: openingLogs,
      nextCategoryId: oldDb.nextCategoryId,
      nextProductId: oldDb.nextProductId,
      nextRecipeId: oldDb.nextRecipeId,
      nextTxId: 1,
      nextTxItemId: 1,
      nextStockLogId: nextLogId,
    };

    this.persist();

    return {
      closedPeriod: { ...oldPeriod },
      newActivePeriod: { ...newPeriod },
      backupFilename,
      backupFullPath,
      summary,
      carriedOverProducts: carriedProducts.length,
    };
  }

  listBackups(): BackupFileInfo[] {
    return this.state.backups.map((b) => ({ ...b }));
  }

  updateStoreSettings(settings: StoreSettings): StoreSettings {
    const db = this.getActiveDb();
    db.storeSettings = {
      id: 1,
      storeName: settings.storeName.trim() || db.storeSettings.storeName,
      address: settings.address.trim(),
      phone: settings.phone.trim(),
      receiptFooter: settings.receiptFooter.trim(),
    };
    this.persist();
    return { ...db.storeSettings };
  }

  setAutostartEnabled(enabled: boolean): boolean {
    this.state.autostartEnabled = enabled;
    this.persist();
    return this.state.autostartEnabled;
  }
}
