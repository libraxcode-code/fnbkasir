import { useEffect, useState } from 'react';
import { AlertTriangle, Archive, CheckCircle2, ArrowRight, Database } from 'lucide-react';
import type {
  BackupFileInfo,
  MonthEndClosingPreview,
  MonthEndClosingResult,
  Period,
} from '../types/pos';
import { posApi } from '../services/posApi';
import { formatBytes, formatRupiah } from '../utils/posLogic';

interface MonthEndClosingScreenProps {
  periods: Period[];
  cartCount: number;
  onClearCart: () => void;
  onClosingCompleted: (result: MonthEndClosingResult) => Promise<void>;
}

export function MonthEndClosingScreen({
  periods,
  cartCount,
  onClearCart,
  onClosingCompleted,
}: MonthEndClosingScreenProps) {
  const [preview, setPreview] = useState<MonthEndClosingPreview | null>(null);
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [executing, setExecuting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<MonthEndClosingResult | null>(null);

  const loadData = async () => {
    try {
      const [prev, bks] = await Promise.all([
        posApi.getMonthEndClosingPreview(),
        posApi.listBackups(),
      ]);
      setPreview(prev);
      setBackups(bks);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    loadData();
  }, [periods]);

  const canExecute =
    cartCount === 0 &&
    confirmPhrase.trim().toUpperCase() === 'TUTUP BULAN' &&
    !executing;

  const handleExecute = async () => {
    if (!canExecute) return;
    setExecuting(true);
    setError(null);
    try {
      const result = await posApi.executeMonthEndClosing(cartCount === 0);
      setLastResult(result);
      setConfirmPhrase('');
      await onClosingCompleted(result);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-5 space-y-5">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#09090B]">
          Tutup Bulan &amp; Rotasi Multi-Database
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Backup otomatis database bulan berjalan, rekap performa ke master_index.db, migrasi stok akhir ke bulan baru, dan hot-swap koneksi tanpa menutup aplikasi.
        </p>
      </div>

      {lastResult && (
        <div
          role="status"
          className="p-4 bg-emerald-50 border-[1.5px] border-[#059669] rounded-[2px] flex items-start gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs space-y-1">
            <p className="font-extrabold text-[#09090B]">
              Tutup Bulan Berhasil — Pointer Database Aktif Telah Berpindah ke {lastResult.newActivePeriod.periodLabel}
            </p>
            <p className="text-slate-700 font-mono-num">
              Arsip: {lastResult.closedPeriod.dbFilename} (CLOSED) · DB Baru: {lastResult.newActivePeriod.dbFilename} (ACTIVE) · Backup: {lastResult.backupFilename}
            </p>
            <p className="text-slate-700">
              {lastResult.carriedOverProducts} SKU berhasil dibawa dengan mutasi OPENING_BALANCE dan penomoran invoice dimulai ulang dari INV-{lastResult.newActivePeriod.periodCode.replace('-', '')}-0001.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 bg-red-50 border-[1.5px] border-[#DC2626] rounded-[2px] text-xs font-semibold text-[#DC2626]">
          {error}
        </div>
      )}

      {preview && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left 2 Columns: Transition & Financial Preview */}
          <div className="lg:col-span-2 space-y-4">
            {/* Period Transition Banner */}
            <div className="p-4 bg-white border-[1.5px] border-[#09090B] rounded-[2px] flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold text-slate-500">PERIODE AKTIF SAAT INI</p>
                <p className="text-base font-extrabold text-[#09090B] mt-0.5">
                  {preview.activePeriod.periodLabel}
                </p>
                <p className="text-xs font-mono-num text-slate-600">{preview.activePeriod.dbFilename}</p>
              </div>

              <ArrowRight className="w-5 h-5 text-[#09090B] shrink-0" aria-hidden="true" />

              <div className="text-right">
                <p className="text-[11px] font-bold text-[#059669]">PERIODE BARU YANG AKAN DIBUAT</p>
                <p className="text-base font-extrabold text-[#09090B] mt-0.5">
                  {preview.nextPeriodLabel}
                </p>
                <p className="text-xs font-mono-num text-slate-600">{preview.nextDbFilename}</p>
              </div>
            </div>

            {/* Closing Summary Snapshot */}
            <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-hidden">
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#CBD5E1] flex items-center justify-between">
                <h2 className="text-xs font-extrabold text-[#09090B]">
                  Pratinjau Rekap Akhir Bulan ({preview.activePeriod.periodLabel})
                </h2>
                <span className="text-xs font-mono-num text-slate-600">
                  {preview.transactionCount} transaksi · {preview.productsToCarryOver} SKU dibawa
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 divide-x divide-y divide-[#CBD5E1]">
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500 font-semibold">Omzet Penjualan</p>
                  <p className="text-base font-mono-num font-bold text-[#09090B] mt-1">
                    {formatRupiah(preview.totalSalesRevenue)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500 font-semibold">Total HPP Penjualan</p>
                  <p className="text-base font-mono-num font-bold text-[#09090B] mt-1">
                    {formatRupiah(preview.totalHpp)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500 font-semibold">Laba Kotor</p>
                  <p className="text-base font-mono-num font-bold text-[#059669] mt-1">
                    {formatRupiah(preview.totalGrossProfit)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500 font-semibold">Konsumsi Kasir (HPP)</p>
                  <p className="text-base font-mono-num font-bold text-[#D97706] mt-1">
                    {formatRupiah(preview.totalStaffMealHpp)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500 font-semibold">Waste / Rusak (HPP)</p>
                  <p className="text-base font-mono-num font-bold text-[#DC2626] mt-1">
                    {formatRupiah(preview.totalWasteHpp)}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[11px] text-slate-500 font-semibold">Nilai Stok Akhir</p>
                  <p className="text-base font-mono-num font-bold text-[#09090B] mt-1">
                    {formatRupiah(preview.closingInventoryValue)}
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Bahan baku + menu non-resep
                  </p>
                </div>
              </div>
            </div>

            {/* Atomic Steps Explanation */}
            <div className="p-4 bg-white border border-[#CBD5E1] rounded-[2px] text-xs space-y-2">
              <h3 className="font-extrabold text-[#09090B]">
                Urutan Eksekusi Atomik (execute_month_end_closing)
              </h3>
              <ol className="list-decimal list-inside space-y-1 text-slate-700">
                <li>Memvalidasi keranjang kasir dalam keadaan kosong.</li>
                <li>Menyalin <span className="font-mono-num">{preview.activePeriod.dbFilename}</span> ke folder <span className="font-mono-num">backups/</span> setelah WAL checkpoint.</li>
                <li>Menyimpan rekap ke <span className="font-mono-num">monthly_summaries</span> di <span className="font-mono-num">master_index.db</span> dan mengunci periode lama sebagai <span className="font-mono-num">CLOSED</span>.</li>
                <li>Membuat <span className="font-mono-num">{preview.nextDbFilename}</span>, menyalin seluruh master (kategori, {preview.productsToCarryOver} produk + stok akhir, resep BOM, pengaturan toko), dan mencatat <span className="font-mono-num">OPENING_BALANCE</span>.</li>
                <li>Melakukan hot-swap pointer koneksi database aktif tanpa perlu menutup aplikasi.</li>
              </ol>
            </div>
          </div>

          {/* Right Column: Confirmation & Action Panel */}
          <div className="bg-white border-[1.5px] border-[#DC2626] rounded-[2px] flex flex-col justify-between">
            <div className="p-4 bg-[#DC2626] text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-extrabold">Eksekusi Tutup Bulan</h2>
            </div>

            <div className="p-4 space-y-4 text-xs flex-1">
              {cartCount > 0 ? (
                <div className="p-3 bg-red-50 border border-[#DC2626] rounded-[2px] space-y-2">
                  <p className="font-bold text-[#DC2626]">
                    Keranjang Kasir Masih Berisi {cartCount} Item
                  </p>
                  <p className="text-slate-700">
                    Selesaikan pembayaran atau kosongkan keranjang sebelum menjalankan Tutup Bulan.
                  </p>
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="h-8 px-3 bg-[#DC2626] text-white font-bold rounded-[2px] cursor-pointer"
                  >
                    Kosongkan Keranjang Sekarang
                  </button>
                </div>
              ) : (
                <div className="p-3 bg-emerald-50 border border-[#059669] rounded-[2px] text-[#09090B] font-semibold">
                  Prasyarat terpenuhi: Keranjang kasir kosong dan siap dilakukan rotasi database.
                </div>
              )}

              <div>
                <label
                  htmlFor="closing-confirm-input"
                  className="block font-bold text-[#09090B] mb-1.5"
                >
                  Ketik <span className="font-mono-num text-[#DC2626]">TUTUP BULAN</span> untuk konfirmasi
                </label>
                <input
                  id="closing-confirm-input"
                  type="text"
                  value={confirmPhrase}
                  onChange={(e) => setConfirmPhrase(e.target.value)}
                  placeholder="TUTUP BULAN"
                  className="w-full h-10 px-3 font-mono-num font-bold uppercase border-[1.5px] border-[#09090B] rounded-[2px] bg-white"
                />
              </div>

              <p className="text-[11px] text-slate-500">
                Periode {preview.activePeriod.periodLabel} akan diubah menjadi Arsip Read-Only dan tetap dapat diakses kapan saja melalui menu Laporan.
              </p>
            </div>

            <div className="p-4 bg-[#F8FAFC] border-t border-[#CBD5E1]">
              <button
                type="button"
                disabled={!canExecute}
                onClick={handleExecute}
                className="w-full h-11 bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-xs rounded-[2px] cursor-pointer"
              >
                {executing
                  ? 'Memproses Tutup Bulan...'
                  : `Tutup ${preview.activePeriod.periodLabel} & Buka ${preview.nextPeriodLabel}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Tables: Periods Index & Backup Files */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#CBD5E1] flex items-center gap-2">
            <Database className="w-4 h-4 text-[#09090B]" aria-hidden="true" />
            <h2 className="text-xs font-extrabold text-[#09090B]">
              Indeks Periode (master_index.db)
            </h2>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-[11px] text-slate-500">
                <th className="py-2 px-3">Periode</th>
                <th className="py-2 px-3">File SQLite</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Ditutup</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CBD5E1]">
              {periods.map((p) => (
                <tr key={p.periodCode}>
                  <td className="py-2 px-3 font-bold text-[#09090B]">{p.periodLabel}</td>
                  <td className="py-2 px-3 font-mono-num text-slate-700">{p.dbFilename}</td>
                  <td className="py-2 px-3 font-mono-num font-bold">
                    <span className={p.status === 'ACTIVE' ? 'text-[#059669]' : 'text-slate-500'}>
                      {p.status}
                    </span>
                  </td>
                  <td className="py-2 px-3 font-mono-num text-slate-500">{p.closedAt ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border-[1.5px] border-[#09090B] rounded-[2px] overflow-hidden">
          <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#CBD5E1] flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#09090B]" aria-hidden="true" />
            <h2 className="text-xs font-extrabold text-[#09090B]">
              Arsip Backup Otomatis (backups/)
            </h2>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-[11px] text-slate-500">
                <th className="py-2 px-3">Nama File Backup</th>
                <th className="py-2 px-3 text-right">Ukuran</th>
                <th className="py-2 px-3 text-right">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#CBD5E1]">
              {backups.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-center text-slate-500">
                    Belum ada file backup tercatat.
                  </td>
                </tr>
              ) : (
                backups.map((b) => (
                  <tr key={b.filename}>
                    <td className="py-2 px-3 font-mono-num font-semibold text-[#09090B]">
                      {b.filename}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                      {formatBytes(b.sizeBytes)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-num text-slate-500">
                      {b.createdAt}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
