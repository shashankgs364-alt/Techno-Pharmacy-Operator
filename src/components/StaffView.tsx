import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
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
  OWNER_ADMIN_EMAIL,
  StaffMember,
  VALIDATION_LIMITS,
  formatFirestoreDate,
} from '../types/pharmacy';
import { EmptyState, ErrorBanner, LoadingState } from './StateViews';

export function StaffView() {
  const { email: currentUserEmail, isAdmin } = useAuth();
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  const [removingStaff, setRemovingStaff] = useState<StaffMember | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);

  const fetchStaff = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setLoadError(null);
    const path = 'staff';
    try {
      const q = query(collection(db, path), limit(100));
      const snap = await getDocs(q);
      const list: StaffMember[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          email: String(data.email ?? d.id),
          name: typeof data.name === 'string' ? data.name : undefined,
          role: data.role === 'admin' ? 'admin' : 'staff',
          active: Boolean(data.active ?? true),
          addedBy: String(data.addedBy ?? OWNER_ADMIN_EMAIL),
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      list.sort((a, b) => a.email.localeCompare(b.email));
      setStaffList(list);
    } catch (error) {
      const info = buildFirestoreErrorInfo(error, OperationType.LIST, path);
      console.error('Firestore Error: ', JSON.stringify(info));
      setLoadError(formatErrorForUser(error));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  if (!isAdmin) {
    return (
      <ErrorBanner
        title="Admin access required"
        message="Only the owner admin can view and manage pharmacy staff."
      />
    );
  }

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const normalizedEmail = newEmail.trim().toLowerCase();
    const trimmedName = newName.trim();

    if (!VALIDATION_LIMITS.EMAIL_REGEX.test(normalizedEmail)) {
      setActionError('Please enter a valid email address.');
      return;
    }
    if (normalizedEmail === OWNER_ADMIN_EMAIL) {
      setActionError(`${OWNER_ADMIN_EMAIL} is already the Owner Admin.`);
      return;
    }
    if (trimmedName.length > VALIDATION_LIMITS.STAFF_NAME_MAX) {
      setActionError(`Staff name cannot exceed ${VALIDATION_LIMITS.STAFF_NAME_MAX} characters.`);
      return;
    }

    setAdding(true);
    const path = `staff/${normalizedEmail}`;
    let currentOp: OperationType = OperationType.GET;
    try {
      const staffRef = doc(db, 'staff', normalizedEmail);
      const existingSnap = await getDoc(staffRef);
      if (existingSnap.exists()) {
        currentOp = OperationType.UPDATE;
        const updatePayload: Record<string, unknown> = {
          role: 'staff',
          active: true,
          addedBy: currentUserEmail || OWNER_ADMIN_EMAIL,
          updatedAt: serverTimestamp(),
        };
        if (trimmedName) {
          updatePayload.name = trimmedName;
        }
        await updateDoc(staffRef, updatePayload);
      } else {
        currentOp = OperationType.CREATE;
        const payload: Record<string, unknown> = {
          email: normalizedEmail,
          role: 'staff',
          active: true,
          addedBy: currentUserEmail || OWNER_ADMIN_EMAIL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (trimmedName) {
          payload.name = trimmedName;
        }
        await setDoc(staffRef, payload);
      }
      setNewEmail('');
      setNewName('');
      await fetchStaff();
    } catch (error) {
      try {
        handleFirestoreError(error, currentOp, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setAdding(false);
    }
  };

  const confirmRemoveStaff = async () => {
    if (!removingStaff) return;
    setRemovingBusy(true);
    setActionError(null);
    const path = `staff/${removingStaff.id}`;
    try {
      await deleteDoc(doc(db, 'staff', removingStaff.id));
      setStaffList((prev) => prev.filter((s) => s.id !== removingStaff.id));
      setRemovingStaff(null);
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, path);
      } catch (wrapped) {
        setActionError(formatErrorForUser(wrapped));
      }
    } finally {
      setRemovingBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Staff Access Control</h2>
          <p className="text-sm text-slate-500">
            Add or remove pharmacy operators by email
          </p>
        </div>
        <button
          type="button"
          onClick={() => void fetchStaff()}
          disabled={loading}
          aria-label="Refresh staff list"
          className="min-h-[44px] min-w-[44px] px-3.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Add Staff Form */}
      <form
        onSubmit={handleAddStaff}
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4"
      >
        <h3 className="text-base font-bold text-slate-900">Add Staff Member</h3>

        {actionError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="staff-email" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Staff Email
            </label>
            <input
              id="staff-email"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="pharmacist@gmail.com"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          <div>
            <label htmlFor="staff-name" className="block text-sm font-semibold text-slate-800 mb-1.5">
              Staff Name (Optional)
            </label>
            <input
              id="staff-name"
              type="text"
              maxLength={VALIDATION_LIMITS.STAFF_NAME_MAX}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Dr. Ananya Rao"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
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
              <span>Adding Staff...</span>
            </>
          ) : (
            <>
              <UserPlus className="w-5 h-5" />
              <span>Add Staff Member</span>
            </>
          )}
        </button>
      </form>

      {/* Owner Admin Card */}
      <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">
              {OWNER_ADMIN_EMAIL}
            </p>
            <p className="text-xs text-emerald-800 font-medium">
              Owner Admin · Permanent Access
            </p>
          </div>
        </div>
      </div>

      {/* Staff List */}
      {loading ? (
        <LoadingState label="Loading staff directory..." />
      ) : loadError ? (
        <ErrorBanner
          title="Could not load staff directory"
          message={loadError}
          onRetry={() => void fetchStaff()}
        />
      ) : staffList.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title="No additional staff added"
          description="Only the owner admin currently has access. Add pharmacy staff emails above to grant them operator access."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {staffList.map((member) => (
            <div
              key={member.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">
                  {member.name ? `${member.name} · ${member.email}` : member.email}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Staff · Added {formatFirestoreDate(member.createdAt)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setRemovingStaff(member)}
                className="min-h-[44px] px-4 py-2 bg-white hover:bg-red-50 border border-slate-200 hover:border-red-200 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 shrink-0 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Remove</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Remove Staff Confirmation */}
      {removingStaff && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900 mb-2">
              Remove Staff Member?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              <span className="font-semibold text-slate-900">{removingStaff.email}</span> will immediately lose access to Techno Pharmacy Operator.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={removingBusy}
                onClick={() => setRemovingStaff(null)}
                className="min-h-[48px] px-4 py-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingBusy}
                onClick={() => void confirmRemoveStaff()}
                className="min-h-[48px] px-4 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors"
              >
                {removingBusy ? 'Removing...' : 'Remove Access'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
