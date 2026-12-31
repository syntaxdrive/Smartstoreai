import type {
  AuthUser,
  DashboardSnapshot,
  HealthStatusResponse,
  PendingConfirmation,
  Product,
  PurchaseRecord,
  Shop,
  StaffCountRange,
  StaffMember,
  StaffRole,
  StockAdjustmentReason,
  StockLossRecord,
  StoreCategoryOption,
  WaitlistJoinResponse,
  WaitlistSummary,
} from '../types';
import { getSupabaseAuthClient, isSupabaseAuthClientConfigured } from './supabaseAuth';

let inMemoryAuthToken: string | null = null;
const PENDING_SHOP_SETUP_KEY = 'sabi_pending_shop_setup';

export interface PendingShopSetup {
  email: string;
  shop: {
    name: string;
    location: string;
    category: string;
    whatsappNumber: string;
    ownerName: string;
    ownerPhone: string;
  };
}

function isTokenExpiringSoon(token: string, bufferSeconds = 30): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    if (typeof payload.exp !== 'number') return false;
    return payload.exp * 1000 <= Date.now() + bufferSeconds * 1000;
  } catch {
    return false;
  }
}

async function getActiveAccessToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && inMemoryAuthToken && !isTokenExpiringSoon(inMemoryAuthToken)) {
    return inMemoryAuthToken;
  }
  if (!isSupabaseAuthClientConfigured()) {
    return null;
  }
  let timeoutId: number | undefined;
  try {
    const client = getSupabaseAuthClient();
    const authPromise = forceRefresh
      ? client.auth.refreshSession()
      : client.auth.getSession();
    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutId = window.setTimeout(() => resolve(null), 2500);
    });
    const result = await Promise.race([authPromise, timeoutPromise]);
    if (!result) return null;
    let token = result.data.session?.access_token || null;
    if (!forceRefresh && token && isTokenExpiringSoon(token)) {
      const refreshed = await Promise.race([
        client.auth.refreshSession(),
        new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2500)),
      ]);
      token = refreshed?.data.session?.access_token || token;
    }
    inMemoryAuthToken = token;
    return token;
  } catch {
    return null;
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}

async function executeJsonFetch(
  url: string,
  options: RequestInit | undefined,
  token: string | null
): Promise<{ res: Response; data: Record<string, unknown> | null }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options?.headers && typeof options.headers === 'object' && !Array.isArray(options.headers)) {
    Object.assign(headers, options.headers as Record<string, string>);
  }

  const controller = new AbortController();
  const timeoutId =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), 12_000)
      : undefined;

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      signal: options?.signal ?? controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. Please try again.');
    }
    throw err;
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }

  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }
  return { res, data };
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const token = await getActiveAccessToken();
  let { res, data } = await executeJsonFetch(url, options, token);

  if (res.status === 401 && token) {
    const refreshedToken = await getActiveAccessToken(true);
    if (refreshedToken && refreshedToken !== token) {
      const retry = await executeJsonFetch(url, options, refreshedToken);
      res = retry.res;
      data = retry.data;
    }
  }

  if (!res.ok) {
    const serverMsg =
      data && typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    throw new Error(serverMsg);
  }
  if (!data) {
    throw new Error('Unexpected non-JSON response from server.');
  }
  return data as T;
}

