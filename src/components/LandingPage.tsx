import { type FormEvent, type ReactNode, Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Send,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { PhoneScreenConfig } from './PhoneMockup3D';
import { SabiSpinner } from './SabiSpinner';

const PhoneMockup3D = lazy(() =>
  import('./PhoneMockup3D').then((m) => ({ default: m.PhoneMockup3D }))
);
const ShopImpactCarousel3D = lazy(() =>
  import('./ShopImpactCarousel3D').then((m) => ({ default: m.ShopImpactCarousel3D }))
);

function DeferredMount({
  children,
  fallback,
  rootMargin = '360px 0px',
  className = '',
}: {
  children: ReactNode;
  fallback: ReactNode;
  rootMargin?: string;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [shouldMount, setShouldMount] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );

  useEffect(() => {
    if (shouldMount) return;
    const el = hostRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldMount(true);
          observer.disconnect();
        }
      },
      { rootMargin, threshold: 0.01 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldMount, rootMargin]);

  return (
    <div ref={hostRef} className={className}>
      {shouldMount ? children : fallback}
    </div>
  );
}

function Phone3DPlaceholder({ dark = false }: { dark?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`w-full h-full flex items-center justify-center rounded-3xl border ${
        dark
          ? 'bg-pine-800/70 border-white/10'
          : 'bg-white/60 border-pine-900/10'
      }`}
    >
      <SabiSpinner size="md" tone={dark ? 'white' : 'pine'} label="Loading 3D preview" />
    </div>
  );
}

function Impact3DPlaceholder() {
  return (
    <div
      aria-hidden="true"
      className="w-full h-[420px] sm:h-[480px] lg:h-[540px] rounded-3xl border border-pine-900/12 bg-[#DDE6DC] flex items-center justify-center"
    >
      <SabiSpinner size="md" tone="pine" label="Loading interactive 3D scene" />
    </div>
  );
}

interface LandingPageProps {
  isAuthenticated?: boolean;
  onOpenDashboard?: () => void;
  onRegister: () => void;
  onLogin: () => void;
}

const HERO_IMAGE = '/src/assets/images/sabi_hero_retail_1795759591343.jpg';
const AUDIT_IMAGE = '/src/assets/images/sabi_owner_audit_1795759591247.jpg';

const CONTACT_TOPICS = [
  'Book a shop setup',
  'WhatsApp Business integration',
  'Pricing & multi-branch stores',
  'Technical support',
  'General enquiry',
];

const TRUSTED_SEGMENTS = [
  'Supermarkets',
  'Provision Stores',
  'Mini-Marts',
  'Wholesale Depots',
  'Pharmacies',
  'Corner Shops',
];

const HERO_PHONE_SCREEN: PhoneScreenConfig = {
  headerTitle: 'Sabi AI',
  headerSubtitle: 'Adebayo Provisions · Lagos',
  metricLabel: 'Live stock catalogue value',
  metricValue: '₦4,820,500',
  metricCaption: '312 SKUs synced across 4 staff phones',
  quickActions: ['Ask AI', 'Margins', 'Stock'],
  chatBubble: {
    sender: 'Attendant · WhatsApp',
    text: '“Abeg how much be Milo 400g and one carton of Indomie?”',
    reply: 'Milo 400g ₦4,800 (12 left) · Indomie ₦9,200 (8 left) · Total ₦14,000',
  },
  rows: [
    { label: 'Milo 400 g Tin', meta: '12 tins in stock', value: '₦4,800', accent: 'pine' },
    { label: 'Indomie Chicken Ctn', meta: '8 cartons left', value: '₦9,200', accent: 'pine' },
    { label: 'Peak Milk 160 g Tin', meta: '24 tins in stock', value: '₦950' },
  ],
  accentTheme: 'hero',
  toastMessage: 'Reply sent · Total ₦14,000',
};

type FeatureTabId = 'lookups' | 'margins' | 'expiry' | 'permissions';

interface FeatureTabContent {
  id: FeatureTabId;
  tabLabel: string;
  kicker: string;
  title: string;
  description: string;
  phoneScreen: PhoneScreenConfig;
  actionButtonLabel: string;
  eventPrompt: string;
  eventResponse: string;
  floatingTitle: string;
  floatingMeta: string;
  floatingAmount: string;
  floatingNote: string;
  sideImage: 'hero' | 'audit';
  sideImageAlt: string;
  sideStatTop: string;
  sideStatValue: string;
  sideActionLabel: string;
  sideFooterLeft: string;
  sideFooterRight: string;
}

