import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseClient.ts';
import { syncWaitlistExcelFile } from './waitlistExcel.ts';
import type { ChatHistoryTurn } from './ai.ts';
import type {
  ActivityLog,
  PendingConfirmation,
  Product,
  PurchaseRecord,
  Shop,
  StaffCountRange,
  StaffMember,
  StaffNotification,
  StaffRole,
  StockAdjustmentReason,
  StockLossRecord,
  StoreCategoryOption,
  SubscriptionPlanId,
  WaitlistEntry,
  WaitlistJoinResponse,
  WaitlistSummary,
  WhatsAppCandidateOption,
} from '../src/types.ts';

export class WhatsAppConnectionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WhatsAppConnectionConflictError';
  }
}

export interface WhatsAppThreadState {
  threadKey: string;
  shopId: string;
  phone: string;
  history: ChatHistoryTurn[];
  pendingConfirmation: PendingConfirmation | null;
  pendingOptions: WhatsAppCandidateOption[];
  updatedAt: string;
}

interface DatabaseState {
  shops: Shop[];
  products: Product[];
  staff: StaffMember[];
  activities: ActivityLog[];
  purchases: PurchaseRecord[];
  stockLosses: StockLossRecord[];
  notifications: StaffNotification[];
  processedMessageIds: string[];
  waitlist: WaitlistEntry[];
  whatsappThreads: Record<string, WhatsAppThreadState>;
}

const DATA_DIR =
  process.env.VERCEL || process.env.VERCEL_ENV
    ? '/tmp/smartstore-data'
    : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'smartstore.db.json');

export function normalizePhoneDisplay(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

export function canonicalPhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('0')) {
    return `234${digits.slice(1)}`;
  }
  return digits;
}

function createEmptyState(): DatabaseState {
  return {
    shops: [],
    products: [],
    staff: [],
    activities: [],
    purchases: [],
    stockLosses: [],
    notifications: [],
    processedMessageIds: [],
    waitlist: [],
    whatsappThreads: {},
  };
}

function migrateProduct(
  p: Partial<Product> &
    Pick<
      Product,
      'id' | 'shopId' | 'name' | 'sellingPrice' | 'stockQuantity' | 'unit' | 'reorderLevel' | 'updatedAt' | 'updatedBy'
    >
): Product {
  return {
    id: p.id,
    shopId: p.shopId,
    name: p.name,
    packSize: p.packSize || 'Standard',
    sku: p.sku || 'SKU',
    category: p.category || 'General',
    costPrice: typeof p.costPrice === 'number' ? p.costPrice : Math.round(p.sellingPrice * 0.84),
    sellingPrice: p.sellingPrice,
    previousSellingPrice: p.previousSellingPrice ?? null,
    lastPriceUpdateAt: p.lastPriceUpdateAt || p.updatedAt,
    supplierName: p.supplierName || 'General Distributor',
    stockQuantity: p.stockQuantity,
    unit: p.unit,
    reorderLevel: p.reorderLevel,
    expiryDate: p.expiryDate ?? null,
    priceReviewFlag: Boolean(p.priceReviewFlag),
    priceReviewReason: p.priceReviewReason,
    updatedAt: p.updatedAt,
    updatedBy: p.updatedBy,
  };
}

// ---------- Supabase Row Mappers ----------
function rowToShop(row: Record<string, unknown>): Shop {
  return {
    id: String(row.id),
    ownerUserId: row.owner_user_id ? String(row.owner_user_id) : null,
    isDemo: Boolean(row.is_demo),
    name: String(row.name),
    location: String(row.location),
    category: String(row.category || 'Supermarket & Provisions'),
    whatsappNumber: String(row.whatsapp_number),
    whatsappPhoneNumberId: row.whatsapp_phone_number_id
      ? String(row.whatsapp_phone_number_id)
      : null,
    whatsappBusinessAccountId: row.whatsapp_business_account_id
      ? String(row.whatsapp_business_account_id)
      : null,
    whatsappProvider:
      row.whatsapp_provider === 'meta' || row.whatsapp_provider === 'twilio'
        ? row.whatsapp_provider
        : null,
    whatsappConnectionStatus:
      row.whatsapp_connection_status === 'pending' ||
      row.whatsapp_connection_status === 'connected'
        ? row.whatsapp_connection_status
        : 'not_connected',
    whatsappConnected: row.whatsapp_connected !== false,
    planId: (String(row.plan_id || 'starter') as SubscriptionPlanId),
    createdAt: String(row.created_at),
  };
}

function shopToRow(shop: Shop) {
  return {
    id: shop.id,
    owner_user_id: shop.ownerUserId ?? null,
    is_demo: Boolean(shop.isDemo),
    name: shop.name,
    location: shop.location,
    category: shop.category,
    whatsapp_number: shop.whatsappNumber,
    whatsapp_phone_number_id: shop.whatsappPhoneNumberId ?? null,
    whatsapp_business_account_id: shop.whatsappBusinessAccountId ?? null,
    whatsapp_provider: shop.whatsappProvider ?? null,
    whatsapp_connection_status: shop.whatsappConnectionStatus ?? 'not_connected',
    whatsapp_connected: shop.whatsappConnected,
    plan_id: shop.planId,
    created_at: shop.createdAt,
  };
}

function rowToProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    name: String(row.name),
    packSize: String(row.pack_size),
    sku: String(row.sku),
    category: String(row.category || 'General'),
    costPrice: Number(row.cost_price ?? 0),
    sellingPrice: Number(row.selling_price ?? 0),
    previousSellingPrice:
      row.previous_selling_price !== null && row.previous_selling_price !== undefined
        ? Number(row.previous_selling_price)
        : null,
    lastPriceUpdateAt: String(row.last_price_update_at),
    supplierName: String(row.supplier_name || 'General Distributor'),
    stockQuantity: Number(row.stock_quantity ?? 0),
    unit: String(row.unit || 'units'),
    reorderLevel: Number(row.reorder_level ?? 5),
    expiryDate: row.expiry_date ? String(row.expiry_date) : null,
    priceReviewFlag: Boolean(row.price_review_flag),
    priceReviewReason: row.price_review_reason ? String(row.price_review_reason) : undefined,
    updatedAt: String(row.updated_at),
    updatedBy: String(row.updated_by),
  };
}

function productToRow(p: Product) {
  return {
    id: p.id,
    shop_id: p.shopId,
    name: p.name,
    pack_size: p.packSize,
    sku: p.sku,
    category: p.category,
    cost_price: p.costPrice,
    selling_price: p.sellingPrice,
    previous_selling_price: p.previousSellingPrice,
    last_price_update_at: p.lastPriceUpdateAt,
    supplier_name: p.supplierName,
    stock_quantity: p.stockQuantity,
    unit: p.unit,
    reorder_level: p.reorderLevel,
    expiry_date: p.expiryDate,
    price_review_flag: p.priceReviewFlag,
    price_review_reason: p.priceReviewReason ?? null,
    updated_at: p.updatedAt,
    updated_by: p.updatedBy,
  };
}

function rowToStaff(row: Record<string, unknown>): StaffMember {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    name: String(row.name),
    phone: String(row.phone),
    role: String(row.role) as StaffRole,
    active: row.active !== false,
    createdAt: String(row.created_at),
  };
}

function staffToRow(m: StaffMember) {
  return {
    id: m.id,
    shop_id: m.shopId,
    name: m.name,
    phone: m.phone,
    role: m.role,
    active: m.active,
    created_at: m.createdAt,
  };
}