export const api = {
  subscribeAuthChanges(callback: (event: string, signedIn: boolean) => void) {
    let active = true;
    const { data } = getSupabaseAuthClient().auth.onAuthStateChange((event, session) => {
      inMemoryAuthToken = session?.access_token || null;
      const signedIn = Boolean(session);
      // Defer outside Supabase's internal auth lock to prevent getSession()/fetch deadlocks.
      window.setTimeout(() => {
        if (active) callback(event, signedIn);
      }, 0);
    });
    return {
      unsubscribe() {
        active = false;
        data.subscription.unsubscribe();
      },
    };
  },

  async register(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ hasSession: boolean }> {
    const { data, error } = await getSupabaseAuthClient().auth.signUp({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      options: {
        data: { name: payload.name.trim() },
        emailRedirectTo: typeof window === 'undefined' ? undefined : window.location.origin,
      },
    });
    if (error) throw error;
    inMemoryAuthToken = data.session?.access_token || null;
    return { hasSession: Boolean(data.session) };
  },

  async login(payload: { email: string; password: string }): Promise<void> {
    const { data, error } = await getSupabaseAuthClient().auth.signInWithPassword({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    });
    if (error) throw error;
    if (!data.session?.access_token) {
      throw new Error('Sign-in did not create an active session. Please verify your email and try again.');
    }
    inMemoryAuthToken = data.session.access_token;
  },

  async signOut(): Promise<void> {
    const { error } = await getSupabaseAuthClient().auth.signOut();
    if (error) throw error;
    inMemoryAuthToken = null;
  },

  savePendingShopSetup(setup: PendingShopSetup): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PENDING_SHOP_SETUP_KEY, JSON.stringify(setup));
  },

  getPendingShopSetup(): PendingShopSetup | null {
    if (typeof window === 'undefined') return null;
    const value = window.localStorage.getItem(PENDING_SHOP_SETUP_KEY);
    if (!value) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      window.localStorage.removeItem(PENDING_SHOP_SETUP_KEY);
      return null;
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('email' in parsed) ||
      typeof parsed.email !== 'string' ||
      !('shop' in parsed) ||
      typeof parsed.shop !== 'object' ||
      parsed.shop === null
    ) {
      window.localStorage.removeItem(PENDING_SHOP_SETUP_KEY);
      return null;
    }
    const shop = parsed.shop as Record<string, unknown>;
    for (const key of ['name', 'location', 'category', 'whatsappNumber', 'ownerName', 'ownerPhone']) {
      if (typeof shop[key] !== 'string') {
        window.localStorage.removeItem(PENDING_SHOP_SETUP_KEY);
        return null;
      }
    }
    return {
      email: parsed.email,
      shop: {
        name: shop.name as string,
        location: shop.location as string,
        category: shop.category as string,
        whatsappNumber: shop.whatsappNumber as string,
        ownerName: shop.ownerName as string,
        ownerPhone: shop.ownerPhone as string,
      },
    };
  },

  clearPendingShopSetup(): void {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(PENDING_SHOP_SETUP_KEY);
    }
  },

  getHealth(): Promise<HealthStatusResponse> {
    return requestJson('/api/health');
  },

  getMe(): Promise<{ user: AuthUser; shops: Shop[] }> {
    return requestJson('/api/auth/me');
  },

  getWaitlistSummary(): Promise<WaitlistSummary> {
    return requestJson('/api/waitlist');
  },

  joinWaitlist(payload: {
    fullName: string;
    shopName: string;
    city: string;
    email: string;
    whatsappNumber: string;
    storeCategory: StoreCategoryOption;
    staffCountRange: StaffCountRange;
  }): Promise<WaitlistJoinResponse> {
    return requestJson('/api/waitlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitContact(payload: {
    fullName: string;
    shopName: string;
    email: string;
    whatsappNumber: string;
    topic: string;
    message: string;
  }): Promise<{
    ok: boolean;
    referenceId: string;
    receivedAt: string;
    topic: string;
  }> {
    return requestJson('/api/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getDashboard(shopId: string): Promise<DashboardSnapshot> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/dashboard`);
  },

  listShops(): Promise<{ shops: Shop[] }> {
    return requestJson('/api/shops');
  },

  createShop(payload: {
    name: string;
    location: string;
    category: string;
    whatsappNumber: string;
    ownerName: string;
    ownerPhone: string;
  }): Promise<{ shop: Shop }> {
    return requestJson('/api/shops', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateShopConfig(
    shopId: string,
    payload: Partial<
      Pick<
        Shop,
        'whatsappNumber' | 'whatsappConnected' | 'name' | 'location'
      >
    >
  ): Promise<{ shop: Shop }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/config`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  createProduct(
    shopId: string,
    payload: {
      name: string;
      packSize: string;
      sku: string;
      category: string;
      costPrice?: number;
      sellingPrice: number;
      supplierName?: string;
      stockQuantity: number;
      unit: string;
      reorderLevel: number;
      expiryDate?: string | null;
      actorName: string;
      actorRole: StaffRole;
    }
  ): Promise<{ product: Product }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/products`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  importProducts(
    shopId: string,
    payload: {
      items: Array<{
        name: string;
        packSize: string;
        sku: string;
        category: string;
        costPrice?: number;
        sellingPrice: number;
        supplierName?: string;
        stockQuantity: number;
        unit: string;
        reorderLevel: number;
        expiryDate?: string | null;
      }>;
      actorName: string;
      actorRole: StaffRole;
    }
  ): Promise<{ importedCount: number; products: Product[] }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/products/import`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateProduct(
    shopId: string,
    productId: string,
    payload: Partial<Product> & { actorName: string; actorRole: StaffRole; reason?: string }
  ): Promise<{ product: Product }> {
    return requestJson(
      `/api/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteProduct(shopId: string, productId: string): Promise<{ ok: boolean }> {
    return requestJson(
      `/api/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
      { method: 'DELETE' }
    );
  },

  dismissPriceReview(
    shopId: string,
    productId: string,
    payload: { actorName: string; actorRole: StaffRole }
  ): Promise<{ product: Product }> {
    return requestJson(
      `/api/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}/dismiss-review`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  recordPurchase(
    shopId: string,
    payload: {
      productId: string;
      supplierName: string;
      quantity: number;
      unitCost: number;
      expiryDate?: string | null;
      note?: string;
      actorName: string;
      actorRole: StaffRole;
    }
  ): Promise<{ product: Product; purchase: PurchaseRecord }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/purchases`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  recordStockLoss(
    shopId: string,
    payload: {
      productId: string;
      quantityDelta: number;
      reason: StockAdjustmentReason;
      note?: string;
      actorName: string;
      actorRole: StaffRole;
    }
  ): Promise<{ product: Product; loss?: StockLossRecord }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/stock-loss`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitStockCount(
    shopId: string,
    payload: {
      counts: Array<{ productId: string; countedQuantity: number }>;
      actorName: string;
      actorRole: StaffRole;
    }
  ): Promise<{
    adjustedCount: number;
    totalVarianceUnits: number;
    totalShrinkageValue: number;
    variances: Array<{
      productId: string;
      productName: string;
      expected: number;
      counted: number;
      variance: number;
      costImpact: number;
    }>;
  }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/stock-count`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  markNotificationsRead(shopId: string): Promise<{ ok: boolean }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/notifications/read`, {
      method: 'POST',
    });
  },

  addStaff(
    shopId: string,
    payload: { name: string; phone: string; role: StaffRole; actorName: string }
  ): Promise<{ member: StaffMember }> {
    return requestJson(`/api/shops/${encodeURIComponent(shopId)}/staff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateStaff(
    shopId: string,
    staffId: string,
    payload: { role?: StaffRole; active?: boolean; name?: string; phone?: string; actorName: string }
  ): Promise<{ member: StaffMember }> {
    return requestJson(
      `/api/shops/${encodeURIComponent(shopId)}/staff/${encodeURIComponent(staffId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  sendWhatsAppMessage(payload: {
    messageId: string;
    shopId: string;
    toBusinessPhone: string;
    fromPhone: string;
    messageText: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    selectedProductId?: string;
    confirmedAction?: PendingConfirmation;
  }) {
    return requestJson<{
      status: 'ok' | 'duplicate' | 'error';
      replyText: string;
      senderName?: string;
      senderRole?: StaffRole | 'external';
      accessDenied?: boolean;
      options?: Array<{
        productId: string;
        label: string;
        packSize: string;
        sellingPrice: number;
        stockQuantity: number;
        unit: string;
      }>;
      pendingConfirmation?: PendingConfirmation;
      mutatedDatabase?: boolean;
      parsedIntent?: Record<string, unknown>;
    }>('/api/whatsapp/webhook', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  sendWhatsAppVoice(payload: {
    messageId: string;
    shopId: string;
    fromPhone: string;
    audioBase64: string;
    mimeType: string;
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  }) {
    return requestJson<{
      status: 'ok' | 'duplicate' | 'error';
      replyText: string;
      transcript: string;
      senderName?: string;
      senderRole?: StaffRole | 'external';
      accessDenied?: boolean;
      options?: Array<{
        productId: string;
        label: string;
        packSize: string;
        sellingPrice: number;
        stockQuantity: number;
        unit: string;
      }>;
      pendingConfirmation?: PendingConfirmation;
      mutatedDatabase?: boolean;
      parsedIntent?: Record<string, unknown>;
    }>('/api/whatsapp/voice', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
