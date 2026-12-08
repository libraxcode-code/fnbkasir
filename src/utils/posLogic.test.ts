import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCartTotals,
  calculateInventoryValuation,
  computeNextPeriod,
  evaluateMenuIngredientStatus,
  formatInvoiceNumber,
  formatRupiah,
  validateCartIngredientStock,
  validateCheckoutPayload,
} from './posLogic';
import { BrowserMultiDbEngine } from '../services/browserDbEngine';

test('computeNextPeriod rolls over December to January of next year', () => {
  const nextDec = computeNextPeriod('2026-12');
  assert.equal(nextDec.periodCode, '2027-01');
  assert.equal(nextDec.periodLabel, 'Januari 2027');
  assert.equal(nextDec.dbFilename, 'pos_2027_01.db');

  const nextNov = computeNextPeriod('2026-11');
  assert.equal(nextNov.periodCode, '2026-12');
  assert.equal(nextNov.periodLabel, 'Desember 2026');
  assert.equal(nextNov.dbFilename, 'pos_2026_12.db');
});

test('formatInvoiceNumber and formatRupiah produce crisp tabular values', () => {
  assert.equal(formatInvoiceNumber('2027-01', 1), 'INV-202701-0001');
  assert.equal(formatInvoiceNumber('2026-12', 42), 'INV-202612-0042');
  assert.equal(formatRupiah(125000), 'Rp 125.000');
  assert.equal(formatRupiah(-7700), '-Rp 7.700');
});

test('calculateCartTotals uses recipe BOM HPP and zeroes revenue in STAFF_MEAL mode', () => {
  const engine = new BrowserMultiDbEngine(false);
  const boot = engine.getBootstrapState();
  const indomie = boot.products.find((p) => p.sku === 'MNU-001')!;
  const cart = [{ product: indomie, qty: 2 }];

  // Recipe BOM for MNU-001: 1 bks Indomie (3200) + 1 butir Telur (2400) = 5600 / porsi
  const saleTotals = calculateCartTotals(cart, 'SALE', 2000, boot.recipes);
  assert.equal(saleTotals.grossSales, 36000);
  assert.equal(saleTotals.effectiveDiscount, 2000);
  assert.equal(saleTotals.totalAmount, 34000);
  assert.equal(saleTotals.totalHpp, 11200);
  assert.equal(saleTotals.estimatedProfit, 22800);

  const staffTotals = calculateCartTotals(cart, 'STAFF_MEAL', 2000, boot.recipes);
  assert.equal(staffTotals.totalAmount, 0);
  assert.equal(staffTotals.totalHpp, 11200);
  assert.equal(staffTotals.estimatedProfit, -11200);
});

test('validateCheckoutPayload enforces mandatory notes for STAFF_MEAL and cash sufficiency for SALE', () => {
  assert.ok(
    validateCheckoutPayload({
      mode: 'STAFF_MEAL',
      itemCount: 1,
      totalAmount: 0,
      paymentMethod: 'INTERNAL',
      cashReceived: 0,
      notes: '   ',
    })
  );

  assert.equal(
    validateCheckoutPayload({
      mode: 'STAFF_MEAL',
      itemCount: 1,
      totalAmount: 0,
      paymentMethod: 'INTERNAL',
      cashReceived: 0,
      notes: 'Kasir Budi makan siang',
    }),
    null
  );

  assert.ok(
    validateCheckoutPayload({
      mode: 'SALE',
      itemCount: 1,
      totalAmount: 25000,
      paymentMethod: 'CASH',
      cashReceived: 20000,
      notes: '',
    })
  );
});

