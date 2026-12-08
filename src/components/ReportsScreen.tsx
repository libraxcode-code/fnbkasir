import { useEffect, useMemo, useState } from 'react';
import { FileText, Search } from 'lucide-react';
import type {
  CrossPeriodReport,
  Period,
  Product,
  StockLog,
  TransactionDetail,
} from '../types/pos';
import { posApi } from '../services/posApi';
import { formatQty, formatRupiah } from '../utils/posLogic';

interface ReportsScreenProps {
  periods: Period[];
  activePeriod: Period;
  products: Product[];
  onOpenReceipt: (detail: TransactionDetail) => void;
}

type ReportSubTab = 'summary' | 'transactions' | 'staff_waste' | 'stock_card';

export function ReportsScreen({
  periods,
  activePeriod,
  products,
  onOpenReceipt,
}: ReportsScreenProps) {
  const [selectedScope, setSelectedScope] = useState<string>(activePeriod.periodCode);
  const [subTab, setSubTab] = useState<ReportSubTab>('summary');
  const [txTypeFilter, setTxTypeFilter] = useState<'ALL' | 'SALE' | 'STAFF_MEAL' | 'WASTE'>('ALL');
  const [txSearch, setTxSearch] = useState('');
  const [selectedSku, setSelectedSku] = useState<string>('ALL');

  const [report, setReport] = useState<CrossPeriodReport | null>(null);
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [rep, logs] = await Promise.all([
          posApi.getCrossPeriodReport(selectedScope, 'ALL'),
          posApi.getCrossMonthStockCard(selectedScope, selectedSku === 'ALL' ? undefined : selectedSku),
        ]);
        if (!cancelled) {
          setReport(rep);
          setStockLogs(logs);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedScope, selectedSku, periods]);

  const filteredTransactions = useMemo(() => {
    if (!report) return [];
    const q = txSearch.trim().toLowerCase();
    return report.transactions.filter((tx) => {
      if (txTypeFilter !== 'ALL' && tx.transactionType !== txTypeFilter) return false;
      if (!q) return true;
      return (
        tx.invoiceNumber.toLowerCase().includes(q) ||
        tx.notes.toLowerCase().includes(q) ||
        tx.paymentMethod.toLowerCase().includes(q)
      );
    });
  }, [report, txTypeFilter, txSearch]);

  const staffAndWasteTransactions = useMemo(() => {
    if (!report) return [];
    return report.transactions.filter(
      (tx) => tx.transactionType === 'STAFF_MEAL' || tx.transactionType === 'WASTE'
    );
  }, [report]);

  const handleReprint = async (periodCode: string, transactionId: number) => {
    try {
      const detail = await posApi.getTransactionDetail(periodCode, transactionId);
      onOpenReceipt(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const selectedPeriodObj = periods.find((p) => p.periodCode === selectedScope);

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-5 space-y-5">
      {/* Header + Cross-Database Period Selector */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#09090B]">
            Laporan Lintas Database &amp; Audit Historis
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {selectedScope === 'ALL'
              ? 'Mode Gabungan Lintas Bulan (SQLite ATTACH DATABASE · Read-Only Arsip + Aktif).'
              : selectedPeriodObj?.status === 'CLOSED'
                ? `Membaca arsip ${selectedPeriodObj.dbFilename} dalam mode Read-Only.`
                : `Membaca database aktif ${selectedPeriodObj?.dbFilename ?? activePeriod.dbFilename}.`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label htmlFor="report-period-select" className="text-xs font-bold text-[#09090B]">
            Periode Database
          </label>
          <select
            id="report-period-select"
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
            className="h-10 px-3 bg-white border-[1.5px] border-[#09090B] rounded-[2px] text-xs font-bold text-[#09090B] min-w-[260px] cursor-pointer"
          >
            {periods.map((p) => (
              <option key={p.periodCode} value={p.periodCode}>
                {p.periodLabel} ({p.status === 'ACTIVE' ? 'Aktif' : 'Arsip · Read-Only'})
              </option>
            ))}
            <option value="ALL">Semua Periode / Gabungan ({periods.length} DB)</option>
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-50 border-[1.5px] border-[#DC2626] rounded-[2px] text-xs font-semibold text-[#DC2626]">
          {error}
        </div>
      )}

      {/* 5-Column Financial KPI Strip */}
      {report && (
        <div className="grid grid-cols-2 lg:grid-cols-5 border-[1.5px] border-[#09090B] bg-white rounded-[2px] divide-y lg:divide-y-0 lg:divide-x divide-[#CBD5E1]">
          <div className="p-4">
            <p className="text-xs font-semibold text-slate-500">Omzet Penjualan</p>
            <p data-testid="report-revenue" className="text-lg font-mono-num font-bold text-[#09090B] mt-1">
              {formatRupiah(report.totalSalesRevenue)}
            </p>
            <p className="text-[11px] font-mono-num text-slate-500 mt-0.5">
              {report.saleCount} transaksi SALE
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-semibold text-slate-500">Laba Kotor (Gross)</p>
            <p className="text-lg font-mono-num font-bold text-[#059669] mt-1">
              {formatRupiah(report.totalGrossProfit)}
            </p>
            <p className="text-[11px] font-mono-num text-slate-500 mt-0.5">
              HPP Penjualan {formatRupiah(report.totalHpp)}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-semibold text-slate-500">Beban Konsumsi Kasir</p>
            <p className="text-lg font-mono-num font-bold text-[#D97706] mt-1">
              {formatRupiah(report.totalStaffMealHpp)}
            </p>
            <p className="text-[11px] font-mono-num text-slate-500 mt-0.5">
              {report.staffMealCount} entri STAFF_MEAL
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs font-semibold text-slate-500">Beban Waste / Rusak</p>
            <p className="text-lg font-mono-num font-bold text-[#DC2626] mt-1">
              {formatRupiah(report.totalWasteHpp)}
            </p>
            <p className="text-[11px] font-mono-num text-slate-500 mt-0.5">
              {report.wasteCount} entri WASTE
            </p>
          </div>

          <div className="p-4 bg-[#F8FAFC]">
            <p className="text-xs font-bold text-[#09090B]">Laba Operasional Bersih</p>
            <p className="text-lg font-mono-num font-extrabold text-[#09090B] mt-1">
              {formatRupiah(report.netOperationalProfit)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Laba Kotor − Makan Kasir − Waste
            </p>
          </div>
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-1.5 flex-wrap border-b border-[#CBD5E1] pb-3" role="tablist">
        {(
          [
            { id: 'summary', label: 'Ringkasan per Periode' },
            { id: 'transactions', label: `Riwayat Transaksi & Struk (${report?.transactions.length ?? 0})` },
            { id: 'staff_waste', label: `Audit Konsumsi Kasir & Waste (${staffAndWasteTransactions.length})` },
            { id: 'stock_card', label: `Kartu Stok Lintas Bulan (${stockLogs.length})` },
          ] as { id: ReportSubTab; label: string }[]
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`h-9 px-3.5 text-xs font-bold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#09090B] text-white border-[#09090B]'
                  : 'bg-white text-[#09090B] border-[#CBD5E1] hover:border-[#09090B]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading && !report ? (
        <div className="p-10 bg-white border border-[#CBD5E1] text-center text-xs text-slate-500">
          Memuat data lintas database...
        </div>
      ) : null}

      {/* SUBTAB 1: Per-Period Breakdown */}
      {subTab === 'summary' && report && (
        <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b-[1.5px] border-[#09090B] text-[11px] font-bold text-[#09090B]">
                <th className="py-2.5 px-3">Periode</th>
                <th className="py-2.5 px-3">Status DB</th>
                <th className="py-2.5 px-3 text-right">Jml Transaksi</th>
                <th className="py-2.5 px-3 text-right">Omzet Penjualan</th>
                <th className="py-2.5 px-3 text-right">HPP Penjualan</th>
                <th className="py-2.5 px-3 text-right">Laba Kotor</th>
                <th className="py-2.5 px-3 text-right">Konsumsi Kasir</th>
                <th className="py-2.5 px-3 text-right">Waste</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CBD5E1] text-xs">
              {report.periodBreakdowns.map((row) => (
                <tr key={row.periodCode} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-bold text-[#09090B] whitespace-nowrap">
                    {row.periodLabel}{' '}
                    <span className="font-mono-num font-normal text-slate-500">({row.periodCode})</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">
                    <span className={row.status === 'ACTIVE' ? 'text-[#059669] font-bold' : 'text-slate-600'}>
                      {row.status === 'ACTIVE' ? 'AKTIF (RW)' : 'ARSIP (RO)'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{row.transactionCount}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#09090B]">
                    {formatRupiah(row.totalSalesRevenue)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-slate-700">
                    {formatRupiah(row.totalHpp)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#059669]">
                    {formatRupiah(row.totalGrossProfit)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#D97706]">
                    {formatRupiah(row.totalStaffMealHpp)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#DC2626]">
                    {formatRupiah(row.totalWasteHpp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SUBTAB 2: Full Transaction Ledger + Receipt Reprint */}
      {subTab === 'transactions' && report && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search aria-hidden="true" className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                aria-label="Cari nomor invoice atau catatan transaksi"
                placeholder="Cari invoice (INV-...) atau catatan..."
                className="w-full h-9 pl-9 pr-3 bg-white border-[1.5px] border-[#09090B] rounded-[2px] text-xs"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'SALE', label: 'Penjualan (SALE)' },
                  { id: 'STAFF_MEAL', label: 'Makan Kasir' },
                  { id: 'WASTE', label: 'Waste' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTxTypeFilter(opt.id)}
                  className={`h-9 px-3 text-xs font-bold rounded-[2px] border cursor-pointer ${
                    txTypeFilter === opt.id
                      ? 'bg-[#09090B] text-white border-[#09090B]'
                      : 'bg-white text-[#09090B] border-[#CBD5E1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b-[1.5px] border-[#09090B] text-[11px] font-bold text-[#09090B]">
                  <th className="py-2.5 px-3">Invoice</th>
                  <th className="py-2.5 px-3">Waktu · Periode</th>
                  <th className="py-2.5 px-3">Tipe · Bayar</th>
                  <th className="py-2.5 px-3">Catatan</th>
                  <th className="py-2.5 px-3 text-right">Total Bayar</th>
                  <th className="py-2.5 px-3 text-right">HPP</th>
                  <th className="py-2.5 px-3 text-right">Struk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBD5E1] text-xs">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Belum ada transaksi pada filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => (
                    <tr key={`${tx.periodCode}-${tx.id}`} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono-num font-bold text-[#09090B] whitespace-nowrap">
                        {tx.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                        {tx.createdAt} · {tx.periodCode}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            tx.transactionType === 'STAFF_MEAL'
                              ? 'text-[#D97706]'
                              : tx.transactionType === 'WASTE'
                                ? 'text-[#DC2626]'
                                : 'text-[#059669]'
                          }`}
                        >
                          {tx.transactionType}
                        </span>
                        <span className="text-slate-500"> · {tx.paymentMethod}</span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-xs truncate">
                        {tx.notes || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#09090B] whitespace-nowrap">
                        {formatRupiah(tx.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        {formatRupiah(tx.totalHpp)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleReprint(tx.periodCode, tx.id)}
                          aria-label={`Cetak ulang struk ${tx.invoiceNumber}`}
                          className="h-7 px-2.5 border border-[#09090B] rounded-[2px] text-[11px] font-bold text-[#09090B] hover:bg-[#09090B] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" aria-hidden="true" />
                          Cetak Ulang
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: Dedicated STAFF_MEAL & WASTE Audit */}
      {subTab === 'staff_waste' && (
        <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b-[1.5px] border-[#09090B] text-[11px] font-bold text-[#09090B]">
                <th className="py-2.5 px-3">Invoice</th>
                <th className="py-2.5 px-3">Waktu</th>
                <th className="py-2.5 px-3">Kategori</th>
                <th className="py-2.5 px-3">Catatan Wajib (Pelaku / Alasan)</th>
                <th className="py-2.5 px-3 text-right">Beban HPP</th>
                <th className="py-2.5 px-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CBD5E1] text-xs">
              {staffAndWasteTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Tidak ada catatan Konsumsi Kasir atau Waste pada periode terpilih.
                  </td>
                </tr>
              ) : (
                staffAndWasteTransactions.map((tx) => (
                  <tr key={`${tx.periodCode}-${tx.id}`} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono-num font-bold text-[#09090B] whitespace-nowrap">
                      {tx.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                      {tx.createdAt}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-bold">
                      {tx.transactionType === 'STAFF_MEAL' ? (
                        <span className="text-[#D97706]">KONSUMSI KASIR</span>
                      ) : (
                        <span className="text-[#DC2626]">WASTE / RUSAK</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#09090B]">{tx.notes}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#DC2626] whitespace-nowrap">
                      {formatRupiah(tx.totalHpp)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleReprint(tx.periodCode, tx.id)}
                        className="h-7 px-2.5 border border-[#09090B] rounded-[2px] text-[11px] font-bold hover:bg-[#09090B] hover:text-white cursor-pointer"
                      >
                        Lihat Struk
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SUBTAB 4: Continuous Cross-Month Stock Card */}
      {subTab === 'stock_card' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Menampilkan riwayat mutasi stok berkesinambungan (termasuk saldo awal bawaan <span className="font-mono-num font-semibold text-[#09090B]">OPENING_BALANCE</span> antar bulan).
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="stock-card-sku" className="text-xs font-bold text-[#09090B]">
                Filter SKU
              </label>
              <select
                id="stock-card-sku"
                value={selectedSku}
                onChange={(e) => setSelectedSku(e.target.value)}
                className="h-9 px-3 bg-white border-[1.5px] border-[#09090B] rounded-[2px] text-xs font-semibold"
              >
                <option value="ALL">Semua Produk &amp; Bahan Baku</option>
                {products.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.sku} · {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b-[1.5px] border-[#09090B] text-[11px] font-bold text-[#09090B]">
                  <th className="py-2.5 px-3">Waktu · Periode</th>
                  <th className="py-2.5 px-3">SKU · Item</th>
                  <th className="py-2.5 px-3">Jenis Mutasi</th>
                  <th className="py-2.5 px-3 text-right">Sebelum</th>
                  <th className="py-2.5 px-3 text-right">Perubahan</th>
                  <th className="py-2.5 px-3 text-right">Sesudah</th>
                  <th className="py-2.5 px-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBD5E1] text-xs">
                {stockLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Belum ada catatan mutasi stok pada pilihan periode/SKU ini.
                    </td>
                  </tr>
                ) : (
                  stockLogs.map((log) => (
                    <tr key={`${log.periodCode}-${log.id}`} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono-num text-slate-600 whitespace-nowrap">
                        {log.createdAt} · {log.periodCode}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-mono-num font-semibold text-slate-500">
                          {log.productSku}
                        </span>{' '}
                        <span className="font-bold text-[#09090B]">{log.productName}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num font-bold whitespace-nowrap">
                        <span
                          className={
                            log.logType === 'OPENING_BALANCE'
                              ? 'text-[#09090B]'
                              : log.logType === 'IN'
                                ? 'text-[#059669]'
                                : log.logType === 'STAFF_MEAL'
                                  ? 'text-[#D97706]'
                                  : log.logType === 'WASTE'
                                    ? 'text-[#DC2626]'
                                    : 'text-slate-700'
                          }
                        >
                          {log.logType}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-slate-600 whitespace-nowrap">
                        {formatQty(log.stockBefore)} {log.productUnit}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono-num font-bold whitespace-nowrap ${
                          log.qtyChange >= 0 ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {log.qtyChange > 0 ? `+${formatQty(log.qtyChange)}` : formatQty(log.qtyChange)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-bold text-[#09090B] whitespace-nowrap">
                        {formatQty(log.stockAfter)} {log.productUnit}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{log.notes}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