const FEATURE_TABS: FeatureTabContent[] = [
  {
    id: 'lookups',
    tabLabel: 'WhatsApp Lookups',
    kicker: 'Instant replies · English & Pidgin · Voice notes',
    title: 'Answers that keep the counter moving',
    description:
      'Attendants ask for prices, pack sizes, or full customer baskets directly in WhatsApp. Sabi AI checks your live database and replies with exact Naira figures and stock counts.',
    phoneScreen: {
      headerTitle: 'Sabi AI',
      headerSubtitle: 'Adebayo Provisions · WhatsApp',
      metricLabel: 'Instant basket total',
      metricValue: '₦14,000',
      metricCaption: '2-item customer order calculated',
      chatBubble: {
        sender: 'Peak Milk · Clarification',
        text: '“Which Peak Milk size does the customer want?”',
        reply: '160 g tin (₦950) · 400 g tin (₦3,600) · Refill sachet (₦2,950)',
      },
      rows: [
        { label: 'Milo 400 g Tin', meta: '12 tins in stock', value: '₦4,800', accent: 'pine' },
        { label: 'Indomie Chicken Ctn', meta: '8 cartons left', value: '₦9,200', accent: 'pine' },
        { label: 'Peak Milk 160 g Tin', meta: '24 tins in stock', value: '₦950' },
        { label: 'Devon King Oil 1 L', meta: '14 bottles left', value: '₦2,600' },
      ],
      accentTheme: 'feature',
      toastMessage: 'Instant reply · ₦14,000 total',
    },
    actionButtonLabel: 'Simulate lookup',
    eventPrompt: '“How much for Milo 400g & Indomie carton?”',
    eventResponse: 'Replied with live prices & stock counts',
    floatingTitle: 'Multi-size check',
    floatingMeta: 'Peak Milk · 3 pack sizes',
    floatingAmount: '₦950 – ₦3,600',
    floatingNote: 'Asks attendant to pick exact size',
    sideImage: 'hero',
    sideImageAlt: 'Retail shop attendant checking product prices on WhatsApp at the counter',
    sideStatTop: 'Average reply',
    sideStatValue: '< 3 sec',
    sideActionLabel: 'Contact us',
    sideFooterLeft: 'Catalogue grounded',
    sideFooterRight: 'Zero guesswork',
  },
  {
    id: 'margins',
    tabLabel: 'Margin Protection',
    kicker: 'Cost tracking · Review flags · Staff alerts',
    title: 'Catch supplier jumps before they eat profit',
    description:
      'Record distributor purchase costs next to shelf prices. When restock invoices jump, Sabi AI flags the item for owner review and broadcasts your approved new price to every attendant.',
    phoneScreen: {
      headerTitle: 'Sabi AI',
      headerSubtitle: 'Pricing & Margins · Owner',
      metricLabel: 'Average gross margin',
      metricValue: '19.4%',
      metricCaption: 'Across 312 active retail SKUs',
      chatBubble: {
        sender: 'Cost Watch Alert',
        text: 'Semovita 2 kg restock invoice jumped +₦350 per bag.',
        reply: 'Flagged for owner review before changing shelf price.',
      },
      rows: [
        { label: 'Semovita 2 kg Bag', meta: 'Cost rose +₦350', value: 'Review', accent: 'amber' },
        { label: 'Golden Penny Pasta', meta: 'Margin 21.2%', value: '₦1,150', accent: 'pine' },
        { label: 'Devon King Oil 1 L', meta: 'Updated 9:14 AM', value: '₦2,600', accent: 'pine' },
        { label: 'Royal Stallion 5 kg', meta: 'Margin 16.8%', value: '₦11,400' },
      ],
      accentTheme: 'feature',
      toastMessage: 'Cost jump flagged · +₦350/bag',
    },
    actionButtonLabel: 'Flag cost jump',
    eventPrompt: 'Restock invoice: Semovita 2 kg +₦350',
    eventResponse: 'Queued for owner review before shelf edit',
    floatingTitle: 'Price review alert',
    floatingMeta: 'Semovita 2 kg · Cost increased',
    floatingAmount: '+₦350 / bag',
    floatingNote: 'Never changes price without approval',
    sideImage: 'audit',
    sideImageAlt: 'Shop owner verifying restock invoices and shelf margins in a retail aisle',
    sideStatTop: 'Review protection',
    sideStatValue: 'Owner-only',
    sideActionLabel: 'Talk to us',
    sideFooterLeft: 'Instant broadcast',
    sideFooterRight: 'All staff synced',
  },
  {
    id: 'expiry',
    tabLabel: 'Expiry & Losses',
    kicker: '30-day alerts · Loss logs · Stock counts',
    title: 'Stop silent spoilage and shelf variances',
    description:
      'Track expiry dates ahead of time, record damaged or missing units with clear reasons, and run quick physical counts that calculate exact Naira variances against expected stock.',
    phoneScreen: {
      headerTitle: 'Sabi AI',
      headerSubtitle: 'Inventory & Loss Audit',
      metricLabel: 'Expiry watch window',
      metricValue: '30 days',
      metricCaption: 'Early warning before items expire',
      chatBubble: {
        sender: 'Physical Stock Count',
        text: 'Hollandia Yoghurt 1 L: Expected 24 · Counted 22.',
        reply: 'Variance of -2 units logged with owner & timestamp.',
      },
      rows: [
        { label: 'Hollandia 1 L Pack', meta: 'Expires in 9 days', value: '6 pcs', accent: 'amber' },
        { label: 'Dano Cool Cow 400 g', meta: 'Count verified', value: '18 tins', accent: 'pine' },
        { label: 'Damaged crate logged', meta: 'Reason: Transit break', value: '-₦4,200', accent: 'amber' },
        { label: 'Peak Refill 400 g', meta: 'Fresh batch OK', value: '29 pcs', accent: 'pine' },
      ],
      accentTheme: 'feature',
      toastMessage: 'Alert sent · 9 days to expiry',
    },
    actionButtonLabel: 'Trigger expiry alert',
    eventPrompt: 'Batch check: Hollandia 1 L expires in 9d',
    eventResponse: 'Sent clearance alert & logged -2 variance',
    floatingTitle: 'Variance check',
    floatingMeta: 'Expected 24 · Counted 22',
    floatingAmount: '-2 units',
    floatingNote: 'Recorded with actor & timestamp',
    sideImage: 'audit',
    sideImageAlt: 'Store owner auditing product shelves and expiry dates with a tablet',
    sideStatTop: 'Stock audit',
    sideStatValue: '₦0 blind',
    sideActionLabel: 'Ask about setup',
    sideFooterLeft: 'Reason-coded logs',
    sideFooterRight: 'Full history',
  },
  {
    id: 'permissions',
    tabLabel: 'Staff Permissions',
    kicker: 'Role controls · Phone verification · Audit trail',
    title: 'Keep wholesale costs and edits private',
    description:
      'Only registered staff phone numbers can message your shop assistant. Attendants see selling prices and stock levels while supplier costs, margins, and edits stay locked to owners and managers.',
    phoneScreen: {
      headerTitle: 'Sabi AI',
      headerSubtitle: 'Access Controls · 3 Roles',
      metricLabel: 'Tenant protection',
      metricValue: 'Verified',
      metricCaption: 'Phone-matched shop isolation',
      chatBubble: {
        sender: 'Security Check',
        text: 'Unregistered number attempted a price lookup.',
        reply: 'Blocked automatically. Only active staff numbers reply.',
      },
      rows: [
        { label: 'Owner', meta: 'Costs, edits & staff', value: 'Full access', accent: 'pine' },
        { label: 'Manager', meta: 'Approved updates', value: 'Confirmed', accent: 'pine' },
        { label: 'Attendant', meta: 'Selling prices only', value: 'Read only' },
        { label: 'Audit Trail', meta: 'Every lookup & edit', value: 'Logged', accent: 'pine' },
      ],
      accentTheme: 'feature',
      toastMessage: 'Unregistered number blocked',
    },
    actionButtonLabel: 'Test blocked caller',
    eventPrompt: 'Unknown phone requested wholesale costs',
    eventResponse: 'Blocked automatically · Audit entry saved',
    floatingTitle: 'Blocked caller',
    floatingMeta: 'Unregistered number ignored',
    floatingAmount: 'Protected',
    floatingNote: 'Catalogue isolated per shop tenant',
    sideImage: 'hero',
    sideImageAlt: 'Shop staff verifying approved selling prices at the counter',
    sideStatTop: 'Confirmations',
    sideStatValue: '2-step',
    sideActionLabel: 'Reach out',
    sideFooterLeft: 'Private tenant data',
    sideFooterRight: 'Logged edits',
  },
];

