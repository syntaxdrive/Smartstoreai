import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  PauseCircle,
} from 'lucide-react';
import type { Shop } from '../types';
import { api } from '../lib/api';

interface WhatsAppSettingsViewProps {
  shop: Shop;
  onRefresh: () => Promise<void>;
}

export function WhatsAppSettingsView({ shop, onRefresh }: WhatsAppSettingsViewProps) {
  const [whatsappNumber, setWhatsappNumber] = useState(shop.whatsappNumber);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setWhatsappNumber(shop.whatsappNumber);
  }, [shop.id, shop.whatsappNumber]);

  async function saveNumber(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice('');
    setErrorMsg('');
    try {
      await api.updateShopConfig(shop.id, {
        whatsappNumber,
      });
      await onRefresh();
      setSavedNotice('Business number saved. WhatsApp is not connected yet.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save WhatsApp settings.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleConnection() {
    setSaving(true);
    setErrorMsg('');
    try {
      await api.updateShopConfig(shop.id, { whatsappConnected: !shop.whatsappConnected });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update connection status.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Connect your shop WhatsApp</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              We’ll guide you through a secure connection. You won’t need to find technical IDs,
              copy webhook URLs, or manage API credentials.
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              shop.whatsappConnectionStatus === 'connected'
                ? shop.whatsappConnected
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
                : shop.whatsappConnectionStatus === 'pending'
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {shop.whatsappConnectionStatus === 'connected' ? (
              shop.whatsappConnected ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <PauseCircle className="h-3.5 w-3.5" />
              )
            ) : (
              <AlertCircle className="h-3.5 w-3.5" />
            )}
            {shop.whatsappConnectionStatus === 'pending'
              ? 'Connection pending'
              : shop.whatsappConnectionStatus !== 'connected'
                ? 'Not connected'
              : shop.whatsappConnected
                ? 'Connected'
                : 'Assistant paused'}
          </span>
        </div>

        {errorMsg && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {errorMsg}
          </p>
        )}

        <form onSubmit={saveNumber} className="space-y-3">
          <label htmlFor="shop-whatsapp-number" className="block text-xs font-medium text-slate-700">
            Your shop’s WhatsApp Business number
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="shop-whatsapp-number"
              type="tel"
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              placeholder="+234 803 555 0100"
              required
              className="min-w-0 flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-emerald-600"
            />
            <button
              type="submit"
              disabled={saving || whatsappNumber === shop.whatsappNumber}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? 'Saving…' : 'Save number'}
            </button>
          </div>
          {savedNotice && <p className="text-xs text-emerald-700">{savedNotice}</p>}
        </form>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-slate-100 pt-5">
          <li className="rounded-lg border border-slate-200 p-4">
            <p className="text-xs font-semibold text-emerald-700">1 · Your business number</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Save the number customers and staff already know. It must be eligible for WhatsApp
              Business messaging.
            </p>
          </li>
          <li className="rounded-lg border border-slate-200 p-4">
            <p className="text-xs font-semibold text-emerald-700">2 · Secure connection</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Authorize the connection when prompted. Sabi will handle the technical setup for you.
            </p>
          </li>
          <li className="rounded-lg border border-slate-200 p-4">
            <p className="text-xs font-semibold text-emerald-700">3 · Your team starts chatting</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Add staff phone numbers under Staff &amp; permissions. Once connected, authorized
              staff can message your business number.
            </p>
          </li>
        </ol>

        {shop.whatsappConnectionStatus !== 'connected' ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p className="text-xs leading-relaxed text-amber-900">
                {shop.whatsappConnectionStatus === 'pending'
                  ? 'Your connection is being verified. Messages will reach the assistant after verification is complete.'
                  : 'Guided provider authorization is being prepared. Your number is saved, but WhatsApp messages are not connected to the assistant yet.'}
              </p>
            </div>
            <button
              type="button"
              disabled
              className="rounded-lg bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-500 whitespace-nowrap"
            >
              {shop.whatsappConnectionStatus === 'pending'
                ? 'Connection pending'
                : 'Connection setup coming soon'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => void toggleConnection()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <PauseCircle className="h-4 w-4 text-amber-600" />
            {shop.whatsappConnected ? 'Pause assistant' : 'Resume assistant'}
          </button>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-slate-900">Pricing</h2>
        <p className="mt-1 text-sm text-slate-600">
          Sabi is free during the pilot. We’ll share pricing before introducing paid plans; no
          payment is required now.
        </p>
      </section>
    </div>
  );
}