function rowToPurchase(row: Record<string, unknown>): PurchaseRecord {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    productId: String(row.product_id),
    productName: String(row.product_name),
    supplierName: String(row.supplier_name),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    unitCost: Number(row.unit_cost),
    previousCostPrice: Number(row.previous_cost_price),
    totalCost: Number(row.total_cost),
    costIncreased: Boolean(row.cost_increased),
    note: row.note ? String(row.note) : undefined,
    recordedBy: String(row.recorded_by),
    createdAt: String(row.created_at),
  };
}

function purchaseToRow(p: PurchaseRecord) {
  return {
    id: p.id,
    shop_id: p.shopId,
    product_id: p.productId,
    product_name: p.productName,
    supplier_name: p.supplierName,
    quantity: p.quantity,
    unit: p.unit,
    unit_cost: p.unitCost,
    previous_cost_price: p.previousCostPrice,
    total_cost: p.totalCost,
    cost_increased: p.costIncreased,
    note: p.note ?? null,
    recorded_by: p.recordedBy,
    created_at: p.createdAt,
  };
}

function rowToLoss(row: Record<string, unknown>): StockLossRecord {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    productId: String(row.product_id),
    productName: String(row.product_name),
    lossType: String(row.loss_type) as StockLossRecord['lossType'],
    quantity: Number(row.quantity),
    unit: String(row.unit),
    unitCost: Number(row.unit_cost),
    estimatedLossValue: Number(row.estimated_loss_value),
    reason: String(row.reason),
    recordedBy: String(row.recorded_by),
    createdAt: String(row.created_at),
  };
}

function lossToRow(l: StockLossRecord) {
  return {
    id: l.id,
    shop_id: l.shopId,
    product_id: l.productId,
    product_name: l.productName,
    loss_type: l.lossType,
    quantity: l.quantity,
    unit: l.unit,
    unit_cost: l.unitCost,
    estimated_loss_value: l.estimatedLossValue,
    reason: l.reason,
    recorded_by: l.recordedBy,
    created_at: l.createdAt,
  };
}

function rowToNotification(row: Record<string, unknown>): StaffNotification {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    type: String(row.type) as StaffNotification['type'],
    title: String(row.title),
    message: String(row.message),
    actorName: String(row.actor_name),
    read: Boolean(row.read),
    createdAt: String(row.created_at),
  };
}

function notificationToRow(n: StaffNotification) {
  return {
    id: n.id,
    shop_id: n.shopId,
    type: n.type,
    title: n.title,
    message: n.message,
    actor_name: n.actorName,
    read: n.read,
    created_at: n.createdAt,
  };
}

function rowToActivity(row: Record<string, unknown>): ActivityLog {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    type: String(row.type) as ActivityLog['type'],
    actorName: String(row.actor_name),
    actorRole: String(row.actor_role) as ActivityLog['actorRole'],
    actorPhone: row.actor_phone ? String(row.actor_phone) : undefined,
    productId: row.product_id ? String(row.product_id) : undefined,
    productName: row.product_name ? String(row.product_name) : undefined,
    summary: String(row.summary),
    detail: row.detail ? String(row.detail) : undefined,
    channel: (String(row.channel || 'dashboard') as 'dashboard' | 'whatsapp'),
    createdAt: String(row.created_at),
  };
}

function activityToRow(a: ActivityLog) {
  return {
    id: a.id,
    shop_id: a.shopId,
    type: a.type,
    actor_name: a.actorName,
    actor_role: a.actorRole,
    actor_phone: a.actorPhone ?? null,
    product_id: a.productId ?? null,
    product_name: a.productName ?? null,
    summary: a.summary,
    detail: a.detail ?? null,
    channel: a.channel,
    created_at: a.createdAt,
  };
}

function rowToWaitlist(row: Record<string, unknown>): WaitlistEntry {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    shopName: String(row.shop_name),
    city: String(row.city),
    email: String(row.email || ''),
    whatsappNumber: String(row.whatsapp_number || ''),
    storeCategory: String(row.store_category || 'Supermarket') as StoreCategoryOption,
    staffCountRange: String(row.staff_count_range || '1-3') as StaffCountRange,
    createdAt: String(row.created_at),
  };
}

class SmartStoreRepository {
  private state: DatabaseState;
  private supabaseReadyPromise: Promise<boolean> | null = null;
  private supabaseReady = false;
  private supabaseIssue: string | null = null;

  constructor() {
    this.state = this.loadLocal();
    void syncWaitlistExcelFile(this.state.waitlist);
  }

