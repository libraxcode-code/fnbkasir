import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { PaymentMethod } from '../types/pos';
import { formatRupiah } from '../utils/posLogic';

interface PaymentModalProps {
  totalAmount: number;
  grossSales: number;
  discount: number;
  submitting: boolean;
  onCancel: () => void;
  onConfirm: (payload: {
    paymentMethod: PaymentMethod;
    cashReceived: number;
    notes: string;
  }) => void;
}

const PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: 'CASH', label: 'TUNAI' },
  { id: 'QRIS', label: 'QRIS' },
  { id: 'TRANSFER', label: 'TRANSFER' },
  { id: 'DEBIT', label: 'DEBIT' },
];

export function PaymentModal({
  totalAmount,
  grossSales,
  discount,
  submitting,
  onCancel,
  onConfirm,
}: PaymentModalProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [cashReceived, setCashReceived] = useState<number>(totalAmount);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    function handleKey(ev: KeyboardEvent) {
      onKey(ev);
    }
    return () => window.removeEventListener('keydown', handleKey);
  }, [onCancel]);

  const changeAmount =
    paymentMethod === 'CASH' ? Math.max(0, cashReceived - totalAmount) : 0;
  const isCashShort = paymentMethod === 'CASH' && cashReceived < totalAmount;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCashShort) {
      setError('Nominal uang tunai masih kurang dari total pembayaran.');
      return;
    }
    setError(null);
    onConfirm({
      paymentMethod,
      cashReceived: paymentMethod === 'CASH' ? cashReceived : totalAmount,
      notes,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      className="fixed inset-0 z-50 bg-[#09090B]/60 flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-white border-[2px] border-[#09090B] rounded-[2px] overflow-hidden"
      >
        <div className="px-5 py-4 bg-[#09090B] text-white flex items-center justify-between">
          <h2 id="payment-modal-title" className="text-base font-extrabold tracking-tight">
            Konfirmasi Pembayaran
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup dialog pembayaran"
            className="p-1 text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Summary box */}
          <div className="p-3.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-[2px] space-y-1">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatRupiah(grossSales)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-xs text-slate-600">
                <span>Diskon</span>
                <span className="font-mono-num text-[#DC2626]">-{formatRupiah(discount)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-[#CBD5E1]">
              <span className="text-xs font-bold text-[#09090B]">TOTAL TAGIHAN</span>
              <span className="text-2xl font-mono-num font-bold text-[#09090B]">
                {formatRupiah(totalAmount)}
              </span>
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <span className="block text-xs font-bold text-[#09090B] mb-1.5">
              Metode Pembayaran
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {PAYMENT_METHODS.map((pm) => {
                const active = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(pm.id);
                      if (pm.id !== 'CASH') setCashReceived(totalAmount);
                    }}
                    className={`h-10 text-xs font-bold rounded-[2px] border-[1.5px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#09090B] text-white border-[#09090B]'
                        : 'bg-white text-[#09090B] border-[#CBD5E1] hover:border-[#09090B]'
                    }`}
                  >
                    {pm.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash Input & Quick Denominations */}
          {paymentMethod === 'CASH' && (
            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="cash-received-input"
                  className="block text-xs font-bold text-[#09090B] mb-1"
                >
                  Uang Diterima (Rp)
                </label>
                <input
                  id="cash-received-input"
                  type="number"
                  min={0}
                  step={1000}
                  value={cashReceived}
                  onChange={(e) => setCashReceived(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-11 px-3 font-mono-num text-lg font-bold text-[#09090B] bg-white border-[1.5px] border-[#09090B] rounded-[2px] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Uang Pas', val: totalAmount },
                  { label: 'Rp 20.000', val: 20000 },
                  { label: 'Rp 50.000', val: 50000 },
                  { label: 'Rp 100.000', val: 100000 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setCashReceived(preset.val)}
                    className="h-9 text-xs font-mono-num font-semibold border border-[#CBD5E1] hover:border-[#09090B] rounded-[2px] bg-[#F8FAFC] text-[#09090B] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex justify-between items-baseline p-3 bg-emerald-50 border border-[#059669] rounded-[2px]">
                <span className="text-xs font-bold text-[#09090B]">KEMBALIAN</span>
                <span className="text-xl font-mono-num font-bold text-[#059669]">
                  {formatRupiah(changeAmount)}
                </span>
              </div>
            </div>
          )}

          {/* Optional Order Note */}
          <div>
            <label htmlFor="sale-order-notes" className="block text-xs font-bold text-[#09090B] mb-1">
              Catatan Pesanan (Opsional)
            </label>
            <input
              id="sale-order-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Meja 03 / Tanpa pedas / Takeaway"
              className="w-full h-10 px-3 bg-white border border-[#CBD5E1] focus:border-[#09090B] rounded-[2px] text-sm focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="p-2.5 bg-red-50 border border-[#DC2626] rounded-[2px] text-xs font-semibold text-[#DC2626]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#CBD5E1] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 px-4 border border-[#09090B] rounded-[2px] text-xs font-bold text-[#09090B] bg-white hover:bg-slate-100 cursor-pointer"
          >
            Batal [Esc]
          </button>
          <button
            type="submit"
            disabled={submitting || isCashShort}
            className="h-10 px-5 rounded-[2px] text-xs font-extrabold text-white bg-[#059669] hover:bg-[#047857] disabled:opacity-40 cursor-pointer"
          >
            {submitting ? 'Memproses...' : 'Selesaikan & Cetak Struk'}
          </button>
        </div>
      </form>
    </div>
  );
}