test('BOM raw-material validation blocks checkout and flags warning when ingredient is depleted despite remaining menu stock', () => {
  const engine = new BrowserMultiDbEngine(false);
  const boot = engine.getBootstrapState();
  const kopiSusu = boot.products.find((p) => p.sku === 'MNU-004')!;
  const sirupAren = boot.products.find((p) => p.sku === 'RAW-005')!;

  // Initially sirupAren is 420ml (<= minStock 500ml): producible = floor(420 / 25) = 16 cup
  const initialStatus = evaluateMenuIngredientStatus(kopiSusu, boot.recipes, boot.products, 1);
  assert.equal(initialStatus.isBlockedByIngredients, false);
  assert.equal(initialStatus.maxProducibleByIngredients, 16);
  assert.equal(initialStatus.lowIngredients.length, 1);
  assert.equal(initialStatus.lowIngredients[0].sku, 'RAW-005');

  // Deplete sirupAren to 0 ml via WASTE while MNU-004 menu stock is still 52
  engine.recordStockAdjustment({
    productId: sirupAren.id,
    logType: 'WASTE',
    qtyChange: sirupAren.stock,
    notes: 'Botol sirup gula aren pecah',
  });

  const afterDeplete = engine.getBootstrapState();
  const kopiAfter = afterDeplete.products.find((p) => p.sku === 'MNU-004')!;
  assert.ok(kopiAfter.stock > 0);

  const blockedStatus = evaluateMenuIngredientStatus(
    kopiAfter,
    afterDeplete.recipes,
    afterDeplete.products,
    1
  );
  assert.equal(blockedStatus.isBlockedByIngredients, true);
  assert.equal(blockedStatus.missingIngredients[0].name, 'Sirup Gula Aren Cair');

  const cartCheck = validateCartIngredientStock(
    [{ product: kopiAfter, qty: 1 }],
    afterDeplete.recipes,
    afterDeplete.products
  );
  assert.equal(cartCheck.valid, false);
  assert.equal(cartCheck.shortages[0].sku, 'RAW-005');

  // Backend processCheckout must reject transaction and preserve menu stock untouched
  assert.throws(
    () =>
      engine.processCheckout({
        transactionType: 'SALE',
        items: [{ productId: kopiAfter.id, qty: 1 }],
        discount: 0,
        paymentMethod: 'CASH',
        cashReceived: 25000,
        notes: '',
      }),
    /Stok bahan baku 'Sirup Gula Aren Cair' tidak mencukupi/
  );
  assert.equal(
    engine.getBootstrapState().products.find((p) => p.sku === 'MNU-004')!.stock,
    kopiAfter.stock
  );
});

test('BrowserMultiDbEngine deducts menu + BOM recipe raw materials and executes atomic month-end closing', () => {
  const engine = new BrowserMultiDbEngine(false);
  const before = engine.getBootstrapState();
  const indomieMenu = before.products.find((p) => p.sku === 'MNU-001')!;
  const indomieRaw = before.products.find((p) => p.sku === 'RAW-001')!;
  const telurRaw = before.products.find((p) => p.sku === 'RAW-002')!;

  // 1. Checkout STAFF_MEAL (1 porsi Indomie Goreng Telur)
  const detail = engine.processCheckout({
    transactionType: 'STAFF_MEAL',
    items: [{ productId: indomieMenu.id, qty: 1 }],
    discount: 0,
    paymentMethod: 'INTERNAL',
    cashReceived: 0,
    notes: 'Kasir Dedi makan Indomie Goreng Telur',
  });

  assert.equal(detail.transaction.totalAmount, 0);
  assert.equal(detail.transaction.totalHpp, 5600);
  assert.equal(detail.transaction.invoiceNumber, 'INV-202612-0004');

  const afterMeal = engine.getBootstrapState();
  assert.equal(afterMeal.products.find((p) => p.sku === 'MNU-001')!.stock, indomieMenu.stock - 1);
  assert.equal(afterMeal.products.find((p) => p.sku === 'RAW-001')!.stock, indomieRaw.stock - 1);
  assert.equal(afterMeal.products.find((p) => p.sku === 'RAW-002')!.stock, telurRaw.stock - 1);

  // 2. Reject closing when cart is non-empty
  assert.throws(() => engine.executeMonthEndClosing(false));

  // 3. Execute atomic Month-End Closing
  const closing = engine.executeMonthEndClosing(true);
  assert.equal(closing.closedPeriod.periodCode, '2026-12');
  assert.equal(closing.closedPeriod.status, 'CLOSED');
  assert.equal(closing.newActivePeriod.periodCode, '2027-01');
  assert.equal(closing.newActivePeriod.status, 'ACTIVE');
  assert.match(closing.backupFilename, /^pos_2026_12_closed_/);

  // 4. Verify stock carryover + OPENING_BALANCE log + invoice reset in Januari 2027
  const janBoot = engine.getBootstrapState();
  assert.equal(janBoot.activePeriod.periodCode, '2027-01');
  assert.equal(janBoot.products.find((p) => p.sku === 'MNU-001')!.stock, indomieMenu.stock - 1);

  const janStockLogs = engine.getCrossMonthStockCard('2027-01', 'MNU-001');
  assert.equal(janStockLogs[0].logType, 'OPENING_BALANCE');
  assert.equal(janStockLogs[0].stockAfter, indomieMenu.stock - 1);

  const janSale = engine.processCheckout({
    transactionType: 'SALE',
    items: [{ productId: indomieMenu.id, qty: 1 }],
    discount: 0,
    paymentMethod: 'CASH',
    cashReceived: 20000,
    notes: '',
  });
  assert.equal(janSale.transaction.invoiceNumber, 'INV-202701-0001');

  // 5. Verify Cross-Database ALL period reporting merges Nov + Dec + Jan
  const allReport = engine.getCrossPeriodReport('ALL');
  assert.equal(allReport.periodBreakdowns.length, 3);
  assert.ok(allReport.transactions.some((t) => t.invoiceNumber === 'INV-202611-0002'));
  assert.ok(allReport.transactions.some((t) => t.invoiceNumber === 'INV-202612-0004'));
  assert.ok(allReport.transactions.some((t) => t.invoiceNumber === 'INV-202701-0001'));
});

