import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import clsx from 'clsx';
import { BrandLogo } from '../ui/BrandMark.jsx';
import { useAuth } from '../../state/AuthContext.jsx';

export default function AuthScreen() {
  const {
    isSupabaseConfigured,
    authNotice,
    clearAuthNotice,
    signInWithPassword,
    signUpWithPassword,
    signInWithMagicLink,
  } = useAuth();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [signInMethod, setSignInMethod] = useState('password'); // 'password' | 'magic'

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);

  const isMagicMode = mode === 'signin' && signInMethod === 'magic';

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
    clearAuthNotice();
  };

  const switchSignInMethod = (nextMethod) => {
    setSignInMethod(nextMethod);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg(
        'Supabase authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.',
      );
      return;
    }

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Enter your investigator email address.');
      return;
    }

    if (!isMagicMode) {
      if (!password) {
        setErrorMsg('Enter your password.');
        return;
      }
      if (mode === 'signup' && password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await signUpWithPassword(cleanEmail, password);
        if (res.error) {
          setErrorMsg(res.error.message || 'Could not create account.');
        } else if (res.needsConfirmation) {
          setSuccessMsg(
            `Confirmation link sent to ${cleanEmail}. Verify your email to sign in.`,
          );
          setPassword('');
        }
      } else if (isMagicMode) {
        const res = await signInWithMagicLink(cleanEmail);
        if (res.error) {
          setErrorMsg(res.error.message || 'Could not send magic link.');
        } else {
          setSuccessMsg(
            `Sign-in link sent to ${cleanEmail}. Open it on this device to continue.`,
          );
        }
      } else {
        const res = await signInWithPassword(cleanEmail, password);
        if (res.error) {
          setErrorMsg(res.error.message || 'Invalid email or password.');
        }
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitLabel = submitting
    ? mode === 'signup'
      ? 'Creating account…'
      : isMagicMode
        ? 'Sending link…'
        : 'Signing in…'
    : mode === 'signup'
      ? 'Create account'
      : isMagicMode
        ? 'Send magic link'
        : 'Sign in';

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10 text-ink-900">
      <div className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-8 shadow-sm">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo markSize={24} />
            <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-sunken px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-ink-500">
              FOR06
            </span>
          </div>
          <p className="mt-2.5 text-[13px] leading-[19px] text-ink-500">
            Evidence-grounded forensic workspace · Per-investigator isolated sessions
          </p>
        </div>

        {/* Missing config banner */}
        {!isSupabaseConfigured && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-[10px] border border-abstain-border bg-abstain-soft px-3.5 py-2.5 text-[12.5px] leading-[18px] text-abstain"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Supabase environment variables are missing. Configure{' '}
              <code className="font-mono text-[11.5px]">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-[11.5px]">VITE_SUPABASE_ANON_KEY</code>{' '}
              in <code className="font-mono text-[11.5px]">frontend/.env</code>, then restart the dev server.
            </span>
          </div>
        )}

        {/* Session expiry notice */}
        {isSupabaseConfigured && authNotice && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-[10px] border border-abstain-border bg-abstain-soft px-3.5 py-2.5 text-[12.5px] leading-[18px] text-abstain"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{authNotice}</span>
          </div>
        )}

        {/* Mode toggle tabs */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mb-5 grid grid-cols-2 rounded-[10px] border border-hairline bg-sunken p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={clsx(
              'rounded-[7px] py-1.5 text-[13px] font-medium transition-colors cursor-pointer',
              mode === 'signin'
                ? 'bg-surface text-ink-900 shadow-[0_1px_2px_rgba(20,23,31,0.05)]'
                : 'text-ink-500 hover:text-ink-900',
            )}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={clsx(
              'rounded-[7px] py-1.5 text-[13px] font-medium transition-colors cursor-pointer',
              mode === 'signup'
                ? 'bg-surface text-ink-900 shadow-[0_1px_2px_rgba(20,23,31,0.05)]'
                : 'text-ink-500 hover:text-ink-900',
            )}
          >
            Create account
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-[12.5px] font-medium text-ink-700"
            >
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              autoFocus
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="investigator@agency.example"
              disabled={submitting}
              className="h-10 w-full rounded-[8px] border border-hairline bg-canvas px-3 text-[13.5px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors focus:border-accent focus:bg-surface disabled:opacity-60"
            />
          </div>

          {!isMagicMode && (
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-[12.5px] font-medium text-ink-700"
                >
                  Password
                </label>
                {mode === 'signup' && (
                  <span className="font-mono text-[10.5px] text-ink-400">
                    Min 6 characters
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Create a password' : 'Enter your password'}
                  disabled={submitting}
                  className="h-10 w-full rounded-[8px] border border-hairline bg-canvas pl-3 pr-10 text-[13.5px] text-ink-900 placeholder:text-ink-400 outline-none transition-colors focus:border-accent focus:bg-surface disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-400 transition-colors hover:bg-sunken hover:text-ink-700 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {mode === 'signin' && (
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[12px] text-ink-500">Sign-in method</span>
              <div className="inline-flex rounded-[7px] border border-hairline bg-sunken p-0.5">
                <button
                  type="button"
                  onClick={() => switchSignInMethod('password')}
                  className={clsx(
                    'rounded-[5px] px-2.5 py-0.5 text-[11.5px] font-medium transition-colors cursor-pointer',
                    signInMethod === 'password'
                      ? 'bg-surface text-ink-900'
                      : 'text-ink-500 hover:text-ink-900',
                  )}
                >
                  Password
                </button>
                <button
                  type="button"
                  onClick={() => switchSignInMethod('magic')}
                  className={clsx(
                    'inline-flex items-center gap-1 rounded-[5px] px-2.5 py-0.5 text-[11.5px] font-medium transition-colors cursor-pointer',
                    signInMethod === 'magic'
                      ? 'bg-surface text-ink-900'
                      : 'text-ink-500 hover:text-ink-900',
                  )}
                >
                  <Mail className="h-3 w-3" />
                  Magic link
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[8px] border border-danger/20 bg-danger-soft px-3 py-2 text-[12.5px] leading-[18px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[8px] border border-verified/20 bg-verified-soft px-3 py-2 text-[12.5px] leading-[18px] text-verified"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isSupabaseConfigured}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-accent px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-55 cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{submitLabel}</span>
          </button>
        </form>

        {/* Isolation note */}
        <div className="mt-6 flex items-start gap-2 border-t border-hairline pt-4">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
          <p className="font-mono text-[11px] leading-[16px] text-ink-500">
            Case workspaces, exhibits, and retrieval scopes are strictly isolated per authenticated account.
          </p>
        </div>
      </div>
    </div>
  );
}
