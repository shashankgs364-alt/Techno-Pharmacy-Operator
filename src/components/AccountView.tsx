import React from 'react';
import { Database, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FIREBASE_META } from '../lib/firebase';

export function AccountView() {
  const { email, isAdmin, logout } = useAuth();

  return (
    <section className="max-w-xl mx-auto space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Operator Account</h2>
        <p className="text-sm text-slate-500">
          Session details and shared database connection
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            {isAdmin ? <ShieldCheck className="w-6 h-6" /> : <UserCheck className="w-6 h-6" />}
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-slate-900 truncate">{email}</div>
            <div className="text-sm text-emerald-800 font-medium">
              {isAdmin ? 'Owner Admin' : 'Authorized Pharmacy Staff'}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-semibold text-slate-800 text-sm">
            <Database className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Connected Firebase Environment</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Project ID</span>
            <span className="font-mono-num text-slate-800 truncate">{FIREBASE_META.projectId}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Firestore DB</span>
            <span className="font-mono-num text-slate-800 truncate">{FIREBASE_META.firestoreDatabaseId}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Storage Bucket</span>
            <span className="font-mono-num text-slate-800 truncate">{FIREBASE_META.storageBucket}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void logout()}
        className="w-full min-h-[50px] px-5 py-3 bg-white hover:bg-red-50 border border-slate-300 hover:border-red-300 text-red-700 font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-5 h-5" />
        <span>Sign Out</span>
      </button>
    </section>
  );
}