test('calculateInventoryValuation excludes recipe-backed menus to prevent double counting', () => {
  const products = [
    {
      id: 1,
      sku: 'mnu1',
      name: 'Kopi Hitam Manis',
      categoryId: 2,
      categoryName: 'Kopi & Espresso',
      productType: 'MENU' as const,
      buyPrice: 2000, // stale/manual base cost on recipe menu must not inflate real asset value
      sellPrice: 3000,
      stock: 100,
      minStock: 5,
      unit: 'gelas',
      updatedAt: '2026-12-08 00:00:00',
    },
    {
      id: 2,
      sku: '1',
      name: 'Biji Kopi',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL' as const,
      buyPrice: 100,
      sellPrice: 0,
      stock: 100,
      minStock: 5,
      unit: 'gram',
      updatedAt: '2026-12-08 00:00:00',
    },
    {
      id: 3,
      sku: '2',
      name: 'Gula Pasir',
      categoryId: 5,
      categoryName: 'Bahan Baku',
      productType: 'RAW_MATERIAL' as const,
      buyPrice: 100,
      sellPrice: 0,
      stock: 100,
      minStock: 5,
      unit: 'gram',
      updatedAt: '2026-12-08 00:00:00',
    },
    {
      id: 4,
      sku: 'mnu2',
      name: 'Air Mineral Botol',
      categoryId: 3,
      categoryName: 'Minuman Non-Kopi',
      productType: 'MENU' as const,
      buyPrice: 2000,
      sellPrice: 5000,
      stock: 10,
      minStock: 5,
      unit: 'botol',
      updatedAt: '2026-12-08 00:00:00',
    },
  ];
  const recipes = [
    {
      id: 1,
      menuProductId: 1,
      ingredientProductId: 2,
      ingredientName: 'Biji Kopi',
      ingredientUnit: 'gram',
      ingredientBuyPrice: 100,
      qtyNeeded: 5,
    },
    {
      id: 2,
      menuProductId: 1,
      ingredientProductId: 3,
      ingredientName: 'Gula Pasir',
      ingredientUnit: 'gram',
      ingredientBuyPrice: 100,
      qtyNeeded: 5,
    },
  ];

  const valuation = calculateInventoryValuation(products, recipes);
  assert.equal(valuation.rawMaterialValue, 20000);
  assert.equal(valuation.nonRecipeMenuValue, 20000);
  assert.equal(valuation.realAssetValue, 40000);
  assert.equal(valuation.menuHppValue, 120000);
  assert.equal(valuation.allValue, 140000);
  assert.equal(valuation.menuRetailValue, 350000);

  // Without the non-recipe bottled water, realAssetValue strictly equals raw materials only
  const rawOnlyScenario = calculateInventoryValuation(products.slice(0, 3), recipes);
  assert.equal(rawOnlyScenario.realAssetValue, 20000);
  assert.equal(rawOnlyScenario.rawMaterialValue, 20000);
  assert.equal(rawOnlyScenario.menuHppValue, 100000);
  assert.equal(rawOnlyScenario.allValue, 120000);
  assert.equal(rawOnlyScenario.menuRetailValue, 300000);
});

test('BrowserMultiDbEngine closingInventoryValue matches calculateInventoryValuation realAssetValue', () => {
  const engine = new BrowserMultiDbEngine(false);
  const boot = engine.getBootstrapState();
  const preview = engine.getMonthEndClosingPreview();
  const expected = calculateInventoryValuation(boot.products, boot.recipes);
  assert.equal(preview.closingInventoryValue, expected.realAssetValue);
});