function SabiWordmark({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="2"
          y="2"
          width="20"
          height="20"
          rx="6"
          fill={light ? '#C6F474' : '#07211D'}
        />
        <path
          d="M8.25 14.75c.65.95 1.85 1.5 3.6 1.5 2.05 0 3.4-.95 3.4-2.35 0-1.35-.95-1.95-3.05-2.35l-.9-.18c-1.5-.28-2.05-.68-2.05-1.45 0-.85.85-1.42 2.2-1.42 1.2 0 2.15.42 2.75 1.15"
          stroke={light ? '#07211D' : '#C6F474'}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
      <span
        className={`text-lg font-bold tracking-tight ${
          light ? 'text-white' : 'text-pine-900'
        }`}
      >
        Sabi AI
      </span>
    </span>
  );
}

export function LandingPage({
  isAuthenticated = false,
  onOpenDashboard,
  onRegister,
  onLogin,
}: LandingPageProps) {
  const [activeFeatureId, setActiveFeatureId] = useState<FeatureTabId>('lookups');
  const [heroActionPulse, setHeroActionPulse] = useState(0);
  const [featureActionPulse, setFeatureActionPulse] = useState(0);
  const [lastTriggeredTab, setLastTriggeredTab] = useState<FeatureTabId | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Contact Us form state
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [topic, setTopic] = useState<string>(CONTACT_TOPICS[0]);
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [contactResult, setContactResult] = useState<{
    referenceId: string;
    topic: string;
    name: string;
  } | null>(null);

  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [auditImgFailed, setAuditImgFailed] = useState(false);

  const fullNameInputRef = useRef<HTMLInputElement | null>(null);
  const contactSectionRef = useRef<HTMLElement | null>(null);

  const activeFeature =
    FEATURE_TABS.find((tab) => tab.id === activeFeatureId) || FEATURE_TABS[0];

  function triggerFeatureAction(tabId: FeatureTabId = activeFeatureId) {
    setLastTriggeredTab(tabId);
    setFeatureActionPulse((count) => count + 1);
  }

  async function handleContactSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');

    const cleanName = fullName.trim();
    const cleanShop = shopName.trim();
    const cleanEmail = email.trim();
    const cleanPhone = whatsappNumber.trim();
    const cleanMessage = message.trim();

    if (!cleanName || !cleanMessage) {
      setFormError('Please enter your full name and a brief message.');
      return;
    }

    if (!cleanEmail && !cleanPhone) {
      setFormError('Please enter an email address or WhatsApp phone number.');
      return;
    }

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 8) {
      setFormError('Please enter a valid WhatsApp phone number (at least 8 digits).');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.submitContact({
        fullName: cleanName,
        shopName: cleanShop,
        email: cleanEmail,
        whatsappNumber: cleanPhone,
        topic,
        message: cleanMessage,
      });
      setContactResult({
        referenceId: result.referenceId,
        topic: result.topic,
        name: cleanName,
      });
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to send your message right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  function resetContactForm() {
    setContactResult(null);
    setFullName('');
    setShopName('');
    setEmail('');
    setWhatsappNumber('');
    setTopic(CONTACT_TOPICS[0]);
    setMessage('');
    setFormError('');
  }

  function scrollToContact() {
    setMobileNavOpen(false);
    contactSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => fullNameInputRef.current?.focus(), 450);
  }

  return (
    <div id="top" className="min-h-screen bg-white text-pine-900 flex flex-col">
      {/* Top Bar: seamless dark pine header matching the reference design guide */}
      <header className="bg-pine-900 border-b border-white/10 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="focus-visible:outline-2 focus-visible:outline-lime-brand rounded">
            <SabiWordmark light />
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-white/80"
          >
            <a
              href="#features"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#use-cases"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Use cases
            </a>
            <a
              href="#impact"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Shop impact
            </a>
            <a
              href="#contact"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Contact us
            </a>
          </nav>

          <div className="hidden sm:flex items-center gap-2.5 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenDashboard || onLogin}
                className="px-4 py-2 text-xs font-semibold text-pine-900 bg-lime-brand hover:bg-lime-hover rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-brand"
              >
                Open Dashboard
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onLogin}
                  className="px-4 py-2 text-xs font-semibold text-white border border-white/25 hover:border-white/50 hover:bg-white/5 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-brand"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={onRegister}
                  className="px-4 py-2 text-xs font-semibold text-pine-900 bg-lime-brand hover:bg-lime-hover rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-brand"
                >
                  Create Account
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileNavOpen((open) => !open)}
            aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="sm:hidden p-2 text-white/90 hover:text-white rounded-lg cursor-pointer"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileNavOpen && (
          <div className="sm:hidden border-t border-white/10 bg-pine-900 px-4 py-4 space-y-3">
            <nav className="flex flex-col gap-2 text-sm font-medium text-white/85">
              <a
                href="#features"
                onClick={() => setMobileNavOpen(false)}
                className="py-1.5 hover:text-white"
              >
                Features
              </a>
              <a
                href="#use-cases"
                onClick={() => setMobileNavOpen(false)}
                className="py-1.5 hover:text-white"
              >
                Use cases
              </a>
              <a
                href="#impact"
                onClick={() => setMobileNavOpen(false)}
                className="py-1.5 hover:text-white"
              >
                Shop impact
              </a>
              <a
                href="#contact"
                onClick={() => setMobileNavOpen(false)}
                className="py-1.5 hover:text-white"
              >
                Contact us
              </a>
            </nav>
            <div className="pt-3 border-t border-white/10 flex items-center gap-2">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    (onOpenDashboard || onLogin)();
                  }}
                  className="flex-1 py-2.5 text-xs font-semibold text-pine-900 bg-lime-brand rounded-lg cursor-pointer"
                >
                  Open Dashboard
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      onLogin();
                    }}
                    className="flex-1 py-2.5 text-xs font-semibold text-white border border-white/25 rounded-lg cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      onRegister();
                    }}
                    className="flex-1 py-2.5 text-xs font-semibold text-pine-900 bg-lime-brand rounded-lg cursor-pointer"
                  >
                    Create Account
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section: Deep Forest Canvas + Real Interactive 3D Phone Mockup */}
        <section className="relative bg-pine-900 text-white overflow-x-clip">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[480px] bg-[radial-gradient(ellipse_55%_55%_at_50%_70%,rgba(142,241,180,0.22),rgba(7,33,29,0)_72%)]"
          />

          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 lg:pt-20 pb-12 sm:pb-16 text-center">
            <div className="relative z-0 pb-2">
              <h1 className="mx-auto max-w-3xl text-[clamp(2.25rem,5vw,3.9rem)] leading-[1.06] tracking-[-0.03em] font-bold text-mint-brand [text-wrap:balance]">
                The shop assistant that gets prices right.
              </h1>

              <p className="mx-auto mt-5 max-w-xl text-sm sm:text-base leading-relaxed text-white/75 tracking-[0.005em]">
                Stop attendants from calling all day to confirm prices or cartons left in stock.
                Sabi AI answers on WhatsApp from your live catalogue and protects every margin.
              </p>

              <div className="mt-7 flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={isAuthenticated ? onOpenDashboard || onLogin : onRegister}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-pine-900 bg-lime-brand hover:bg-lime-hover rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-brand"
                >
                  {isAuthenticated ? 'Open your dashboard' : 'Create your shop account'}
                </button>

                <p className="text-xs text-white/60 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
                  <span className="text-white/80 font-medium">sabiai.com.ng</span>
                  <span aria-hidden="true">·</span>
                  <span>English, Pidgin &amp; voice notes</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={scrollToContact}
                    className="text-mint-brand hover:underline underline-offset-4 cursor-pointer"
                  >
                    Contact us
                  </button>
                </p>
              </div>
            </div>

            {/* Centered 3D Smartphone Mockup + Flanking Tilted Showcase Cards */}
            <div className="relative mt-10 sm:mt-14 pt-2 mx-auto max-w-5xl flex items-center justify-center gap-3 sm:gap-5">
              {/* Outer Left Photo Card */}
              <div className="hidden lg:block w-40 h-44 rounded-2xl overflow-hidden border border-white/15 bg-pine-800 -rotate-6 transition-transform duration-200 hover:-translate-y-1 shrink-0 shadow-2xl">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMAGE}
                    alt="Attendant checking store inventory at the counter"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-pine-800 flex items-center justify-center">
                    <Store className="w-8 h-8 text-mint-brand" />
                  </div>
                )}
              </div>

              {/* Inner Left WhatsApp Query Card */}
              <div className="hidden md:flex w-48 lg:w-52 h-48 lg:h-52 rounded-2xl overflow-hidden bg-white text-left p-4 flex-col justify-between -rotate-3 border border-white/20 transition-transform duration-200 hover:-translate-y-1 shrink-0 shadow-2xl">
                <div>
                  <p className="text-[11px] font-semibold text-pine-700">WhatsApp · Attendant</p>
                  <p className="mt-2 text-xs font-medium text-pine-900 leading-relaxed">
                    &ldquo;Abeg how much be Milo 400g and one carton of Indomie?&rdquo;
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Matched SKU</span>
                  <span className="font-mono font-semibold text-pine-900 tabular-nums">
                    2 items
                  </span>
                </div>
              </div>

              {/* Center Interactive 3D Three.js Smartphone */}
              <div className="relative z-20 flex flex-col items-center gap-3 shrink-0">
                <div className="w-[290px] sm:w-[340px] h-[470px] sm:h-[530px] overflow-visible">
                  <Suspense fallback={<Phone3DPlaceholder dark />}>
                    <PhoneMockup3D
                      screen={HERO_PHONE_SCREEN}
                      initialYaw={-0.1}
                      initialPitch={0.015}
                      tiltStrength={0.26}
                      floating
                      actionPulse={heroActionPulse}
                    />
                  </Suspense>
                </div>
                <button
                  type="button"
                  onClick={() => setHeroActionPulse((count) => count + 1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-mint-brand border border-white/20 hover:border-lime-brand/70 hover:text-lime-brand rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Preview live WhatsApp reply
                </button>
              </div>

              {/* Inner Right Lime Accent Summary Card */}
              <div className="hidden md:flex w-48 lg:w-52 h-48 lg:h-52 rounded-2xl bg-gradient-to-br from-mint-brand via-lime-brand to-[#a6e68a] text-pine-900 p-4 flex-col justify-between text-left rotate-3 transition-transform duration-200 hover:-translate-y-1 shrink-0 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">Cost Watch</span>
                  <ShieldCheck className="w-4 h-4 text-pine-900" />
                </div>
                <div>
                  <p className="text-2xl font-bold font-mono tabular-nums leading-none">
                    +19.4%
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-pine-900/80 leading-snug">
                    Average gross margin protected with price-review flags
                  </p>
                </div>
              </div>

              {/* Outer Right Photo Card */}
              <div className="hidden lg:block w-40 h-44 rounded-2xl overflow-hidden border border-white/15 bg-pine-800 rotate-6 transition-transform duration-200 hover:-translate-y-1 shrink-0 shadow-2xl">
                {!auditImgFailed ? (
                  <img
                    src={AUDIT_IMAGE}
                    alt="Shop owner auditing shelf inventory with a tablet"
                    referrerPolicy="no-referrer"
                    onError={() => setAuditImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-pine-800 flex items-center justify-center">
                    <CalendarClock className="w-8 h-8 text-lime-brand" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Store Categories Strip */}
        <section
          aria-label="Retail formats supported"
          className="bg-white border-b border-pine-900/8 py-9 sm:py-11"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-center gap-x-8 sm:gap-x-12 gap-y-4">
              {TRUSTED_SEGMENTS.map((segment) => (
                <span
                  key={segment}
                  className="text-sm sm:text-base font-bold tracking-tight text-slate-400 select-none"
                >
                  {segment}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Tabbed Core Features Showcase with Interactive 3D Phone */}
        <section
          id="features"
          className="bg-white py-16 sm:py-24 scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto">
              <h2 className="text-[clamp(1.85rem,3.4vw,2.65rem)] leading-[1.12] font-bold tracking-[-0.025em] text-pine-900 [text-wrap:balance]">
                Core Features That Protect Your Shop Margin
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                Move your cursor over the 3D phone or switch tabs below to explore live screens.
              </p>
            </div>

            {/* Horizontal Underline Tab Bar */}
            <div
              role="tablist"
              aria-label="Core Sabi AI features"
              className="mt-10 border-b border-pine-900/12 flex items-center justify-start sm:justify-center gap-2 sm:gap-8 overflow-x-auto"
            >
              {FEATURE_TABS.map((tab) => {
                const active = tab.id === activeFeatureId;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setActiveFeatureId(tab.id)}
                    className={`relative pb-3.5 px-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-pine-900 ${
                      active
                        ? 'text-pine-900'
                        : 'text-slate-500 hover:text-pine-900'
                    }`}
                  >
                    {tab.tabLabel}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-pine-900 rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* 3-Column Feature Showcase Split Panel */}
            <div className="mt-10 sm:mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-7 items-center">
              {/* Left Copy Column */}
              <div className="lg:col-span-4 space-y-4">
                <p className="text-[11px] font-semibold text-slate-500 tracking-[0.02em]">
                  {activeFeature.kicker}
                </p>
                <h3 className="text-2xl sm:text-[1.75rem] leading-[1.15] font-bold tracking-tight text-pine-900 [text-wrap:balance]">
                  {activeFeature.title}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600">
                  {activeFeature.description}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onRegister}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-pine-900 hover:bg-pine-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine-900"
                  >
                    Create Account
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Center Vibrant Lime Backdrop + Interactive Live Phone Workflow */}
              <div className="lg:col-span-5">
                <div className="rounded-3xl bg-lime-brand p-4 sm:p-5 flex flex-col gap-3 border border-pine-900/10">
                  {/* Top Incoming Event Context Card (never overlaps phone screen) */}
                  <div className="bg-white rounded-xl px-3.5 py-2.5 border border-pine-900/10 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-pine-900 flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{activeFeature.floatingTitle}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 leading-snug">
                        {activeFeature.eventPrompt}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold font-mono tabular-nums text-pine-900 shrink-0 whitespace-nowrap">
                      {activeFeature.floatingAmount}
                    </span>
                  </div>

                  {/* Unobstructed Interactive 3D Smartphone (deferred until scrolled near) */}
                  <DeferredMount
                    className="w-full h-[350px] sm:h-[385px]"
                    fallback={<Phone3DPlaceholder />}
                  >
                    <Suspense fallback={<Phone3DPlaceholder />}>
                      <PhoneMockup3D
                        screen={activeFeature.phoneScreen}
                        initialYaw={0.12}
                        initialPitch={0.015}
                        tiltStrength={0.28}
                        floating
                        actionPulse={featureActionPulse}
                        onPhoneClick={() => triggerFeatureAction()}
                      />
                    </Suspense>
                  </DeferredMount>

                  {/* Bottom Interactive Trigger Bar (solid opaque surface — no backdrop-filter over WebGL) */}
                  <div className="bg-white rounded-xl p-3 border border-pine-900/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex items-start gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 mt-0.5 shrink-0 transition-colors ${
                          lastTriggeredTab === activeFeatureId
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-pine-900">
                          {lastTriggeredTab === activeFeatureId
                            ? activeFeature.phoneScreen.toastMessage
                            : activeFeature.floatingMeta}
                        </p>
                        <p className="text-[11px] text-slate-600 leading-snug">
                          {activeFeature.eventResponse}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerFeatureAction()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-pine-900 hover:bg-pine-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine-900"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {activeFeature.actionButtonLabel}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Tall Visual Portrait Card */}
              <div className="lg:col-span-3">
                <div className="relative h-[300px] lg:h-[380px] rounded-2xl overflow-hidden bg-pine-900 flex flex-col justify-between">
                  {activeFeature.sideImage === 'hero' ? (
                    !heroImgFailed ? (
                      <img
                        src={HERO_IMAGE}
                        alt={activeFeature.sideImageAlt}
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgFailed(true)}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : null
                  ) : !auditImgFailed ? (
                    <img
                      src={AUDIT_IMAGE}
                      alt={activeFeature.sideImageAlt}
                      referrerPolicy="no-referrer"
                      onError={() => setAuditImgFailed(true)}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  ) : null}

                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-pine-950/90 via-pine-950/45 to-pine-950/25"
                  />

                  <div className="relative z-10 p-5 flex-1 flex flex-col items-center justify-center text-center text-white">
                    <p className="text-[11px] text-white/75">{activeFeature.sideStatTop}</p>
                    <p className="mt-1 text-3xl font-bold font-mono tabular-nums tracking-tight">
                      {activeFeature.sideStatValue}
                    </p>
                    <button
                      type="button"
                      onClick={scrollToContact}
                      className="mt-3 px-4 py-1.5 text-xs font-semibold text-pine-900 bg-white hover:bg-lime-brand rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {activeFeature.sideActionLabel}
                    </button>
                  </div>

                  <div className="relative z-10 bg-white px-4 py-3 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-pine-900">
                      {activeFeature.sideFooterLeft}
                    </span>
                    <span className="text-slate-500 font-medium">
                      {activeFeature.sideFooterRight}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Playful 3D Office Chair + Hanging Cards Carousel for Shop Impact */}
        <section
          id="impact"
          className="bg-canvas-soft border-y border-pine-900/8 py-16 sm:py-24 scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <p className="text-xs font-semibold text-emerald-800 mb-2">
                Interactive Shop Impact
              </p>
              <h2 className="text-[clamp(1.85rem,3.4vw,2.65rem)] leading-[1.12] font-bold tracking-[-0.025em] text-pine-900 [text-wrap:balance]">
                Click a card on the line to see the difference
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                Tap any hanging card and the shopkeeper will remove it from its peg, hold it out
                for you, and flip between before and after.
              </p>
            </div>

            <DeferredMount fallback={<Impact3DPlaceholder />} rootMargin="380px 0px">
              <Suspense fallback={<Impact3DPlaceholder />}>
                <ShopImpactCarousel3D />
              </Suspense>
            </DeferredMount>
          </div>
        </section>

        {/* Horizontal Use-Cases Card Grid */}
        <section
          id="use-cases"
          className="bg-white py-16 sm:py-24 scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto">
              <h2 className="text-[clamp(1.85rem,3.4vw,2.65rem)] leading-[1.12] font-bold tracking-[-0.025em] text-pine-900 [text-wrap:balance]">
                Where retail teams use Sabi AI every day
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                From busy afternoon counters to morning price checks, attendants and owners share one
                reliable source of truth.
              </p>
            </div>

            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <button
                type="button"
                onClick={() => {
                  setActiveFeatureId('lookups');
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="group text-left rounded-2xl overflow-hidden bg-pine-800 text-white flex flex-col transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="h-52 w-full overflow-hidden bg-pine-900 relative">
                  {!heroImgFailed ? (
                    <img
                      src={HERO_IMAGE}
                      alt="Rush-hour sales counter with WhatsApp price lookup"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <MessageSquare className="w-10 h-10 text-mint-brand" />
                    </div>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-bold text-white">Rush-Hour Sales</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-white/75">
                      Confirm exact single or multi-item customer totals over WhatsApp without
                      leaving the counter.
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-lime-brand">
                    See lookups
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveFeatureId('margins');
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="group text-left rounded-2xl overflow-hidden bg-ice-tile text-pine-900 flex flex-col transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="h-52 w-full overflow-hidden bg-sky-100 relative">
                  {!auditImgFailed ? (
                    <img
                      src={AUDIT_IMAGE}
                      alt="Owner checking restock costs beside supermarket shelves"
                      referrerPolicy="no-referrer"
                      onError={() => setAuditImgFailed(true)}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <TrendingUp className="w-10 h-10 text-pine-900" />
                    </div>
                  )}
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-bold text-pine-900">Supplier Restocks</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-pine-900/75">
                      Log new invoice costs and spot items whose selling prices need a margin review.
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-pine-900">
                    See margin tools
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveFeatureId('expiry');
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="group text-left rounded-2xl overflow-hidden bg-lime-brand text-pine-900 flex flex-col transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="h-52 w-full bg-[#b4e85c] p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-pine-900">
                    <span>Expiry Watch</span>
                    <CalendarClock className="w-4 h-4" />
                  </div>
                  <div className="bg-white rounded-xl p-3.5 space-y-2 border border-pine-900/8">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-pine-900">Hollandia 1 L</span>
                      <span className="font-mono text-amber-700 font-semibold tabular-nums">
                        9d left
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-pine-900">Peak Refill 400 g</span>
                      <span className="font-mono text-emerald-700 font-semibold tabular-nums">
                        OK
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-pine-900">Loss logged</span>
                      <span className="font-mono text-pine-900 font-semibold tabular-nums">
                        -₦4,200
                      </span>
                    </div>
                  </div>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-bold text-pine-900">Expiry &amp; Losses</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-pine-900/80">
                      Clear near-expiry goods early and record damaged or missing units cleanly.
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-pine-900">
                    See tracking
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveFeatureId('permissions');
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="group text-left rounded-2xl overflow-hidden bg-sand-tile text-pine-900 flex flex-col transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
              >
                <div className="h-52 w-full bg-[#e4dfd0] p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-pine-900">
                    <span>Staff Broadcast</span>
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="bg-white rounded-xl p-3.5 space-y-2 border border-pine-900/8">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-pine-800 shrink-0" />
                      <span className="text-[11px] font-bold text-pine-900">
                        4 active staff synced
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      Milo 400 g updated to{' '}
                      <span className="font-mono font-semibold text-pine-900 tabular-nums">
                        ₦4,800
                      </span>
                      . Costs hidden from attendants.
                    </p>
                  </div>
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-base font-bold text-pine-900">Morning Price Briefs</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-pine-900/75">
                      Update a selling price once and every authorized phone gets the exact change.
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-pine-900">
                    See permissions
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            </div>
          </div>
        </section>

        {/* Contact Us Section (replacing Waitlist) */}
        <section
          id="contact"
          ref={contactSectionRef}
          className="bg-canvas-soft border-t border-pine-900/8 py-16 sm:py-24 scroll-mt-16"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="rounded-3xl overflow-hidden border border-pine-900/10 grid grid-cols-1 lg:grid-cols-12">
              {/* Left Deep Pine Contact Details Panel */}
              <div className="lg:col-span-5 bg-pine-900 text-white p-7 sm:p-10 flex flex-col justify-between gap-8">
                <div>
                  <p className="text-xs font-semibold text-lime-brand">Contact Us</p>
                  <h2 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight text-mint-brand [text-wrap:balance]">
                    Let&apos;s talk about your shop setup
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-white/75">
                    Have questions about connecting your WhatsApp Business number, importing your
                    product list, or managing multiple branches? Send us a message and our team
                    will reply directly.
                  </p>

                  <div className="mt-8 pt-6 border-t border-white/15 space-y-4 text-sm">
                    <div className="flex items-start gap-3">
                      <Mail className="w-4 h-4 text-lime-brand mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs text-white/60">Email</p>
                        <a
                          href="mailto:hello@sabiai.com.ng"
                          className="font-semibold text-white hover:text-lime-brand transition-colors"
                        >
                          hello@sabiai.com.ng
                        </a>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <MessageSquare className="w-4 h-4 text-lime-brand mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs text-white/60">WhatsApp &amp; onboarding</p>
                        <p className="font-semibold text-white">Typical reply within 1 business day</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3">
                      <MapPin className="w-4 h-4 text-lime-brand mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs text-white/60">Built for Nigerian retail</p>
                        <p className="font-semibold text-white">Lagos, Nigeria</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-5 border-t border-white/15 text-xs text-white/65">
                  Already ready to start?{' '}
                  <button
                    type="button"
                    onClick={onRegister}
                    className="font-semibold text-lime-brand hover:underline underline-offset-4 cursor-pointer"
                  >
                    Create your shop account
                  </button>
                </div>
              </div>

              {/* Right Crisp White Contact Form */}
              <div className="lg:col-span-7 bg-white p-7 sm:p-10">
                {contactResult ? (
                  <div className="h-full bg-canvas-soft border border-pine-900/12 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                    <div>
                      <p className="text-xs font-semibold text-emerald-800">Message received</p>
                      <h3 className="mt-2 text-2xl font-bold text-pine-900">
                        Thanks for reaching out, {contactResult.name}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                        We received your note about{' '}
                        <span className="font-semibold text-pine-900">
                          {contactResult.topic}
                        </span>
                        . Our team will follow up with you shortly.
                      </p>

                      <div className="mt-6 bg-white border border-pine-900/10 rounded-xl p-4 flex items-center justify-between text-xs">
                        <span className="text-slate-500">Reference ID</span>
                        <span className="font-mono font-bold text-pine-900 tabular-nums">
                          {contactResult.referenceId}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={onRegister}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-pine-900 bg-lime-brand hover:bg-lime-hover rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Create your shop account
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={resetContactForm}
                        className="px-4 py-2.5 text-sm font-medium text-pine-900 bg-white border border-pine-900/15 hover:bg-canvas-soft rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Send another message
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleContactSubmit} noValidate className="space-y-4">
                    {formError && (
                      <div
                        role="alert"
                        className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm"
                      >
                        {formError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="ct-full-name"
                          className="block text-xs font-semibold text-pine-900 mb-1.5"
                        >
                          Full name
                        </label>
                        <input
                          ref={fullNameInputRef}
                          id="ct-full-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Folake Adebayo"
                          className="w-full bg-canvas-soft border border-pine-900/15 rounded-lg px-3.5 py-2.5 text-sm text-pine-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-pine-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="ct-shop-name"
                          className="block text-xs font-semibold text-pine-900 mb-1.5"
                        >
                          Shop or business name
                        </label>
                        <input
                          id="ct-shop-name"
                          type="text"
                          value={shopName}
                          onChange={(e) => setShopName(e.target.value)}
                          placeholder="e.g. Adebayo Provisions & Mart"
                          className="w-full bg-canvas-soft border border-pine-900/15 rounded-lg px-3.5 py-2.5 text-sm text-pine-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-pine-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="ct-email"
                          className="block text-xs font-semibold text-pine-900 mb-1.5"
                        >
                          Email address
                        </label>
                        <input
                          id="ct-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@yourshop.com"
                          className="w-full bg-canvas-soft border border-pine-900/15 rounded-lg px-3.5 py-2.5 text-sm text-pine-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-pine-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="ct-whatsapp"
                          className="block text-xs font-semibold text-pine-900 mb-1.5"
                        >
                          WhatsApp phone number
                        </label>
                        <input
                          id="ct-whatsapp"
                          type="tel"
                          value={whatsappNumber}
                          onChange={(e) => setWhatsappNumber(e.target.value)}
                          placeholder="+234 803 000 0000"
                          className="w-full bg-canvas-soft border border-pine-900/15 rounded-lg px-3.5 py-2.5 text-sm text-pine-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-pine-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="ct-topic"
                        className="block text-xs font-semibold text-pine-900 mb-1.5"
                      >
                        How can we help?
                      </label>
                      <select
                        id="ct-topic"
                        value={topic}
                        onChange={(e) => setTopic(e.target.value)}
                        className="w-full bg-canvas-soft border border-pine-900/15 rounded-lg px-3.5 py-2.5 text-sm text-pine-900 focus:bg-white focus:outline-none focus:border-pine-900"
                      >
                        {CONTACT_TOPICS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="ct-message"
                        className="block text-xs font-semibold text-pine-900 mb-1.5"
                      >
                        Message
                      </label>
                      <textarea
                        id="ct-message"
                        rows={4}
                        required
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Tell us about your store, how many attendants you have, or what you'd like help setting up."
                        className="w-full bg-canvas-soft border border-pine-900/15 rounded-lg px-3.5 py-2.5 text-sm text-pine-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-pine-900 resize-y"
                      />
                    </div>

                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-pine-900 bg-lime-brand hover:bg-lime-hover disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pine-900"
                      >
                        {submitting ? (
                          <>
                            <SabiSpinner size="sm" tone="pine" label="Sending message" />
                            Sending message...
                          </>
                        ) : (
                          <>
                            Send Message
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                      <p className="text-xs text-slate-500">
                        We only use your details to respond to your enquiry.
                      </p>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Deep Forest Footer Bookend */}
      <footer className="bg-pine-900 text-white/70 border-t border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-9 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <SabiWordmark light />
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span>WhatsApp inventory &amp; price assistant for retail stores</span>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-white transition-colors whitespace-nowrap">
              Features
            </a>
            <a href="#impact" className="hover:text-white transition-colors whitespace-nowrap">
              Shop impact
            </a>
            <a href="#use-cases" className="hover:text-white transition-colors whitespace-nowrap">
              Use cases
            </a>
            <a href="#contact" className="hover:text-white transition-colors whitespace-nowrap">
              Contact us
            </a>
            <button
              type="button"
              onClick={onRegister}
              className="font-semibold text-lime-brand hover:text-lime-hover transition-colors whitespace-nowrap cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
