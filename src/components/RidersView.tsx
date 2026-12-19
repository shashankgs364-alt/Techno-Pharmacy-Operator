import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bike,
  CheckCircle2,
  Loader2,
  PackageCheck,
  Phone,
  Power,
  RefreshCw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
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
  Order,
  Rider,
  VALIDATION_LIMITS,
  formatFirestoreDate,
  formatINR,
  normalizeOrder,
} from '../types/pharmacy';
import { EmptyState, ErrorBanner, LoadingState } from './StateViews';

export function RidersView() {
  const { isAdmin, status: authStatus } = useAuth();
  const [riders, setRiders] = useState<Rider[]>([]);
  const [packedOrders, setPackedOrders] = useState<Order[]>([]);
  const [selectedOrderByRider, setSelectedOrderByRider] = useState<Record<string, string>>({});
  const [assigningRiderId, setAssigningRiderId] = useState<string | null>(null);
  const [assignSuccess, setAssignSuccess] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [listenerKey, setListenerKey] = useState(0);

  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [vehicleInput, setVehicleInput] = useState('');
  const [adding, setAdding] = useState(false);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingRider, setDeletingRider] = useState<Rider | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  useEffect(() => {
    if (authStatus !== 'authorized') return;
    setLoading(true);
    setLoadError(null);
    const path = 'riders';
    const liveQuery = query(collection(db, path), limit(100));

    const unsubscribe = onSnapshot(
      liveQuery,
      (snapshot) => {
        const list: Rider[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            email: typeof data.email === 'string' ? data.email.toLowerCase() : '',
            name: String(data.name ?? 'Unnamed Rider'),
            phone: String(data.phone ?? ''),
            vehicleNumber: String(data.vehicleNumber ?? ''),
            active: Boolean(data.active ?? true),
            createdAt: data.createdAt ?? null,
            updatedAt: data.updatedAt ?? null,
          };
        });
        list.sort((a, b) => a.name.localeCompare(b.name));
        setRiders(list);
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
    const ordersQuery = query(collection(db, 'orders'), limit(100));
    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => normalizeOrder(d.id, d.data() as Record<string, unknown>))
          .filter((o) => o.canonicalStatus === 'Packed');
        setPackedOrders(list);
      },
      (error) => {
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'orders');
        console.error('Firestore Error: ', JSON.stringify(info));
      }
    );
    return unsubscribe;
  }, [authStatus, listenerKey]);

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setActionError(null);
    setAssignSuccess(null);

    const name = nameInput.trim();
    const phone = phoneInput.trim();
    const email = emailInput.trim().toLowerCase();
    const vehicleNumber = vehicleInput.trim().toUpperCase();

    if (!name || name.length > VALIDATION_LIMITS.RIDER_NAME_MAX) {
      setActionError(`Rider name is required (max ${VALIDATION_LIMITS.RIDER_NAME_MAX} characters).`);
      return;
    }
    if (phone.length < 3 || phone.length > VALIDATION_LIMITS.RIDER_PHONE_MAX) {
      setActionError('Please enter a valid rider phone number.');
      return;
    }
    if (email && !VALIDATION_LIMITS.EMAIL_REGEX.test(email)) {
      setActionError('Please enter a valid email address or leave email blank.');
      return;
    }
    if (vehicleNumber.length > VALIDATION_LIMITS.VEHICLE_NUMBER_MAX) {
      setActionError(`Vehicle number cannot exceed ${VALIDATION_LIMITS.VEHICLE_NUMBER_MAX} characters.`);
      return;
    }

    const docId = email || doc(collection(db, 'riders')).id;
    const path = `riders/${docId}`;
    setAdding(true);
    try {
      await setDoc(doc(db, 'riders', docId), {
        email,
        name,
        phone,
        vehicleNumber,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNameInput('');
      setPhoneInput('');
      setEmailInput('');
      setVehicleInput('');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setAdding(false);
    }
  };

  const handleToggleActive = async (rider: Rider) => {
    if (!isAdmin) return;
    setActionError(null);
    setAssignSuccess(null);
    setTogglingId(rider.id);
    const path = `riders/${rider.id}`;
    try {
      await updateDoc(doc(db, 'riders', rider.id), {
        active: !rider.active,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleAssignToOrder = async (rider: Rider, orderIdSelection: string) => {
    const order = packedOrders.find((o) => o.id === orderIdSelection);
    if (!order) {
      setActionError('Please select a packed order to assign.');
      return;
    }
    setActionError(null);
    setAssignSuccess(null);
    setAssigningRiderId(rider.id);
    const path = `orders/${order.id}`;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        riderId: (rider.email || rider.id).trim().slice(0, 254),
        riderName: (rider.name.trim() || 'Rider').slice(0, VALIDATION_LIMITS.RIDER_NAME_MAX),
        riderPhone: rider.phone.trim().slice(0, VALIDATION_LIMITS.RIDER_PHONE_MAX),
        assignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAssignSuccess(
        `Assigned ${rider.name} to order #${order.orderNumber || order.id.slice(0, 8)}.`
      );
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setAssigningRiderId(null);
    }
  };

  const confirmDeleteRider = async () => {
    if (!deletingRider || !isAdmin) return;
    setDeletingBusy(true);
    setActionError(null);
    setAssignSuccess(null);
    const path = `riders/${deletingRider.id}`;
    try {
      await deleteDoc(doc(db, 'riders', deletingRider.id));
      setDeletingRider(null);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setDeletingBusy(false);
    }
  };

  const activeCount = riders.filter((r) => r.active).length;

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Delivery Riders</h2>
          <p className="text-sm text-slate-500 tabular-nums">
            {activeCount} active · {riders.length} total · {packedOrders.length} packed order(s) ready
          </p>
        </div>

        <button
          type="button"
          onClick={() => setListenerKey((k) => k + 1)}
          disabled={loading}
          aria-label="Refresh riders"
          className="min-h-[44px] min-w-[44px] px-3.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Add Rider Form */}
      {isAdmin && (
        <form
          onSubmit={handleAddRider}
          className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900">Add Delivery Rider</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter rider name and phone number. Email and vehicle number are optional for Rider app sign-in.
            </p>
          </div>

          {actionError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}

          {assignSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <span>{assignSuccess}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="rider-name" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Rider Name
              </label>
              <input
                id="rider-name"
                type="text"
                required
                maxLength={VALIDATION_LIMITS.RIDER_NAME_MAX}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="rider-phone" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Phone Number
              </label>
              <input
                id="rider-phone"
                type="tel"
                required
                maxLength={VALIDATION_LIMITS.RIDER_PHONE_MAX}
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="rider-email" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Rider Email (Optional)
              </label>
              <input
                id="rider-email"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="rider@gmail.com"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="rider-vehicle" className="block text-sm font-semibold text-slate-800 mb-1.5">
                Vehicle Number (Optional)
              </label>
              <input
                id="rider-vehicle"
                type="text"
                maxLength={VALIDATION_LIMITS.VEHICLE_NUMBER_MAX}
                value={vehicleInput}
                onChange={(e) => setVehicleInput(e.target.value)}
                placeholder="KA 01 AB 1234"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 font-mono-num uppercase placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={adding}
            className="w-full sm:w-auto min-h-[48px] px-6 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
          >
            {adding ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Adding Rider...</span>
              </>
            ) : (
              <>
                <UserPlus className="w-5 h-5" />
                <span>Add Rider</span>
              </>
            )}
          </button>
        </form>
      )}

      {/* Rider Directory */}
      {loading ? (
        <LoadingState label="Loading delivery riders..." />
      ) : loadError ? (
        <ErrorBanner
          title="Could not load riders"
          message={loadError}
          onRetry={() => setListenerKey((k) => k + 1)}
        />
      ) : riders.length === 0 ? (
        <EmptyState
          icon={<Bike className="w-6 h-6" />}
          title="No riders added yet"
          description="Add a rider's name and phone number above to start assigning packed orders."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {riders.map((rider) => {
            const toggling = togglingId === rider.id;
            const assigning = assigningRiderId === rider.id;
            const selectedOrderId = selectedOrderByRider[rider.id] ?? packedOrders[0]?.id ?? '';

            return (
              <article
                key={rider.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        rider.active
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <Bike className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 truncate">
                        {rider.name}
                      </h3>
                      {rider.email && (
                        <p className="text-xs text-slate-600 truncate mt-0.5">
                          {rider.email}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                        {rider.vehicleNumber && (
                          <>
                            <span className="font-mono-num font-semibold text-slate-800">
                              {rider.vehicleNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span
                          className={`font-semibold ${
                            rider.active ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {rider.active ? 'Active' : 'Inactive'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Added {formatFirestoreDate(rider.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  {rider.phone && (
                    <a
                      href={`tel:${rider.phone}`}
                      aria-label={`Call ${rider.name}`}
                      className="min-h-[40px] px-3 py-2 bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-emerald-800 font-semibold text-xs rounded-xl inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{rider.phone}</span>
                    </a>
                  )}
                </div>

                {/* Assign to Packed Order */}
                {rider.active && packedOrders.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-2">
                    <label
                      htmlFor={`assign-order-${rider.id}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Assign to Packed Order
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        id={`assign-order-${rider.id}`}
                        value={selectedOrderId}
                        onChange={(e) =>
                          setSelectedOrderByRider((prev) => ({
                            ...prev,
                            [rider.id]: e.target.value,
                          }))
                        }
                        className="flex-1 min-h-[42px] px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        {packedOrders.map((o) => (
                          <option key={o.id} value={o.id}>
                            #{o.orderNumber || o.id.slice(0, 8)} · {o.customerName} ({formatINR(o.totalAmount)})
                            {o.riderName ? ` [Assigned: ${o.riderName}]` : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={assigning || !selectedOrderId}
                        onClick={() => void handleAssignToOrder(rider, selectedOrderId)}
                        className="min-h-[42px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold text-xs sm:text-sm rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                      >
                        {assigning ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <PackageCheck className="w-4 h-4" />
                        )}
                        <span>Assign</span>
                      </button>
                    </div>
                  </div>
                )}

                {isAdmin && (
                  <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={toggling}
                      onClick={() => void handleToggleActive(rider)}
                      className={`min-h-[44px] px-4 py-2 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors border ${
                        rider.active
                          ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-700'
                      }`}
                    >
                      {toggling ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Power className="w-4 h-4" />
                      )}
                      <span>{rider.active ? 'Active: On' : 'Active: Off'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingRider(rider)}
                      className="min-h-[44px] px-4 py-2 bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Delete Rider Confirmation Modal */}
      {deletingRider && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Delete Rider?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              <span className="font-semibold text-slate-900">{deletingRider.name}</span> ({deletingRider.phone}) will be removed from the delivery riders list.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingRider(null)}
                className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void confirmDeleteRider()}
                className="min-h-[48px] px-4 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
              >
                {deletingBusy ? 'Deleting...' : 'Delete Rider'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
