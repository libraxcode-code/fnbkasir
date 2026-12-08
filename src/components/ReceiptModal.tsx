import { Printer, X } from 'lucide-react';
import type { TransactionDetail } from '../types/pos';
import { formatQty, formatRupiah } from '../utils/posLogic';

interface ReceiptModalProps {
  detail: TransactionDetail;
  onClose: () => void;
}

export function ReceiptModal({ detail, onClose }: ReceiptModalProps) {
  const { transaction, items, storeSettings } = detail;
  const isInternal = transaction.transactionType !== 'SALE';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 bg-[#09090B]/60 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-white border-[2px] border-[#09090B] rounded-[2px] overflow-hidden">
        <div className="px-4 py-3 bg-[#09090B] text-white flex items-center justify-between">
          <h2 id="receipt-modal-title" className="text-sm font-bold">
            Struk Transaksi · {transaction.invoiceNumber}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau struk"
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thermal Receipt Area */}
        <div
          id="thermal-receipt-print"
          className="p-5 font-mono-num text-xs text-[#09090B] bg-white max-h-[70vh] overflow-y-auto space-y-3"
        >
          <div className="text-center space-y-0.5 pb-3 border-b border-dashed border-[#09090B]">
            <p className="text-sm font-bold tracking-tight">{storeSettings.storeName}</p>
            <p className="text-[11px] text-slate-600">{storeSettings.address}</p>
            <p className="text-[11px] text-slate-600">Telp: {storeSettings.phone}</p>
          </div>

          <div className="space-y-1 text-[11px] pb-3 border-b border-dashed border-[#09090B]">
            <div className="flex justify-between">
              <span>Invoice</span>
              <span className="font-bold">{transaction.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Waktu</span>
              <span>{transaction.createdAt}</span>
            </div>
            <div className="flex justify-between">
              <span>Periode DB</span>
              <span>{transaction.periodCode}</span>
            </div>
            <div className="flex justify-between">
              <span>Tipe</span>
              <span className="font-bold">
                {transaction.transactionType === 'SALE'
                  ? `PENJUALAN (${transaction.paymentMethod})`
                  : transaction.transactionType === 'STAFF_MEAL'
                    ? 'KONSUMSI KASIR (STAFF MEAL)'
                    : 'WASTE / RUSAK'}
              </span>
            </div>
          </div>

          <div className="space-y-2 pb-3 border-b border-dashed border-[#09090B]">
            {items.map((item) => (
              <div key={item.id}>
                <p className="font-bold">{item.productNameSnapshot}</p>
                <div className="flex justify-between text-[11px] text-slate-700">
                  <span>
                    {formatQty(item.qty)} ×{' '}
                    {isInternal ? 'Rp 0' : formatRupiah(item.sellPriceSnapshot)}
                  </span>
                  <span className="font-semibold text-[#09090B]">
                    {formatRupiah(item.subtotal)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-[11px]">
            {transaction.discount > 0 && (
              <div className="flex justify-between">
                <span>Diskon</span>
                <span>-{formatRupiah(transaction.discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold pt-1">
              <span>TOTAL</span>
              <span>{formatRupiah(transaction.totalAmount)}</span>
            </div>
            {transaction.transactionType === 'SALE' ? (
              <>
                <div className="flex justify-between">
                  <span>Bayar ({transaction.paymentMethod})</span>
                  <span>{formatRupiah(transaction.cashReceived)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Kembalian</span>
                  <span>{formatRupiah(transaction.changeAmount)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-slate-600">
                <span>Nilai HPP Internal</span>
                <span>{formatRupiah(transaction.totalHpp)}</span>
              </div>
            )}
          </div>

          {transaction.notes && (
            <div className="pt-2 border-t border-dashed border-[#09090B] text-[11px]">
              <p className="font-bold">Catatan:</p>
              <p className="text-slate-700">{transaction.notes}</p>
            </div>
          )}

          <div className="pt-3 border-t border-dashed border-[#09090B] text-center text-[11px] text-slate-600">
            {storeSettings.receiptFooter}
          </div>
        </div>

        <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[#CBD5E1] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3.5 border-[1.5px] border-[#09090B] rounded-[2px] text-xs font-bold text-[#09090B] bg-white hover:bg-[#09090B] hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Cetak Struk
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[2px] text-xs font-bold text-white bg-[#09090B] hover:bg-slate-800 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
