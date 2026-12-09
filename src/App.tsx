import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  BootstrapState,
  CartItem,
  NavTab,
  PaymentMethod,
  Product,
  ProductInput,
  RecipeItemInput,
  StockAdjustmentRequest,
  StoreSettings,
  TransactionDetail,
} from './types/pos';
import { posApi } from './services/posApi';
import {
  calculateCartTotals,
  formatQty,
  validateCartIngredientStock,
  validateCheckoutPayload,
} from './utils/posLogic';
import { TopNav } from './components/TopNav';
import { PosScreen } from './components/PosScreen';
import { PaymentModal } from './components/PaymentModal';
import { ReceiptModal } from './components/ReceiptModal';
import { InventoryScreen } from './components/InventoryScreen';
import { ReportsScreen } from './components/ReportsScreen';
import { MonthEndClosingScreen } from './components/MonthEndClosingScreen';
import { SettingsScreen } from './components/SettingsScreen';

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('pos');

  // POS Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [posMode, setPosMode] = useState<'SALE' | 'STAFF_MEAL'>('SALE');
  const [discount, setDiscount] = useState<number>(0);
  const [staffMealNotes, setStaffMealNotes] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [submittingCheckout, setSubmittingCheckout] = useState(false);

  // Active Receipt Preview Modal (from fresh checkout OR archived reprint)
  const [activeReceipt, setActiveReceipt] = useState<TransactionDetail | null>(null);

  const reloadBootstrap = useCallback(async () => {
    try {
      const state = await posApi.getBootstrapState();
      setBootstrap(state);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    reloadBootstrap();
  }, [reloadBootstrap]);

  const cartTotals = useMemo(() => {
    if (!bootstrap) {
      return {
        grossSales: 0,
        effectiveDiscount: 0,
        totalAmount: 0,
        totalHpp: 0,
        estimatedProfit: 0,
        totalQty: 0,
      };
    }
    return calculateCartTotals(cart, posMode, discount, bootstrap.recipes);
  }, [bootstrap, cart, posMode, discount]);

  const handleAddToCart = useCallback(
    (product: Product) => {
      if (!bootstrap) return;
      setCheckoutError(null);
      setCart((prev) => {
        const existing = prev.find((item) => item.product.id === product.id);
        const candidateCart = existing
          ? prev.map((item) =>
              item.product.id === product.id ? { ...item, qty: item.qty + 1 } : item
            )
          : [...prev, { product, qty: 1 }];

        const nextQty = existing ? existing.qty + 1 : 1;
        if (nextQty > product.stock) {
          setCheckoutError(
            `Stok menu '${product.name}' tersisa ${formatQty(product.stock)} ${product.unit}.`
          );
          return prev;
        }

        const ingCheck = validateCartIngredientStock(
          candidateCart,
          bootstrap.recipes,
          bootstrap.products
        );
        if (!ingCheck.valid) {
          const s = ingCheck.shortages[0];
          setCheckoutError(
            `Bahan baku '${s.name}' tidak mencukupi (butuh ${formatQty(s.required)} ${s.unit}, tersisa ${formatQty(s.available)} ${s.unit}).`
          );
          return prev;
        }

        return candidateCart;
      });
    },
    [bootstrap]
  );

  const handleUpdateCartQty = useCallback(
    (productId: number, delta: number) => {
      if (!bootstrap) return;
      setCheckoutError(null);
      setCart((prev) => {
        const target = prev.find((item) => item.product.id === productId);
        if (!target) return prev;
        const nextQty = target.qty + delta;
        if (nextQty <= 0) {
          return prev.filter((item) => item.product.id !== productId);
        }
        if (nextQty > target.product.stock) {
          setCheckoutError(
            `Stok menu '${target.product.name}' tersisa ${formatQty(target.product.stock)} ${target.product.unit}.`
          );
          return prev;
        }

        const candidateCart = prev.map((item) =>
          item.product.id === productId ? { ...item, qty: nextQty } : item
        );

        if (delta > 0) {
          const ingCheck = validateCartIngredientStock(
            candidateCart,
            bootstrap.recipes,
            bootstrap.products
          );
          if (!ingCheck.valid) {
            const s = ingCheck.shortages[0];
            setCheckoutError(
              `Bahan baku '${s.name}' tidak mencukupi (butuh ${formatQty(s.required)} ${s.unit}, tersisa ${formatQty(s.available)} ${s.unit}).`
            );
            return prev;
          }
        }

        return candidateCart;
      });
    },
    [bootstrap]
  );

  const handleRemoveFromCart = useCallback((productId: number) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  }, []);

  const handleClearCart = useCallback(() => {
    setCart([]);
    setDiscount(0);
    setStaffMealNotes('');
    setCheckoutError(null);
  }, []);

  const executeStaffMealCheckout = useCallback(async () => {
    const validationErr = validateCheckoutPayload({
      mode: 'STAFF_MEAL',
      itemCount: cart.length,
      totalAmount: 0,
      paymentMethod: 'INTERNAL',
      cashReceived: 0,
      notes: staffMealNotes,
    });
    if (validationErr) {
      setCheckoutError(validationErr);
      return;
    }

    setSubmittingCheckout(true);
    setCheckoutError(null);
    try {
      const detail = await posApi.processCheckout({
        transactionType: 'STAFF_MEAL',
        items: cart.map((c) => ({ productId: c.product.id, qty: c.qty })),
        discount: 0,
        paymentMethod: 'INTERNAL',
        cashReceived: 0,
        notes: staffMealNotes.trim(),
      });
      handleClearCart();
      await reloadBootstrap();
      setActiveReceipt(detail);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingCheckout(false);
    }
  }, [cart, staffMealNotes, handleClearCart, reloadBootstrap]);

  const handleTriggerCheckout = useCallback(() => {
    if (cart.length === 0 || !bootstrap) return;
    setCheckoutError(null);
    const ingCheck = validateCartIngredientStock(cart, bootstrap.recipes, bootstrap.products);
    if (!ingCheck.valid) {
      const s = ingCheck.shortages[0];
      setCheckoutError(
        `Tidak bisa diproses — bahan baku '${s.name}' kurang (butuh ${formatQty(s.required)} ${s.unit}, tersisa ${formatQty(s.available)} ${s.unit}).`
      );
      return;
    }
    if (posMode === 'STAFF_MEAL') {
      executeStaffMealCheckout();
    } else {
      setIsPaymentModalOpen(true);
    }
  }, [bootstrap, cart, posMode, executeStaffMealCheckout]);

  const handleConfirmSalePayment = async (payload: {
    paymentMethod: PaymentMethod;
    cashReceived: number;
    notes: string;
  }) => {
    setSubmittingCheckout(true);
    setCheckoutError(null);
    try {
      const detail = await posApi.processCheckout({
        transactionType: 'SALE',
        items: cart.map((c) => ({ productId: c.product.id, qty: c.qty })),
        discount: cartTotals.effectiveDiscount,
        paymentMethod: payload.paymentMethod,
        cashReceived: payload.cashReceived,
        notes: payload.notes,
      });
      setIsPaymentModalOpen(false);
      handleClearCart();
      await reloadBootstrap();
      setActiveReceipt(detail);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handleSaveProduct = async (input: ProductInput) => {
    await posApi.saveProduct(input);
    await reloadBootstrap();
  };

  const handleDeleteProduct = async (productId: number) => {
    await posApi.deleteProduct(productId);
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
    await reloadBootstrap();
  };

  const handleSaveRecipes = async (menuProductId: number, items: RecipeItemInput[]) => {
    await posApi.saveProductRecipes(menuProductId, items);
    await reloadBootstrap();
  };

  const handleAdjustStock = async (request: StockAdjustmentRequest) => {
    await posApi.recordStockAdjustment(request);
    await reloadBootstrap();
  };

  const handleUpdateStoreSettings = async (settings: StoreSettings) => {
    await posApi.updateStoreSettings(settings);
    await reloadBootstrap();
  };

  const handleToggleAutostart = async (enabled: boolean) => {
    await posApi.setAutostartEnabled(enabled);
    await reloadBootstrap();
  };

  if (loadError) {
    return (
      <div className="h-screen flex items-center justify-center bg-white p-6">
        <div className="max-w-md w-full border-[1.5px] border-[#DC2626] p-5 rounded-[2px] space-y-3">
          <h1 className="text-base font-extrabold text-[#DC2626]">
            Gagal Memuat Database KasirFNB
          </h1>
          <p className="text-xs text-slate-700 font-mono-num">{loadError}</p>
          <button
            type="button"
            onClick={reloadBootstrap}
            className="h-9 px-4 bg-[#09090B] text-white text-xs font-bold rounded-[2px] cursor-pointer"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="h-screen flex items-center justify-center bg-white text-xs font-mono-num text-slate-600">
        Menginisialisasi database periode aktif...
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col overflow-hidden bg-white text-[#09090B] pb-[env(safe-area-inset-bottom)]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activePeriod={bootstrap.activePeriod}
        cartCount={cartTotals.totalQty}
      />

      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === 'pos' && (
          <PosScreen
            products={bootstrap.products}
            categories={bootstrap.categories}
            recipes={bootstrap.recipes}
            cart={cart}
            mode={posMode}
            discount={discount}
            staffMealNotes={staffMealNotes}
            checkoutError={checkoutError}
            onModeChange={(nextMode) => {
              setPosMode(nextMode);
              setCheckoutError(null);
            }}
            onDiscountChange={setDiscount}
            onStaffMealNotesChange={(val) => {
              setStaffMealNotes(val);
              if (checkoutError) setCheckoutError(null);
            }}
            onAddToCart={handleAddToCart}
            onUpdateCartQty={handleUpdateCartQty}
            onRemoveFromCart={handleRemoveFromCart}
            onClearCart={handleClearCart}
            onTriggerCheckout={handleTriggerCheckout}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryScreen
            products={bootstrap.products}
            categories={bootstrap.categories}
            recipes={bootstrap.recipes}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            onSaveRecipes={handleSaveRecipes}
            onAdjustStock={handleAdjustStock}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsScreen
            periods={bootstrap.periods}
            activePeriod={bootstrap.activePeriod}
            products={bootstrap.products}
            onOpenReceipt={setActiveReceipt}
          />
        )}

        {activeTab === 'closing' && (
          <MonthEndClosingScreen
            periods={bootstrap.periods}
            cartCount={cart.length}
            onClearCart={handleClearCart}
            onClosingCompleted={async () => {
              handleClearCart();
              await reloadBootstrap();
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsScreen
            storeSettings={bootstrap.storeSettings}
            systemPaths={bootstrap.systemPaths}
            autostartEnabled={bootstrap.autostartEnabled}
            onUpdateStoreSettings={handleUpdateStoreSettings}
            onToggleAutostart={handleToggleAutostart}
          />
        )}
      </main>

      {isPaymentModalOpen && (
        <PaymentModal
          totalAmount={cartTotals.totalAmount}
          grossSales={cartTotals.grossSales}
          discount={cartTotals.effectiveDiscount}
          submitting={submittingCheckout}
          onCancel={() => setIsPaymentModalOpen(false)}
          onConfirm={handleConfirmSalePayment}
        />
      )}

      {activeReceipt && (
        <ReceiptModal detail={activeReceipt} onClose={() => setActiveReceipt(null)} />
      )}
    </div>
  );
}
