import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { afterEach, test } from 'node:test';
import { createApiApp } from './app.ts';

const originalToken = process.env.N8N_API_TOKEN;

afterEach(() => {
  if (originalToken === undefined) {
    delete process.env.N8N_API_TOKEN;
  } else {
    process.env.N8N_API_TOKEN = originalToken;
  }
});

async function post(
  path: string,
  payload: unknown,
  authorization?: string
): Promise<Response> {
  const server = createServer(createApiApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    return await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(authorization ? { authorization } : {}),
      },
      body: JSON.stringify(payload),
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('n8n endpoints stay disabled without a configured token', async () => {
  delete process.env.N8N_API_TOKEN;

  const response = await post('/api/integrations/n8n/whatsapp/context', {});

  assert.equal(response.status, 503);
});

test('n8n endpoints reject invalid credentials before processing input', async () => {
  process.env.N8N_API_TOKEN = 'a'.repeat(32);

  const response = await post(
    '/api/integrations/n8n/whatsapp/context',
    {},
    'Bearer incorrect-token'
  );

  assert.equal(response.status, 401);
});

test('n8n endpoints validate input after authenticating the caller', async () => {
  process.env.N8N_API_TOKEN = 'a'.repeat(32);

  const response = await post(
    '/api/integrations/n8n/whatsapp/context',
    {},
    `Bearer ${process.env.N8N_API_TOKEN}`
  );

  assert.equal(response.status, 400);
});

test('WhatsApp connection updates require a valid onboarding payload', async () => {
  process.env.N8N_API_TOKEN = 'a'.repeat(32);

  const response = await post(
    '/api/integrations/n8n/whatsapp/connection',
    {},
    `Bearer ${process.env.N8N_API_TOKEN}`
  );

  assert.equal(response.status, 400);
});

test('n8n inventory changes require explicit confirmation', async () => {
  process.env.N8N_API_TOKEN = 'a'.repeat(32);

  const response = await post(
    '/api/integrations/n8n/whatsapp/inventory-update',
    {
      fromPhone: '+2348031110002',
      toBusinessPhone: '+2348035550100',
      productId: 'prod_milo_400',
      action: 'set_stock_quantity',
      value: 20,
      confirmed: false,
    },
    `Bearer ${process.env.N8N_API_TOKEN}`
  );

  assert.equal(response.status, 409);
});

test('n8n receipt imports require confirmation before processing', async () => {
  process.env.N8N_API_TOKEN = 'a'.repeat(32);

  const response = await post(
    '/api/integrations/n8n/whatsapp/receipt-import',
    {
      sourceMessageId: 'receipt-message-id',
      fromPhone: '+2348031110002',
      toBusinessPhone: '+2348035550100',
      confirmed: false,
      items: [
        {
          name: 'Milo',
          quantity: 12,
          unitCost: 3950,
          sellingPrice: 4800,
        },
      ],
    },
    `Bearer ${process.env.N8N_API_TOKEN}`
  );

  assert.equal(response.status, 409);
});

test('creating a shop requires a signed-in account', async () => {
  const response = await post('/api/shops', {
    name: 'Private shop',
    location: 'Lagos',
    whatsappNumber: '+2348012345678',
    ownerName: 'Shop owner',
    ownerPhone: '+2348012345678',
  });

  assert.equal(response.status, 401);
});

test('password registration is handled by Supabase Auth, not the app API', async () => {
  const response = await post('/api/auth/register', {
    name: 'Shop owner',
    email: 'owner@example.test',
    password: 'secure-password',
  });

  assert.equal(response.status, 404);
});
