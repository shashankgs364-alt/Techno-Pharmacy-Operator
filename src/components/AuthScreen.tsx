import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cross,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthScreen() {
  const {
    status,
    user,
    email: currentEmail,
    authError,
    connectionError,
    signInWithGoogle,
    signInWithEmail,
    sendResetPassword,
    resendVerification,
    refreshAuthAndAccess,
    logout,
    clearAuthError,
    retryConnection,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'reset'>('signin');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      // Handled in AuthContext authError
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    clearAuthError();
    if (!emailInput.trim()) return;

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(emailInput, passwordInput);
      } else {
        await sendResetPassword(emailInput);
        setNotice('Password reset link sent. Check your inbox and spam folder.');
      }
    } catch {
      // Handled in AuthContext authError
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await resendVerification();
      setNotice('Verification email sent. Open the link in your inbox, then tap "I Have Verified".');
    } catch {
      // Handled in AuthContext authError
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await refreshAuthAndAccess();
    } finally {
      setBusy(false);
    }
  };

  // Loading state while verifying session and role
  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-[#F8FAF9] flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl bg-emerald-700 text-white flex items-center justify-center mb-4 shadow-sm">
          <Cross className="w-6 h-6" />
        </div>
        <div className="w-8 h-8 border-3 border-emerald-200 border-t-emerald-700 rounded-full animate-spin mb-3" />
        <p className="text-sm font-medium text-slate-600">
          Checking operator credentials...
        </p>
      </div>
    );
  }

  // Email verification required screen
  if (status === 'unverified' && user) {
    return (
      <div className="min-h-screen bg-[#F8FAF9] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
            <Mail className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">
            Verify Your Email
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            Signed in as <span className="font-semibold text-slate-900">{currentEmail}</span>. For pharmacy security, email verification is required before accessing orders and inventory.
          </p>

          {notice && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 text-red-700 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckVerification}
              className="w-full min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
              <span>I Have Verified — Continue</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleResendVerification}
              className="w-full min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl transition-colors"
            >
              Send Verification Email
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void logout()}
              className="w-full min-h-[44px] px-5 py-2.5 text-slate-600 hover:text-slate-900 font-medium rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Blocked / Unauthorized or Permission Error screen
  if (status === 'unauthorized' || status === 'error') {
    return (
      <div className="min-h-screen bg-[#F8FAF9] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-700 flex items-center justify-center mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">
            {status === 'error' ? 'Unable to Verify Access' : 'Access denied'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            {status === 'error'
              ? authError || 'Failed to verify your operator credentials.'
              : `Access denied. The account ${currentEmail || 'you signed in with'} is not allowed to access Techno Pharmacy Operator. Only the owner Gmail account can sign in.`}
          </p>

          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleCheckVerification}
              className="w-full min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-5 h-5 ${busy ? 'animate-spin' : ''}`} />
              <span>Recheck Access</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void logout()}
              className="w-full min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-5 h-5" />
              <span>Sign Out & Switch Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated Sign-In Screen
  return (
    <div className="min-h-screen bg-[#F8FAF9] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <Cross className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight leading-tight">
              Techno Pharmacy Operator
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Authorized Pharmacy Staff Portal
            </p>
          </div>
        </div>

        {connectionError && (
          <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
              <span>{connectionError}</span>
            </div>
            <button
              type="button"
              onClick={() => void retryConnection()}
              className="text-xs font-semibold underline shrink-0 py-1"
            >
              Retry
            </button>
          </div>
        )}

        {authError && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 text-red-700 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {notice && (
          <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogleLogin}
          className="w-full min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-semibold rounded-xl flex items-center justify-center gap-3 transition-colors active:scale-[0.99] disabled:opacity-60"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-medium text-slate-400">or use email</span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 mb-1.5">
              Owner Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="owner@gmail.com"
                className="w-full min-h-[48px] pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter password"
                  className="w-full min-h-[48px] pl-10 pr-12 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 rounded-lg"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] px-5 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold rounded-xl transition-colors active:scale-[0.99]"
          >
            {busy
              ? 'Please wait...'
              : mode === 'reset'
              ? 'Send Password Reset Email'
              : 'Sign In'}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          {mode !== 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setMode('reset');
                clearAuthError();
                setNotice(null);
              }}
              className="py-1.5 font-medium text-emerald-700 hover:text-emerald-800"
            >
              Forgot password?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                clearAuthError();
                setNotice(null);
              }}
              className="py-1.5 font-medium text-emerald-700 hover:text-emerald-800"
            >
              Back to Sign In
            </button>
          )}
          <span>Owner Gmail Only</span>
        </div>
      </div>
    </div>
  );
}
