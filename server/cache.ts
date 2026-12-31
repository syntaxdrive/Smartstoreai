import Redis from 'ioredis';

const DEFAULT_TTL_SECONDS = 45;
const MAX_MEMORY_ENTRIES = 200;

export type CacheBackend = 'upstash-redis' | 'redis' | 'memory';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

const memoryCache = new Map<string, MemoryEntry>();
let redisClient: Redis | null = null;
let redisClientUrl = '';
let redisDisabledTemporarilyUntil = 0;

function cleanEnv(val?: string): string {
  return (val || '').trim().replace(/^["']|["']$/g, '').trim();
}

function getUpstashConfig(): { url: string; token: string } | null {
  const url = cleanEnv(process.env.UPSTASH_REDIS_REST_URL).replace(/\/+$/, '');
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  if (url && token && url.startsWith('https://')) {
    return { url, token };
  }
  return null;
}

function getRedisUrl(): string | null {
  const url = cleanEnv(process.env.REDIS_URL);
  if (url && (url.startsWith('redis://') || url.startsWith('rediss://'))) {
    return url;
  }
  return null;
}

function getRedisClient(): Redis | null {
  const url = getRedisUrl();
  if (!url || Date.now() < redisDisabledTemporarilyUntil) return null;

  if (!redisClient || redisClientUrl !== url) {
    if (redisClient) {
      redisClient.disconnect();
    }
    redisClientUrl = url;
    redisClient = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2500,
      lazyConnect: true,
      retryStrategy(times) {
        if (times > 3) {
          redisDisabledTemporarilyUntil = Date.now() + 30_000;
          return null;
        }
        return Math.min(times * 250, 1000);
      },
    });
    redisClient.on('error', (err) => {
      console.warn('Redis cache error (falling back to memory):', err.message);
      redisDisabledTemporarilyUntil = Date.now() + 15_000;
    });
  }
  return redisClient;
}

async function upstashCommand(args: Array<string | number>): Promise<unknown> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: unknown; error?: string };
    if (json.error) return null;
    return json.result ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function memoryGet(key: string): string | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
}

function memorySet(key: string, value: string, ttlSeconds: number): void {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

export function getCacheStatus(): { backend: CacheBackend; configured: boolean } {
  if (getUpstashConfig()) {
    return { backend: 'upstash-redis', configured: true };
  }
  if (getRedisUrl()) {
    return { backend: 'redis', configured: true };
  }
  return { backend: 'memory', configured: false };
}

export function shopDashboardCacheKey(shopId: string): string {
  return `sabi:v1:shop:${encodeURIComponent(shopId)}:dashboard`;
}

export function userShopsCacheKey(userId: string): string {
  return `sabi:v1:user:${encodeURIComponent(userId)}:shops`;
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  let raw: string | null = null;

  if (getUpstashConfig()) {
    const result = await upstashCommand(['GET', key]);
    if (typeof result === 'string') {
      raw = result;
    }
  } else {
    const client = getRedisClient();
    if (client) {
      try {
        if (client.status === 'wait') {
          await client.connect();
        }
        raw = await client.get(key);
      } catch {
        raw = null;
      }
    }
  }

  if (raw === null) {
    raw = memoryGet(key);
  }
  if (!raw) return null;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSeconds = DEFAULT_TTL_SECONDS
): Promise<void> {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return;
  }

  memorySet(key, serialized, ttlSeconds);

  if (getUpstashConfig()) {
    await upstashCommand(['SET', key, serialized, 'EX', ttlSeconds]);
    return;
  }

  const client = getRedisClient();
  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.set(key, serialized, 'EX', ttlSeconds);
    } catch {
      // Fallback already populated in memoryCache
    }
  }
}

export async function cacheDelete(...keys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  if (uniqueKeys.length === 0) return;

  for (const key of uniqueKeys) {
    memoryCache.delete(key);
  }

  if (getUpstashConfig()) {
    await upstashCommand(['DEL', ...uniqueKeys]);
    return;
  }

  const client = getRedisClient();
  if (client) {
    try {
      if (client.status === 'wait') {
        await client.connect();
      }
      await client.del(...uniqueKeys);
    } catch {
      // Memory entries already invalidated
    }
  }
}

export async function invalidateShopCache(
  shopId: string,
  ownerUserId?: string | null
): Promise<void> {
  const keys = [shopDashboardCacheKey(shopId)];
  if (ownerUserId) {
    keys.push(userShopsCacheKey(ownerUserId));
  }
  await cacheDelete(...keys);
}

export async function invalidateUserShopsCache(userId: string): Promise<void> {
  await cacheDelete(userShopsCacheKey(userId));
}
