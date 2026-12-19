import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  ClipboardList,
  Eye,
  IndianRupee,
  Loader2,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  OperationType,
  buildFirestoreErrorInfo,
  db,
  formatErrorForUser,
  handleFirestoreError,
} from '../lib/firebase';
import {
  CanonicalOrderStatus,
  ORDER_STATUS_STEPS,
  OWNER_ADMIN_EMAIL,
  Order,
  Rider,
  VALIDATION_LIMITS,
  formatFirestoreDate,
  formatINR,
  normalizeOrder,
} from '../types/pharmacy';
import { PrescriptionModal } from './PrescriptionModal';
import { EmptyState, ErrorBanner, LoadingState } from './StateViews';

type OrderFilter = 'all' | CanonicalOrderStatus;

const FLOW_STEPS: CanonicalOrderStatus[] = [
  'Order Placed',
  'Prescription Verified',
  'Packed',
  'Out for Delivery',
  'Delivered',
];

function statusTextTone(status: CanonicalOrderStatus): string {
  switch (status) {
    case 'Delivered':
      return 'text-emerald-800';
    case 'Out for Delivery':
      return 'text-emerald-700';
    case 'Packed':
      return 'text-emerald-900';
    case 'Prescription Verified':
      return 'text-slate-900';
    case 'Cancelled':
      return 'text-red-700';
    default:
      return 'text-amber-800';
  }
}

function isOldOrCompletedOrder(order: Order): boolean {
  if (order.canonicalStatus === 'Delivered' || order.canonicalStatus === 'Cancelled') {
    return true;
  }
  const otp = order.raw?.deliveryOtp;
  const hasDeliveryOtp =
    otp !== undefined && otp !== null && String(otp).trim().length > 0;
  return !hasDeliveryOtp;
}

