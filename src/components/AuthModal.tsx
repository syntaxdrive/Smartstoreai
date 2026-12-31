import { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { api } from '../lib/api';
import { SabiSpinner } from './SabiSpinner';

interface AuthModalProps {
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: () => Promise<void>;
  onSubmittingChange?: (submitting: boolean) => void;
}

export function AuthModal({
  initialMode = 'register',
  onClose,
  onAuthenticated,
  onSubmittingChange,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [location, setLocation] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('+234');
  const [whatsappNumber, setWhatsappNumber] = useState('+234');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [registrationPending, setRegistrationPending] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    onSubmittingChange?.(true);
    let savedPendingSetup = false;
    let registerSucceeded = false;
    try {
      if (mode === 'login') {
        await api.login({ email, password });
        await onAuthenticated();
        onClose();
        return;
      }

      const ownerDigits = ownerPhone.replace(/\D/g, '');
      const whatsappDigits = whatsappNumber.replace(/\D/g, '');
      if (ownerDigits.length < 8 || ownerDigits.length > 15 || whatsappDigits.length < 8 || whatsappDigits.length > 15) {
        setErrorMsg('Please enter valid WhatsApp numbers (8–15 digits) for both owner and shop.');
        return;
      }

      const shopSetup = {
        name: shopName.trim(),
        location: location.trim(),
        category: 'Supermarket & Provisions',
        whatsappNumber: whatsappNumber.trim(),
        ownerName: name.trim(),
        ownerPhone: ownerPhone.trim(),
      };
      // Save before signUp so an immediate SIGNED_IN event never races ahead of pending shop creation.
      api.savePendingShopSetup({ email: email.trim().toLowerCase(), shop: shopSetup });
      savedPendingSetup = true;
      const { hasSession } = await api.register({ name, email, password });
      registerSucceeded = true;
      if (!hasSession) {
        setRegistrationPending(true);
        setSuccessMsg(
          'Your account was created. Follow the instructions from Supabase Auth, then sign in to finish setting up your shop.'
        );
        return;
      }
      await onAuthenticated();
      onClose();
    } catch (err) {
      if (savedPendingSetup && !registerSucceeded) {
        api.clearPendingShopSetup();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
      onSubmittingChange?.(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-pine-950/65 backdrop-blur-xs p-4">
      <div className="bg-white border border-pine-900/12 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="bg-pine-900 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-lime-brand flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-pine-900" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                {mode === 'register' ? 'Create private shop account' : 'Sign in to your shop'}
              </h3>
              <p className="text-xs text-white/70">
                {mode === 'register'
                  ? 'Your products, staff phones, and WhatsApp history stay isolated to your account.'
                  : 'Access your saved shops, inventory, and WhatsApp activity.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-1.5 text-white/65 hover:text-white rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 flex gap-2 border-b border-pine-900/8 pb-3 bg-canvas-soft">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg('');
              setSuccessMsg('');
              setRegistrationPending(false);
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'register'
                ? 'bg-pine-900 text-white'
                : 'bg-white text-slate-600 border border-pine-900/10 hover:text-pine-900'
            }`}
          >
            Create Account &amp; Shop
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
              setSuccessMsg('');
              setRegistrationPending(false);
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-colors ${
              mode === 'login'
                ? 'bg-pine-900 text-white'
                : 'bg-white text-slate-600 border border-pine-900/10 hover:text-pine-900'
            }`}
          >
            Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {errorMsg && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}
          {successMsg && (
            <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              {successMsg}
            </p>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Your full name</label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Chidi Nwosu"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email address</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@myshop.ng"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password {mode === 'register' ? '(min 6 chars)' : ''}
              </label>
              <input
                required
                minLength={mode === 'register' ? 6 : 1}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {mode === 'register' && (
            <div className="pt-3 border-t border-slate-100 space-y-4">
              <p className="text-xs font-semibold text-slate-800">First shop setup</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Shop name</label>
                  <input
                    required
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="e.g. Nwosu Mega Stores"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">City / area</label>
                  <input
                    required
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Yaba, Lagos"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Owner WhatsApp number
                  </label>
                  <input
                    required
                    type="text"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    placeholder="+2348031234567"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Shop WhatsApp Business number
                  </label>
                  <input
                    required
                    type="text"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="+2348091234567"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    We’ll guide you through connecting it after your shop is created.
                  </p>
                </div>
              </div>

            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-pine-900 bg-white border border-pine-900/15 rounded-lg hover:bg-canvas-soft cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || registrationPending}
              className="inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-semibold text-pine-900 bg-lime-brand rounded-lg hover:bg-lime-hover disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {submitting && (
                <SabiSpinner
                  size="sm"
                  tone="pine"
                  label={mode === 'register' ? 'Creating account' : 'Signing in'}
                />
              )}
              {submitting
                ? mode === 'register'
                  ? 'Creating...'
                  : 'Signing in...'
                : mode === 'register'
                ? 'Create Account & Shop'
                : 'Sign In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
