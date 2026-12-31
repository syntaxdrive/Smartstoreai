import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  canonicalPhoneKey,
  store,
  WhatsAppConnectionConflictError,
} from './store.ts';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseClient.ts';
import {
  cacheGetJson,
  cacheSetJson,
  getCacheStatus,
  invalidateShopCache,
  invalidateUserShopsCache,
  shopDashboardCacheKey,
  userShopsCacheKey,
} from './cache.ts';
import {
  downloadMetaMediaAsBase64,
  getMetaWhatsAppReadiness,
  parseMetaWebhookPayload,
  sendMetaWhatsAppReply,
  verifyMetaSignature,
  verifyWebhookChallenge,
} from './metaWhatsapp.ts';
import {
  buildTwimlMessageXml,
  downloadTwilioMediaAsBase64,
  formatTwilioReplyText,
  getTwilioReadiness,
  isTwilioWebhookBody,
  stripWhatsappPrefix,
  verifyTwilioSignature,
} from './twilioWhatsapp.ts';
import { processIncomingWhatsAppEvent } from './whatsappProcessor.ts';
import { getActiveAiInfo, transcribeVoiceNote } from './ai.ts';
import { generateWaitlistExcelBuffer } from './waitlistExcel.ts';
import type {
  AuthUser,
  Product,
  Shop,
  StaffCountRange,
  StaffRole,
  StoreCategoryOption,
} from '../src/types.ts';

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

async function getAuthenticatedUser(req: Request): Promise<AuthUser | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;

  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      if (error) {
        console.warn('Supabase auth.getUser failed:', error.message);
      }
      return null;
    }

    return {
      id: data.user.id,
      name:
        typeof data.user.user_metadata?.name === 'string'
          ? data.user.user_metadata.name
          : data.user.email || 'Shop Owner',
      email: data.user.email || '',
      createdAt: data.user.created_at,
    };
  } catch (err) {
    console.warn('Supabase auth.getUser threw:', err instanceof Error ? err.message : err);
    return null;
  }
}

function authorizeN8nRequest(req: Request, res: Response): boolean {
  const expectedToken = process.env.N8N_API_TOKEN?.trim();
  if (!expectedToken || expectedToken.length < 32) {
    res.status(503).json({ error: 'n8n integration is not configured.' });
    return false;
  }

  const authorization = req.header('authorization') || '';
  const providedToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : '';
  const expectedBuffer = Buffer.from(expectedToken, 'utf8');
  const providedBuffer = Buffer.from(providedToken, 'utf8');
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    res.status(401).json({ error: 'Invalid integration credentials.' });
    return false;
  }

  return true;
}

async function resolveN8nShopIdentity(params: {
  phoneNumberId?: string;
  toBusinessPhone?: string;
  fromPhone: string;
}): Promise<Shop | undefined> {
  const shop = await store.getShopByWhatsappIdentity(params);
  if (!shop) return undefined;

  const phoneIdMatches =
    !params.phoneNumberId || shop.whatsappPhoneNumberId === params.phoneNumberId;
  const businessPhoneMatches =
    !params.toBusinessPhone ||
    canonicalPhoneKey(shop.whatsappNumber) === canonicalPhoneKey(params.toBusinessPhone);
  return phoneIdMatches && businessPhoneMatches ? shop : undefined;
}

function normalizeProductMatchValue(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function isValidPhoneNumber(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

function isValidExpiryDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function authorizeShopAccess(req: Request, res: Response, shopId: string) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in required to access this shop.' });
    return null;
  }

  const shop = await store.getShopById(shopId);
  if (!shop) {
    res.status(404).json({ error: 'Shop not found.' });
    return null;
  }
  if (!shop.ownerUserId || shop.ownerUserId !== user.id) {
    res.status(403).json({ error: 'You do not have permission to access this shop.' });
    return null;
  }

  return shop;
}