export function OrdersView() {
  const { email, status: authStatus } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [selectedRiderByOrder, setSelectedRiderByOrder] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [listenerKey, setListenerKey] = useState(0);

  const [viewingOrder, setViewingOrder] = useState<Order | null>(null);
  const [viewedOrderIds, setViewedOrderIds] = useState<Record<string, boolean>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const [deletingOrder, setDeletingOrder] = useState<Order | null>(null);
  const [deletingSingleBusy, setDeletingSingleBusy] = useState(false);
  const [confirmClearOldOpen, setConfirmClearOldOpen] = useState(false);
  const [clearingBulkBusy, setClearingBulkBusy] = useState(false);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    if (authStatus !== 'authorized') return;
    setLoading(true);
    setLoadError(null);

    const path = 'orders';
    const liveQuery = query(collection(db, path), limit(100));

    const unsubscribe = onSnapshot(
      liveQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          normalizeOrder(d.id, d.data() as Record<string, unknown>)
        );
        list.sort((a, b) => {
          const toMs = (v: unknown) => {
            if (!v) return 0;
            if (v instanceof Date) return v.getTime();
            if (
              typeof v === 'object' &&
              v !== null &&
              'toMillis' in v &&
              typeof (v as { toMillis: () => number }).toMillis === 'function'
            ) {
              return (v as { toMillis: () => number }).toMillis();
            }
            return 0;
          };
          return toMs(b.createdAt ?? b.updatedAt) - toMs(a.createdAt ?? a.updatedAt);
        });
        setOrders(list);
        setLoading(false);
        setLoadError(null);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
        console.error('Firestore Error: ', JSON.stringify(info));
        setLoadError(formatErrorForUser(error));
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [authStatus, listenerKey]);

  useEffect(() => {
    if (authStatus !== 'authorized') return;
    const ridersQuery = query(collection(db, 'riders'), limit(100));
    const unsubscribe = onSnapshot(
      ridersQuery,
      (snapshot) => {
        const list: Rider[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              email: String(data.email ?? '').toLowerCase(),
              name: String(data.name ?? 'Unnamed Rider'),
              phone: String(data.phone ?? ''),
              vehicleNumber: String(data.vehicleNumber ?? ''),
              active: Boolean(data.active ?? true),
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            };
          })
          .filter((r) => r.active);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setRiders(list);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'riders');
        console.error('Firestore Error: ', JSON.stringify(info));
      }
    );
    return unsubscribe;
  }, [authStatus, listenerKey]);

  const counts = useMemo(() => {
    const map: Record<CanonicalOrderStatus, number> = {
      'Order Placed': 0,
      'Prescription Verified': 0,
      Packed: 0,
      'Out for Delivery': 0,
      Delivered: 0,
      Cancelled: 0,
    };
    orders.forEach((o) => {
      map[o.canonicalStatus] += 1;
    });
    return { all: orders.length, ...map };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (filter === 'all') return orders;
    return orders.filter((o) => o.canonicalStatus === filter);
  }, [orders, filter]);

  const oldOrCompletedOrders = useMemo(
    () => orders.filter((o) => isOldOrCompletedOrder(o)),
    [orders]
  );

  const oldBreakdown = useMemo(() => {
    let delivered = 0;
    let cancelled = 0;
    let withoutOtp = 0;
    for (const o of oldOrCompletedOrders) {
      if (o.canonicalStatus === 'Delivered') delivered += 1;
      else if (o.canonicalStatus === 'Cancelled') cancelled += 1;
      else withoutOtp += 1;
    }
    return { delivered, cancelled, withoutOtp };
  }, [oldOrCompletedOrders]);

  const handleOpenPrescription = (order: Order) => {
    setViewedOrderIds((prev) => ({ ...prev, [order.id]: true }));
    setViewingOrder(order);
  };

  const operatorEmail = email || OWNER_ADMIN_EMAIL;

  const handleApprovePrescription = async (order: Order) => {
    setActionError(null);
    setBusyOrderId(order.id);
    const path = `orders/${order.id}`;
    const nextStatus =
      order.canonicalStatus === 'Order Placed'
        ? 'Prescription Verified'
        : order.status.trim() || 'Prescription Verified';
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        prescriptionStatus: 'approved',
        prescriptionReviewedBy: operatorEmail,
        prescriptionReviewedAt: serverTimestamp(),
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (wrapped) {
        const msg = formatErrorForUser(wrapped);
        setActionError(msg);
        throw new Error(msg);
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRejectPrescription = async (order: Order, reason: string) => {
    setActionError(null);
    setBusyOrderId(order.id);
    const path = `orders/${order.id}`;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        prescriptionStatus: 'rejected',
        prescriptionRejectionReason: reason.trim().slice(0, VALIDATION_LIMITS.REJECTION_REASON_MAX),
        prescriptionReviewedBy: operatorEmail,
        prescriptionReviewedAt: serverTimestamp(),
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (wrapped) {
        const msg = formatErrorForUser(wrapped);
        setActionError(msg);
        throw new Error(msg);
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleMarkPacked = async (order: Order) => {
    setActionError(null);
    setBusyOrderId(order.id);
    const path = `orders/${order.id}`;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'Packed',
        packedBy: operatorEmail,
        packedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAssignRider = async (order: Order, riderIdSelection: string) => {
    const rider = riders.find((r) => r.id === riderIdSelection);
    if (!rider) {
      setActionError('Please select an active rider to assign.');
      return;
    }
    setActionError(null);
    setBusyOrderId(order.id);
    const path = `orders/${order.id}`;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        riderId: (rider.email || rider.id).trim().slice(0, 254),
        riderName: (rider.name.trim() || 'Rider').slice(0, VALIDATION_LIMITS.RIDER_NAME_MAX),
        riderPhone: rider.phone.trim().slice(0, VALIDATION_LIMITS.RIDER_PHONE_MAX),
        assignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmDeleteSingle = async () => {
    if (!deletingOrder) return;
    setActionError(null);
    setDeletingSingleBusy(true);
    const target = deletingOrder;
    const path = `orders/${target.id}`;
    try {
      await deleteDoc(doc(db, 'orders', target.id));
      setDeletingOrder(null);
      setToastMessage(
        `Deleted order #${target.orderNumber || target.id.slice(0, 8)} permanently.`
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
      setDeletingOrder(null);
    } finally {
      setDeletingSingleBusy(false);
    }
  };

  const handleConfirmClearOldOrders = async () => {
    const targets = [...oldOrCompletedOrders];
    if (targets.length === 0) {
      setConfirmClearOldOpen(false);
      return;
    }
    setActionError(null);
    setClearingBulkBusy(true);
    try {
      for (let i = 0; i < targets.length; i += 450) {
        const chunk = targets.slice(i, i + 450);
        const batch = writeBatch(db);
        for (const order of chunk) {
          batch.delete(doc(db, 'orders', order.id));
        }
        await batch.commit();
      }
      setConfirmClearOldOpen(false);
      setToastMessage(
        `Removed ${targets.length} old/completed order${targets.length === 1 ? '' : 's'} permanently.`
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, 'orders (batch delete)');
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
      setConfirmClearOldOpen(false);
    } finally {
      setClearingBulkBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Live Customer Orders</h2>
          <p className="text-sm text-slate-500 tabular-nums">
            {counts['Order Placed'] + counts['Prescription Verified']} awaiting packing ·{' '}
            {counts.Packed} waiting for rider · {counts['Out for Delivery']} out for delivery
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || oldOrCompletedOrders.length === 0 || clearingBulkBusy}
            onClick={() => setConfirmClearOldOpen(true)}
            className="min-h-[44px] px-3.5 bg-white hover:bg-red-50 disabled:opacity-50 disabled:hover:bg-white border border-red-200 text-red-700 font-semibold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-colors tabular-nums"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>
              Clear Old / Completed Orders ({oldOrCompletedOrders.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setListenerKey((k) => k + 1)}
            aria-label="Reconnect live orders"
            className="min-h-[44px] min-w-[44px] px-3.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Live Status Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
            filter === 'all'
              ? 'bg-emerald-700 border-emerald-700 text-white'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          All ({counts.all})
        </button>
        {ORDER_STATUS_STEPS.map((step) => (
          <button
            key={step}
            type="button"
            onClick={() => setFilter(step)}
            className={`min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              filter === step
                ? 'bg-emerald-700 border-emerald-700 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {step} ({counts[step]})
          </button>
        ))}
      </div>

      {actionError && (
        <ErrorBanner
          title="Order update failed"
          message={actionError}
          onRetry={() => setActionError(null)}
        />
      )}

      {loading ? (
        <LoadingState label="Connecting to live orders..." />
      ) : loadError ? (
        <ErrorBanner
          title="Could not load customer orders"
          message={loadError}
          onRetry={() => setListenerKey((k) => k + 1)}
        />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-6 h-6" />}
          title={orders.length === 0 ? 'No customer orders yet' : `No ${filter} orders`}
          description={
            orders.length === 0
              ? 'New orders placed in the Techno Pharmacy customer app will appear here automatically in real time.'
              : 'Select another live status tab to view orders.'
          }
          action={
            filter !== 'all' ? (
              <button
                type="button"
                onClick={() => setFilter('all')}
                className="min-h-[44px] px-5 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-sm rounded-xl transition-colors"
              >
                Show All Orders
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredOrders.map((order) => {
            const isBusy = busyOrderId === order.id;
            const hasViewedPhoto = Boolean(viewedOrderIds[order.id]);
            const isCancelled = order.canonicalStatus === 'Cancelled';
            const isDelivered = order.canonicalStatus === 'Delivered';
            const isPacked = order.canonicalStatus === 'Packed';
            const isOutForDelivery = order.canonicalStatus === 'Out for Delivery';

            const needsRxAction =
              order.prescriptionStatus === 'pending' &&
              !isCancelled &&
              !isDelivered &&
              !isPacked &&
              !isOutForDelivery;

            const canPack =
              (order.canonicalStatus === 'Order Placed' ||
                order.canonicalStatus === 'Prescription Verified') &&
              order.prescriptionStatus !== 'pending' &&
              order.prescriptionStatus !== 'rejected';

            const activeStepIndex = FLOW_STEPS.indexOf(order.canonicalStatus);

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  {/* Order Top Line: Customer Name, Live Status, Total */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {order.customerName}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        <span className="font-mono-num">
                          #{order.orderNumber || order.id.slice(0, 8)}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{formatFirestoreDate(order.createdAt)}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-base font-bold text-emerald-800 tabular-nums">
                        {formatINR(order.totalAmount)}
                      </div>
                      <div
                        className={`text-xs font-bold mt-0.5 ${statusTextTone(
                          order.canonicalStatus
                        )}`}
                      >
                        {order.canonicalStatus}
                      </div>
                    </div>
                  </div>

                  {/* Live Order Flow Progress Strip */}
                  {!isCancelled ? (
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5">
                      <div className="grid grid-cols-5 gap-1 text-center">
                        {FLOW_STEPS.map((stepName, idx) => {
                          const completed = activeStepIndex >= idx;
                          const isCurrent = activeStepIndex === idx;
                          return (
                            <div key={stepName} className="flex flex-col items-center gap-1">
                              <div
                                className={`h-1.5 w-full rounded-full transition-colors ${
                                  completed ? 'bg-emerald-700' : 'bg-slate-200'
                                }`}
                              />
                              <span
                                className={`text-[10px] leading-tight ${
                                  isCurrent
                                    ? 'font-bold text-emerald-900'
                                    : completed
                                    ? 'font-medium text-slate-700'
                                    : 'text-slate-400'
                                }`}
                              >
                                {stepName}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs font-semibold text-red-800 flex items-center gap-2">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>Order Cancelled</span>
                    </div>
                  )}

                  {/* Contact & Address */}
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-slate-800 min-w-0">
                        <Phone className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span className="font-medium tabular-nums truncate">
                          {order.customerPhone || 'No phone provided'}
                        </span>
                      </div>
                      {order.customerPhone && (
                        <a
                          href={`tel:${order.customerPhone}`}
                          className="min-h-[36px] px-3 py-1.5 bg-white border border-slate-300 text-emerald-800 font-semibold text-xs rounded-lg inline-flex items-center shrink-0"
                        >
                          Call
                        </a>
                      )}
                    </div>
                    <div className="flex items-start gap-2 text-slate-700">
                      <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      <span className="leading-snug">
                        {order.customerAddress || 'No delivery address provided'}
                      </span>
                    </div>
                    {(order.paymentMethod || order.paymentStatus || order.notes) && (
                      <div className="pt-1.5 border-t border-slate-200/80 text-xs text-slate-600 space-y-1">
                        {(order.paymentMethod || order.paymentStatus) && (
                          <div>
                            {[
                              order.paymentMethod ? `Payment: ${order.paymentMethod}` : '',
                              order.paymentStatus ? `Payment Status: ${order.paymentStatus}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                        {order.notes && <div>Notes: {order.notes}</div>}
                      </div>
                    )}
                  </div>

                  {/* Assigned Rider Details (once assigned) */}
                  {(order.riderName || order.riderPhone || order.riderId) && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Bike className="w-4 h-4 text-emerald-700 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              Rider: {order.riderName || order.riderId}
                            </div>
                            {order.riderPhone && (
                              <div className="text-xs text-slate-600 tabular-nums">
                                {order.riderPhone}
                              </div>
                            )}
                          </div>
                        </div>
                        {order.riderPhone && (
                          <a
                            href={`tel:${order.riderPhone}`}
                            className="min-h-[36px] px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 font-semibold text-xs rounded-lg inline-flex items-center shrink-0"
                          >
                            Call Rider
                          </a>
                        )}
                      </div>

                      {(order.deliveredAt || order.cashCollected !== null) && (
                        <div className="pt-1.5 border-t border-emerald-200/80 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-900">
                          {order.deliveredAt && (
                            <span>
                              Delivered: {formatFirestoreDate(order.deliveredAt)}
                            </span>
                          )}
                          {order.cashCollected !== null && order.cashCollected !== undefined && (
                            <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                              <IndianRupee className="w-3 h-3" />
                              {typeof order.cashCollected === 'number'
                                ? `Cash Collected: ${formatINR(order.cashCollected)}`
                                : `Cash Collected: ${order.cashCollected ? 'Yes' : 'No'}`}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Ordered Items */}
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-1.5 tabular-nums">
                      Items ({order.items.length})
                    </div>
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-3">
                      {order.items.map((item, idx) => (
                        <li
                          key={`${item.productId ?? item.name}-${idx}`}
                          className="py-2 flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-slate-900">{item.name}</span>
                            {item.dosage && (
                              <span className="ml-1.5 text-xs text-slate-500">
                                · {item.dosage}
                              </span>
                            )}
                            {item.requiresPrescription && (
                              <span className="ml-1.5 text-xs font-semibold text-amber-800">
                                · Rx
                              </span>
                            )}
                          </div>
                          <span className="text-slate-700 tabular-nums shrink-0 font-medium">
                            {item.quantity} × {formatINR(item.price)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Prescription Status Summary */}
                  {(order.requiresPrescription || order.prescriptionUrl) && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200 bg-white">
                      <div className="text-sm">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          {order.prescriptionStatus === 'approved' ? (
                            <>
                              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                              <span className="text-emerald-800">Prescription Verified</span>
                            </>
                          ) : order.prescriptionStatus === 'rejected' ? (
                            <>
                              <XCircle className="w-4 h-4 text-red-700" />
                              <span className="text-red-800">Prescription Rejected</span>
                            </>
                          ) : (
                            <span>Prescription Verification Pending</span>
                          )}
                        </div>
                        {order.prescriptionRejectionReason && (
                          <p className="text-xs text-red-700 mt-0.5">
                            Reason: {order.prescriptionRejectionReason}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenPrescription(order)}
                        className="min-h-[44px] px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-sm rounded-xl inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
                      >
                        <Eye className="w-4 h-4" />
                        <span>
                          {needsRxAction ? 'View & Review Rx' : 'View Prescription'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  {needsRxAction && hasViewedPhoto && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenPrescription(order)}
                        className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-red-50 border border-red-300 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Reject Rx</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprovePrescription(order)}
                        className="min-h-[48px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>Approve Rx</span>
                      </button>
                    </div>
                  )}

                  {canPack && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleMarkPacked(order)}
                      className="w-full min-h-[50px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
                    >
                      {isBusy ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <PackageCheck className="w-5 h-5" />
                      )}
                      <span>Move to Pack</span>
                    </button>
                  )}

                  {isPacked && (
                    <div className="space-y-2.5">
                      <div className="min-h-[40px] px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold rounded-xl flex items-center justify-center gap-2">
                        <PackageCheck className="w-4 h-4 text-emerald-700" />
                        <span>
                          {order.riderName
                            ? `Packed · Assigned to ${order.riderName}`
                            : 'Packed · Ready to assign a rider'}
                        </span>
                      </div>

                      {riders.length > 0 ? (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <select
                            aria-label={`Select rider for order ${order.orderNumber || order.id}`}
                            value={
                              selectedRiderByOrder[order.id] ??
                              riders.find(
                                (r) =>
                                  r.id === order.riderId ||
                                  (r.email && r.email === order.riderId)
                              )?.id ??
                              riders[0]?.id ??
                              ''
                            }
                            onChange={(e) =>
                              setSelectedRiderByOrder((prev) => ({
                                ...prev,
                                [order.id]: e.target.value,
                              }))
                            }
                            className="flex-1 min-h-[44px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          >
                            {riders.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.phone})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              const chosenId =
                                selectedRiderByOrder[order.id] ??
                                riders.find(
                                  (r) =>
                                    r.id === order.riderId ||
                                    (r.email && r.email === order.riderId)
                                )?.id ??
                                riders[0]?.id ??
                                '';
                              void handleAssignRider(order, chosenId);
                            }}
                            className="min-h-[44px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 shrink-0 transition-colors"
                          >
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Bike className="w-4 h-4" />
                            )}
                            <span>{order.riderName ? 'Change Rider' : 'Assign Rider'}</span>
                          </button>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 text-center">
                          No active riders found. Add a rider in the Riders tab to assign.
                        </p>
                      )}
                    </div>
                  )}

                  {isOutForDelivery && (
                    <div className="min-h-[44px] px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold rounded-xl flex items-center justify-center gap-2">
                      <Truck className="w-4 h-4 text-emerald-700" />
                      <span>
                        Out for Delivery{order.riderName ? ` · ${order.riderName}` : ''}
                      </span>
                    </div>
                  )}

                  {isDelivered && (
                    <div className="min-h-[44px] px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold rounded-xl flex items-center justify-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      <span>
                        Delivered{order.deliveredAt ? ` · ${formatFirestoreDate(order.deliveredAt)}` : ''}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isBusy || deletingSingleBusy || clearingBulkBusy}
                    onClick={() => setDeletingOrder(order)}
                    className="w-full min-h-[42px] px-4 py-2 bg-white hover:bg-red-50 disabled:opacity-50 border border-red-200 text-red-700 font-semibold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <PrescriptionModal
        order={viewingOrder}
        busy={viewingOrder ? busyOrderId === viewingOrder.id : false}
        onClose={() => setViewingOrder(null)}
        onApprove={handleApprovePrescription}
        onReject={handleRejectPrescription}
      />

      {/* Individual Delete Confirmation Modal */}
      {deletingOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-order-title"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 shadow-xl">
            <h3 id="delete-order-title" className="text-lg font-bold text-slate-900 mb-2">
              Delete Order Permanently?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              Order{' '}
              <span className="font-mono-num font-semibold text-slate-900">
                #{deletingOrder.orderNumber || deletingOrder.id.slice(0, 8)}
              </span>{' '}
              for <span className="font-semibold text-slate-900">{deletingOrder.customerName}</span>{' '}
              ({deletingOrder.canonicalStatus}) will be permanently removed from Firestore. This cannot be undone.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={deletingSingleBusy}
                onClick={() => setDeletingOrder(null)}
                className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingSingleBusy}
                onClick={() => void handleConfirmDeleteSingle()}
                className="min-h-[48px] px-4 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                {deletingSingleBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Delete Order</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Clear Old / Completed Orders Confirmation Modal */}
      {confirmClearOldOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-old-orders-title"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 shadow-xl">
            <h3 id="clear-old-orders-title" className="text-lg font-bold text-slate-900 mb-2">
              Remove {oldOrCompletedOrders.length} Old / Completed Order
              {oldOrCompletedOrders.length === 1 ? '' : 's'}?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-3">
              This will permanently delete{' '}
              <span className="font-bold text-slate-900 tabular-nums">
                {oldOrCompletedOrders.length}
              </span>{' '}
              order{oldOrCompletedOrders.length === 1 ? '' : 's'} from Firestore:
            </p>
            <ul className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 mb-5 space-y-1 tabular-nums">
              <li>Delivered orders: {oldBreakdown.delivered}</li>
              <li>Cancelled orders: {oldBreakdown.cancelled}</li>
              <li>Older orders without delivery OTP: {oldBreakdown.withoutOtp}</li>
            </ul>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={clearingBulkBusy}
                onClick={() => setConfirmClearOldOpen(false)}
                className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingBulkBusy || oldOrCompletedOrders.length === 0}
                onClick={() => void handleConfirmClearOldOrders()}
                className="min-h-[48px] px-4 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                {clearingBulkBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Removing...</span>
                  </>
                ) : (
                  <span>Remove {oldOrCompletedOrders.length} Orders</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-lg border border-slate-800 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="text-sm font-medium">{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-300 hover:text-white rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </section>
  );
}
