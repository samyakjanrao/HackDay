import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import clsx from 'clsx';
import { BrandLogo } from '../ui/BrandMark.jsx';
import ThemeToggle from '../ui/ThemeToggle.jsx';
import { useAuth } from '../../state/AuthContext.jsx';
import InvestigatorScene from './InvestigatorScene.jsx';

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
      setErrorMsg('Enter your email address.');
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
    <div className="relative grid min-h-dvh w-full grid-cols-1 bg-canvas text-ink-900 min-[960px]:grid-cols-[50%_50%]">
      {/* Fixed top-right ThemeToggle */}
      <div className="fixed top-5 right-5 z-30">
        <ThemeToggle />
      </div>

      {/* LEFT EDITORIAL ILLUSTRATION PANEL (~50% desktop, hidden on mobile) */}
      <aside className="relative hidden min-h-dvh flex-col overflow-hidden border-r border-hairline bg-sunken p-[40px] min-[960px]:flex min-[1200px]:p-[56px]">
        <div
          className="reveal-item relative z-10 shrink-0"
          style={{ '--i': 0 }}
        >
          <BrandLogo markSize={28} />
        </div>

        <div className="relative z-0 flex min-h-0 flex-1 items-center justify-center pt-4">
          <InvestigatorScene />
        </div>
      </aside>

      {/* RIGHT AUTH PANEL (~50%, clean elevated card) */}
      <main className="desk-wash desk-grain relative flex min-h-dvh flex-1 flex-col items-center justify-center px-5 py-12 sm:px-8">
        <div className="reveal-item relative z-10 mb-8 flex min-[960px]:hidden" style={{ '--i': 0 }}>
          <BrandLogo markSize={26} />
        </div>
        <div
          style={{ '--i': 1 }}
          className="reveal-item relative z-10 w-full max-w-[420px] rounded-[20px] border border-hairline bg-surface p-7 shadow-[var(--shadow-md)] sm:p-10"
        >
          <header>
            <h1 className="display-md text-[32px] leading-[38px] text-ink-900">
              {mode === 'signin' ? 'Welcome back' : 'Create your account'}
            </h1>
            <p className="body-text mt-2 text-ink-500">
              {mode === 'signin'
                ? 'Sign in to continue your case work.'
                : 'Set up an isolated workspace for your evidence.'}
            </p>
          </header>

          {!isSupabaseConfigured && (
            <div
              role="alert"
              className="mt-6 flex items-start gap-2.5 rounded-[12px] bg-warning-soft px-4 py-3 text-[13px] leading-[20px] text-warning"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Configure <code className="mono-text">VITE_SUPABASE_URL</code> and{' '}
                <code className="mono-text">VITE_SUPABASE_ANON_KEY</code> in{' '}
                <code className="mono-text">frontend/.env</code>, then restart the dev server.
              </span>
            </div>
          )}

          {isSupabaseConfigured && authNotice && (
            <div
              role="alert"
              className="mt-6 flex items-start gap-2.5 rounded-[12px] bg-warning-soft px-4 py-3 text-[13px] leading-[20px] text-warning"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-7 space-y-5">
            <div>
              <label
                htmlFor="auth-email"
                className="small-text mb-1.5 block font-medium text-ink-700"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={submitting}
                className="h-[50px] w-full rounded-[12px] border border-hairline-strong bg-sunken/70 px-4 text-[16px] text-ink-900 placeholder:text-ink-400 outline-none transition-[border-color,box-shadow] duration-150 focus:border-accent focus:shadow-[0_0_0_4px_var(--focus-ring)] disabled:opacity-55"
              />
            </div>

            {!isMagicMode && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="small-text block font-medium text-ink-700"
                  >
                    Password
                  </label>
                  {mode === 'signup' && (
                    <span className="text-[12px] text-ink-400">Min 6 characters</span>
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
                    placeholder={mode === 'signup' ? 'Create a password' : 'Enter password'}
                    disabled={submitting}
                    className="h-[50px] w-full rounded-[12px] border border-hairline-strong bg-sunken/70 pl-4 pr-12 text-[16px] text-ink-900 placeholder:text-ink-400 outline-none transition-[border-color,box-shadow] duration-150 focus:border-accent focus:shadow-[0_0_0_4px_var(--focus-ring)] disabled:opacity-55"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-400 transition-colors hover:bg-[var(--bg-hover)] hover:text-ink-900 cursor-pointer"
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
              <div className="flex items-center justify-between pt-0.5">
                <span className="small-text text-ink-400">Sign-in method</span>
                <div className="inline-flex rounded-full border border-hairline bg-sunken p-0.5">
                  <button
                    type="button"
                    onClick={() => switchSignInMethod('password')}
                    className={clsx(
                      'rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                      signInMethod === 'password'
                        ? 'bg-raised text-ink-900 shadow-[var(--shadow-xs)]'
                        : 'text-ink-500 hover:text-ink-900',
                    )}
                  >
                    Password
                  </button>
                  <button
                    type="button"
                    onClick={() => switchSignInMethod('magic')}
                    className={clsx(
                      'rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                      signInMethod === 'magic'
                        ? 'bg-raised text-ink-900 shadow-[var(--shadow-xs)]'
                        : 'text-ink-500 hover:text-ink-900',
                    )}
                  >
                    Magic link
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[12px] bg-danger-soft px-4 py-3 text-[13px] leading-[20px] text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[12px] bg-verified-soft px-4 py-3 text-[13px] leading-[20px] text-verified"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting || !isSupabaseConfigured}
                className="flex h-[50px] w-full items-center justify-center gap-2 rounded-[12px] bg-accent px-5 text-[15px] font-semibold text-on-accent shadow-[var(--shadow-xs)] transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out)] hover:-translate-y-px hover:bg-accent-hover active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitLabel}</span>
              </button>
            </div>
          </form>

          <p className="small-text mt-7 text-center text-ink-500">
            {mode === 'signin' ? (
              <>
                New to ForensicQuery?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-medium text-accent hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-medium text-accent hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
