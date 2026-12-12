import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileWarning,
  Loader2,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Order, VALIDATION_LIMITS, formatINR } from '../types/pharmacy';

interface PrescriptionModalProps {
  order: Order | null;
  busy: boolean;
  onClose: () => void;
  onApprove: (order: Order) => Promise<void>;
  onReject: (order: Order, reason: string) => Promise<void>;
}

export function PrescriptionModal({
  order,
  busy,
  onClose,
  onApprove,
  onReject,
}: PrescriptionModalProps) {
  const [zoomed, setZoomed] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [rejectMode, setRejectMode] = useState(false);
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  if (!order) return null;

  const canReview =
    order.prescriptionStatus !== 'approved' &&
    order.prescriptionStatus !== 'rejected' &&
    order.status !== 'delivered' &&
    order.status !== 'cancelled';

  const handleApproveClick = async () => {
    setLocalError(null);
    try {
      await onApprove(order);
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to approve prescription.');
    }
  };

  const handleRejectClick = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError('Please enter a brief reason for rejecting this prescription.');
      return;
    }
    try {
      await onReject(order, trimmed);
      setRejectMode(false);
      setReason('');
      onClose();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to reject prescription.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rx-modal-title"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl shadow-xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 id="rx-modal-title" className="text-lg font-bold text-slate-900 truncate">
              Prescription Review
            </h2>
            <p className="text-xs text-slate-500 truncate tabular-nums">
              {order.customerName} · {formatINR(order.totalAmount)} · {order.items.length} item(s)
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {order.prescriptionUrl && !imgError && (
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Zoom out prescription' : 'Zoom in prescription'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
              >
                {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close prescription viewer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Image Viewport + Ordered Medicines Summary */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50">
          {localError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <span>{localError}</span>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex items-center justify-center min-h-[260px] max-h-[52vh] overflow-auto">
            {order.prescriptionUrl && !imgError ? (
              <img
                src={order.prescriptionUrl}
                alt={`Prescription uploaded by ${order.customerName}`}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className={`transition-transform duration-200 ${
                  zoomed ? 'w-full scale-150 origin-top cursor-zoom-out' : 'max-h-[50vh] w-auto object-contain cursor-zoom-in'
                }`}
                onClick={() => setZoomed((z) => !z)}
              />
            ) : (
              <div className="p-8 text-center flex flex-col items-center">
                <FileWarning className="w-10 h-10 text-amber-600 mb-2" />
                <p className="text-sm font-semibold text-slate-800">
                  {imgError
                    ? 'Unable to load prescription photo'
                    : 'No prescription photo attached'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  {imgError
                    ? 'The image URL may be expired or blocked.'
                    : 'This order requires a prescription, but no image was attached.'}
                </p>
              </div>
            )}
          </div>

          {/* Items Ordered */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <h3 className="text-xs font-semibold text-slate-500 mb-2">
              Medicines in this order
            </h3>
            <ul className="divide-y divide-slate-100">
              {order.items.map((item, idx) => (
                <li
                  key={`${item.productId ?? item.name}-${idx}`}
                  className="py-2 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-900">{item.name}</span>
                    {item.requiresPrescription && (
                      <span className="ml-2 text-xs font-semibold text-amber-800">
                        Rx
                      </span>
                    )}
                  </div>
                  <span className="text-slate-600 tabular-nums shrink-0">
                    × {item.quantity} · {formatINR(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {rejectMode && canReview && (
            <form onSubmit={handleRejectClick} className="bg-white border border-red-200 rounded-2xl p-4 space-y-3">
              <label htmlFor="rx-reject-reason" className="block text-sm font-semibold text-red-900">
                Rejection Reason
              </label>
              <textarea
                id="rx-reject-reason"
                rows={2}
                required
                maxLength={VALIDATION_LIMITS.REJECTION_REASON_MAX}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Image is blurry, doctor signature missing, or expired prescription"
                className="w-full px-3.5 py-2.5 bg-white border border-red-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600"
              />
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRejectMode(false)}
                  className="min-h-[44px] px-4 py-2 bg-white border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-[44px] px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  <span>Confirm Rejection</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer Approve / Reject Buttons */}
        <div className="p-4 border-t border-slate-200 bg-white shrink-0">
          {canReview && !rejectMode ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejectMode(true)}
                className="min-h-[50px] px-4 py-3 bg-white hover:bg-red-50 border border-red-300 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                <XCircle className="w-5 h-5" />
                <span>Reject Prescription</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApproveClick()}
                className="min-h-[50px] px-4 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                {busy ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
                <span>Approve Prescription</span>
              </button>
            </div>
          ) : !canReview ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-700">
                Prescription status:{' '}
                <strong className="capitalize">{order.prescriptionStatus.replace('_', ' ')}</strong>
              </span>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 py-2.5 bg-slate-900 text-white font-semibold text-sm rounded-xl"
              >
                Close
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
