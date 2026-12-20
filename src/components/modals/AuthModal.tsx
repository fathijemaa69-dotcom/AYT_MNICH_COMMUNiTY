import React, { useEffect, useState } from 'react';
import { Check, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';
import {
  apiFetch,
  registerWithEmail,
  requestPasswordReset,
  setStoredSessionToken,
  signInWithEmail,
  signInWithGoogle,
} from '../../lib/firebase.ts';
import { OFFICIAL_LOGO_URL } from '../../lib/navigation.ts';
import { useApp } from '../../context/AppContext.tsx';

type AuthMode = 'login' | 'register' | 'reset';

export function AuthModal({ open, onClose, initialMode = 'login' }: { open: boolean; onClose: () => void; initialMode?: AuthMode }) {
  const { refreshMe, toast, language } = useApp();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Registration fields
  const [regUsername, setRegUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<{ checked: boolean; available: boolean; reason: string } | null>(null);
  const [regConfirm, setRegConfirm] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regDob, setRegDob] = useState('');
  const [regCountry, setRegCountry] = useState('');
  const [regBio, setRegBio] = useState('');
  const [regInterests, setRegInterests] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setFormError(null);
      setInfoMsg(null);
    }
  }, [open, initialMode]);

  // Debounced username availability check
  useEffect(() => {
    if (mode !== 'register' || regUsername.trim().length < 3) {
      setUsernameStatus(null);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch<{ available: boolean; reason: string }>(
        `/api/auth/check-username?username=${encodeURIComponent(regUsername.trim().toLowerCase())}`,
      )
        .then((res) => setUsernameStatus({ checked: true, ...res }))
        .catch(() => setUsernameStatus(null));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [mode, regUsername]);

  if (!open) return null;

  const registerSession = async (method: string) => {
    try {
      const res = await apiFetch<{ sessionToken: string; isSuspicious?: boolean }>(
        '/api/auth/session',
        { method: 'POST', body: JSON.stringify({ method }) },
        true,
      );
      if (res.sessionToken) setStoredSessionToken(res.sessionToken, remember);
      if (res.isSuspicious) toast('New device sign-in recorded. Check Security settings.', 'info');
    } catch {
      // Non-blocking
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    setFormError(null);
    try {
      await signInWithGoogle(remember);
      await registerSession('google');
      await refreshMe();
      toast('Signed in with Google.', 'success');
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      await signInWithEmail(email.trim(), password, remember);
      await registerSession('password');
      await refreshMe();
      toast('Welcome back to AYT MNICH COMMUNITY.', 'success');
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message.replace('Firebase: ', '') : 'Invalid email or password.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }
    if (password !== regConfirm) {
      setFormError('Passwords do not match.');
      return;
    }
    if (!termsAccepted) {
      setFormError('Please accept the Terms of Service to register.');
      return;
    }
    if (usernameStatus && !usernameStatus.available) {
      setFormError(usernameStatus.reason);
      return;
    }

    setBusy(true);
    try {
      await registerWithEmail(email.trim(), password, regDisplayName.trim() || regUsername.trim(), remember);
      // Ensure DB record exists first
      await refreshMe();
      await apiFetch(
        '/api/auth/complete-registration',
        {
          method: 'POST',
          body: JSON.stringify({
            username: regUsername.trim().toLowerCase(),
            displayName: regDisplayName.trim() || undefined,
            dateOfBirth: regDob,
            termsAccepted: true,
            bio: regBio.trim() || undefined,
            country: regCountry.trim() || undefined,
            language,
            interests: regInterests
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 12),
          }),
        },
        true,
      );
      await registerSession('password_register');
      await refreshMe();
      toast('Account created! Please verify your email address.', 'success');
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message.replace('Firebase: ', '') : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    setInfoMsg(null);
    try {
      await requestPasswordReset(email);
      setInfoMsg('Password reset instructions were sent to your email address if an account exists.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message.replace('Firebase: ', '') : 'Could not send reset email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl ayt-surface p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src={OFFICIAL_LOGO_URL} alt="AYT MNICH" className="w-9 h-9 rounded-xl object-cover bg-black border border-violet-500/40" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Reset Password'}
              </h2>
              <p className="text-xs text-slate-500">AYT MNICH COMMUNITY</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="p-2 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#080d1a]">
          {(['login', 'register', 'reset'] as AuthMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setFormError(null);
                setInfoMsg(null);
              }}
              className={`py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                mode === m
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {m === 'login' ? 'Sign In' : m === 'register' ? 'Register' : 'Recover'}
            </button>
          ))}
        </div>

        {formError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600 dark:text-red-300">
            {formError}
          </div>
        )}
        {infoMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
            {infoMsg}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleEmailLogin} className="space-y-3.5">
            <label className="block space-y-1 text-xs font-medium">
              <span>Email Address</span>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 ps-9 pe-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </div>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Password</span>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your password"
                  className="w-full h-10 ps-9 pe-3 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </div>
            </label>
            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="accent-violet-600 rounded"
                />
                <span>Remember session</span>
              </label>
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="text-violet-600 dark:text-violet-400 hover:underline font-medium"
              >
                Forgot password?
              </button>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full ayt-btn-primary h-10 rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Signing in…' : 'Sign In with Email'}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-medium">
                <span>Username *</span>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())}
                    placeholder="atlas_player"
                    className="w-full h-9 ps-9 pe-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                  />
                </div>
                {usernameStatus && (
                  <p className={`text-[11px] ${usernameStatus.available ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {usernameStatus.reason}
                  </p>
                )}
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Display Name</span>
                <input
                  type="text"
                  value={regDisplayName}
                  onChange={(e) => setRegDisplayName(e.target.value)}
                  placeholder="Your Name"
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Email *</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Password *</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Confirm Password *</span>
                <input
                  type="password"
                  required
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Date of Birth *</span>
                <input
                  type="date"
                  required
                  value={regDob}
                  onChange={(e) => setRegDob(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Country</span>
                <input
                  type="text"
                  value={regCountry}
                  onChange={(e) => setRegCountry(e.target.value)}
                  placeholder="Morocco, France, Japan…"
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Interests (optional, comma separated)</span>
                <input
                  type="text"
                  value={regInterests}
                  onChange={(e) => setRegInterests(e.target.value)}
                  placeholder="Gaming, Design, Coding, Music"
                  className="w-full h-9 px-3 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Bio (optional)</span>
                <textarea
                  rows={2}
                  value={regBio}
                  onChange={(e) => setRegBio(e.target.value)}
                  placeholder="Tell the community about yourself…"
                  className="w-full p-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
                />
              </label>
            </div>

            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-violet-600 rounded"
              />
              <span className="text-slate-600 dark:text-slate-300">
                I accept the Community Guidelines and Terms of Service. Passwords are handled securely by Firebase Auth and never stored in plaintext.
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full ayt-btn-primary h-10 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{busy ? 'Creating Account…' : 'Create Account'}</span>
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-3.5">
            <p className="text-xs text-slate-500">
              Enter your registered email address to receive a password reset link from Firebase Authentication.
            </p>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-10 px-3.5 rounded-xl text-sm bg-slate-100 dark:bg-[#080d1a] border border-slate-200 dark:border-slate-800"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full ayt-btn-primary h-10 rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Send Password Reset Email'}
            </button>
          </form>
        )}

        {/* OAuth Providers */}
        {mode !== 'reset' && (
          <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4 text-sky-500" />
              <span>Continue with Google</span>
            </button>
            <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400 text-center">
              {['Discord', 'GitHub', 'Apple'].map((prov) => (
                <div
                  key={prov}
                  title={`Enable ${prov} OAuth credentials in Firebase Console to activate`}
                  className="py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-800 select-none"
                >
                  {prov} (Soon)
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
