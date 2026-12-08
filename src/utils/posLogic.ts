import type { CartItem, Product, ProductRecipe, TransactionType } from '../types/pos';

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const absFormatted = Math.abs(safe)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return safe < 0 ? `-Rp ${absFormatted}` : `Rp ${absFormatted}`;
}

export function formatQty(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Number.isInteger(value)) return value.toString();
  return Number(value.toFixed(2)).toString();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatPeriodLabelId(year: number, month: number): string {
  const name = INDONESIAN_MONTHS[month - 1] ?? 'Bulan';
  return `${name} ${year}`;
}

export function computeNextPeriod(periodCode: string): {
  periodCode: string;
  periodLabel: string;
  dbFilename: string;
} {
  const parts = periodCode.split('-');
  if (parts.length !== 2) {
    throw new Error(`Format periodCode tidak valid: ${periodCode}`);
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Nilai tahun/bulan periodCode tidak valid: ${periodCode}`);
  }

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const mm = String(nextMonth).padStart(2, '0');

  return {
    periodCode: `${nextYear}-${mm}`,
    periodLabel: formatPeriodLabelId(nextYear, nextMonth),
    dbFilename: `pos_${nextYear}_${mm}.db`,
  };
}

export function formatInvoiceNumber(periodCode: string, sequence: number): string {
  const yyyymm = periodCode.replace('-', '');
  return `INV-${yyyymm}-${String(sequence).padStart(4, '0')}`;
}

export function calculateUnitHpp(product: Product, recipes: ProductRecipe[]): number {
  const menuRecipes = recipes.filter((r) => r.menuProductId === product.id);
  if (menuRecipes.length === 0) {
    return product.buyPrice;
  }
  return menuRecipes.reduce((sum, r) => sum + r.qtyNeeded * r.ingredientBuyPrice, 0);
}

export interface InventoryValuation {
  rawMaterialValue: number;
  nonRecipeMenuValue: number;
  realAssetValue: number;
  menuHppValue: number;
  allValue: number;
  menuRetailValue: number;
}

/**
 * Menghitung valuasi persediaan tanpa double-counting menu yang memakai resep BOM:
 * - Bahan Baku (`RAW_MATERIAL`): `max(0, stock) * buyPrice`
 * - Menu tanpa resep BOM: `max(0, stock) * buyPrice` (barang jadi siap jual)
 * - Menu dengan resep BOM: dikecualikan dari `realAssetValue` karena nilainya sudah dihitung pada bahan baku
 * - `menuHppValue`: total nilai stok `MENU` berbasis `calculateUnitHpp` (HPP resep jika ada, atau `buyPrice`)
 * - `allValue`: gabungan `rawMaterialValue + menuHppValue`
 */
export function calculateInventoryValuation(
  products: Product[],
  recipes: ProductRecipe[]
): InventoryValuation {
  const menuIdsWithRecipe = new Set(recipes.map((r) => r.menuProductId));
  let rawMaterialValue = 0;
  let nonRecipeMenuValue = 0;
  let menuHppValue = 0;
  let menuRetailValue = 0;

  for (const p of products) {
    const qty = Math.max(0, p.stock);
    if (p.productType === 'RAW_MATERIAL') {
      rawMaterialValue += qty * p.buyPrice;
    } else {
      const unitHpp = calculateUnitHpp(p, recipes);
      menuHppValue += qty * unitHpp;
      menuRetailValue += qty * p.sellPrice;
      if (!menuIdsWithRecipe.has(p.id)) {
        nonRecipeMenuValue += qty * p.buyPrice;
      }
    }
  }

  return {
    rawMaterialValue,
    nonRecipeMenuValue,
    realAssetValue: rawMaterialValue + nonRecipeMenuValue,
    menuHppValue,
    allValue: rawMaterialValue + menuHppValue,
    menuRetailValue,
  };
}

export interface CartTotals {
  grossSales: number;
  effectiveDiscount: number;
  totalAmount: number;
  totalHpp: number;
  estimatedProfit: number;
  totalQty: number;
}

export function calculateCartTotals(
  cart: CartItem[],
  mode: TransactionType,
  discountInput: number,
  recipes: ProductRecipe[]
): CartTotals {
  let grossSales = 0;
  let totalHpp = 0;
  let totalQty = 0;

  for (const item of cart) {
    const unitHpp = calculateUnitHpp(item.product, recipes);
    totalHpp += unitHpp * item.qty;
    totalQty += item.qty;
    if (mode === 'SALE') {
      grossSales += item.product.sellPrice * item.qty;
    }
  }

  const clampedDiscount =
    mode === 'SALE' ? Math.max(0, Math.min(discountInput || 0, grossSales)) : 0;
  const totalAmount = mode === 'SALE' ? Math.max(0, grossSales - clampedDiscount) : 0;
  const estimatedProfit = mode === 'SALE' ? totalAmount - totalHpp : -totalHpp;

  return {
    grossSales,
    effectiveDiscount: clampedDiscount,
    totalAmount,
    totalHpp,
    estimatedProfit,
    totalQty,
  };
}

export function validateCheckoutPayload(params: {
  mode: TransactionType;
  itemCount: number;
  totalAmount: number;
  paymentMethod: string;
  cashReceived: number;
  notes: string;
}): string | null {
  if (params.itemCount <= 0) {
    return 'Keranjang kosong. Tambahkan minimal 1 item terlebih dahulu.';
  }
  if ((params.mode === 'STAFF_MEAL' || params.mode === 'WASTE') && !params.notes.trim()) {
    return 'Catatan wajib diisi untuk mode Konsumsi Kasir (STAFF MEAL) atau Waste.';
  }
  if (
    params.mode === 'SALE' &&
    params.paymentMethod === 'CASH' &&
    params.cashReceived < params.totalAmount
  ) {
    return 'Uang tunai diterima masih kurang dari total pembayaran.';
  }
  return null;
}

export interface IngredientShortage {
  ingredientId: number;
  sku: string;
  name: string;
  unit: string;
  required: number;
  available: number;
}

export interface LowIngredientWarning {
  ingredientId: number;
  sku: string;
  name: string;
  unit: string;
  available: number;
  minStock: number;
}

export interface MenuIngredientStatus {
  hasRecipe: boolean;
  maxProducibleByIngredients: number | null;
  effectiveMaxQty: number;
  isBlockedByIngredients: boolean;
  missingIngredients: IngredientShortage[];
  lowIngredients: LowIngredientWarning[];
}

export function evaluateMenuIngredientStatus(
  product: Product,
  recipes: ProductRecipe[],
  allProducts: Product[],
  requestedQty = 1
): MenuIngredientStatus {
  const menuRecipes = recipes.filter((r) => r.menuProductId === product.id);
  if (menuRecipes.length === 0) {
    return {
      hasRecipe: false,
      maxProducibleByIngredients: null,
      effectiveMaxQty: Math.max(0, Math.floor(product.stock)),
      isBlockedByIngredients: false,
      missingIngredients: [],
      lowIngredients: [],
    };
  }

  const productById = new Map<number, Product>(allProducts.map((p) => [p.id, p]));
  const missingIngredients: IngredientShortage[] = [];
  const lowIngredients: LowIngredientWarning[] = [];
  let minProducible = Number.POSITIVE_INFINITY;

  for (const rec of menuRecipes) {
    const ing = productById.get(rec.ingredientProductId);
    const available = ing ? Math.max(0, ing.stock) : 0;
    const required = rec.qtyNeeded * requestedQty;
    const producible = rec.qtyNeeded > 0 ? Math.floor(available / rec.qtyNeeded) : 0;
    if (producible < minProducible) {
      minProducible = producible;
    }

    if (available < required) {
      missingIngredients.push({
        ingredientId: rec.ingredientProductId,
        sku: ing?.sku ?? `ID-${rec.ingredientProductId}`,
        name: ing?.name ?? rec.ingredientName,
        unit: ing?.unit ?? rec.ingredientUnit,
        required,
        available,
      });
    } else if (ing && available <= ing.minStock) {
      lowIngredients.push({
        ingredientId: ing.id,
        sku: ing.sku,
        name: ing.name,
        unit: ing.unit,
        available,
        minStock: ing.minStock,
      });
    }
  }

  const maxProducibleByIngredients = Number.isFinite(minProducible) ? minProducible : 0;
  const effectiveMaxQty = Math.max(0, Math.min(Math.floor(product.stock), maxProducibleByIngredients));

  return {
    hasRecipe: true,
    maxProducibleByIngredients,
    effectiveMaxQty,
    isBlockedByIngredients: missingIngredients.length > 0,
    missingIngredients,
    lowIngredients,
  };
}

export interface CartIngredientValidation {
  valid: boolean;
  shortages: IngredientShortage[];
  lowWarnings: LowIngredientWarning[];
}

export function validateCartIngredientStock(
  cart: CartItem[],
  recipes: ProductRecipe[],
  allProducts: Product[]
): CartIngredientValidation {
  const productById = new Map<number, Product>(allProducts.map((p) => [p.id, p]));
  const demandByIngredient = new Map<
    number,
    { sku: string; name: string; unit: string; required: number; available: number; minStock: number }
  >();

  for (const item of cart) {
    const menuRecipes = recipes.filter((r) => r.menuProductId === item.product.id);
    for (const rec of menuRecipes) {
      const ing = productById.get(rec.ingredientProductId);
      const required = rec.qtyNeeded * item.qty;
      const existing = demandByIngredient.get(rec.ingredientProductId);
      if (existing) {
        existing.required += required;
      } else {
        demandByIngredient.set(rec.ingredientProductId, {
          sku: ing?.sku ?? `ID-${rec.ingredientProductId}`,
          name: ing?.name ?? rec.ingredientName,
          unit: ing?.unit ?? rec.ingredientUnit,
          required,
          available: ing ? Math.max(0, ing.stock) : 0,
          minStock: ing?.minStock ?? 0,
        });
      }
    }
  }

  const shortages: IngredientShortage[] = [];
  const lowWarnings: LowIngredientWarning[] = [];

  for (const [ingredientId, info] of demandByIngredient.entries()) {
    if (info.available < info.required) {
      shortages.push({
        ingredientId,
        sku: info.sku,
        name: info.name,
        unit: info.unit,
        required: info.required,
        available: info.available,
      });
    } else if (info.available - info.required <= info.minStock) {
      lowWarnings.push({
        ingredientId,
        sku: info.sku,
        name: info.name,
        unit: info.unit,
        available: info.available,
        minStock: info.minStock,
      });
    }
  }

  return {
    valid: shortages.length === 0,
    shortages,
    lowWarnings,
  };
}