export function createApiApp() {
  const app = express();
  for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const) {
    const original = app[method].bind(app);
    (app as unknown as Record<string, (...args: unknown[]) => unknown>)[method] = (
      ...args: unknown[]
    ) => {
      if (args.length === 1) {
        return original(args[0] as string);
      }
      const wrappedArgs = args.map((arg) =>
        typeof arg === 'function'
          ? (((req, res, next) => {
              Promise.resolve((arg as RequestHandler)(req, res, next)).catch(next);
            }) as RequestHandler)
          : arg
      );
      return (original as (...fnArgs: unknown[]) => unknown)(...wrappedArgs);
    };
  }
  app.set('trust proxy', 1);
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  // Health, Database, AI & WhatsApp readiness endpoint (booleans only — no secrets)
  app.get('/api/health', async (_req, res) => {
    const [ai, db] = await Promise.all([getActiveAiInfo(), store.getDatabaseStatus()]);
    const meta = getMetaWhatsAppReadiness();
    const twilio = getTwilioReadiness();
    res.json({
      ok: true,
      service: 'Sabi AI',
      database: db.mode,
      databaseConfigured: db.configured,
      databaseIssue: db.issue,
      supabaseAuthConfigured: isSupabaseConfigured(),
      cache: getCacheStatus(),
      ai,
      whatsapp: {
        ...twilio,
        ...meta,
      },
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    if (!isSupabaseConfigured()) {
      res.status(503).json({
        error:
          'Server authentication is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the server environment.',
      });
      return;
    }
    try {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        res.status(401).json({ error: 'Not signed in.' });
        return;
      }
      const shops = await store.getAccessibleShops(user.id);
      res.json({ user, shops });
    } catch (err) {
      console.error('/api/auth/me error:', err);
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to load your account right now.',
      });
    }
  });

  // Public waitlist summary (returns aggregate count only — zero PII or user fields)
  app.get('/api/waitlist', async (_req, res) => {
    res.json(await store.getWaitlistSummary());
  });

  // Invisible private Excel export route configured strictly via server-side env vars.
  // Never referenced in client code and returns 404 unless both secret path & key match.
  const stripWrappingQuotes = (val?: string) =>
    (val || '').trim().replace(/^["']|["']$/g, '').trim();

  const rawSecretRoute = stripWrappingQuotes(process.env.WAITLIST_SECRET_ROUTE);
  const rawAdminKey = stripWrappingQuotes(process.env.WAITLIST_ADMIN_KEY);
  if (
    rawSecretRoute &&
    rawAdminKey &&
    rawSecretRoute !== 'MY_WAITLIST_SECRET_ROUTE' &&
    rawAdminKey !== 'MY_WAITLIST_ADMIN_KEY'
  ) {
    let routePath = rawSecretRoute;
    if (/^https?:\/\//i.test(routePath)) {
      try {
        routePath = new URL(routePath).pathname;
      } catch {
        // Keep raw value if URL parsing fails
      }
    }
    routePath = routePath.replace(/\/+$/, '');
    if (!routePath.startsWith('/')) {
      routePath = `/${routePath}`;
    }
    if (!routePath.startsWith('/api/')) {
      routePath = `/api${routePath}`;
    }

    app.get(routePath, async (req, res) => {
      try {
        const bearerHeader = req.headers.authorization?.startsWith('Bearer ')
          ? req.headers.authorization.slice(7)
          : '';
        const providedKey = String(
          req.headers['x-admin-key'] || bearerHeader || req.query.key || ''
        ).trim();

        const expectedDigest = crypto.createHash('sha256').update(rawAdminKey).digest();
        const providedDigest = crypto.createHash('sha256').update(providedKey).digest();
        if (!providedKey || !crypto.timingSafeEqual(expectedDigest, providedDigest)) {
          res.status(404).send('Not found');
          return;
        }

        const entries = await store.getWaitlistEntries();
        const buffer = await generateWaitlistExcelBuffer(entries);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', 'attachment; filename="sabi-ai-waitlist.xlsx"');
        res.setHeader('Cache-Control', 'no-store');
        res.send(buffer);
      } catch (err) {
        console.error('Private waitlist export error:', err);
        res.status(500).json({ error: 'Could not generate waitlist Excel file.' });
      }
    });
  }

  // Join the Sabi AI waitlist
  app.post('/api/waitlist', async (req, res) => {
    try {
      const {
        fullName,
        shopName,
        city,
        email,
        whatsappNumber,
        storeCategory,
        staffCountRange,
      } = req.body || {};

      const cleanName = String(fullName || '').trim();
      const cleanShop = String(shopName || '').trim();
      const cleanCity = String(city || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPhone = String(whatsappNumber || '').trim();

      if (!cleanName || !cleanShop) {
        res.status(400).json({ error: 'Please enter your full name and shop name.' });
        return;
      }

      if (!cleanEmail && !cleanPhone) {
        res.status(400).json({ error: 'Please provide an email address or WhatsApp number.' });
        return;
      }

      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const phoneDigits = cleanPhone.replace(/\D/g, '');
      if (cleanPhone && phoneDigits.length < 8) {
        res.status(400).json({ error: 'Please enter a valid WhatsApp phone number.' });
        return;
      }

      const allowedCategories: StoreCategoryOption[] = [
        'Supermarket',
        'Provision store',
        'Mini-mart',
        'Wholesale',
        'Pharmacy',
        'Other retail',
      ];
      const safeCategory: StoreCategoryOption = allowedCategories.includes(
        storeCategory as StoreCategoryOption
      )
        ? (storeCategory as StoreCategoryOption)
        : 'Supermarket';

      const allowedRanges: StaffCountRange[] = ['1-3', '4-10', '11+'];
      const safeRange: StaffCountRange = allowedRanges.includes(staffCountRange as StaffCountRange)
        ? (staffCountRange as StaffCountRange)
        : '1-3';

      const result = await store.joinWaitlist({
        fullName: cleanName,
        shopName: cleanShop,
        city: cleanCity || 'Lagos, Nigeria',
        email: cleanEmail,
        whatsappNumber: cleanPhone,
        storeCategory: safeCategory,
        staffCountRange: safeRange,
      });

      res.status(result.alreadyJoined ? 200 : 201).json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Waitlist signup failed.';
      res.status(500).json({ error: message });
    }
  });

  // Public Contact Us enquiry endpoint
  app.post('/api/contact', async (req, res) => {
    try {
      const {
        fullName,
        shopName,
        email,
        whatsappNumber,
        topic,
        message,
      } = req.body || {};

      const cleanName = String(fullName || '').trim();
      const cleanShop = String(shopName || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPhone = String(whatsappNumber || '').trim();
      const cleanTopic = String(topic || 'General enquiry').trim().slice(0, 80);
      const cleanMessage = String(message || '').trim();

      if (!cleanName || !cleanMessage) {
        res.status(400).json({ error: 'Please enter your name and a short message.' });
        return;
      }

      if (!cleanEmail && !cleanPhone) {
        res.status(400).json({ error: 'Please provide an email address or WhatsApp number.' });
        return;
      }

      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 8) {
        res.status(400).json({ error: 'Please enter a valid WhatsApp phone number.' });
        return;
      }

      if (cleanMessage.length > 2000) {
        res.status(400).json({ error: 'Message must be 2,000 characters or fewer.' });
        return;
      }

      const referenceId = `SAB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const receivedAt = new Date().toISOString();

      console.info(
        `[contact] ${referenceId} received (${cleanTopic}) for ${cleanShop || 'retail store'}`
      );

      res.status(201).json({
        ok: true,
        referenceId,
        receivedAt,
        topic: cleanTopic,
      });
    } catch (err) {
      const errMessage = err instanceof Error ? err.message : 'Unable to send your message right now.';
      res.status(500).json({ error: errMessage });
    }
  });

  // List only shops owned by the authenticated account.
  app.get('/api/shops', async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    const cacheKey = userShopsCacheKey(user.id);
    const cached = await cacheGetJson<Shop[]>(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json({ shops: cached });
      return;
    }
    const shops = await store.getAccessibleShops(user.id);
    await cacheSetJson(cacheKey, shops, 45);
    res.setHeader('X-Cache', 'MISS');
    res.json({ shops });
  });

  // Create a new isolated shop tenant
  app.post('/api/shops', async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in before creating a shop.' });
      return;
    }
    const {
      name,
      location,
      category,
      whatsappNumber,
      ownerName,
      ownerPhone,
    } = req.body || {};
    if (
      !name ||
      !location ||
      !whatsappNumber ||
      !ownerName ||
      !ownerPhone ||
      !isValidPhoneNumber(String(whatsappNumber)) ||
      !isValidPhoneNumber(String(ownerPhone))
    ) {
      res.status(400).json({
        error: 'Shop details, owner details, and valid WhatsApp numbers are required.',
      });
      return;
    }
    const shop = await store.createShop({
      ownerUserId: user.id,
      name: String(name),
      location: String(location),
      category: String(category || 'Supermarket & Provisions'),
      whatsappNumber: String(whatsappNumber),
      ownerName: String(ownerName).trim() || user.name,
      ownerPhone: String(ownerPhone),
      planId: 'starter',
    });
    await invalidateUserShopsCache(user.id);
    res.status(201).json({ shop });
  });

  // Get full dashboard snapshot for a single shop
  app.get('/api/shops/:shopId/dashboard', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const cacheKey = shopDashboardCacheKey(shop.id);
    const cached = await cacheGetJson<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json(cached);
      return;
    }

    const snapshot = await store.getDashboardSnapshot(shop.id, shop.ownerUserId || undefined);
    if (!snapshot) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }
    await cacheSetJson(cacheKey, snapshot, 45);
    res.setHeader('X-Cache', 'MISS');
    res.json(snapshot);
  });

  // Update seller-editable shop settings; provider authorization controls connection status.
  app.patch('/api/shops/:shopId/config', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const {
      whatsappNumber,
      whatsappConnected,
      name,
      location,
    } = req.body || {};

    if (
      typeof whatsappNumber === 'string' &&
      shop.whatsappConnectionStatus === 'connected' &&
      canonicalPhoneKey(whatsappNumber) !== canonicalPhoneKey(shop.whatsappNumber)
    ) {
      res.status(409).json({
        error: 'Disconnect WhatsApp before changing the connected business number.',
      });
      return;
    }

    if (whatsappConnected === true && shop.whatsappConnectionStatus !== 'connected') {
      res.status(409).json({
        error: 'Complete WhatsApp provider authorization before enabling the assistant.',
      });
      return;
    }

    const updated = await store.updateShopConfig(shop.id, {
      whatsappNumber,
      whatsappConnected,
      name,
      location,
    });
    if (!updated) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }
    await invalidateShopCache(shop.id, shop.ownerUserId);
    res.json({ shop: updated });
  });

  // Product CRUD scoped strictly to shopId
  app.post('/api/shops/:shopId/products', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const {
      name,
      packSize,
      sku,
      category,
      costPrice,
      sellingPrice,
      supplierName,
      stockQuantity,
      unit,
      reorderLevel,
      expiryDate,
      actorName,
      actorRole,
    } = req.body || {};

    if (!name || !packSize || sellingPrice === undefined || stockQuantity === undefined) {
      res.status(400).json({
        error: 'Product name, pack size, selling price, and stock quantity are required.',
      });
      return;
    }

    const product = await store.createProduct(shop.id, {
      name: String(name),
      packSize: String(packSize),
      sku: String(sku || `${String(name).slice(0, 4).toUpperCase()}-${Date.now().toString().slice(-4)}`),
      category: String(category || 'General'),
      costPrice: costPrice !== undefined ? Number(costPrice) : undefined,
      sellingPrice: Number(sellingPrice),
      supplierName: supplierName ? String(supplierName) : undefined,
      stockQuantity: Number(stockQuantity),
      unit: String(unit || 'units'),
      reorderLevel: Number(reorderLevel ?? 5),
      expiryDate: expiryDate ? String(expiryDate) : null,
      actorName: String(actorName || 'Shop Owner'),
      actorRole: (actorRole as StaffRole) || 'owner',
    });
    await invalidateShopCache(shop.id);
    res.status(201).json({ product });
  });

  app.post('/api/shops/:shopId/products/import', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { items, actorName, actorRole } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Provide an array of products to import.' });
      return;
    }
    const imported = await store.bulkImportProducts(
      shop.id,
      items,
      String(actorName || 'Shop Owner'),
      (actorRole as StaffRole) || 'owner'
    );
    await invalidateShopCache(shop.id);
    res.status(201).json({ importedCount: imported.length, products: imported });
  });

  app.patch('/api/shops/:shopId/products/:productId', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const {
      name,
      packSize,
      sku,
      category,
      costPrice,
      sellingPrice,
      supplierName,
      stockQuantity,
      unit,
      reorderLevel,
      expiryDate,
      actorName,
      actorRole,
      reason,
    } = req.body || {};

    const updated = await store.updateProduct(shop.id, req.params.productId, {
      name,
      packSize,
      sku,
      category,
      costPrice: costPrice !== undefined ? Number(costPrice) : undefined,
      sellingPrice: sellingPrice !== undefined ? Number(sellingPrice) : undefined,
      supplierName,
      stockQuantity: stockQuantity !== undefined ? Number(stockQuantity) : undefined,
      unit,
      reorderLevel: reorderLevel !== undefined ? Number(reorderLevel) : undefined,
      expiryDate,
      actorName: String(actorName || 'Shop Owner'),
      actorRole: (actorRole as StaffRole) || 'owner',
      channel: 'dashboard',
      reason: reason ? String(reason) : undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'Product not found in this shop.' });
      return;
    }
    await invalidateShopCache(shop.id);
    res.json({ product: updated });
  });

  app.delete('/api/shops/:shopId/products/:productId', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const deleted = await store.deleteProduct(shop.id, req.params.productId);
    if (!deleted) {
      res.status(404).json({ error: 'Product not found in this shop.' });
      return;
    }
    await invalidateShopCache(shop.id);
    res.json({ ok: true });
  });

  app.post('/api/shops/:shopId/products/:productId/dismiss-review', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { actorName, actorRole } = req.body || {};
    const updated = await store.dismissPriceReview(
      shop.id,
      req.params.productId,
      String(actorName || 'Shop Owner'),
      (actorRole as StaffRole) || 'owner'
    );
    if (!updated) {
      res.status(404).json({ error: 'Product not found in this shop.' });
      return;
    }
    await invalidateShopCache(shop.id);
    res.json({ product: updated });
  });

  app.post('/api/shops/:shopId/purchases', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { productId, supplierName, quantity, unitCost, expiryDate, note, actorName, actorRole } =
      req.body || {};
    if (!productId || !quantity || unitCost === undefined) {
      res.status(400).json({ error: 'productId, quantity, and unitCost are required.' });
      return;
    }
    const result = await store.recordPurchase(shop.id, {
      productId: String(productId),
      supplierName: String(supplierName || ''),
      quantity: Number(quantity),
      unitCost: Number(unitCost),
      expiryDate: expiryDate ? String(expiryDate) : null,
      note: note ? String(note) : undefined,
      actorName: String(actorName || 'Shop Owner'),
      actorRole: (actorRole as StaffRole) || 'owner',
    });
    if (!result) {
      res.status(404).json({ error: 'Product not found in this shop.' });
      return;
    }
    await invalidateShopCache(shop.id);
    res.status(201).json(result);
  });

  app.post('/api/shops/:shopId/stock-loss', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { productId, quantityDelta, reason, note, actorName, actorRole } = req.body || {};
    if (!productId || quantityDelta === undefined || !reason) {
      res.status(400).json({ error: 'productId, quantityDelta, and reason are required.' });
      return;
    }
    const result = await store.recordStockAdjustmentWithReason(shop.id, {
      productId: String(productId),
      quantityDelta: Number(quantityDelta),
      reason,
      note: note ? String(note) : undefined,
      actorName: String(actorName || 'Shop Owner'),
      actorRole: (actorRole as StaffRole) || 'owner',
    });
    if (!result) {
      res.status(404).json({ error: 'Product not found in this shop.' });
      return;
    }
    await invalidateShopCache(shop.id);
    res.status(201).json(result);
  });

  app.post('/api/shops/:shopId/stock-count', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { counts, actorName, actorRole } = req.body || {};
    if (!Array.isArray(counts) || counts.length === 0) {
      res.status(400).json({ error: 'Provide counted quantities to reconcile.' });
      return;
    }
    const summary = await store.submitPhysicalStockCount(
      shop.id,
      counts,
      String(actorName || 'Shop Owner'),
      (actorRole as StaffRole) || 'owner'
    );
    await invalidateShopCache(shop.id);
    res.json(summary);
  });

  app.post('/api/shops/:shopId/notifications/read', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    await store.markNotificationsRead(shop.id);
    await invalidateShopCache(shop.id);
    res.json({ ok: true });
  });

  app.post('/api/shops/:shopId/staff', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { name, phone, role, actorName } = req.body || {};
    if (!name || !phone || !role) {
      res.status(400).json({ error: 'Staff name, phone number, and role are required.' });
      return;
    }
    const member = await store.addStaffMember(shop.id, {
      name: String(name),
      phone: String(phone),
      role: role as StaffRole,
      actorName: String(actorName || 'Shop Owner'),
    });
    await invalidateShopCache(shop.id);
    res.status(201).json({ member });
  });

  app.patch('/api/shops/:shopId/staff/:staffId', async (req, res) => {
    const shop = await authorizeShopAccess(req, res, req.params.shopId);
    if (!shop) return;

    const { role, active, name, phone, actorName } = req.body || {};
    const updated = await store.updateStaffMember(shop.id, req.params.staffId, {
      role,
      active,
      name,
      phone,
      actorName: String(actorName || 'Shop Owner'),
    });
    if (!updated) {
      res.status(404).json({ error: 'Staff member not found in this shop.' });
      return;
    }
    await invalidateShopCache(shop.id);
    res.json({ member: updated });
  });

  app.post('/api/integrations/n8n/whatsapp/connection', async (req, res) => {
    if (!authorizeN8nRequest(req, res)) return;

    const {
      shopId,
      provider,
      status,
      businessAccountId,
      phoneNumberId,
      businessPhoneNumber,
    } = req.body || {};
    const allowedProviders = ['meta', 'twilio'];
    const allowedStatuses = ['not_connected', 'pending', 'connected'];
    if (
      typeof shopId !== 'string' ||
      !shopId.trim() ||
      shopId.length > 128 ||
      !allowedStatuses.includes(status) ||
      (provider !== null && provider !== undefined && !allowedProviders.includes(provider)) ||
      (businessAccountId !== undefined &&
        businessAccountId !== null &&
        (typeof businessAccountId !== 'string' || businessAccountId.length > 128)) ||
      (phoneNumberId !== undefined &&
        phoneNumberId !== null &&
        (typeof phoneNumberId !== 'string' || phoneNumberId.length > 128)) ||
      (businessPhoneNumber !== undefined &&
        businessPhoneNumber !== null &&
        (typeof businessPhoneNumber !== 'string' || businessPhoneNumber.length > 64))
    ) {
      res.status(400).json({ error: 'Invalid WhatsApp connection details.' });
      return;
    }

    if (
      status === 'pending' &&
      provider !== 'meta' &&
      provider !== 'twilio'
    ) {
      res.status(400).json({ error: 'Select a WhatsApp provider before starting setup.' });
      return;
    }
    if (
      status === 'connected' &&
      (!provider ||
        typeof businessPhoneNumber !== 'string' ||
        !isValidPhoneNumber(businessPhoneNumber) ||
        (provider === 'meta' &&
          (typeof phoneNumberId !== 'string' ||
            !phoneNumberId.trim() ||
            typeof businessAccountId !== 'string' ||
            !businessAccountId.trim())))
    ) {
      res.status(400).json({
        error: 'A verified business number and required provider IDs are needed to connect.',
      });
      return;
    }

    const shop = await store.getShopById(shopId.trim());
    if (!shop || shop.isDemo || !shop.ownerUserId) {
      res.status(404).json({ error: 'Shop not found.' });
      return;
    }

    try {
      const updated = await store.updateWhatsAppConnection(shop.id, {
        provider: status === 'not_connected' ? null : provider,
        status,
        phoneNumberId,
        businessAccountId,
        businessPhoneNumber,
      });
      if (!updated) {
        res.status(404).json({ error: 'Shop not found.' });
        return;
      }
      await invalidateShopCache(shop.id, shop.ownerUserId);
      res.json({
        ok: true,
        shop: {
          id: updated.id,
          whatsappProvider: updated.whatsappProvider,
          whatsappConnectionStatus: updated.whatsappConnectionStatus,
          whatsappBusinessAccountId: updated.whatsappBusinessAccountId,
          whatsappPhoneNumberId: updated.whatsappPhoneNumberId,
          whatsappNumber: updated.whatsappNumber,
          assistantEnabled: updated.whatsappConnected,
        },
      });
    } catch (err) {
      if (err instanceof WhatsAppConnectionConflictError) {
        res.status(409).json({ error: err.message });
        return;
      }
      console.error('Could not update WhatsApp connection:', err);
      res.status(500).json({ error: 'Could not update WhatsApp connection.' });
    }
  });

  app.post('/api/integrations/n8n/whatsapp/context', async (req, res) => {
    if (!authorizeN8nRequest(req, res)) return;

    const {
      messageId,
      fromPhone,
      phoneNumberId,
      toBusinessPhone,
      messageText,
    } = req.body || {};
    if (
      typeof messageId !== 'string' ||
      !messageId.trim() ||
      messageId.length > 256 ||
      typeof fromPhone !== 'string' ||
      !fromPhone.trim() ||
      fromPhone.length > 64 ||
      (!phoneNumberId && !toBusinessPhone) ||
      (phoneNumberId && (typeof phoneNumberId !== 'string' || phoneNumberId.length > 128)) ||
      (toBusinessPhone &&
        (typeof toBusinessPhone !== 'string' || toBusinessPhone.length > 64)) ||
      typeof messageText !== 'string' ||
      !messageText.trim() ||
      messageText.length > 4000
    ) {
      res.status(400).json({
        error:
          'messageId, fromPhone, a business phone identity, and messageText are required.',
      });
      return;
    }

    if (await store.isMessageProcessed(messageId)) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    const shop = await resolveN8nShopIdentity({
      phoneNumberId: phoneNumberId ? String(phoneNumberId).trim() : undefined,
      toBusinessPhone: toBusinessPhone ? String(toBusinessPhone).trim() : undefined,
      fromPhone: String(fromPhone),
    });
    if (!shop) {
      res.status(404).json({ error: 'No matching shop is configured for this WhatsApp number.' });
      return;
    }

    const staffMember = await store.findStaffByPhoneInShop(shop.id, String(fromPhone));
    const activeStaff = staffMember?.active ? staffMember : undefined;
    const whatsappReady =
      shop.whatsappConnected && shop.whatsappConnectionStatus === 'connected';
    const accessDenied = !whatsappReady || !activeStaff;
    const summary = `WhatsApp query: "${String(messageText).slice(0, 70)}${
      String(messageText).length > 70 ? '...' : ''
    }"`;

    await store.logActivity({
      shopId: shop.id,
      type: accessDenied ? 'access_denied' : 'enquiry',
      actorName: activeStaff?.name || String(fromPhone),
      actorRole: activeStaff?.role || 'external',
      actorPhone: String(fromPhone),
      summary: whatsappReady ? summary : 'WhatsApp message received while assistant paused',
      detail: accessDenied ? 'Blocked n8n WhatsApp request' : 'Processed by n8n WhatsApp agent',
      channel: 'whatsapp',
    });
    await store.markMessageProcessed(messageId);

    if (!whatsappReady) {
      res.json({
        ok: true,
        duplicate: false,
        accessAllowed: false,
        reason: 'assistant_paused',
        shop: { id: shop.id, name: shop.name },
        products: [],
      });
      return;
    }

    if (!activeStaff) {
      res.json({
        ok: true,
        duplicate: false,
        accessAllowed: false,
        reason: 'staff_not_authorized',
        shop: { id: shop.id, name: shop.name },
        products: [],
      });
      return;
    }

    const products = await store.getProductsForShop(shop.id);
    res.json({
      ok: true,
      duplicate: false,
      accessAllowed: true,
      shop: { id: shop.id, name: shop.name },
      staff: {
        id: activeStaff.id,
        name: activeStaff.name,
        role: activeStaff.role,
      },
      products: products.map((product) => ({
        id: product.id,
        name: product.name,
        packSize: product.packSize,
        sku: product.sku,
        sellingPrice: product.sellingPrice,
        stockQuantity: product.stockQuantity,
        unit: product.unit,
        reorderLevel: product.reorderLevel,
      })),
    });
  });

  app.post('/api/integrations/n8n/whatsapp/inventory-update', async (req, res) => {
    if (!authorizeN8nRequest(req, res)) return;

    const {
      fromPhone,
      phoneNumberId,
      toBusinessPhone,
      productId,
      action,
      value,
      reason,
      confirmed,
    } = req.body || {};
    if (
      typeof fromPhone !== 'string' ||
      !fromPhone.trim() ||
      fromPhone.length > 64 ||
      (!phoneNumberId && !toBusinessPhone) ||
      (phoneNumberId && (typeof phoneNumberId !== 'string' || phoneNumberId.length > 128)) ||
      (toBusinessPhone &&
        (typeof toBusinessPhone !== 'string' || toBusinessPhone.length > 64)) ||
      typeof productId !== 'string' ||
      !productId.trim() ||
      !['set_selling_price', 'set_stock_quantity'].includes(action) ||
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 0 ||
      (action === 'set_stock_quantity' && !Number.isInteger(value)) ||
      typeof confirmed !== 'boolean' ||
      (reason !== undefined && (typeof reason !== 'string' || reason.length > 300))
    ) {
      res.status(400).json({
        error:
          'fromPhone, a business phone identity, productId, a valid action and value, and confirmed are required.',
      });
      return;
    }

    if (!confirmed) {
      res.status(409).json({ error: 'User confirmation is required before applying inventory changes.' });
      return;
    }

    const shop = await resolveN8nShopIdentity({
      phoneNumberId: phoneNumberId ? String(phoneNumberId).trim() : undefined,
      toBusinessPhone: toBusinessPhone ? String(toBusinessPhone).trim() : undefined,
      fromPhone: String(fromPhone),
    });
    if (!shop) {
      res.status(404).json({ error: 'No matching shop is configured for this WhatsApp number.' });
      return;
    }

    const staffMember = await store.findStaffByPhoneInShop(shop.id, String(fromPhone));
    if (!shop.whatsappConnected || shop.whatsappConnectionStatus !== 'connected') {
      res.status(403).json({ error: 'This shop has paused its WhatsApp assistant.' });
      return;
    }
    if (!staffMember?.active) {
      await store.logActivity({
        shopId: shop.id,
        type: 'access_denied',
        actorName: String(fromPhone),
        actorRole: 'external',
        actorPhone: String(fromPhone),
        summary: `Blocked n8n inventory update from unregistered/inactive number (${fromPhone})`,
        detail: 'n8n WhatsApp agent',
        channel: 'whatsapp',
      });
      res.status(403).json({ error: 'This WhatsApp number is not an active staff member for the shop.' });
      return;
    }
    if (staffMember.role === 'attendant') {
      await store.logActivity({
        shopId: shop.id,
        type: 'access_denied',
        actorName: staffMember.name,
        actorRole: staffMember.role,
        actorPhone: staffMember.phone,
        summary: `Denied inventory update request from Attendant ${staffMember.name}`,
        detail: 'n8n WhatsApp agent',
        channel: 'whatsapp',
      });
      res.status(403).json({ error: 'Only a Manager or Owner can modify inventory or prices.' });
      return;
    }

    const updated = await store.updateProduct(shop.id, String(productId), {
      ...(action === 'set_selling_price'
        ? { sellingPrice: value }
        : { stockQuantity: value }),
      actorName: staffMember.name,
      actorRole: staffMember.role,
      channel: 'whatsapp',
      reason: typeof reason === 'string' && reason.trim() ? reason.trim() : 'Confirmed via n8n WhatsApp agent',
    });
    if (!updated) {
      res.status(404).json({ error: 'Product not found in this shop.' });
      return;
    }

    await invalidateShopCache(shop.id);
    res.json({
      ok: true,
      product: {
        id: updated.id,
        name: updated.name,
        packSize: updated.packSize,
        sellingPrice: updated.sellingPrice,
        stockQuantity: updated.stockQuantity,
        unit: updated.unit,
        updatedAt: updated.updatedAt,
      },
    });
  });

  app.post('/api/integrations/n8n/whatsapp/receipt-import', async (req, res) => {
    if (!authorizeN8nRequest(req, res)) return;

    const {
      sourceMessageId,
      fromPhone,
      phoneNumberId,
      toBusinessPhone,
      supplierName,
      confirmed,
      items,
    } = req.body || {};
    if (
      typeof sourceMessageId !== 'string' ||
      !sourceMessageId.trim() ||
      sourceMessageId.length > 256 ||
      typeof fromPhone !== 'string' ||
      !fromPhone.trim() ||
      fromPhone.length > 64 ||
      (!phoneNumberId && !toBusinessPhone) ||
      (phoneNumberId && (typeof phoneNumberId !== 'string' || phoneNumberId.length > 128)) ||
      (toBusinessPhone &&
        (typeof toBusinessPhone !== 'string' || toBusinessPhone.length > 64)) ||
      (supplierName !== undefined &&
        (typeof supplierName !== 'string' || supplierName.length > 160)) ||
      typeof confirmed !== 'boolean' ||
      !Array.isArray(items) ||
      items.length === 0
    ) {
      res.status(400).json({
        error:
          'sourceMessageId, fromPhone, a business phone identity, confirmed, and at least one receipt item are required.',
      });
      return;
    }

    if (!confirmed) {
      res.status(409).json({ error: 'Staff confirmation is required before importing a receipt.' });
      return;
    }

    const shop = await resolveN8nShopIdentity({
      phoneNumberId: phoneNumberId ? String(phoneNumberId).trim() : undefined,
      toBusinessPhone: toBusinessPhone ? String(toBusinessPhone).trim() : undefined,
      fromPhone: String(fromPhone),
    });
    if (!shop) {
      res.status(404).json({ error: 'No matching shop is configured for this WhatsApp number.' });
      return;
    }
    if (!shop.whatsappConnected || shop.whatsappConnectionStatus !== 'connected') {
      res.status(403).json({ error: 'This shop has paused its WhatsApp assistant.' });
      return;
    }

    const staffMember = await store.findStaffByPhoneInShop(shop.id, String(fromPhone));
    if (!staffMember?.active) {
      await store.logActivity({
        shopId: shop.id,
        type: 'access_denied',
        actorName: String(fromPhone),
        actorRole: 'external',
        actorPhone: String(fromPhone),
        summary: `Blocked receipt import from unregistered/inactive number (${fromPhone})`,
        detail: 'n8n WhatsApp agent',
        channel: 'whatsapp',
      });
      res.status(403).json({ error: 'Only active staff can import receipts for this shop.' });
      return;
    }

    const dedupeMessageId = `n8n-receipt:${sourceMessageId.trim()}`;
    if (await store.isMessageProcessed(dedupeMessageId)) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    const products = await store.getProductsForShop(shop.id);
    const normalizedSupplier =
      typeof supplierName === 'string' ? supplierName.trim().slice(0, 160) : '';
    const resolvedItems: Array<{
      item: {
        name: string;
        packSize?: string;
        sku?: string;
        category?: string;
        quantity: number;
        unit?: string;
        unitCost: number;
        sellingPrice: number;
        expiryDate?: string | null;
        productId?: string;
        createNew?: boolean;
        supplierName?: string;
      };
      product?: Product;
    }> = [];
    const ambiguousItems: Array<{
      index: number;
      name: string;
      candidates: Array<{ id: string; name: string; packSize: string }>;
    }> = [];

    for (let index = 0; index < items.length; index += 1) {
      const rawItem = items[index] as Record<string, unknown> | null;
      if (!rawItem || typeof rawItem !== 'object') {
        res.status(400).json({ error: `Receipt item ${index + 1} must be an object.` });
        return;
      }

      const itemName = typeof rawItem.name === 'string' ? rawItem.name.trim() : '';
      const packSize = typeof rawItem.packSize === 'string' ? rawItem.packSize.trim() : undefined;
      const sku = typeof rawItem.sku === 'string' ? rawItem.sku.trim() : undefined;
      const category =
        typeof rawItem.category === 'string' ? rawItem.category.trim() : undefined;
      const unit = typeof rawItem.unit === 'string' ? rawItem.unit.trim() : undefined;
      const supplier =
        typeof rawItem.supplierName === 'string' ? rawItem.supplierName.trim() : undefined;
      const itemProductId =
        typeof rawItem.productId === 'string' ? rawItem.productId.trim() : undefined;
      const createNew =
        typeof rawItem.createNew === 'boolean' ? rawItem.createNew : undefined;
      const expiryDate =
        rawItem.expiryDate === null
          ? null
          : typeof rawItem.expiryDate === 'string'
            ? rawItem.expiryDate.trim()
            : undefined;

      if (
        !itemName ||
        itemName.length > 160 ||
        (rawItem.packSize !== undefined && typeof rawItem.packSize !== 'string') ||
        (packSize !== undefined && packSize.length > 80) ||
        (rawItem.sku !== undefined && typeof rawItem.sku !== 'string') ||
        (sku !== undefined && sku.length > 80) ||
        (rawItem.category !== undefined && typeof rawItem.category !== 'string') ||
        (category !== undefined && category.length > 80) ||
        (rawItem.unit !== undefined && typeof rawItem.unit !== 'string') ||
        (unit !== undefined && unit.length > 40) ||
        (rawItem.supplierName !== undefined && typeof rawItem.supplierName !== 'string') ||
        (supplier !== undefined && supplier.length > 160) ||
        (rawItem.productId !== undefined && !itemProductId) ||
        (rawItem.createNew !== undefined && typeof rawItem.createNew !== 'boolean') ||
        (rawItem.expiryDate !== undefined &&
          rawItem.expiryDate !== null &&
          typeof rawItem.expiryDate !== 'string') ||
        typeof rawItem.quantity !== 'number' ||
        !Number.isSafeInteger(rawItem.quantity) ||
        Number(rawItem.quantity) <= 0 ||
        typeof rawItem.unitCost !== 'number' ||
        !Number.isFinite(rawItem.unitCost) ||
        rawItem.unitCost < 0 ||
        typeof rawItem.sellingPrice !== 'number' ||
        !Number.isFinite(rawItem.sellingPrice) ||
        rawItem.sellingPrice < 0 ||
        (expiryDate !== undefined && expiryDate !== null && !isValidExpiryDate(expiryDate))
      ) {
        res.status(400).json({
          error: `Receipt item ${index + 1} has invalid fields. Name, positive integer quantity, cost, and selling price are required; expiryDate must be YYYY-MM-DD when provided.`,
        });
        return;
      }
      if (!Number.isFinite(rawItem.quantity * rawItem.unitCost)) {
        res.status(400).json({ error: `Receipt item ${index + 1} total cost is too large.` });
        return;
      }

      if (itemProductId && createNew) {
        res.status(400).json({
          error: `Receipt item ${index + 1} cannot specify both productId and createNew.`,
        });
        return;
      }

      let matchedProduct: Product | undefined;
      let isAmbiguousMatch = false;
      if (itemProductId) {
        matchedProduct = products.find((product) => product.id === itemProductId);
        if (!matchedProduct) {
          res.status(404).json({ error: `Receipt item ${index + 1} product was not found in this shop.` });
          return;
        }
      } else if (!createNew) {
        const normalizedSku = sku ? normalizeProductMatchValue(sku) : '';
        const normalizedName = normalizeProductMatchValue(itemName);
        const normalizedPackSize = packSize ? normalizeProductMatchValue(packSize) : '';
        let candidates = normalizedSku
          ? products.filter((product) => normalizeProductMatchValue(product.sku) === normalizedSku)
          : [];
        if (candidates.length === 0) {
          candidates = products.filter((product) => {
            if (normalizeProductMatchValue(product.name) !== normalizedName) return false;
            return (
              !normalizedPackSize ||
              normalizeProductMatchValue(product.packSize) === normalizedPackSize
            );
          });
        }

        if (candidates.length === 1) {
          matchedProduct = candidates[0];
        } else if (candidates.length > 1) {
          isAmbiguousMatch = true;
          ambiguousItems.push({
            index,
            name: itemName,
            candidates: candidates.map((product) => ({
              id: product.id,
              name: product.name,
              packSize: product.packSize,
            })),
          });
        }
      }

      if (!matchedProduct && !isAmbiguousMatch && (!packSize || !unit)) {
        res.status(400).json({
          error: `Receipt item ${index + 1} needs packSize and unit to create a new product.`,
        });
        return;
      }

      resolvedItems.push({
        item: {
          name: itemName,
          packSize,
          sku,
          category,
          quantity: Number(rawItem.quantity),
          unit,
          unitCost: rawItem.unitCost,
          sellingPrice: rawItem.sellingPrice,
          expiryDate,
          productId: itemProductId,
          createNew,
          supplierName: supplier,
        },
        product: matchedProduct,
      });
    }

    if (ambiguousItems.length > 0) {
      res.status(409).json({
        error: 'Some receipt items match multiple existing products. Select productId or set createNew to true for those items.',
        ambiguousItems,
      });
      return;
    }

    const appliedItems: Array<{
      productId: string;
      name: string;
      packSize: string;
      quantityAdded: number;
      created: boolean;
    }> = [];

    for (const resolved of resolvedItems) {
      const { item } = resolved;
      const purchaseSupplier =
        item.supplierName || normalizedSupplier || resolved.product?.supplierName || 'General Distributor';
      let product = resolved.product;

      if (!product) {
        product = await store.createProduct(shop.id, {
          name: item.name,
          packSize: item.packSize!,
          sku: item.sku || `RCPT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          category: item.category || 'General',
          costPrice: item.unitCost,
          sellingPrice: item.sellingPrice,
          supplierName: purchaseSupplier,
          stockQuantity: 0,
          unit: item.unit!,
          reorderLevel: 5,
          expiryDate: item.expiryDate || null,
          actorName: staffMember.name,
          actorRole: staffMember.role,
          channel: 'whatsapp',
        });
      }

      const purchaseResult = await store.recordPurchase(shop.id, {
        productId: product.id,
        supplierName: purchaseSupplier,
        quantity: item.quantity,
        unitCost: item.unitCost,
        expiryDate: item.expiryDate,
        note: `WhatsApp receipt ${sourceMessageId.trim()}`,
        actorName: staffMember.name,
        actorRole: staffMember.role,
        channel: 'whatsapp',
      });
      if (!purchaseResult) {
        res.status(404).json({ error: `Product ${product.id} disappeared before the receipt could be recorded.` });
        return;
      }

      product = purchaseResult.product;
      if (product.sellingPrice !== item.sellingPrice) {
        const updated = await store.updateProduct(shop.id, product.id, {
          sellingPrice: item.sellingPrice,
          actorName: staffMember.name,
          actorRole: staffMember.role,
          channel: 'whatsapp',
          reason: `Selling price confirmed from WhatsApp receipt ${sourceMessageId.trim()}`,
        });
        if (!updated) {
          res.status(404).json({ error: `Product ${product.id} disappeared before its selling price could be updated.` });
          return;
        }
        product = updated;
      }

      appliedItems.push({
        productId: product.id,
        name: product.name,
        packSize: product.packSize,
        quantityAdded: item.quantity,
        created: !resolved.product,
      });
    }

    await store.markMessageProcessed(dedupeMessageId);
    await invalidateShopCache(shop.id);
    res.json({
      ok: true,
      duplicate: false,
      shop: { id: shop.id, name: shop.name },
      items: appliedItems,
    });
  });

  async function handleTwilioWebhook(req: Request, res: Response) {
    try {
      const sigCheck = verifyTwilioSignature(req, req.header('x-twilio-signature'));
      if (!sigCheck.valid) {
        res.status(403).type('text/plain').send('Invalid Twilio signature.');
        return;
      }

      const body = (req.body || {}) as Record<string, string | undefined>;
      const fromPhone = stripWhatsappPrefix(body.From);
      const toBusinessPhone = stripWhatsappPrefix(body.To);
      const messageId = String(body.MessageSid || body.SmsMessageSid || `twilio.${Date.now()}`);
      let messageText = String(body.Body || '').trim();
      const numMedia = Number(body.NumMedia || '0');
      const mediaUrl = body.MediaUrl0;
      const mediaType = body.MediaContentType0 || '';

      if (!fromPhone) {
        res.status(400).type('text/plain').send('Missing From phone number.');
        return;
      }

      if (numMedia > 0 && mediaUrl) {
        if (mediaType.toLowerCase().startsWith('audio/')) {
          const media = await downloadTwilioMediaAsBase64(mediaUrl, mediaType);
          if (!media) {
            res
              .status(200)
              .type('text/xml')
              .send(
                buildTwimlMessageXml(
                  'To transcribe WhatsApp voice notes via Twilio, make sure TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are set in your server environment variables. For now, please type your question.'
                )
              );
            return;
          }
          const transcript = await transcribeVoiceNote(media.base64, media.mimeType);
          if (!transcript) {
            res
              .status(200)
              .type('text/xml')
              .send(
                buildTwimlMessageXml(
                  'I could not hear that voice note clearly. Please try again or type the product name.'
                )
              );
            return;
          }
          messageText = transcript;
        } else if (!messageText) {
          res
            .status(200)
            .type('text/xml')
            .send(
              buildTwimlMessageXml(
                'Sabi AI currently reads text messages and WhatsApp voice notes. Please type your product question or send a voice note.'
              )
            );
          return;
        }
      }

      if (!messageText) {
        res.status(200).type('text/xml').send(buildTwimlMessageXml());
        return;
      }

      const result = await processIncomingWhatsAppEvent({
        messageId,
        toBusinessPhone,
        fromPhone,
        messageText,
      });

      if (result.status === 'duplicate') {
        res.status(200).type('text/xml').send(buildTwimlMessageXml());
        return;
      }

      const formatted = formatTwilioReplyText(result.replyText, result.options);
      res.status(200).type('text/xml').send(buildTwimlMessageXml(formatted));
    } catch (err) {
      console.error('Twilio WhatsApp webhook error:', err);
      res
        .status(200)
        .type('text/xml')
        .send(
          buildTwimlMessageXml(
            'Sorry, Sabi AI encountered a temporary issue processing that message. Please try again.'
          )
        );
    }
  }

  // Dedicated Twilio WhatsApp Sandbox & Production Webhook (POST application/x-www-form-urlencoded)
  app.post('/api/whatsapp/twilio', handleTwilioWebhook);

  // Meta WhatsApp Webhook Verification Handshake (GET)
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : undefined;
    const token =
      typeof req.query['hub.verify_token'] === 'string'
        ? req.query['hub.verify_token']
        : undefined;
    const challenge =
      typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : undefined;

    const verified = verifyWebhookChallenge(mode, token, challenge);
    if (!verified.ok || !verified.challenge) {
      res.status(403).send('Forbidden');
      return;
    }

    res.status(200).type('text/plain').send(verified.challenge);
  });

  // Dual WhatsApp Business Cloud API + Twilio + Simulator Webhook (POST)
  app.post('/api/whatsapp/webhook', async (req: RequestWithRawBody, res) => {
    try {
      // Branch 0: Twilio WhatsApp form-urlencoded webhook
      if (isTwilioWebhookBody(req.body)) {
        await handleTwilioWebhook(req, res);
        return;
      }

      // Branch 1: Real Meta WhatsApp Cloud API payload
      if (req.body && req.body.object === 'whatsapp_business_account') {
        const sigCheck = verifyMetaSignature(req.rawBody, req.header('x-hub-signature-256'));
        if (!sigCheck.valid) {
          res.status(401).json({ error: 'Invalid Meta webhook signature.' });
          return;
        }

        const incomingMessages = parseMetaWebhookPayload(req.body);
        const results: Array<{ messageId: string; status: string; outboundSent: boolean }> = [];

        for (const msg of incomingMessages) {
          if (msg.kind === 'unsupported') {
            const sent = await sendMetaWhatsAppReply({
              phoneNumberId: msg.phoneNumberId,
              to: msg.fromPhone,
              replyText:
                'Sabi AI currently reads text messages and WhatsApp voice notes. Please type your product question or send a short voice note.',
            });
            results.push({
              messageId: msg.messageId,
              status: 'unsupported_type',
              outboundSent: sent.sent,
            });
            continue;
          }

          let textToProcess = msg.text;
          if (msg.kind === 'audio' && msg.audioId) {
            const media = await downloadMetaMediaAsBase64(msg.audioId);
            if (!media) {
              const sent = await sendMetaWhatsAppReply({
                phoneNumberId: msg.phoneNumberId,
                to: msg.fromPhone,
                replyText:
                  'Could not download that WhatsApp voice note. Please check your message or type the product name.',
              });
              results.push({
                messageId: msg.messageId,
                status: 'media_download_failed',
                outboundSent: sent.sent,
              });
              continue;
            }
            const transcript = await transcribeVoiceNote(media.base64, media.mimeType);
            if (!transcript) {
              const sent = await sendMetaWhatsAppReply({
                phoneNumberId: msg.phoneNumberId,
                to: msg.fromPhone,
                replyText:
                  'I could not hear that voice note clearly. Please try again or type the product name.',
              });
              results.push({
                messageId: msg.messageId,
                status: 'empty_transcript',
                outboundSent: sent.sent,
              });
              continue;
            }
            textToProcess = transcript;
          }

          const result = await processIncomingWhatsAppEvent({
            messageId: msg.messageId,
            phoneNumberId: msg.phoneNumberId,
            toBusinessPhone: msg.displayPhoneNumber,
            fromPhone: msg.fromPhone,
            messageText: textToProcess,
            interactiveReplyId: msg.interactiveReplyId,
          });

          if (result.status !== 'duplicate' && result.replyText) {
            const outbound = await sendMetaWhatsAppReply({
              phoneNumberId: result.whatsappPhoneNumberId || msg.phoneNumberId,
              to: msg.fromPhone,
              replyText: result.replyText,
              options: result.options,
              pendingConfirmation: result.pendingConfirmation,
            });
            results.push({
              messageId: msg.messageId,
              status: result.status,
              outboundSent: outbound.sent,
            });
          } else {
            results.push({
              messageId: msg.messageId,
              status: result.status,
              outboundSent: false,
            });
          }
        }

        res.status(200).json({ ok: true, processed: results });
        return;
      }

      // Branch 2: In-app WhatsApp Simulator JSON payload
      const {
        messageId,
        shopId,
        toBusinessPhone,
        fromPhone,
        messageText,
        history,
        selectedProductId,
        confirmedAction,
      } = req.body || {};

      if (!shopId || !fromPhone || (!messageText && !selectedProductId && !confirmedAction)) {
        res.status(400).json({
          error: 'shopId, fromPhone, and messageText (or action) are required.',
        });
        return;
      }

      const authorizedShop = await authorizeShopAccess(req, res, String(shopId));
      if (!authorizedShop) {
        return;
      }

      const result = await processIncomingWhatsAppEvent({
        messageId: String(messageId || `wamid.${Date.now()}`),
        shopId: authorizedShop.id,
        toBusinessPhone: toBusinessPhone ? String(toBusinessPhone) : undefined,
        fromPhone: String(fromPhone),
        messageText: String(messageText || ''),
        history: Array.isArray(history) ? history : undefined,
        selectedProductId: selectedProductId ? String(selectedProductId) : undefined,
        confirmedAction,
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process WhatsApp message.';
      console.error('WhatsApp webhook error:', err);
      res.status(500).json({ status: 'error', error: message });
    }
  });

  // Voice note transcription + WhatsApp lookup pipeline (Simulator)
  app.post('/api/whatsapp/voice', async (req, res) => {
    try {
      const { messageId, shopId, fromPhone, audioBase64, mimeType, history } = req.body || {};
      if (!shopId || !fromPhone || !audioBase64) {
        res.status(400).json({ error: 'shopId, fromPhone, and audioBase64 are required.' });
        return;
      }
      const authorizedShop = await authorizeShopAccess(req, res, String(shopId));
      if (!authorizedShop) {
        return;
      }

      const transcript = await transcribeVoiceNote(
        String(audioBase64),
        String(mimeType || 'audio/webm')
      );
      if (!transcript) {
        res.status(422).json({
          error: 'Could not transcribe voice note clearly. Please try speaking closer to the mic.',
        });
        return;
      }

      const result = await processIncomingWhatsAppEvent({
        messageId: String(messageId || `wamid.voice.${Date.now()}`),
        shopId: authorizedShop.id,
        fromPhone: String(fromPhone),
        messageText: transcript,
        history: Array.isArray(history) ? history : undefined,
      });

      res.json({ ...result, transcript });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to process voice note.';
      console.error('Voice note error:', err);
      res.status(500).json({ status: 'error', error: message });
    }
  });

  // Never fall through unmatched /api/* routes to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API route error:', err);
    if (res.headersSent) return;
    const rawMessage = err instanceof Error ? err.message : '';
    if (
      rawMessage.includes('Supabase is required for hosted use') ||
      rawMessage.includes('Supabase schema not ready') ||
      rawMessage.includes('Supabase is not ready')
    ) {
      res.status(503).json({
        error:
          'Database connection is not ready yet. Check SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and your database tables.',
      });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
