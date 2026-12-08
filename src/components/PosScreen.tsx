import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Search, Trash2, UtensilsCrossed, ShoppingBag, AlertTriangle } from 'lucide-react';
import type { CartItem, Category, Product, ProductRecipe, TransactionType } from '../types/pos';
import {
  calculateCartTotals,
  calculateUnitHpp,
  evaluateMenuIngredientStatus,
  formatQty,
  formatRupiah,
  validateCartIngredientStock,
} from '../utils/posLogic';

interface PosScreenProps {
  products: Product[];
  categories: Category[];
  recipes: ProductRecipe[];
  cart: CartItem[];
  mode: 'SALE' | 'STAFF_MEAL';
  discount: number;
  staffMealNotes: string;
  checkoutError: string | null;
  onModeChange: (mode: 'SALE' | 'STAFF_MEAL') => void;
  onDiscountChange: (discount: number) => void;
  onStaffMealNotesChange: (notes: string) => void;
  onAddToCart: (product: Product) => void;
  onUpdateCartQty: (productId: number, delta: number) => void;
  onRemoveFromCart: (productId: number) => void;
  onClearCart: () => void;
  onTriggerCheckout: () => void;
}

export function PosScreen({
  products,
  categories,
  recipes,
  cart,
  mode,
  discount,
  staffMealNotes,
  checkoutError,
  onModeChange,
  onDiscountChange,
  onStaffMealNotesChange,
  onAddToCart,
  onUpdateCartQty,
  onRemoveFromCart,
  onClearCart,
  onTriggerCheckout,
}: PosScreenProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'ALL'>('ALL');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const menuProducts = useMemo(
    () => products.filter((p) => p.productType === 'MENU'),
    [products]
  );

  const menuCategories = useMemo(() => {
    const usedIds = new Set(menuProducts.map((p) => p.categoryId));
    return categories.filter((c) => usedIds.has(c.id));
  }, [categories, menuProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuProducts.filter((p) => {
      if (selectedCategoryId !== 'ALL' && p.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [menuProducts, searchQuery, selectedCategoryId]);

  const cartQtyById = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cart) {
      map.set(item.product.id, item.qty);
    }
    return map;
  }, [cart]);

  const totals = useMemo(
    () => calculateCartTotals(cart, mode as TransactionType, discount, recipes),
    [cart, mode, discount, recipes]
  );

  const cartIngredientCheck = useMemo(
    () => validateCartIngredientStock(cart, recipes, products),
    [cart, recipes, products]
  );

  // Global keyboard shortcuts: [F2] Cari, [F4] Toggle Staff Meal, [F8] Bayar/Catat
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'F4') {
        e.preventDefault();
        onModeChange(mode === 'SALE' ? 'STAFF_MEAL' : 'SALE');
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (cart.length > 0) {
          onTriggerCheckout();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, cart.length, onModeChange, onTriggerCheckout]);

  const isStaffMeal = mode === 'STAFF_MEAL';

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden bg-white">
      {/* LEFT 65%: Katalog Menu & Pencarian */}
      <section
        aria-label="Katalog Menu"
        className="w-full lg:w-[65%] flex flex-col min-h-[55vh] lg:min-h-0 border-b-[1.5px] lg:border-b-0 lg:border-r-[1.5px] border-[#09090B] bg-[#F8FAFC]"
      >
        {/* Search & Category Controls */}
        <div className="p-4 bg-white border-b border-[#CBD5E1] space-y-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Cari menu atau SKU"
                placeholder="Cari nama menu atau SKU..."
                className="w-full h-10 pl-9 pr-3 sm:pr-20 bg-white border-[1.5px] border-[#09090B] rounded-[2px] text-sm text-[#09090B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#09090B]/20"
              />
              <span className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono-num font-semibold text-slate-600 bg-[#F8FAFC] border border-[#CBD5E1] px-1.5 py-0.5 rounded-[2px]">
                [F2] Cari
              </span>
            </div>

            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="h-10 px-3 border border-[#CBD5E1] rounded-[2px] text-xs font-semibold text-[#09090B] bg-white hover:border-[#09090B] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div role="tablist" aria-label="Filter kategori menu" className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategoryId === 'ALL'}
                onClick={() => setSelectedCategoryId('ALL')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedCategoryId === 'ALL'
                    ? 'bg-[#09090B] text-white border-[#09090B]'
                    : 'bg-white text-[#09090B] border-[#CBD5E1] hover:border-[#09090B]'
                }`}
              >
                Semua ({menuProducts.length})
              </button>
              {menuCategories.map((cat) => {
                const active = selectedCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#09090B] text-white border-[#09090B]'
                        : 'bg-white text-[#09090B] border-[#CBD5E1] hover:border-[#09090B]'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Menu Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {filteredProducts.length === 0 ? (
            <div className="h-full min-h-[260px] border border-dashed border-[#CBD5E1] bg-white rounded-[2px] flex flex-col items-center justify-center p-8 text-center">
              <p className="text-sm font-semibold text-[#09090B]">Menu tidak ditemukan</p>
              <p className="text-xs text-slate-500 mt-1">
                Ubah kata kunci pencarian atau pilih kategori lain.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredProducts.map((product) => {
                const inCartQty = cartQtyById.get(product.id) ?? 0;
                const ingStatus = evaluateMenuIngredientStatus(product, recipes, products, 1);
                const isMenuOut = product.stock <= 0;
                const isIngredientOut = !isMenuOut && ingStatus.isBlockedByIngredients;
                const isBlocked = isMenuOut || isIngredientOut;
                const isLowMenu = !isBlocked && product.stock <= product.minStock;
                const isLowIngredient = !isBlocked && ingStatus.lowIngredients.length > 0;
                const unitHpp = calculateUnitHpp(product, recipes);

                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={isBlocked}
                    onClick={() => onAddToCart(product)}
                    aria-label={
                      isIngredientOut
                        ? `${product.name} tidak tersedia karena bahan baku habis`
                        : `Tambah ${product.name} ${formatRupiah(product.sellPrice)}`
                    }
                    className={`group text-left p-3.5 rounded-[2px] border-[1.5px] transition-colors flex flex-col justify-between min-h-[144px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#09090B] ${
                      isIngredientOut
                        ? 'bg-red-50/70 border-[#DC2626] opacity-90 cursor-not-allowed'
                        : isMenuOut
                          ? 'bg-slate-50 border-[#CBD5E1] opacity-55 cursor-not-allowed'
                          : inCartQty > 0
                            ? isStaffMeal
                              ? 'bg-amber-50/40 border-[#D97706] cursor-pointer'
                              : 'bg-white border-[#09090B] cursor-pointer'
                            : 'bg-white border-[#CBD5E1] hover:border-[#09090B] cursor-pointer'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10.5px] font-mono-num text-slate-500 truncate">
                          {product.sku} · {product.categoryName}
                        </span>
                        {inCartQty > 0 && (
                          <span
                            className={`text-[11px] font-mono-num font-bold px-1.5 py-0.5 rounded-[2px] shrink-0 ${
                              isStaffMeal
                                ? 'bg-[#D97706] text-white'
                                : 'bg-[#09090B] text-white'
                            }`}
                          >
                            x{inCartQty}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-[#09090B] mt-1.5 leading-snug line-clamp-2">
                        {product.name}
                      </h3>

                      {isIngredientOut && (
                        <p className="mt-1.5 text-[11px] font-bold text-[#DC2626] leading-tight">
                          Bahan habis: {ingStatus.missingIngredients[0].name} (
                          {formatQty(ingStatus.missingIngredients[0].available)}{' '}
                          {ingStatus.missingIngredients[0].unit})
                        </p>
                      )}

                      {isLowIngredient && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#D97706] leading-tight">
                          Bahan menipis · Maks {ingStatus.effectiveMaxQty} {product.unit}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 mt-3 border-t border-slate-200 flex items-end justify-between gap-2">
                      <div>
                        <p className="text-base font-mono-num font-bold text-[#09090B]">
                          {isStaffMeal ? 'Rp 0' : formatRupiah(product.sellPrice)}
                        </p>
                        {isStaffMeal && (
                          <p className="text-[11px] font-mono-num text-[#D97706] font-medium">
                            HPP {formatRupiah(unitHpp)}
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <span
                          className={`text-xs font-mono-num font-semibold block ${
                            isBlocked
                              ? 'text-[#DC2626]'
                              : isLowMenu || isLowIngredient
                                ? 'text-[#D97706]'
                                : 'text-slate-600'
                          }`}
                        >
                          {isMenuOut
                            ? 'Habis'
                            : isIngredientOut
                              ? `Menu ${formatQty(product.stock)}`
                              : `Stok ${formatQty(product.stock)}`}
                        </span>
                        {isIngredientOut && (
                          <span className="text-[10px] font-bold text-[#DC2626]">
                            Bahan Habis
                          </span>
                        )}
                        {!isIngredientOut && isLowMenu && (
                          <span className="text-[10px] font-semibold text-[#D97706]">
                            Menipis
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* RIGHT 35%: Keranjang & Eksekusi */}
      <aside
        aria-label="Keranjang Transaksi"
        className="w-full lg:w-[35%] flex flex-col min-h-0 bg-white"
      >
        {/* Mode Switch Header */}
        <div
          data-testid="cart-header"
          data-mode={mode}
          className={`p-4 border-b-[1.5px] border-[#09090B] transition-colors shrink-0 ${
            isStaffMeal ? 'bg-[#D97706] text-white' : 'bg-[#09090B] text-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              {isStaffMeal ? (
                <UtensilsCrossed className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <h2 className="text-sm font-bold tracking-tight">
                {isStaffMeal ? 'Konsumsi Kasir (STAFF MEAL)' : 'Keranjang Penjualan (SALE)'}
              </h2>
            </div>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs font-semibold text-white/85 hover:text-white underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kosongkan
              </button>
            )}
          </div>

          {/* Crisp Segmented Mode Switch */}
          <div className="grid grid-cols-2 gap-1.5 bg-black/20 p-1 rounded-[2px]">
            <button
              type="button"
              onClick={() => onModeChange('SALE')}
              aria-pressed={!isStaffMeal}
              className={`h-9 px-2 text-xs font-bold rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                !isStaffMeal
                  ? 'bg-white text-[#09090B]'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              PENJUALAN (SALE)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('STAFF_MEAL')}
              aria-pressed={isStaffMeal}
              className={`h-9 px-2 text-xs font-bold rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                isStaffMeal
                  ? 'bg-white text-[#09090B]'
                  : 'text-white/90 hover:bg-white/10'
              }`}
            >
              [F4] MAKAN KASIR
            </button>
          </div>

          {isStaffMeal && (
            <p className="mt-2.5 text-xs font-medium text-white flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Tagihan Rp 0 · HPP &amp; pengurangan stok resep tetap dicatat otomatis.
            </p>
          )}
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#CBD5E1]">
          {cart.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center p-6 text-center">
              <p className="text-sm font-bold text-[#09090B]">Keranjang masih kosong</p>
              <p className="text-xs text-slate-500 mt-1 max-w-[240px]">
                Klik menu di sebelah kiri atau tekan <span className="font-mono-num font-semibold text-[#09090B]">[F2]</span> untuk mencari item.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const unitHpp = calculateUnitHpp(item.product, recipes);
              const lineTotal = isStaffMeal ? 0 : item.product.sellPrice * item.qty;

              return (
                <div key={item.product.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#09090B] truncate">{item.product.name}</p>
                    <p className="text-xs font-mono-num text-slate-500 mt-0.5">
                      {isStaffMeal
                        ? `Rp 0 · HPP ${formatRupiah(unitHpp)} / ${item.product.unit}`
                        : `${formatRupiah(item.product.sellPrice)} × ${item.qty}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateCartQty(item.product.id, -1)}
                      aria-label={`Kurangi jumlah ${item.product.name}`}
                      className="w-8 h-8 border border-[#09090B] rounded-[2px] flex items-center justify-center text-[#09090B] hover:bg-[#09090B] hover:text-white transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center text-sm font-mono-num font-bold text-[#09090B]">
                      {item.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateCartQty(item.product.id, 1)}
                      aria-label={`Tambah jumlah ${item.product.name}`}
                      className="w-8 h-8 border border-[#09090B] rounded-[2px] flex items-center justify-center text-[#09090B] hover:bg-[#09090B] hover:text-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="w-24 text-right shrink-0">
                    <p className="text-sm font-mono-num font-bold text-[#09090B]">
                      {formatRupiah(lineTotal)}
                    </p>
                    <button
                      type="button"
                      onClick={() => onRemoveFromCart(item.product.id)}
                      aria-label={`Hapus ${item.product.name} dari keranjang`}
                      className="mt-0.5 text-[11px] font-semibold text-[#DC2626] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      Hapus
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Cart Footer & Execution */}
        <div className="p-4 border-t-[1.5px] border-[#09090B] bg-[#F8FAFC] space-y-3 shrink-0">
          {isStaffMeal ? (
            <div>
              <label
                htmlFor="staff-meal-notes"
                className="block text-xs font-bold text-[#09090B] mb-1"
              >
                Catatan Konsumsi Kasir (Wajib Diisi)
              </label>
              <input
                id="staff-meal-notes"
                type="text"
                value={staffMealNotes}
                onChange={(e) => onStaffMealNotesChange(e.target.value)}
                placeholder="Contoh: Kasir Budi makan Indomie Goreng (Shift Siang)"
                className="w-full h-10 px-3 bg-white border-[1.5px] border-[#D97706] rounded-[2px] text-sm text-[#09090B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#D97706]/30"
              />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="pos-discount-input" className="text-xs font-semibold text-slate-600">
                Diskon Transaksi (Rp)
              </label>
              <input
                id="pos-discount-input"
                type="number"
                min={0}
                step={500}
                value={discount || ''}
                onChange={(e) => onDiscountChange(Math.max(0, Number(e.target.value) || 0))}
                placeholder="0"
                className="w-36 h-9 px-2.5 text-right font-mono-num text-sm font-semibold bg-white border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] focus:outline-none"
              />
            </div>
          )}

          {!cartIngredientCheck.valid && (
            <div
              role="alert"
              className="p-2.5 bg-red-50 border-[1.5px] border-[#DC2626] rounded-[2px] text-xs font-semibold text-[#DC2626] space-y-0.5"
            >
              <p className="font-bold">Bahan Baku Tidak Mencukupi:</p>
              {cartIngredientCheck.shortages.map((s) => (
                <p key={s.ingredientId} className="font-mono-num text-[11px]">
                  {s.name}: butuh {formatQty(s.required)} {s.unit}, tersisa {formatQty(s.available)} {s.unit}
                </p>
              ))}
            </div>
          )}

          {cartIngredientCheck.valid && cartIngredientCheck.lowWarnings.length > 0 && (
            <div className="p-2.5 bg-amber-50 border border-[#D97706] rounded-[2px] text-[11px] font-semibold text-[#D97706]">
              Peringatan bahan menipis:{' '}
              {cartIngredientCheck.lowWarnings
                .map((w) => `${w.name} (${formatQty(w.available)} ${w.unit})`)
                .join(' · ')}
            </div>
          )}

          {checkoutError && (
            <div
              role="alert"
              className="p-2.5 bg-red-50 border-[1.5px] border-[#DC2626] rounded-[2px] text-xs font-semibold text-[#DC2626]"
            >
              {checkoutError}
            </div>
          )}

          <div className="space-y-1.5 pt-1 border-t border-[#CBD5E1]">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Total Item ({totals.totalQty} qty)</span>
              <span className="font-mono-num">
                {isStaffMeal
                  ? `HPP Tercatat: ${formatRupiah(totals.totalHpp)}`
                  : `Subtotal: ${formatRupiah(totals.grossSales)}`}
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-extrabold text-[#09090B]">
                {isStaffMeal ? 'TOTAL TAGIHAN' : 'TOTAL BAYAR'}
              </span>
              <span
                data-testid="cart-total-display"
                className={`text-2xl font-mono-num font-bold ${
                  isStaffMeal ? 'text-[#D97706]' : 'text-[#09090B]'
                }`}
              >
                {formatRupiah(totals.totalAmount)}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0 || !cartIngredientCheck.valid}
            onClick={onTriggerCheckout}
            className={`w-full h-12 px-4 rounded-[2px] text-sm font-extrabold tracking-wide transition-colors flex items-center justify-between cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              isStaffMeal
                ? 'bg-[#D97706] hover:bg-[#B45309] text-white'
                : 'bg-[#059669] hover:bg-[#047857] text-white'
            }`}
          >
            <span>{isStaffMeal ? 'CATAT KONSUMSI KASIR' : 'BAYAR SEKARANG'}</span>
            <span className="font-mono-num text-xs bg-black/20 px-2 py-1 rounded-[2px]">
              [F8]
            </span>
          </button>
        </div>
      </aside>
    </div>
  );
}