  private loadLocal(): DatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<DatabaseState>;
        if (parsed && Array.isArray(parsed.shops) && Array.isArray(parsed.products)) {
          const empty = createEmptyState();
          return {
            shops: parsed.shops.map((s) => ({
              ...s,
              ownerUserId: s.ownerUserId ?? null,
              whatsappPhoneNumberId: s.whatsappPhoneNumberId ?? null,
              whatsappBusinessAccountId: s.whatsappBusinessAccountId ?? null,
              whatsappProvider: s.whatsappProvider ?? null,
              whatsappConnectionStatus: s.whatsappConnectionStatus ?? 'not_connected',
            })),
            products: parsed.products.map((p) => migrateProduct(p)),
            staff: parsed.staff || empty.staff,
            activities: parsed.activities || empty.activities,
            purchases: parsed.purchases || empty.purchases,
            stockLosses: parsed.stockLosses || empty.stockLosses,
            notifications: parsed.notifications || empty.notifications,
            processedMessageIds: parsed.processedMessageIds || empty.processedMessageIds,
            waitlist: Array.isArray(parsed.waitlist) ? parsed.waitlist : empty.waitlist,
            whatsappThreads: parsed.whatsappThreads || empty.whatsappThreads,
          };
        }
      }
    } catch (err) {
      console.error('Failed to load local store file:', err);
    }
    return createEmptyState();
  }

  private persistLocal(nextState: DatabaseState = this.state): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmpFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(nextState, null, 2), 'utf-8');
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      console.warn('Could not persist local state to disk (continuing in-memory):', err);
    }
  }

  private async ensureSupabaseReady(): Promise<boolean> {
    const sb = getSupabaseAdmin();
    if (!sb) {
      this.supabaseReady = false;
      this.supabaseIssue = null;
      return false;
    }
    if (this.supabaseReady) {
      return true;
    }
    if (this.supabaseReadyPromise) {
      return this.supabaseReadyPromise;
    }

    this.supabaseReadyPromise = (async () => {
      const { error } = await sb
        .from('shops')
        .select('id,whatsapp_provider,whatsapp_connection_status')
        .limit(1);

      if (error) {
        this.supabaseIssue = `Supabase schema not ready (${error.message}). Run supabase/schema.sql in Supabase SQL Editor.`;
        console.warn(this.supabaseIssue);
        return false;
      }

      this.supabaseReady = true;
      this.supabaseIssue = null;
      return true;
    })()
      .catch((err) => {
        this.supabaseIssue = err instanceof Error ? err.message : 'Supabase connection failed.';
        console.warn('Supabase connection check failed:', this.supabaseIssue);
        return false;
      })
      .finally(() => {
        this.supabaseReadyPromise = null;
      });

    return this.supabaseReadyPromise;
  }

  private async getActiveSupabase(): Promise<SupabaseClient | null> {
    const sb = getSupabaseAdmin();
    const hosted = Boolean(
      process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.NODE_ENV === 'production'
    );
    if (!sb) {
      if (hosted) {
        throw new Error('Supabase is required for hosted use. Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
      }
      return null;
    }
    const ready = await this.ensureSupabaseReady();
    if (!ready && hosted) {
      throw new Error(this.supabaseIssue || 'Supabase is not ready.');
    }
    return ready ? sb : null;
  }

  public async getDatabaseStatus(): Promise<{
    mode: 'supabase' | 'local' | 'unavailable';
    configured: boolean;
    issue: string | null;
  }> {
    const configured = isSupabaseConfigured();
    if (!configured) {
      const hosted = Boolean(
        process.env.VERCEL ||
        process.env.VERCEL_ENV ||
        process.env.NODE_ENV === 'production'
      );
      return {
        mode: hosted ? 'unavailable' : 'local',
        configured: false,
        issue: hosted ? 'Configure Supabase before accepting live shop data.' : null,
      };
    }
    const ready = await this.ensureSupabaseReady();
    const hosted = Boolean(
      process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.NODE_ENV === 'production'
    );
    return {
      mode: ready ? 'supabase' : hosted ? 'unavailable' : 'local',
      configured: true,
      issue: this.supabaseIssue,
    };
  }

  public normalizePhone(phone: string): string {
    return normalizePhoneDisplay(phone);
  }

  // ---------- Shops ----------
  public async getAccessibleShops(userId?: string): Promise<Shop[]> {
    const sb = await this.getActiveSupabase();
    let shops: Shop[];

    if (sb) {
      const { data, error } = await sb
        .from('shops')
        .select('*')
        .order('created_at', { ascending: true });
      if (error) throw new Error(`Could not load shops: ${error.message}`);
      shops = (data || []).map((r) => rowToShop(r as Record<string, unknown>));
    } else {
      shops = [...this.state.shops];
    }

    if (!userId) return [];
    return shops.filter((shop) => shop.ownerUserId === userId);
  }

  public async getShopById(shopId: string): Promise<Shop | undefined> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('shops')
        .select('*')
        .eq('id', shopId)
        .maybeSingle();
      if (error) throw new Error(`Could not load shop: ${error.message}`);
      return data ? rowToShop(data as Record<string, unknown>) : undefined;
    }
    return this.state.shops.find((s) => s.id === shopId);
  }

  public async getShopByWhatsappIdentity(params: {
    shopId?: string;
    phoneNumberId?: string;
    toBusinessPhone?: string;
    fromPhone?: string;
  }): Promise<Shop | undefined> {
    if (params.shopId) {
      return this.getShopById(params.shopId);
    }

    const sb = await this.getActiveSupabase();
    let shops: Shop[];
    if (sb) {
      const { data } = await sb.from('shops').select('*');
      shops = (data || []).map((r) => rowToShop(r as Record<string, unknown>));
    } else {
      shops = this.state.shops;
    }
    shops = shops.filter((shop) => !shop.isDemo && Boolean(shop.ownerUserId));

    if (params.phoneNumberId) {
      const byPid = shops.find(
        (s) =>
          s.whatsappPhoneNumberId === params.phoneNumberId &&
          s.whatsappConnectionStatus === 'connected'
      );
      if (byPid) return byPid;
    }

    if (params.toBusinessPhone) {
      const targetKey = canonicalPhoneKey(params.toBusinessPhone);
      const byPhone = shops.find(
        (s) =>
          canonicalPhoneKey(s.whatsappNumber) === targetKey &&
          s.whatsappConnectionStatus === 'connected'
      );
      if (byPhone) return byPhone;
    }

    // A supplied business identity must resolve exactly; never route it by sender alone.
    if (params.phoneNumberId || params.toBusinessPhone) return undefined;

    // Fallback 2: Shared Twilio Sandbox routing — match the sender's registered staff phone to their shop
    if (params.fromPhone) {
      const fromKey = canonicalPhoneKey(params.fromPhone);
      if (fromKey) {
        let allStaff: StaffMember[];
        if (sb) {
          const { data: staffRows } = await sb.from('staff').select('*');
          allStaff = (staffRows || []).map((r) => rowToStaff(r as Record<string, unknown>));
        } else {
          allStaff = this.state.staff;
        }

        const matchingShopIds = new Set(
          allStaff
            .filter((m) => m.active && canonicalPhoneKey(m.phone) === fromKey)
            .map((m) => m.shopId)
        );

        const matchingShops = shops.filter((s) => matchingShopIds.has(s.id));
        if (matchingShops.length > 0) {
          matchingShops.sort((a, b) => {
            return (b.whatsappConnected ? 1 : 0) - (a.whatsappConnected ? 1 : 0);
          });
          return matchingShops[0];
        }
      }
    }

    return undefined;
  }

  public async createShop(input: {
    ownerUserId: string;
    name: string;
    location: string;
    category: string;
    whatsappNumber: string;
    ownerName: string;
    ownerPhone: string;
    planId: SubscriptionPlanId;
  }): Promise<Shop> {
    const id = `shop_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const shop: Shop = {
      id,
      ownerUserId: input.ownerUserId,
      isDemo: false,
      name: input.name.trim(),
      location: input.location.trim(),
      category: input.category.trim() || 'Supermarket & Provisions',
      whatsappNumber: input.whatsappNumber.trim(),
      whatsappPhoneNumberId: null,
      whatsappBusinessAccountId: null,
      whatsappProvider: null,
      whatsappConnectionStatus: 'not_connected',
      whatsappConnected: false,
      planId: input.planId || 'starter',
      createdAt: now,
    };

    const owner: StaffMember = {
      id: `staff_${crypto.randomUUID().slice(0, 8)}`,
      shopId: id,
      name: input.ownerName.trim(),
      phone: normalizePhoneDisplay(input.ownerPhone),
      role: 'owner',
      active: true,
      createdAt: now,
    };

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId: id,
      type: 'staff_updated',
      actorName: owner.name,
      actorRole: 'owner',
      summary: `Created shop account "${shop.name}"`,
      detail: `Connected WhatsApp Business number ${shop.whatsappNumber}`,
      channel: 'dashboard',
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      const { error: shopError } = await sb.from('shops').insert(shopToRow(shop));
      if (shopError) throw new Error(`Could not create shop: ${shopError.message}`);

      const { error: staffError } = await sb.from('staff').insert(staffToRow(owner));
      if (staffError) {
        await sb.from('shops').delete().eq('id', id);
        throw new Error(`Could not create shop owner access: ${staffError.message}`);
      }

      const { error: activityError } = await sb
        .from('activities')
        .insert(activityToRow(activity));
      if (activityError) {
        await sb.from('staff').delete().eq('id', owner.id).eq('shop_id', id);
        await sb.from('shops').delete().eq('id', id);
        throw new Error(`Could not finish shop setup: ${activityError.message}`);
      }
    } else {
      this.state.shops.push(shop);
      this.state.staff.push(owner);
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return shop;
  }

  public async updateShopConfig(
    shopId: string,
    patch: Partial<
      Pick<
        Shop,
        'whatsappNumber' | 'whatsappConnected' | 'planId' | 'name' | 'location'
      >
    >
  ): Promise<Shop | undefined> {
    const shop = await this.getShopById(shopId);
    if (!shop) return undefined;

    if (typeof patch.name === 'string' && patch.name.trim()) shop.name = patch.name.trim();
    if (typeof patch.location === 'string' && patch.location.trim()) shop.location = patch.location.trim();
    if (typeof patch.whatsappNumber === 'string' && patch.whatsappNumber.trim()) {
      shop.whatsappNumber = patch.whatsappNumber.trim();
    }
    if (typeof patch.whatsappConnected === 'boolean') {
      shop.whatsappConnected = patch.whatsappConnected;
    }
    if (patch.planId) {
      shop.planId = patch.planId;
    }

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('shops').update(shopToRow(shop)).eq('id', shopId);
    } else {
      const idx = this.state.shops.findIndex((s) => s.id === shopId);
      if (idx !== -1) this.state.shops[idx] = shop;
      this.persistLocal();
    }
    return shop;
  }

  public async updateWhatsAppConnection(
    shopId: string,
    connection: {
      provider: 'meta' | 'twilio' | null;
      status: 'not_connected' | 'pending' | 'connected';
      phoneNumberId?: string | null;
      businessAccountId?: string | null;
      businessPhoneNumber?: string | null;
    }
  ): Promise<Shop | undefined> {
    const shop = await this.getShopById(shopId);
    if (!shop) return undefined;

    const sb = await this.getActiveSupabase();
    if (
      sb &&
      connection.status === 'connected' &&
      connection.phoneNumberId
    ) {
      const { data, error } = await sb
        .from('shops')
        .select('id')
        .eq('whatsapp_phone_number_id', connection.phoneNumberId)
        .neq('id', shopId)
        .maybeSingle();
      if (error) throw new Error(`Could not check WhatsApp number ownership: ${error.message}`);
      if (data) {
        throw new WhatsAppConnectionConflictError(
          'This WhatsApp Phone Number ID is already linked to another shop.'
        );
      }
    }

    shop.whatsappProvider = connection.provider;
    shop.whatsappConnectionStatus = connection.status;
    if (connection.status === 'connected') {
      shop.whatsappPhoneNumberId = connection.phoneNumberId || null;
      shop.whatsappBusinessAccountId = connection.businessAccountId || null;
      if (connection.businessPhoneNumber) {
        shop.whatsappNumber = normalizePhoneDisplay(connection.businessPhoneNumber);
      }
    } else {
      shop.whatsappPhoneNumberId = null;
      shop.whatsappBusinessAccountId = null;
      shop.whatsappConnected = false;
    }

    if (sb) {
      const { error } = await sb.from('shops').update(shopToRow(shop)).eq('id', shopId);
      if (error) throw new Error(`Could not update WhatsApp connection: ${error.message}`);
    } else {
      const index = this.state.shops.findIndex((entry) => entry.id === shopId);
      if (index !== -1) this.state.shops[index] = shop;
      this.persistLocal();
    }
    return shop;
  }

  // ---------- Products ----------
  public async getProductsForShop(shopId: string): Promise<Product[]> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('products')
        .select('*')
        .eq('shop_id', shopId)
        .order('name', { ascending: true });
      if (error) throw new Error(`Could not load products: ${error.message}`);
      return (data || []).map((r) => rowToProduct(r as Record<string, unknown>));
    }
    return this.state.products
      .filter((p) => p.shopId === shopId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  public async getProductInShop(shopId: string, productId: string): Promise<Product | undefined> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data } = await sb
        .from('products')
        .select('*')
        .eq('shop_id', shopId)
        .eq('id', productId)
        .maybeSingle();
      return data ? rowToProduct(data as Record<string, unknown>) : undefined;
    }
    return this.state.products.find((p) => p.shopId === shopId && p.id === productId);
  }

  public async createProduct(
    shopId: string,
    input: {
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
      channel?: 'dashboard' | 'whatsapp';
    }
  ): Promise<Product> {
    const now = new Date().toISOString();
    const channel = input.channel || 'dashboard';
    const selling = Math.max(0, Number(input.sellingPrice));
    const cost =
      input.costPrice !== undefined && !Number.isNaN(Number(input.costPrice))
        ? Math.max(0, Number(input.costPrice))
        : Math.round(selling * 0.85);

    const product: Product = {
      id: `prod_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      name: input.name.trim(),
      packSize: input.packSize.trim(),
      sku: input.sku.trim().toUpperCase(),
      category: input.category.trim() || 'General',
      costPrice: cost,
      sellingPrice: selling,
      previousSellingPrice: null,
      lastPriceUpdateAt: now,
      supplierName: input.supplierName?.trim() || 'General Distributor',
      stockQuantity: Math.max(0, Math.floor(Number(input.stockQuantity))),
      unit: input.unit.trim() || 'units',
      reorderLevel: Math.max(0, Math.floor(Number(input.reorderLevel))),
      expiryDate: input.expiryDate || null,
      priceReviewFlag: false,
      updatedAt: now,
      updatedBy: input.actorName,
    };

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'product_added',
      actorName: input.actorName,
      actorRole: input.actorRole,
      productId: product.id,
      productName: `${product.name} (${product.packSize})`,
      summary: `Added ${product.name} (${product.packSize}) at ₦${product.sellingPrice.toLocaleString('en-NG')}`,
      detail: `Cost ₦${product.costPrice.toLocaleString('en-NG')} · Stock ${product.stockQuantity} ${product.unit}`,
      channel,
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('products').insert(productToRow(product));
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      this.state.products.push(product);
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return product;
  }

  public async bulkImportProducts(
    shopId: string,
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
    }>,
    actorName: string,
    actorRole: StaffRole
  ): Promise<Product[]> {
    const now = new Date().toISOString();
    const created: Product[] = [];
    for (const item of items) {
      if (!item.name?.trim()) continue;
      const selling = Math.max(0, Number(item.sellingPrice) || 0);
      const cost =
        item.costPrice !== undefined && !Number.isNaN(Number(item.costPrice))
          ? Math.max(0, Number(item.costPrice))
          : Math.round(selling * 0.85);
      created.push({
        id: `prod_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        name: item.name.trim(),
        packSize: item.packSize?.trim() || 'Standard',
        sku: (item.sku?.trim() || `SKU-${crypto.randomUUID().slice(0, 5)}`).toUpperCase(),
        category: item.category?.trim() || 'General',
        costPrice: cost,
        sellingPrice: selling,
        previousSellingPrice: null,
        lastPriceUpdateAt: now,
        supplierName: item.supplierName?.trim() || 'General Distributor',
        stockQuantity: Math.max(0, Math.floor(Number(item.stockQuantity) || 0)),
        unit: item.unit?.trim() || 'units',
        reorderLevel: Math.max(0, Math.floor(Number(item.reorderLevel) || 5)),
        expiryDate: item.expiryDate || null,
        priceReviewFlag: false,
        updatedAt: now,
        updatedBy: actorName,
      });
    }

    if (created.length === 0) return created;

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'product_added',
      actorName,
      actorRole,
      summary: `Imported ${created.length} products via CSV`,
      detail: created.slice(0, 3).map((p) => p.name).join(', ') + (created.length > 3 ? '...' : ''),
      channel: 'dashboard',
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('products').insert(created.map(productToRow));
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      this.state.products.push(...created);
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return created;
  }

  public async updateProduct(
    shopId: string,
    productId: string,
    patch: {
      name?: string;
      packSize?: string;
      sku?: string;
      category?: string;
      costPrice?: number;
      sellingPrice?: number;
      supplierName?: string;
      stockQuantity?: number;
      unit?: string;
      reorderLevel?: number;
      expiryDate?: string | null;
      actorName: string;
      actorRole: StaffRole;
      channel?: 'dashboard' | 'whatsapp';
      reason?: string;
    }
  ): Promise<Product | undefined> {
    const product = await this.getProductInShop(shopId, productId);
    if (!product) return undefined;

    const now = new Date().toISOString();
    const oldPrice = product.sellingPrice;
    const oldCost = product.costPrice;
    const oldStock = product.stockQuantity;
    const channel = patch.channel || 'dashboard';

    if (typeof patch.name === 'string' && patch.name.trim()) product.name = patch.name.trim();
    if (typeof patch.packSize === 'string' && patch.packSize.trim()) product.packSize = patch.packSize.trim();
    if (typeof patch.sku === 'string' && patch.sku.trim()) product.sku = patch.sku.trim().toUpperCase();
    if (typeof patch.category === 'string' && patch.category.trim()) product.category = patch.category.trim();
    if (typeof patch.supplierName === 'string' && patch.supplierName.trim()) {
      product.supplierName = patch.supplierName.trim();
    }
    if (typeof patch.unit === 'string' && patch.unit.trim()) product.unit = patch.unit.trim();
    if (typeof patch.reorderLevel === 'number' && !Number.isNaN(patch.reorderLevel)) {
      product.reorderLevel = Math.max(0, Math.floor(patch.reorderLevel));
    }
    if (patch.expiryDate !== undefined) {
      product.expiryDate = patch.expiryDate || null;
    }
    if (typeof patch.costPrice === 'number' && !Number.isNaN(patch.costPrice)) {
      product.costPrice = Math.max(0, patch.costPrice);
    }
    if (typeof patch.sellingPrice === 'number' && !Number.isNaN(patch.sellingPrice)) {
      product.sellingPrice = Math.max(0, patch.sellingPrice);
    }
    if (typeof patch.stockQuantity === 'number' && !Number.isNaN(patch.stockQuantity)) {
      product.stockQuantity = Math.max(0, Math.floor(patch.stockQuantity));
    }

    product.updatedAt = now;
    product.updatedBy = patch.actorName;

    if (product.costPrice > oldCost && product.sellingPrice === oldPrice) {
      product.priceReviewFlag = true;
      product.priceReviewReason = `Cost price rose from ₦${oldCost.toLocaleString('en-NG')} to ₦${product.costPrice.toLocaleString('en-NG')}`;
    }

    const newActivities: ActivityLog[] = [];
    const newNotifications: StaffNotification[] = [];

    if (product.sellingPrice !== oldPrice) {
      product.previousSellingPrice = oldPrice;
      product.lastPriceUpdateAt = now;
      product.priceReviewFlag = false;
      product.priceReviewReason = undefined;

      newActivities.push({
        id: `act_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        type: 'price_change',
        actorName: patch.actorName,
        actorRole: patch.actorRole,
        productId: product.id,
        productName: `${product.name} (${product.packSize})`,
        summary: `Updated selling price from ₦${oldPrice.toLocaleString('en-NG')} to ₦${product.sellingPrice.toLocaleString('en-NG')}`,
        detail: patch.reason || `Updated via ${channel === 'whatsapp' ? 'WhatsApp' : 'Owner Dashboard'}`,
        channel,
        createdAt: now,
      });

      newNotifications.push({
        id: `notif_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        type: 'price_change',
        title: `Price updated: ${product.name} (${product.packSize})`,
        message: `${patch.actorName} changed selling price from ₦${oldPrice.toLocaleString('en-NG')} to ₦${product.sellingPrice.toLocaleString('en-NG')}. Synced immediately to staff WhatsApp.`,
        actorName: patch.actorName,
        read: false,
        createdAt: now,
      });
    }

    if (product.stockQuantity !== oldStock) {
      const diff = product.stockQuantity - oldStock;
      const verb = diff > 0 ? `Added ${diff}` : `Deducted ${Math.abs(diff)}`;
      newActivities.push({
        id: `act_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        type: 'stock_adjustment',
        actorName: patch.actorName,
        actorRole: patch.actorRole,
        productId: product.id,
        productName: `${product.name} (${product.packSize})`,
        summary: `${verb} ${product.unit} · Stock ${oldStock} → ${product.stockQuantity} ${product.unit}`,
        detail:
          patch.reason ||
          (product.stockQuantity <= product.reorderLevel
            ? `Low-stock alert (reorder level: ${product.reorderLevel} ${product.unit})`
            : `Updated via ${channel === 'whatsapp' ? 'WhatsApp' : 'Owner Dashboard'}`),
        channel,
        createdAt: now,
      });
    }

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('products').update(productToRow(product)).eq('id', product.id).eq('shop_id', shopId);
      if (newActivities.length > 0) {
        await sb.from('activities').insert(newActivities.map(activityToRow));
      }
      if (newNotifications.length > 0) {
        await sb.from('staff_notifications').insert(newNotifications.map(notificationToRow));
      }
    } else {
      const idx = this.state.products.findIndex((p) => p.id === product.id && p.shopId === shopId);
      if (idx !== -1) this.state.products[idx] = product;
      this.state.activities.unshift(...newActivities);
      this.state.notifications.unshift(...newNotifications);
      this.persistLocal();
    }

    return product;
  }

  public async dismissPriceReview(
    shopId: string,
    productId: string,
    actorName: string,
    actorRole: StaffRole
  ): Promise<Product | undefined> {
    const product = await this.getProductInShop(shopId, productId);
    if (!product) return undefined;

    const now = new Date().toISOString();
    product.priceReviewFlag = false;
    product.priceReviewReason = undefined;
    product.lastPriceUpdateAt = now;
    product.updatedAt = now;
    product.updatedBy = actorName;

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'price_change',
      actorName,
      actorRole,
      productId: product.id,
      productName: `${product.name} (${product.packSize})`,
      summary: `Reviewed price for ${product.name} (kept ₦${product.sellingPrice.toLocaleString('en-NG')})`,
      channel: 'dashboard',
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('products').update(productToRow(product)).eq('id', product.id).eq('shop_id', shopId);
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      const idx = this.state.products.findIndex((p) => p.id === product.id && p.shopId === shopId);
      if (idx !== -1) this.state.products[idx] = product;
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return product;
  }

  public async recordPurchase(
    shopId: string,
    input: {
      productId: string;
      supplierName: string;
      quantity: number;
      unitCost: number;
      expiryDate?: string | null;
      note?: string;
      actorName: string;
      actorRole: StaffRole;
      channel?: 'dashboard' | 'whatsapp';
    }
  ): Promise<{ product: Product; purchase: PurchaseRecord } | undefined> {
    const product = await this.getProductInShop(shopId, input.productId);
    if (!product) return undefined;

    const now = new Date().toISOString();
    const channel = input.channel || 'dashboard';
    const qty = Math.max(1, Math.floor(Number(input.quantity)));
    const unitCost = Math.max(0, Number(input.unitCost));
    const prevCost = product.costPrice;
    const costIncreased = unitCost > prevCost;

    product.stockQuantity += qty;
    product.costPrice = unitCost;
    if (input.supplierName.trim()) {
      product.supplierName = input.supplierName.trim();
    }
    if (input.expiryDate) {
      product.expiryDate = input.expiryDate;
    }
    product.updatedAt = now;
    product.updatedBy = input.actorName;

    let notification: StaffNotification | null = null;
    if (costIncreased) {
      const marginPct =
        product.sellingPrice > 0
          ? (((product.sellingPrice - unitCost) / product.sellingPrice) * 100).toFixed(1)
          : '0.0';
      product.priceReviewFlag = true;
      product.priceReviewReason = `Supplier cost rose from ₦${prevCost.toLocaleString('en-NG')} to ₦${unitCost.toLocaleString('en-NG')} (margin now ${marginPct}%)`;

      notification = {
        id: `notif_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        type: 'price_review',
        title: `Price review recommended: ${product.name}`,
        message: `Cost increased from ₦${prevCost.toLocaleString('en-NG')} to ₦${unitCost.toLocaleString('en-NG')}. Review selling price (₦${product.sellingPrice.toLocaleString('en-NG')}).`,
        actorName: input.actorName,
        read: false,
        createdAt: now,
      };
    }

    const purchase: PurchaseRecord = {
      id: `pur_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      productId: product.id,
      productName: `${product.name} (${product.packSize})`,
      supplierName: product.supplierName,
      quantity: qty,
      unit: product.unit,
      unitCost,
      previousCostPrice: prevCost,
      totalCost: qty * unitCost,
      costIncreased,
      note: input.note?.trim(),
      recordedBy: input.actorName,
      createdAt: now,
    };

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'purchase',
      actorName: input.actorName,
      actorRole: input.actorRole,
      productId: product.id,
      productName: `${product.name} (${product.packSize})`,
      summary: `Purchased ${qty} ${product.unit} from ${product.supplierName} at ₦${unitCost.toLocaleString('en-NG')}/${product.unit}`,
      detail: costIncreased
        ? `Cost increased (₦${prevCost.toLocaleString('en-NG')} → ₦${unitCost.toLocaleString('en-NG')}) · Flagged for selling price review`
        : `Stock now ${product.stockQuantity} ${product.unit}`,
      channel,
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('products').update(productToRow(product)).eq('id', product.id).eq('shop_id', shopId);
      await sb.from('purchases').insert(purchaseToRow(purchase));
      await sb.from('activities').insert(activityToRow(activity));
      if (notification) await sb.from('staff_notifications').insert(notificationToRow(notification));
    } else {
      const idx = this.state.products.findIndex((p) => p.id === product.id && p.shopId === shopId);
      if (idx !== -1) this.state.products[idx] = product;
      this.state.purchases.unshift(purchase);
      this.state.activities.unshift(activity);
      if (notification) this.state.notifications.unshift(notification);
      this.persistLocal();
    }

    return { product, purchase };
  }

  public async recordStockAdjustmentWithReason(
    shopId: string,
    input: {
      productId: string;
      quantityDelta: number;
      reason: StockAdjustmentReason;
      note?: string;
      actorName: string;
      actorRole: StaffRole;
    }
  ): Promise<{ product: Product; loss?: StockLossRecord } | undefined> {
    const product = await this.getProductInShop(shopId, input.productId);
    if (!product) return undefined;

    const now = new Date().toISOString();
    const oldStock = product.stockQuantity;
    const nextStock = Math.max(0, oldStock + Math.round(input.quantityDelta));
    const actualDiff = nextStock - oldStock;
    product.stockQuantity = nextStock;
    product.updatedAt = now;
    product.updatedBy = input.actorName;

    let loss: StockLossRecord | undefined;
    const isLossReason =
      input.reason === 'damaged' ||
      input.reason === 'expired' ||
      input.reason === 'theft_or_missing' ||
      (input.reason === 'stock_count_variance' && actualDiff < 0);

    let activity: ActivityLog;

    if (isLossReason && actualDiff < 0) {
      const lostQty = Math.abs(actualDiff);
      const lossValue = lostQty * product.costPrice;
      loss = {
        id: `loss_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        productId: product.id,
        productName: `${product.name} (${product.packSize})`,
        lossType: input.reason as StockLossRecord['lossType'],
        quantity: lostQty,
        unit: product.unit,
        unitCost: product.costPrice,
        estimatedLossValue: lossValue,
        reason: input.note?.trim() || `Recorded ${input.reason.replace(/_/g, ' ')}`,
        recordedBy: input.actorName,
        createdAt: now,
      };
      activity = {
        id: `act_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        type: 'stock_loss',
        actorName: input.actorName,
        actorRole: input.actorRole,
        productId: product.id,
        productName: `${product.name} (${product.packSize})`,
        summary: `Recorded ${lostQty} ${product.unit} ${input.reason.replace(/_/g, ' ')} (₦${lossValue.toLocaleString('en-NG')} cost loss)`,
        detail: `${oldStock} → ${nextStock} ${product.unit}${input.note ? ` · ${input.note}` : ''}`,
        channel: 'dashboard',
        createdAt: now,
      };
    } else {
      activity = {
        id: `act_${crypto.randomUUID().slice(0, 8)}`,
        shopId,
        type: 'stock_adjustment',
        actorName: input.actorName,
        actorRole: input.actorRole,
        productId: product.id,
        productName: `${product.name} (${product.packSize})`,
        summary: `Stock adjusted (${input.reason.replace(/_/g, ' ')}): ${oldStock} → ${nextStock} ${product.unit}`,
        detail: input.note?.trim() || undefined,
        channel: 'dashboard',
        createdAt: now,
      };
    }

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('products').update(productToRow(product)).eq('id', product.id).eq('shop_id', shopId);
      if (loss) await sb.from('stock_losses').insert(lossToRow(loss));
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      const idx = this.state.products.findIndex((p) => p.id === product.id && p.shopId === shopId);
      if (idx !== -1) this.state.products[idx] = product;
      if (loss) this.state.stockLosses.unshift(loss);
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return { product, loss };
  }

  public async submitPhysicalStockCount(
    shopId: string,
    counts: Array<{ productId: string; countedQuantity: number }>,
    actorName: string,
    actorRole: StaffRole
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
    const now = new Date().toISOString();
    const variances: Array<{
      productId: string;
      productName: string;
      expected: number;
      counted: number;
      variance: number;
      costImpact: number;
    }> = [];

    let adjustedCount = 0;
    let totalVarianceUnits = 0;
    let totalShrinkageValue = 0;

    const updatedProducts: Product[] = [];
    const newLosses: StockLossRecord[] = [];

    for (const entry of counts) {
      const product = await this.getProductInShop(shopId, entry.productId);
      if (!product) continue;
      const counted = Math.max(0, Math.floor(Number(entry.countedQuantity)));
      const expected = product.stockQuantity;
      const variance = counted - expected;

      if (variance !== 0) {
        adjustedCount += 1;
        totalVarianceUnits += variance;
        const costImpact = variance * product.costPrice;

        variances.push({
          productId: product.id,
          productName: `${product.name} (${product.packSize})`,
          expected,
          counted,
          variance,
          costImpact,
        });

        product.stockQuantity = counted;
        product.updatedAt = now;
        product.updatedBy = actorName;
        updatedProducts.push(product);

        if (variance < 0) {
          const lossVal = Math.abs(variance) * product.costPrice;
          totalShrinkageValue += lossVal;
          newLosses.push({
            id: `loss_${crypto.randomUUID().slice(0, 8)}`,
            shopId,
            productId: product.id,
            productName: `${product.name} (${product.packSize})`,
            lossType: 'stock_count_variance',
            quantity: Math.abs(variance),
            unit: product.unit,
            unitCost: product.costPrice,
            estimatedLossValue: lossVal,
            reason: `Physical stock count variance (expected ${expected}, counted ${counted})`,
            recordedBy: actorName,
            createdAt: now,
          });
        }
      }
    }

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'stock_count',
      actorName,
      actorRole,
      summary: `Completed physical stock count (${adjustedCount} item variance${adjustedCount === 1 ? '' : 's'})`,
      detail:
        totalShrinkageValue > 0
          ? `Recorded ₦${totalShrinkageValue.toLocaleString('en-NG')} shrinkage variance`
          : 'All counted quantities reconciled cleanly',
      channel: 'dashboard',
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      if (updatedProducts.length > 0) {
        await sb.from('products').upsert(updatedProducts.map(productToRow));
      }
      if (newLosses.length > 0) {
        await sb.from('stock_losses').insert(newLosses.map(lossToRow));
      }
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      for (const up of updatedProducts) {
        const idx = this.state.products.findIndex((p) => p.id === up.id && p.shopId === shopId);
        if (idx !== -1) this.state.products[idx] = up;
      }
      this.state.stockLosses.unshift(...newLosses);
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return {
      adjustedCount,
      totalVarianceUnits,
      totalShrinkageValue,
      variances,
    };
  }

  public async deleteProduct(shopId: string, productId: string): Promise<boolean> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data } = await sb
        .from('products')
        .delete()
        .eq('shop_id', shopId)
        .eq('id', productId)
        .select('id');
      return Boolean(data && data.length > 0);
    }

    const idx = this.state.products.findIndex((p) => p.shopId === shopId && p.id === productId);
    if (idx === -1) return false;
    this.state.products.splice(idx, 1);
    this.persistLocal();
    return true;
  }

  // ---------- Staff ----------
  public async getStaffForShop(shopId: string): Promise<StaffMember[]> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data, error } = await sb.from('staff').select('*').eq('shop_id', shopId);
      if (error) throw new Error(`Could not load staff: ${error.message}`);
      return (data || []).map((r) => rowToStaff(r as Record<string, unknown>));
    }
    return this.state.staff.filter((s) => s.shopId === shopId);
  }

  public async findStaffByPhoneInShop(shopId: string, phone: string): Promise<StaffMember | undefined> {
    const targetKey = canonicalPhoneKey(phone);
    if (!targetKey) return undefined;
    const members = await this.getStaffForShop(shopId);
    return members.find((s) => canonicalPhoneKey(s.phone) === targetKey);
  }

  public async addStaffMember(
    shopId: string,
    input: {
      name: string;
      phone: string;
      role: StaffRole;
      actorName: string;
    }
  ): Promise<StaffMember> {
    const now = new Date().toISOString();
    const member: StaffMember = {
      id: `staff_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      name: input.name.trim(),
      phone: normalizePhoneDisplay(input.phone),
      role: input.role,
      active: true,
      createdAt: now,
    };

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'staff_updated',
      actorName: input.actorName,
      actorRole: 'owner',
      summary: `Added ${member.name} (${member.role})`,
      detail: `WhatsApp access number: ${member.phone}`,
      channel: 'dashboard',
      createdAt: now,
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('staff').insert(staffToRow(member));
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      this.state.staff.push(member);
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return member;
  }

  public async updateStaffMember(
    shopId: string,
    staffId: string,
    patch: { role?: StaffRole; active?: boolean; name?: string; phone?: string; actorName: string }
  ): Promise<StaffMember | undefined> {
    const members = await this.getStaffForShop(shopId);
    const member = members.find((s) => s.id === staffId);
    if (!member) return undefined;

    if (patch.role) member.role = patch.role;
    if (typeof patch.active === 'boolean') member.active = patch.active;
    if (typeof patch.name === 'string' && patch.name.trim()) member.name = patch.name.trim();
    if (typeof patch.phone === 'string' && patch.phone.trim()) {
      member.phone = normalizePhoneDisplay(patch.phone);
    }

    const activity: ActivityLog = {
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      shopId,
      type: 'staff_updated',
      actorName: patch.actorName,
      actorRole: 'owner',
      summary: `Updated ${member.name} (${member.role} · ${member.active ? 'Active' : 'Suspended'})`,
      channel: 'dashboard',
      createdAt: new Date().toISOString(),
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('staff').update(staffToRow(member)).eq('id', staffId).eq('shop_id', shopId);
      await sb.from('activities').insert(activityToRow(activity));
    } else {
      const idx = this.state.staff.findIndex((s) => s.id === staffId && s.shopId === shopId);
      if (idx !== -1) this.state.staff[idx] = member;
      this.state.activities.unshift(activity);
      this.persistLocal();
    }

    return member;
  }

  // ---------- Activities, Notifications, Idempotency & WhatsApp Threads ----------
  public async getActivitiesForShop(shopId: string): Promise<ActivityLog[]> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data, error } = await sb
        .from('activities')
        .select('*')
        .eq('shop_id', shopId)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(`Could not load shop activity: ${error.message}`);
      return (data || []).map((r) => rowToActivity(r as Record<string, unknown>));
    }
    return this.state.activities
      .filter((a) => a.shopId === shopId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async markNotificationsRead(shopId: string): Promise<void> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('staff_notifications').update({ read: true }).eq('shop_id', shopId);
      return;
    }
    for (const notif of this.state.notifications) {
      if (notif.shopId === shopId) notif.read = true;
    }
    this.persistLocal();
  }

  public async logActivity(entry: Omit<ActivityLog, 'id' | 'createdAt'>): Promise<ActivityLog> {
    const log: ActivityLog = {
      ...entry,
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: new Date().toISOString(),
    };
    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('activities').insert(activityToRow(log));
    } else {
      this.state.activities.unshift(log);
      if (this.state.activities.length > 500) {
        this.state.activities = this.state.activities.slice(0, 500);
      }
      this.persistLocal();
    }
    return log;
  }

  public async isMessageProcessed(messageId: string): Promise<boolean> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data } = await sb
        .from('processed_messages')
        .select('message_id')
        .eq('message_id', messageId)
        .maybeSingle();
      return Boolean(data);
    }
    return this.state.processedMessageIds.includes(messageId);
  }

  public async markMessageProcessed(messageId: string): Promise<void> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('processed_messages').upsert({
        message_id: messageId,
        created_at: new Date().toISOString(),
      });
      return;
    }
    if (!this.state.processedMessageIds.includes(messageId)) {
      this.state.processedMessageIds.push(messageId);
      if (this.state.processedMessageIds.length > 1000) {
        this.state.processedMessageIds = this.state.processedMessageIds.slice(-1000);
      }
      this.persistLocal();
    }
  }

  public async getWhatsAppThread(shopId: string, phone: string): Promise<WhatsAppThreadState> {
    const key = `${shopId}::${canonicalPhoneKey(phone) || normalizePhoneDisplay(phone)}`;
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data } = await sb
        .from('whatsapp_threads')
        .select('*')
        .eq('thread_key', key)
        .maybeSingle();
      if (data) {
        const rawPending = data.pending_confirmation as
          | (PendingConfirmation & { __type?: undefined })
          | { __type: 'options'; options?: WhatsAppCandidateOption[] }
          | null;

        const isOptionsEnvelope =
          rawPending && typeof rawPending === 'object' && rawPending.__type === 'options';

        return {
          threadKey: String(data.thread_key),
          shopId: String(data.shop_id),
          phone: String(data.phone),
          history: Array.isArray(data.history) ? (data.history as ChatHistoryTurn[]) : [],
          pendingConfirmation: isOptionsEnvelope ? null : (rawPending as PendingConfirmation | null),
          pendingOptions: isOptionsEnvelope && Array.isArray(rawPending.options) ? rawPending.options : [],
          updatedAt: String(data.updated_at),
        };
      }
    } else if (this.state.whatsappThreads[key]) {
      return {
        ...this.state.whatsappThreads[key],
        pendingOptions: this.state.whatsappThreads[key].pendingOptions || [],
      };
    }

    return {
      threadKey: key,
      shopId,
      phone: canonicalPhoneKey(phone) || normalizePhoneDisplay(phone),
      history: [],
      pendingConfirmation: null,
      pendingOptions: [],
      updatedAt: new Date().toISOString(),
    };
  }

  public async saveWhatsAppThread(
    shopId: string,
    phone: string,
    next: {
      history: ChatHistoryTurn[];
      pendingConfirmation: PendingConfirmation | null;
      pendingOptions?: WhatsAppCandidateOption[];
    }
  ): Promise<void> {
    const canonical = canonicalPhoneKey(phone) || normalizePhoneDisplay(phone);
    const key = `${shopId}::${canonical}`;
    const trimmedHistory = next.history.slice(-8);
    const pendingOptions = next.pendingOptions || [];
    const now = new Date().toISOString();

    const serializedPending = next.pendingConfirmation
      ? next.pendingConfirmation
      : pendingOptions.length > 0
      ? { __type: 'options', options: pendingOptions }
      : null;

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('whatsapp_threads').upsert({
        thread_key: key,
        shop_id: shopId,
        phone: canonical,
        history: trimmedHistory,
        pending_confirmation: serializedPending,
        updated_at: now,
      });
      return;
    }

    this.state.whatsappThreads[key] = {
      threadKey: key,
      shopId,
      phone: canonical,
      history: trimmedHistory,
      pendingConfirmation: next.pendingConfirmation,
      pendingOptions,
      updatedAt: now,
    };
    this.persistLocal();
  }

  // ---------- Dashboard Snapshot ----------
  public async getDashboardSnapshot(shopId: string, requesterUserId?: string) {
    const shop = await this.getShopById(shopId);
    if (!shop) return undefined;

    const sb = await this.getActiveSupabase();
    const [allShops, products, staff, activities] = await Promise.all([
      this.getAccessibleShops(requesterUserId),
      this.getProductsForShop(shopId),
      this.getStaffForShop(shopId),
      this.getActivitiesForShop(shopId),
    ]);

    let purchases: PurchaseRecord[];
    let stockLosses: StockLossRecord[];
    let notifications: StaffNotification[];

    if (sb) {
      const [purRes, lossRes, notifRes] = await Promise.all([
        sb
          .from('purchases')
          .select('*')
          .eq('shop_id', shopId)
          .order('created_at', { ascending: false }),
        sb
          .from('stock_losses')
          .select('*')
          .eq('shop_id', shopId)
          .order('created_at', { ascending: false }),
        sb
          .from('staff_notifications')
          .select('*')
          .eq('shop_id', shopId)
          .order('created_at', { ascending: false }),
      ]);
      const readError = purRes.error || lossRes.error || notifRes.error;
      if (readError) throw new Error(`Could not load dashboard records: ${readError.message}`);
      purchases = (purRes.data || []).map((r) => rowToPurchase(r as Record<string, unknown>));
      stockLosses = (lossRes.data || []).map((r) => rowToLoss(r as Record<string, unknown>));
      notifications = (notifRes.data || []).map((r) =>
        rowToNotification(r as Record<string, unknown>)
      );
    } else {
      purchases = this.state.purchases
        .filter((p) => p.shopId === shopId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      stockLosses = this.state.stockLosses
        .filter((l) => l.shopId === shopId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      notifications = this.state.notifications
        .filter((n) => n.shopId === shopId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 86_400_000;

    let expiringSoonCount = 0;
    let expiredCount = 0;
    let marginSum = 0;
    let marginCount = 0;

    for (const p of products) {
      if (p.expiryDate) {
        const expMs = new Date(p.expiryDate).getTime();
        if (expMs < startOfToday.getTime()) {
          expiredCount += 1;
        } else if (expMs - nowMs <= thirtyDaysMs) {
          expiringSoonCount += 1;
        }
      }
      if (p.sellingPrice > 0) {
        marginSum += ((p.sellingPrice - p.costPrice) / p.sellingPrice) * 100;
        marginCount += 1;
      }
    }

    const lowStockCount = products.filter((p) => p.stockQuantity <= p.reorderLevel).length;
    const outOfStockCount = products.filter((p) => p.stockQuantity === 0).length;
    const enquiriesToday = activities.filter(
      (a) => a.type === 'enquiry' && new Date(a.createdAt) >= startOfToday
    ).length;
    const inventoryValue = products.reduce(
      (sum, p) => sum + p.sellingPrice * p.stockQuantity,
      0
    );
    const priceReviewCount = products.filter((p) => p.priceReviewFlag).length;
    const totalLossValue = stockLosses.reduce((sum, l) => sum + l.estimatedLossValue, 0);
    const avgGrossMarginPct = marginCount > 0 ? Number((marginSum / marginCount).toFixed(1)) : 0;

    return {
      shop,
      allShops,
      products,
      staff,
      activities,
      purchases,
      stockLosses,
      notifications,
      stats: {
        totalProducts: products.length,
        lowStockCount,
        outOfStockCount,
        enquiriesToday,
        inventoryValue,
        priceReviewCount,
        expiringSoonCount,
        expiredCount,
        totalLossValue,
        avgGrossMarginPct,
      },
    };
  }

  // ---------- Waitlist ----------
  public async getWaitlistEntries(): Promise<WaitlistEntry[]> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { data } = await sb
        .from('waitlist')
        .select('*')
        .order('created_at', { ascending: true });
      return (data || []).map((r) => rowToWaitlist(r as Record<string, unknown>));
    }
    return this.state.waitlist;
  }

  public async getWaitlistSummary(): Promise<WaitlistSummary> {
    const sb = await this.getActiveSupabase();
    if (sb) {
      const { count } = await sb.from('waitlist').select('id', { count: 'exact', head: true });
      return { totalCount: count ?? 0 };
    }
    return { totalCount: this.state.waitlist.length };
  }

  public async joinWaitlist(input: {
    fullName: string;
    shopName: string;
    city: string;
    email: string;
    whatsappNumber: string;
    storeCategory: StoreCategoryOption;
    staffCountRange: StaffCountRange;
  }): Promise<WaitlistJoinResponse> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const normalizedPhone = normalizePhoneDisplay(input.whatsappNumber);
    const existingList = await this.getWaitlistEntries();

    const existingIdx = existingList.findIndex((item) => {
      const emailMatch =
        Boolean(normalizedEmail) && item.email.trim().toLowerCase() === normalizedEmail;
      const phoneMatch =
        Boolean(normalizedPhone) &&
        canonicalPhoneKey(item.whatsappNumber) === canonicalPhoneKey(normalizedPhone);
      return emailMatch || phoneMatch;
    });

    if (existingIdx !== -1) {
      return {
        position: existingIdx + 1,
        totalCount: existingList.length,
        alreadyJoined: true,
      };
    }

    const entry: WaitlistEntry = {
      id: `wl_${crypto.randomUUID().slice(0, 8)}`,
      fullName: input.fullName.trim(),
      shopName: input.shopName.trim(),
      city: input.city.trim(),
      email: normalizedEmail,
      whatsappNumber: normalizedPhone,
      storeCategory: input.storeCategory,
      staffCountRange: input.staffCountRange,
      createdAt: new Date().toISOString(),
    };

    const sb = await this.getActiveSupabase();
    if (sb) {
      await sb.from('waitlist').insert({
        id: entry.id,
        full_name: entry.fullName,
        shop_name: entry.shopName,
        city: entry.city,
        email: entry.email,
        whatsapp_number: entry.whatsappNumber,
        store_category: entry.storeCategory,
        staff_count_range: entry.staffCountRange,
        created_at: entry.createdAt,
      });
    } else {
      this.state.waitlist.push(entry);
      this.persistLocal();
      void syncWaitlistExcelFile(this.state.waitlist);
    }

    const nextTotal = existingList.length + 1;
    return {
      entry: {
        id: entry.id,
        fullName: entry.fullName,
        shopName: entry.shopName,
        city: entry.city,
        storeCategory: entry.storeCategory,
        staffCountRange: entry.staffCountRange,
        createdAt: entry.createdAt,
      },
      position: nextTotal,
      totalCount: nextTotal,
      alreadyJoined: false,
    };
  }
}

export const store = new SmartStoreRepository();
