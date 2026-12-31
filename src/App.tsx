import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Boxes,
  Building2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Plus,
  Settings,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, DashboardSnapshot, Product, Shop, StockLossRecord } from './types';
import { api } from './lib/api';
import { OverviewView } from './components/OverviewView';
import { ProductsView } from './components/ProductsView';
import { PricingView } from './components/PricingView';
import { InventoryView } from './components/InventoryView';
import { StaffView } from './components/StaffView';
import { ActivityView } from './components/ActivityView';
import { WhatsAppSettingsView } from './components/WhatsAppSettingsView';
import { WhatsAppSimulator } from './components/WhatsAppSimulator';
import { NewShopModal } from './components/NewShopModal';
import { AuthModal } from './components/AuthModal';
import { LandingPage } from './components/LandingPage';
import { SabiLoaderScreen, SabiSpinner } from './components/SabiSpinner';

type NavTab =
  | 'dashboard'
  | 'products'
  | 'pricing'
  | 'inventory'
  | 'staff'
  | 'activity'
  | 'whatsapp';

const SHOW_WHATSAPP_SIMULATOR = import.meta.env.DEV;

function getTenantChoices(shops: Shop[]): Shop[] {
  return shops.filter((shop) => !shop.isDemo);
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'pricing', label: 'Pricing & margins', icon: TrendingUp },
  { id: 'inventory', label: 'Inventory & losses', icon: Boxes },
  { id: 'staff', label: 'Staff & permissions', icon: Users },
  { id: 'activity', label: 'Activity history', icon: Activity },
  { id: 'whatsapp', label: 'WhatsApp setup', icon: Settings },
];

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'dashboard'>('landing');

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [authRestoring, setAuthRestoring] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [showSimulatorOnDesktop, setShowSimulatorOnDesktop] = useState(
    SHOW_WHATSAPP_SIMULATOR
  );
  const [mobileView, setMobileView] = useState<'dashboard' | 'simulator'>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNewShopModal, setShowNewShopModal] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
  const [externalPrompt, setExternalPrompt] = useState<{ id: number; text: string } | null>(null);
  const authModalSubmittingRef = useRef(false);
  const authSyncPromiseRef = useRef<Promise<void> | null>(null);
  const snapshotCacheRef = useRef<Map<string, DashboardSnapshot>>(new Map());

  const loadSnapshot = useCallback(async (shopId: string, options?: { background?: boolean }) => {
    const isBackground = options?.background === true;
    if (!isBackground) {
      const cached = snapshotCacheRef.current.get(shopId);
      if (cached) {
        setSnapshot(cached);
        setShops(getTenantChoices(cached.allShops));
        setLoading(false);
      } else {
        setLoading(true);
      }
    }
    try {
      const data = await api.getDashboard(shopId);
      snapshotCacheRef.current.set(shopId, data);
      setSnapshot(data);
      setShops(getTenantChoices(data.allShops));
      setErrorMsg('');
    } catch (err) {
      if (!isBackground) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load shop data.');
      }
    } finally {
      if (!isBackground) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!activeShopId) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    void loadSnapshot(activeShopId);
  }, [activeShopId, loadSnapshot]);

  const handleAuthenticated = useCallback(async (options?: { showFullPageLoader?: boolean }) => {
    if (authSyncPromiseRef.current) {
      return authSyncPromiseRef.current;
    }

    const showLoader = options?.showFullPageLoader === true;
    const run = async () => {
      if (showLoader) {
        setAuthRestoring(true);
      }
      try {
        let session = await api.getMe();
        let tenantChoices = getTenantChoices(session.shops);
        let setupNotice = '';

        const pendingSetup = api.getPendingShopSetup();
        if (pendingSetup?.email.toLowerCase() === session.user.email.toLowerCase()) {
          if (tenantChoices.length === 0) {
            try {
              await api.createShop({
                ...pendingSetup.shop,
              });
              session = await api.getMe();
              tenantChoices = getTenantChoices(session.shops);
            } catch (err) {
              setupNotice =
                err instanceof Error
                  ? `Signed in, but we could not finish creating your first shop automatically: ${err.message}`
                  : 'Signed in, but we could not finish creating your first shop automatically.';
            }
          }
          if (!setupNotice) {
            api.clearPendingShopSetup();
          }
        }

        setCurrentUser(session.user);
        setShops(tenantChoices);
        const firstShop =
          tenantChoices.find((shop) => shop.ownerUserId === session.user.id) || tenantChoices[0];
        setActiveShopId(firstShop?.id || null);
        setViewMode('dashboard');
        setAuthModalMode(null);
        setErrorMsg(setupNotice);
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0 });
        }
      } finally {
        if (showLoader) {
          setAuthRestoring(false);
        }
        authSyncPromiseRef.current = null;
      }
    };

    const promise = run();
    authSyncPromiseRef.current = promise;
    return promise;
  }, []);

  const currentUserRef = useRef<AuthUser | null>(null);
  currentUserRef.current = currentUser;

  useEffect(() => {
    let resolved = false;
    const finishRestoring = () => {
      resolved = true;
      setAuthRestoring(false);
    };

    const safetyTimer = window.setTimeout(() => {
      if (!resolved) {
        finishRestoring();
      }
    }, 4500);

    try {
      const subscription = api.subscribeAuthChanges((event, signedIn) => {
        if (event === 'INITIAL_SESSION') {
          window.clearTimeout(safetyTimer);
          if (signedIn) {
            void handleAuthenticated({ showFullPageLoader: true })
              .catch((err: unknown) => {
                setErrorMsg(err instanceof Error ? err.message : 'Could not restore your account.');
              })
              .finally(() => {
                finishRestoring();
              });
          } else {
            finishRestoring();
          }
        } else if (
          (event === 'SIGNED_IN' || (event === 'TOKEN_REFRESHED' && !currentUserRef.current)) &&
          signedIn &&
          !authModalSubmittingRef.current
        ) {
          window.clearTimeout(safetyTimer);
          void handleAuthenticated()
            .catch((err: unknown) => {
              setErrorMsg(err instanceof Error ? err.message : 'Could not load your account.');
            })
            .finally(() => {
              finishRestoring();
            });
        } else if (event === 'SIGNED_OUT') {
          window.clearTimeout(safetyTimer);
          authSyncPromiseRef.current = null;
          snapshotCacheRef.current.clear();
          setCurrentUser(null);
          setShops([]);
          setSnapshot(null);
          setActiveShopId(null);
          setViewMode('landing');
          finishRestoring();
        }
      });
      return () => {
        window.clearTimeout(safetyTimer);
        subscription.unsubscribe();
      };
    } catch (err) {
      window.clearTimeout(safetyTimer);
      setErrorMsg(
        err instanceof Error ? err.message : 'Supabase Auth could not be initialized.'
      );
      finishRestoring();
      return;
    }
  }, [handleAuthenticated]);

  const handleRefresh = useCallback(async () => {
    if (activeShopId) await loadSnapshot(activeShopId, { background: true });
  }, [activeShopId, loadSnapshot]);

  const applyStockUpdate = useCallback(
    (product: Product, loss?: StockLossRecord) => {
      setSnapshot((prev) => {
        if (!prev || prev.shop.id !== product.shopId) return prev;
        const products = prev.products.map((p) => (p.id === product.id ? product : p));
        const stockLosses = loss
          ? [loss, ...prev.stockLosses.filter((l) => l.id !== loss.id)]
          : prev.stockLosses;
        const next: DashboardSnapshot = {
          ...prev,
          products,
          stockLosses,
          stats: {
            ...prev.stats,
            lowStockCount: products.filter((p) => p.stockQuantity <= p.reorderLevel).length,
            outOfStockCount: products.filter((p) => p.stockQuantity === 0).length,
            inventoryValue: products.reduce(
              (sum, p) => sum + p.stockQuantity * p.costPrice,
              0
            ),
            totalLossValue: stockLosses.reduce((sum, l) => sum + l.estimatedLossValue, 0),
          },
        };
        snapshotCacheRef.current.set(prev.shop.id, next);
        return next;
      });
    },
    []
  );

  const applyStockCounts = useCallback(
    (updates: Array<{ productId: string; countedQuantity: number }>) => {
      const countMap = new Map(updates.map((u) => [u.productId, u.countedQuantity]));
      setSnapshot((prev) => {
        if (!prev) return prev;
        const products = prev.products.map((p) =>
          countMap.has(p.id)
            ? { ...p, stockQuantity: countMap.get(p.id)! }
            : p
        );
        const next: DashboardSnapshot = {
          ...prev,
          products,
          stats: {
            ...prev.stats,
            lowStockCount: products.filter((p) => p.stockQuantity <= p.reorderLevel).length,
            outOfStockCount: products.filter((p) => p.stockQuantity === 0).length,
            inventoryValue: products.reduce(
              (sum, p) => sum + p.stockQuantity * p.costPrice,
              0
            ),
          },
        };
        snapshotCacheRef.current.set(prev.shop.id, next);
        return next;
      });
    },
    []
  );

  function handleQuickPrompt(prompt: string) {
    setExternalPrompt({ id: Date.now(), text: prompt });
    setShowSimulatorOnDesktop(true);
    setMobileView('simulator');
  }

  async function handleShopCreated(shop: Shop) {
    setShops((prev) => (prev.some((s) => s.id === shop.id) ? prev : [...prev, shop]));
    setViewMode('dashboard');
    setActiveShopId(shop.id);
  }

  async function handleSignOut() {
    try {
      await api.signOut();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not sign out.');
    }
  }

  const ownerMember =
    snapshot?.staff.find((s) => s.role === 'owner') || snapshot?.staff[0];
  const actorName = currentUser?.name || ownerMember?.name || 'Shop Owner';
  const actorRole = ownerMember?.role || 'owner';

  const currentNavLabel =
    NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Dashboard';

  function switchViewMode(next: 'landing' | 'dashboard') {
    setViewMode(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      window.history.replaceState({}, '', url.toString());
      window.scrollTo({ top: 0 });
    }
  }

  if (authRestoring) {
    return <SabiLoaderScreen message="Loading your account…" />;
  }

  if (viewMode === 'landing') {
    return (
      <>
        {errorMsg && (
          <div
            role="alert"
            className="fixed bottom-4 left-1/2 z-40 w-[min(92vw,36rem)] -translate-x-1/2 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 shadow-lg flex items-center justify-between gap-3"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              aria-label="Dismiss notice"
              className="p-1 text-amber-800 hover:text-amber-950 rounded cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <LandingPage
          isAuthenticated={Boolean(currentUser)}
          onOpenDashboard={() => switchViewMode('dashboard')}
          onRegister={() => {
            if (currentUser) {
              switchViewMode('dashboard');
            } else {
              setAuthModalMode('register');
            }
          }}
          onLogin={() => {
            if (currentUser) {
              switchViewMode('dashboard');
            } else {
              setAuthModalMode('login');
            }
          }}
        />
        {authModalMode && (
          <AuthModal
            initialMode={authModalMode}
            onClose={() => {
              authModalSubmittingRef.current = false;
              setAuthModalMode(null);
            }}
            onAuthenticated={() => handleAuthenticated()}
            onSubmittingChange={(busy) => {
              authModalSubmittingRef.current = busy;
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-canvas-soft text-pine-900 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 bg-pine-900 text-white z-30">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-2">
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Sabi AI
          </span>
          {currentUser ? (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title="Sign out"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-white/65 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalMode('login')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-lime-brand hover:text-lime-hover cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in
            </button>
          )}
        </div>

        {/* Multi-Tenant Shop Switcher */}
        <div className="px-4 py-4 border-b border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="shop-select" className="text-[11px] font-medium text-white/60">
              Active shop tenant
            </label>
            <button
              type="button"
              onClick={() => setShowNewShopModal(true)}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-lime-brand hover:text-lime-hover cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              New shop
            </button>
          </div>
          <div className="relative">
            <select
              id="shop-select"
              value={activeShopId || ''}
              onChange={(e) => setActiveShopId(e.target.value)}
              className="w-full text-xs font-medium text-white bg-pine-800 border border-white/15 rounded-lg px-2.5 py-2 focus:outline-none focus:border-lime-brand"
            >
              {shops.map((s) => (
                <option key={s.id} value={s.id} className="text-pine-900 bg-white">
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {snapshot && (
            <p className="text-[11px] text-white/60 truncate">
              {snapshot.shop.location}
            </p>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-lime-brand text-pine-900 font-semibold'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-pine-900' : 'text-white/50'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Owner Account Footer */}
        <div className="px-4 py-3.5 border-t border-white/10 text-xs text-white/60 space-y-2.5">
          {snapshot && (
            <div>
              <p className="font-medium text-white truncate">{actorName}</p>
              <p>Free pilot · Private shop</p>
            </div>
          )}
          {!currentUser && (
            <button
              type="button"
              onClick={() => setAuthModalMode('register')}
              className="w-full py-2 px-3 text-xs font-semibold text-pine-900 bg-lime-brand rounded-lg hover:bg-lime-hover cursor-pointer whitespace-nowrap"
            >
              Save my private shop
            </button>
          )}
          <button
            type="button"
            onClick={() => switchViewMode('landing')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-mint-brand hover:text-lime-brand cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to home page
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open menu"
            className="p-1.5 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Sabi AI
          </span>
        </div>

        {SHOW_WHATSAPP_SIMULATOR && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setMobileView('dashboard')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              mobileView === 'dashboard' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setMobileView('simulator')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              mobileView === 'simulator' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            WhatsApp
          </button>
        </div>
        )}
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col z-10 border-r border-slate-200">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">Sabi AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Shop tenant</span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setShowNewShopModal(true);
                  }}
                  className="text-xs font-semibold text-emerald-700 cursor-pointer"
                >
                  + New shop
                </button>
              </div>
              <select
                value={activeShopId || ''}
                onChange={(e) => setActiveShopId(e.target.value)}
                className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2"
              >
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <nav className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileView('dashboard');
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                      active ? 'bg-emerald-50 text-emerald-800' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="mt-auto p-4 border-t border-slate-200 space-y-3">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleSignOut();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out ({currentUser.name})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAuthModalMode('register');
                  }}
                  className="w-full py-2 px-3 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
                >
                  Sign in / Save private shop
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  switchViewMode('landing');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to home page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content + Docked WhatsApp Simulator Split */}
      <div className="flex-1 lg:pl-60 flex min-w-0">
        {/* Owner Dashboard Column */}
        <main
          className={`flex-1 min-w-0 flex flex-col ${
            mobileView === 'simulator' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Desktop Top Bar */}
          <div className="hidden lg:flex items-center justify-between gap-6 px-8 py-4 bg-white border-b border-slate-200 sticky top-0 z-20">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{snapshot?.shop.name || 'Loading shop...'}</span>
                <span aria-hidden="true">/</span>
                <span className="text-slate-900 font-medium">{currentNavLabel}</span>
              </div>
              <h1 className="text-lg font-semibold text-slate-900 mt-0.5 truncate">
                {currentNavLabel}
              </h1>
            </div>

            {SHOW_WHATSAPP_SIMULATOR && (
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSimulatorOnDesktop((v) => !v)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                  {showSimulatorOnDesktop ? 'Hide WhatsApp Simulator' : 'Open WhatsApp Simulator'}
                </button>
              </div>
            )}
          </div>

          {/* Dashboard Viewport */}
          <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
            {errorMsg && (
              <div className="mb-6 bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-sm">
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 flex flex-col items-center justify-center gap-3 text-center">
                <SabiSpinner size="lg" tone="pine" label="Loading shop data" />
                <p className="text-sm text-slate-600">Loading your shop data…</p>
              </div>
            ) : !snapshot ? (
              activeShopId ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                  <h2 className="text-base font-semibold text-slate-900">
                    Your shop dashboard could not load
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Check your connection and try again. Your saved shop data is unchanged.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadSnapshot(activeShopId)}
                    className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
                  <h2 className="text-base font-semibold text-slate-900">
                    Create your first shop
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Add your shop details, then set up products and staff from the dashboard.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowNewShopModal(true)}
                    className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Set up shop
                  </button>
                </div>
              )
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <OverviewView
                    snapshot={snapshot}
                    onNavigate={(tab) => setActiveTab(tab)}
                    onQuickPrompt={SHOW_WHATSAPP_SIMULATOR ? handleQuickPrompt : undefined}
                  />
                )}
                {activeTab === 'products' && (
                  <ProductsView
                    shopId={snapshot.shop.id}
                    products={snapshot.products}
                    actorName={actorName}
                    actorRole={actorRole}
                    onRefresh={handleRefresh}
                  />
                )}
                {activeTab === 'pricing' && (
                  <PricingView
                    shopId={snapshot.shop.id}
                    products={snapshot.products}
                    purchases={snapshot.purchases}
                    notifications={snapshot.notifications}
                    actorName={actorName}
                    actorRole={actorRole}
                    onRefresh={handleRefresh}
                  />
                )}
                {activeTab === 'inventory' && (
                  <InventoryView
                    shopId={snapshot.shop.id}
                    products={snapshot.products}
                    stockLosses={snapshot.stockLosses}
                    actorName={actorName}
                    actorRole={actorRole}
                    onStockUpdated={applyStockUpdate}
                    onStockCountsApplied={applyStockCounts}
                    onRefresh={handleRefresh}
                  />
                )}
                {activeTab === 'staff' && (
                  <StaffView
                    shopId={snapshot.shop.id}
                    shopName={snapshot.shop.name}
                    staff={snapshot.staff}
                    actorName={actorName}
                    onRefresh={handleRefresh}
                  />
                )}
                {activeTab === 'activity' && (
                  <ActivityView activities={snapshot.activities} />
                )}
                {activeTab === 'whatsapp' && (
                  <WhatsAppSettingsView
                    shop={snapshot.shop}
                    onRefresh={handleRefresh}
                  />
                )}
              </>
            )}
          </div>
        </main>

        {/* Right Docked WhatsApp Attendant Simulator */}
        {SHOW_WHATSAPP_SIMULATOR && snapshot && (
          <aside
            className={`${
              mobileView === 'simulator'
                ? 'flex w-full h-[calc(100vh-57px)] p-3'
                : showSimulatorOnDesktop
                ? 'hidden lg:flex lg:w-[390px] xl:w-[420px] lg:sticky lg:top-0 lg:h-screen lg:p-4 lg:pl-0 shrink-0'
                : 'hidden'
            }`}
          >
            <div className="w-full h-full">
              <WhatsAppSimulator
                shop={snapshot.shop}
                staff={snapshot.staff}
                notifications={snapshot.notifications}
                externalPrompt={externalPrompt}
                onDatabaseUpdated={handleRefresh}
              />
            </div>
          </aside>
        )}
      </div>

      {showNewShopModal && (
        <NewShopModal
          onClose={() => setShowNewShopModal(false)}
          onCreated={handleShopCreated}
        />
      )}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => {
            authModalSubmittingRef.current = false;
            setAuthModalMode(null);
          }}
          onAuthenticated={() => handleAuthenticated()}
          onSubmittingChange={(busy) => {
            authModalSubmittingRef.current = busy;
          }}
        />
      )}
    </div>
  );
}
