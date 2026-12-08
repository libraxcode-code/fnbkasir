import { useMemo, useState } from 'react';
import { Plus, Search, SlidersHorizontal, BookOpen, Pencil, Trash2, X } from 'lucide-react';
import type {
  Category,
  Product,
  ProductInput,
  ProductRecipe,
  ProductType,
  RecipeItemInput,
  StockAdjustmentRequest,
} from '../types/pos';
import {
  calculateInventoryValuation,
  calculateUnitHpp,
  evaluateMenuIngredientStatus,
  formatQty,
  formatRupiah,
} from '../utils/posLogic';

interface InventoryScreenProps {
  products: Product[];
  categories: Category[];
  recipes: ProductRecipe[];
  onSaveProduct: (input: ProductInput) => Promise<void>;
  onDeleteProduct: (productId: number) => Promise<void>;
  onSaveRecipes: (menuProductId: number, items: RecipeItemInput[]) => Promise<void>;
  onAdjustStock: (request: StockAdjustmentRequest) => Promise<void>;
}

type InventoryFilter = 'ALL' | 'MENU' | 'RAW_MATERIAL' | 'LOW_STOCK';
type ValuationMode = 'REAL_ASSET' | 'RAW_MATERIAL' | 'MENU' | 'ALL';

export function InventoryScreen({
  products,
  categories,
  recipes,
  onSaveProduct,
  onDeleteProduct,
  onSaveRecipes,
  onAdjustStock,
}: InventoryScreenProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('ALL');
  const [valuationMode, setValuationMode] = useState<ValuationMode>('REAL_ASSET');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [recipeTarget, setRecipeTarget] = useState<Product | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Product Form State
  const [formSku, setFormSku] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategoryId, setFormCategoryId] = useState<number>(categories[0]?.id ?? 1);
  const [formType, setFormType] = useState<ProductType>('MENU');
  const [formBuyPrice, setFormBuyPrice] = useState(0);
  const [formSellPrice, setFormSellPrice] = useState(0);
  const [formStock, setFormStock] = useState(0);
  const [formMinStock, setFormMinStock] = useState(5);
  const [formUnit, setFormUnit] = useState('porsi');

  // Stock Adjustment State
  const [adjType, setAdjType] = useState<'IN' | 'ADJUSTMENT' | 'WASTE'>('IN');
  const [adjQty, setAdjQty] = useState<number>(10);
  const [adjNotes, setAdjNotes] = useState('');

  // Recipe BOM State
  const [recipeDraft, setRecipeDraft] = useState<{ ingredientProductId: number; qtyNeeded: number }[]>([]);

  const rawMaterials = useMemo(
    () => products.filter((p) => p.productType === 'RAW_MATERIAL'),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'MENU' && p.productType !== 'MENU') return false;
      if (filter === 'RAW_MATERIAL' && p.productType !== 'RAW_MATERIAL') return false;
      if (filter === 'LOW_STOCK' && p.stock > p.minStock) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, search, filter]);

  const stats = useMemo(() => {
    const valuation = calculateInventoryValuation(products, recipes);
    const lowStockCount = products.filter((p) => p.stock <= p.minStock).length;
    const menuCount = products.filter((p) => p.productType === 'MENU').length;
    const rawCount = products.filter((p) => p.productType === 'RAW_MATERIAL').length;
    return { valuation, lowStockCount, menuCount, rawCount };
  }, [products, recipes]);

  const editingHasRecipes = Boolean(
    editingProduct &&
      formType === 'MENU' &&
      recipes.some((r) => r.menuProductId === editingProduct.id)
  );

  const openCreateModal = () => {
    setActionError(null);
    setEditingProduct(null);
    setFormSku('');
    setFormName('');
    setFormCategoryId(categories[0]?.id ?? 1);
    setFormType('MENU');
    setFormBuyPrice(0);
    setFormSellPrice(0);
    setFormStock(0);
    setFormMinStock(5);
    setFormUnit('porsi');
    setIsProductModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setActionError(null);
    setEditingProduct(p);
    setFormSku(p.sku);
    setFormName(p.name);
    setFormCategoryId(p.categoryId);
    setFormType(p.productType);
    setFormBuyPrice(p.buyPrice);
    setFormSellPrice(p.sellPrice);
    setFormStock(p.stock);
    setFormMinStock(p.minStock);
    setFormUnit(p.unit);
    setIsProductModalOpen(true);
  };

  const openAdjustModal = (p: Product) => {
    setActionError(null);
    setAdjustTarget(p);
    setAdjType('IN');
    setAdjQty(10);
    setAdjNotes('');
  };

  const openRecipeModal = (p: Product) => {
    setActionError(null);
    setRecipeTarget(p);
    const existing = recipes
      .filter((r) => r.menuProductId === p.id)
      .map((r) => ({ ingredientProductId: r.ingredientProductId, qtyNeeded: r.qtyNeeded }));
    setRecipeDraft(existing);
  };

  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSku.trim() || !formName.trim()) {
      setActionError('SKU dan Nama Produk wajib diisi.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await onSaveProduct({
        id: editingProduct?.id ?? null,
        sku: formSku.trim(),
        name: formName.trim(),
        categoryId: formCategoryId,
        productType: formType,
        buyPrice: Number(formBuyPrice) || 0,
        sellPrice: formType === 'MENU' ? Number(formSellPrice) || 0 : 0,
        stock: Number(formStock) || 0,
        minStock: Number(formMinStock) || 0,
        unit: formUnit.trim() || 'pcs',
      });
      setIsProductModalOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    if (adjType === 'WASTE' && !adjNotes.trim()) {
      setActionError('Alasan / catatan wajib diisi untuk pencatatan Waste.');
      return;
    }
    if (adjQty === 0) {
      setActionError('Jumlah perubahan stok tidak boleh 0.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await onAdjustStock({
        productId: adjustTarget.id,
        logType: adjType,
        qtyChange: Number(adjQty),
        notes: adjNotes.trim(),
      });
      setAdjustTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRecipeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeTarget) return;
    setBusy(true);
    setActionError(null);
    try {
      await onSaveRecipes(
        recipeTarget.id,
        recipeDraft.filter((r) => r.qtyNeeded > 0)
      );
      setRecipeTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-5 space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#09090B]">
            Manajemen Inventory &amp; Resep F&amp;B
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Kelola menu jual, stok bahan baku, komposisi resep (BOM), restock, dan pencatatan waste.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="h-10 px-4 bg-[#09090B] hover:bg-slate-800 text-white rounded-[2px] text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Tambah Produk / Bahan
        </button>
      </div>

      {/* Dense KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-[1.5px] border-[#09090B] bg-white rounded-[2px] divide-y lg:divide-y-0 lg:divide-x divide-[#CBD5E1]">
        <div className="p-4">
          <p className="text-xs font-semibold text-slate-500">Total SKU Aktif</p>
          <p className="text-xl font-mono-num font-bold text-[#09090B] mt-1">
            {products.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {stats.menuCount} Menu · {stats.rawCount} Bahan Baku
          </p>
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">Nilai Aset Persediaan</p>
            <div
              role="group"
              aria-label="Mode tampilan nilai persediaan"
              className="inline-flex flex-wrap border border-[#CBD5E1] rounded-[2px] overflow-hidden"
            >
              {(
                [
                  { id: 'REAL_ASSET', label: 'Aset Riil' },
                  { id: 'RAW_MATERIAL', label: 'Bahan' },
                  { id: 'MENU', label: 'Menu' },
                  { id: 'ALL', label: 'Semua' },
                ] as { id: ValuationMode; label: string }[]
              ).map((opt) => {
                const active = valuationMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setValuationMode(opt.id)}
                    className={`px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#09090B] text-white'
                        : 'bg-white text-slate-600 hover:text-[#09090B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-xl font-mono-num font-bold text-[#09090B] mt-1">
            {formatRupiah(
              valuationMode === 'RAW_MATERIAL'
                ? stats.valuation.rawMaterialValue
                : valuationMode === 'MENU'
                  ? stats.valuation.menuHppValue
                  : valuationMode === 'ALL'
                    ? stats.valuation.allValue
                    : stats.valuation.realAssetValue
            )}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {valuationMode === 'RAW_MATERIAL'
              ? `Khusus bahan baku (${stats.rawCount} SKU)`
              : valuationMode === 'MENU'
                ? `HPP menu · Jual ${formatRupiah(stats.valuation.menuRetailValue)}`
                : valuationMode === 'ALL'
                  ? `Bahan baku + HPP menu (${products.length} SKU)`
                  : stats.valuation.nonRecipeMenuValue > 0
                    ? `Bahan baku + menu non-resep`
                    : `Bahan baku (menu resep dikecualikan)`}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-semibold text-slate-500">Peringatan Stok Menipis</p>
          <p
            className={`text-xl font-mono-num font-bold mt-1 ${
              stats.lowStockCount > 0 ? 'text-[#D97706]' : 'text-[#059669]'
            }`}
          >
            {stats.lowStockCount} SKU
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Stok saat ini ≤ Min. Stok</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-semibold text-slate-500">Relasi Resep BOM</p>
          <p className="text-xl font-mono-num font-bold text-[#09090B] mt-1">
            {recipes.length} Baris
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Auto-potong bahan baku saat transaksi</p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search
            aria-hidden="true"
            className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Cari produk inventory"
            placeholder="Cari SKU, nama item, atau kategori..."
            className="w-full h-9 pl-9 pr-3 bg-white border-[1.5px] border-[#09090B] rounded-[2px] text-xs text-[#09090B] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Filter tipe inventory">
          {(
            [
              { id: 'ALL', label: `Semua (${products.length})` },
              { id: 'MENU', label: `Menu (${stats.menuCount})` },
              { id: 'RAW_MATERIAL', label: `Bahan Baku (${stats.rawCount})` },
              { id: 'LOW_STOCK', label: `Stok Menipis (${stats.lowStockCount})` },
            ] as { id: InventoryFilter; label: string }[]
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`h-9 px-3 text-xs font-bold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? tab.id === 'LOW_STOCK'
                      ? 'bg-[#D97706] text-white border-[#D97706]'
                      : 'bg-[#09090B] text-white border-[#09090B]'
                    : 'bg-white text-[#09090B] border-[#CBD5E1] hover:border-[#09090B]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* High-Density Inventory Table */}
      <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F8FAFC] border-b-[1.5px] border-[#09090B] text-[11px] font-bold text-[#09090B]">
              <th className="py-2.5 px-3">SKU</th>
              <th className="py-2.5 px-3">Nama Item</th>
              <th className="py-2.5 px-3">Tipe · Kategori</th>
              <th className="py-2.5 px-3 text-right">HPP / Beli</th>
              <th className="py-2.5 px-3 text-right">Harga Jual</th>
              <th className="py-2.5 px-3 text-right">Stok Saat Ini</th>
              <th className="py-2.5 px-3 text-right">Min. Stok</th>
              <th className="py-2.5 px-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBD5E1] text-xs">
            {filteredProducts.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">
                  Tidak ada item inventory yang cocok dengan filter saat ini.
                </td>
              </tr>
            ) : (
              filteredProducts.map((p) => {
                const isLow = p.stock <= p.minStock;
                const isZero = p.stock <= 0;
                const itemRecipes = recipes.filter((r) => r.menuProductId === p.id);
                const computedHpp = calculateUnitHpp(p, recipes);
                const ingStatus =
                  p.productType === 'MENU'
                    ? evaluateMenuIngredientStatus(p, recipes, products, 1)
                    : null;

                return (
                  <tr
                    key={p.id}
                    className={`transition-colors ${
                      ingStatus?.isBlockedByIngredients
                        ? 'bg-red-50/40 hover:bg-red-50/70'
                        : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-700 whitespace-nowrap">
                      {p.sku}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-[#09090B]">{p.name}</span>
                      {itemRecipes.length > 0 && (
                        <span className="block text-[11px] text-slate-500">
                          Resep BOM: {itemRecipes.map((r) => `${r.ingredientName} (${formatQty(r.qtyNeeded)} ${r.ingredientUnit})`).join(' · ')}
                        </span>
                      )}
                      {ingStatus?.isBlockedByIngredients && p.stock > 0 && (
                        <span className="block text-[11px] font-bold text-[#DC2626] mt-0.5">
                          Peringatan: Bahan baku habis —{' '}
                          {ingStatus.missingIngredients
                            .map((m) => `${m.name} (${formatQty(m.available)} ${m.unit})`)
                            .join(', ')}
                        </span>
                      )}
                      {ingStatus &&
                        !ingStatus.isBlockedByIngredients &&
                        ingStatus.lowIngredients.length > 0 && (
                          <span className="block text-[11px] font-semibold text-[#D97706] mt-0.5">
                            Bahan menipis —{' '}
                            {ingStatus.lowIngredients
                              .map((l) => `${l.name} (${formatQty(l.available)} ${l.unit})`)
                              .join(', ')}{' '}
                            · Maks {ingStatus.effectiveMaxQty} {p.unit}
                          </span>
                        )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                      <span className="font-semibold text-[#09090B]">
                        {p.productType === 'MENU' ? 'Menu' : 'Bahan Baku'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{p.categoryName}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                      <span className="font-semibold text-[#09090B]">
                        {formatRupiah(computedHpp)}
                      </span>
                      {itemRecipes.length > 0 && (
                        <span className="block text-[10px] text-slate-500">via Resep</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#09090B] whitespace-nowrap">
                      {p.productType === 'MENU' ? formatRupiah(p.sellPrice) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          isZero
                            ? 'text-[#DC2626]'
                            : isLow
                              ? 'text-[#D97706]'
                              : 'text-[#09090B]'
                        }`}
                      >
                        {formatQty(p.stock)} {p.unit}
                      </span>
                      {isLow && (
                        <span
                          className={`block text-[10px] font-sans font-bold ${
                            isZero ? 'text-[#DC2626]' : 'text-[#D97706]'
                          }`}
                        >
                          {isZero ? 'Stok Habis' : 'Stok Menipis'}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                      {formatQty(p.minStock)} {p.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openAdjustModal(p)}
                          aria-label={`Atur stok atau catat waste untuk ${p.name}`}
                          className="h-7 px-2 border border-[#09090B] rounded-[2px] text-[11px] font-bold text-[#09090B] hover:bg-[#09090B] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                          Stok / Waste
                        </button>
                        {p.productType === 'MENU' && (
                          <button
                            type="button"
                            onClick={() => openRecipeModal(p)}
                            aria-label={`Atur resep BOM untuk ${p.name}`}
                            className="h-7 px-2 border border-[#CBD5E1] hover:border-[#09090B] rounded-[2px] text-[11px] font-semibold text-[#09090B] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3" aria-hidden="true" />
                            Resep ({itemRecipes.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit ${p.name}`}
                          className="h-7 w-7 border border-[#CBD5E1] hover:border-[#09090B] rounded-[2px] inline-flex items-center justify-center text-[#09090B] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {deleteConfirmId === p.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteProduct(p.id);
                              setDeleteConfirmId(null);
                            }}
                            className="h-7 px-2 bg-[#DC2626] text-white rounded-[2px] text-[11px] font-bold cursor-pointer"
                          >
                            Yakin Hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(p.id)}
                            aria-label={`Hapus ${p.name}`}
                            className="h-7 w-7 border border-[#CBD5E1] hover:border-[#DC2626] hover:text-[#DC2626] rounded-[2px] inline-flex items-center justify-center text-slate-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal 1: Add / Edit Product */}
      {isProductModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 bg-[#09090B]/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleProductSubmit}
            className="w-full max-w-lg bg-white border-[2px] border-[#09090B] rounded-[2px] overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#09090B] text-white flex items-center justify-between">
              <h2 id="product-modal-title" className="text-sm font-bold">
                {editingProduct ? `Edit Produk · ${editingProduct.sku}` : 'Tambah Produk / Bahan Baku'}
              </h2>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                aria-label="Tutup form produk"
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-2 gap-3.5 text-xs">
              <div>
                <label htmlFor="prod-sku" className="block font-bold text-[#09090B] mb-1">
                  SKU
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  required
                  value={formSku}
                  onChange={(e) => setFormSku(e.target.value)}
                  placeholder="MNU-011 / RAW-006"
                  className="w-full h-9 px-2.5 font-mono-num border-[1.5px] border-[#09090B] rounded-[2px]"
                />
              </div>

              <div>
                <label htmlFor="prod-type" className="block font-bold text-[#09090B] mb-1">
                  Tipe Item
                </label>
                <select
                  id="prod-type"
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as ProductType)}
                  className="w-full h-9 px-2.5 border-[1.5px] border-[#09090B] rounded-[2px] bg-white"
                >
                  <option value="MENU">Menu Jual (MENU)</option>
                  <option value="RAW_MATERIAL">Bahan Baku (RAW_MATERIAL)</option>
                </select>
              </div>

              <div className="col-span-2">
                <label htmlFor="prod-name" className="block font-bold text-[#09090B] mb-1">
                  Nama Produk / Bahan
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Es Kopi Susu Oat"
                  className="w-full h-9 px-2.5 border-[1.5px] border-[#09090B] rounded-[2px]"
                />
              </div>

              <div>
                <label htmlFor="prod-cat" className="block font-bold text-[#09090B] mb-1">
                  Kategori
                </label>
                <select
                  id="prod-cat"
                  value={formCategoryId}
                  onChange={(e) => setFormCategoryId(Number(e.target.value))}
                  className="w-full h-9 px-2.5 border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prod-unit" className="block font-bold text-[#09090B] mb-1">
                  Satuan
                </label>
                <input
                  id="prod-unit"
                  type="text"
                  required
                  value={formUnit}
                  onChange={(e) => setFormUnit(e.target.value)}
                  placeholder="porsi / cup / gram / ml"
                  className="w-full h-9 px-2.5 border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px]"
                />
              </div>

              <div>
                <label htmlFor="prod-buy" className="block font-bold text-[#09090B] mb-1">
                  Harga Beli / HPP Dasar (Rp)
                </label>
                <input
                  id="prod-buy"
                  type="number"
                  min={0}
                  disabled={editingHasRecipes}
                  value={
                    editingHasRecipes && editingProduct
                      ? calculateUnitHpp(editingProduct, recipes)
                      : formBuyPrice
                  }
                  onChange={(e) => setFormBuyPrice(Number(e.target.value) || 0)}
                  className="w-full h-9 px-2.5 font-mono-num border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] disabled:bg-slate-100"
                />
                {formType === 'MENU' && (
                  <span className="block text-[10px] text-slate-500 mt-1">
                    {editingHasRecipes
                      ? 'HPP otomatis dari Resep BOM (tidak dihitung ganda di aset).'
                      : 'Isi 0 jika menu memakai Resep BOM (bahan baku).'}
                  </span>
                )}
              </div>

              <div>
                <label htmlFor="prod-sell" className="block font-bold text-[#09090B] mb-1">
                  Harga Jual (Rp)
                </label>
                <input
                  id="prod-sell"
                  type="number"
                  min={0}
                  disabled={formType === 'RAW_MATERIAL'}
                  value={formType === 'MENU' ? formSellPrice : 0}
                  onChange={(e) => setFormSellPrice(Number(e.target.value) || 0)}
                  className="w-full h-9 px-2.5 font-mono-num border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] disabled:bg-slate-100"
                />
              </div>

              {!editingProduct && (
                <div>
                  <label htmlFor="prod-stock" className="block font-bold text-[#09090B] mb-1">
                    Stok Awal
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min={0}
                    step="any"
                    value={formStock}
                    onChange={(e) => setFormStock(Number(e.target.value) || 0)}
                    className="w-full h-9 px-2.5 font-mono-num border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="prod-min-stock" className="block font-bold text-[#09090B] mb-1">
                  Batas Min. Stok (Peringatan)
                </label>
                <input
                  id="prod-min-stock"
                  type="number"
                  min={0}
                  step="any"
                  value={formMinStock}
                  onChange={(e) => setFormMinStock(Number(e.target.value) || 0)}
                  className="w-full h-9 px-2.5 font-mono-num border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px]"
                />
              </div>

              {actionError && (
                <div className="col-span-2 p-2.5 bg-red-50 border border-[#DC2626] rounded-[2px] text-[#DC2626] font-semibold">
                  {actionError}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="h-9 px-4 border border-[#09090B] rounded-[2px] text-xs font-bold bg-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-5 bg-[#059669] hover:bg-[#047857] text-white rounded-[2px] text-xs font-bold cursor-pointer"
              >
                {busy ? 'Menyimpan...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Stock Adjustment / Restock / Waste */}
      {adjustTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-modal-title"
          className="fixed inset-0 z-50 bg-[#09090B]/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleAdjustSubmit}
            className="w-full max-w-md bg-white border-[2px] border-[#09090B] rounded-[2px] overflow-hidden"
          >
            <div
              className={`px-5 py-3.5 text-white flex items-center justify-between ${
                adjType === 'WASTE' ? 'bg-[#DC2626]' : 'bg-[#09090B]'
              }`}
            >
              <h2 id="adjust-modal-title" className="text-sm font-bold">
                Mutasi Stok · {adjustTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                aria-label="Tutup modal mutasi stok"
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-[2px] flex justify-between">
                <span className="text-slate-600">Stok Saat Ini</span>
                <span className="font-mono-num font-bold text-[#09090B]">
                  {formatQty(adjustTarget.stock)} {adjustTarget.unit}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'IN', label: 'Stok Masuk (IN)' },
                    { id: 'ADJUSTMENT', label: 'Opname (+/-)' },
                    { id: 'WASTE', label: 'Catat Waste' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAdjType(opt.id)}
                    className={`h-9 text-xs font-bold rounded-[2px] border-[1.5px] cursor-pointer ${
                      adjType === opt.id
                        ? opt.id === 'WASTE'
                          ? 'bg-[#DC2626] text-white border-[#DC2626]'
                          : 'bg-[#09090B] text-white border-[#09090B]'
                        : 'bg-white text-[#09090B] border-[#CBD5E1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="adj-qty" className="block font-bold text-[#09090B] mb-1">
                  {adjType === 'WASTE'
                    ? `Jumlah Waste / Dibuang (${adjustTarget.unit})`
                    : adjType === 'IN'
                      ? `Jumlah Restock Masuk (${adjustTarget.unit})`
                      : `Selisih Koreksi (+/- ${adjustTarget.unit})`}
                </label>
                <input
                  id="adj-qty"
                  type="number"
                  step="any"
                  value={adjQty}
                  onChange={(e) => setAdjQty(Number(e.target.value) || 0)}
                  className="w-full h-10 px-3 font-mono-num text-base font-bold border-[1.5px] border-[#09090B] rounded-[2px]"
                />
              </div>

              <div>
                <label htmlFor="adj-notes" className="block font-bold text-[#09090B] mb-1">
                  Catatan {adjType === 'WASTE' ? '(Wajib Diisi)' : '(Opsional)'}
                </label>
                <input
                  id="adj-notes"
                  type="text"
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                  placeholder={
                    adjType === 'WASTE'
                      ? 'Contoh: Bahan basi / tumpah / gosong di dapur'
                      : 'Contoh: Kiriman supplier pagi'
                  }
                  className="w-full h-9 px-3 border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px]"
                />
              </div>

              {actionError && (
                <div className="p-2.5 bg-red-50 border border-[#DC2626] rounded-[2px] text-[#DC2626] font-semibold">
                  {actionError}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="h-9 px-4 border border-[#09090B] rounded-[2px] text-xs font-bold bg-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`h-9 px-5 text-white rounded-[2px] text-xs font-bold cursor-pointer ${
                  adjType === 'WASTE'
                    ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                    : 'bg-[#059669] hover:bg-[#047857]'
                }`}
              >
                {busy
                  ? 'Menyimpan...'
                  : adjType === 'WASTE'
                    ? 'Simpan Waste'
                    : 'Simpan Mutasi Stok'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: BOM Recipe Editor */}
      {recipeTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="recipe-modal-title"
          className="fixed inset-0 z-50 bg-[#09090B]/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleRecipeSubmit}
            className="w-full max-w-lg bg-white border-[2px] border-[#09090B] rounded-[2px] overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#09090B] text-white flex items-center justify-between">
              <h2 id="recipe-modal-title" className="text-sm font-bold">
                Komposisi Resep (BOM) · {recipeTarget.name}
              </h2>
              <button
                type="button"
                onClick={() => setRecipeTarget(null)}
                aria-label="Tutup modal resep"
                className="p-1 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Setiap 1 {recipeTarget.unit} menu terjual atau dikonsumsi kasir akan otomatis
                memotong bahan baku berikut dan menghitung HPP presisi.
              </p>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {recipeDraft.length === 0 ? (
                  <div className="p-4 border border-dashed border-[#CBD5E1] text-center text-slate-500 rounded-[2px]">
                    Belum ada bahan baku tertaut. HPP menggunakan harga beli dasar menu (
                    {formatRupiah(recipeTarget.buyPrice)}).
                  </div>
                ) : (
                  recipeDraft.map((row, index) => {
                    const ing = rawMaterials.find((r) => r.id === row.ingredientProductId);
                    return (
                      <div key={index} className="flex items-center gap-2">
                        <select
                          aria-label={`Bahan baku baris ${index + 1}`}
                          value={row.ingredientProductId}
                          onChange={(e) => {
                            const next = [...recipeDraft];
                            next[index] = {
                              ...next[index],
                              ingredientProductId: Number(e.target.value),
                            };
                            setRecipeDraft(next);
                          }}
                          className="flex-1 h-9 px-2.5 border border-[#09090B] rounded-[2px] bg-white"
                        >
                          {rawMaterials.map((rm) => (
                            <option key={rm.id} value={rm.id}>
                              {rm.sku} · {rm.name} ({rm.unit})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          aria-label={`Takaran bahan baris ${index + 1}`}
                          value={row.qtyNeeded}
                          onChange={(e) => {
                            const next = [...recipeDraft];
                            next[index] = {
                              ...next[index],
                              qtyNeeded: Number(e.target.value) || 0,
                            };
                            setRecipeDraft(next);
                          }}
                          className="w-24 h-9 px-2 font-mono-num text-right border border-[#09090B] rounded-[2px]"
                        />
                        <span className="w-12 text-slate-600 font-mono-num">
                          {ing?.unit ?? ''}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setRecipeDraft(recipeDraft.filter((_, i) => i !== index))
                          }
                          aria-label={`Hapus bahan baris ${index + 1}`}
                          className="h-9 px-2 border border-[#CBD5E1] hover:border-[#DC2626] text-[#DC2626] rounded-[2px] cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {rawMaterials.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setRecipeDraft([
                      ...recipeDraft,
                      { ingredientProductId: rawMaterials[0].id, qtyNeeded: 1 },
                    ])
                  }
                  className="h-8 px-3 border border-[#09090B] rounded-[2px] text-xs font-bold text-[#09090B] hover:bg-[#09090B] hover:text-white cursor-pointer"
                >
                  + Tambah Bahan Baku
                </button>
              )}

              <div className="p-3 bg-[#F8FAFC] border border-[#CBD5E1] rounded-[2px] flex justify-between">
                <span className="font-semibold text-slate-600">Estimasi HPP per Porsi</span>
                <span className="font-mono-num font-bold text-[#09090B]">
                  {formatRupiah(
                    recipeDraft.length === 0
                      ? recipeTarget.buyPrice
                      : recipeDraft.reduce((s, r) => {
                          const ing = rawMaterials.find((m) => m.id === r.ingredientProductId);
                          return s + (ing?.buyPrice ?? 0) * r.qtyNeeded;
                        }, 0)
                  )}
                </span>
              </div>
            </div>

            <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecipeTarget(null)}
                className="h-9 px-4 border border-[#09090B] rounded-[2px] text-xs font-bold bg-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-5 bg-[#059669] hover:bg-[#047857] text-white rounded-[2px] text-xs font-bold cursor-pointer"
              >
                {busy ? 'Menyimpan...' : 'Simpan Resep'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
