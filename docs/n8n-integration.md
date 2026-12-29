# n8n WhatsApp integration

The app exposes a server-to-server API for an n8n WhatsApp workflow. n8n handles the conversation, receipt-image OCR, and WhatsApp delivery; the app resolves shop/staff context and applies confirmed inventory changes through the same store logic used by the dashboard.

n8n must validate the WhatsApp provider's webhook signature before trusting the sender number or message ID it sends to this API.

## Database schema

Share [`n8n-tables.sql`](./n8n-tables.sql) with the n8n developer for the relevant table definitions. It is a reference extract, not a standalone migration; the full app schema remains [`supabase/schema.sql`](../supabase/schema.sql). The integration is designed for n8n to use the protected app API below; it does not require direct database writes or an n8n-specific migration.

The main records involved are `shops`, `staff`, `products`, `purchases`, `activities`, `staff_notifications`, and `processed_messages`. Product, purchase, and staff records are scoped by `shop_id`.

## Configure authentication

Set `N8N_API_TOKEN` in the app server environment and configure the same value as an n8n credential. Use a random value of at least 32 characters. Send it as:

```http
Authorization: Bearer <N8N_API_TOKEN>
Content-Type: application/json
```

If the token is unset or shorter than 32 characters, integration requests return `503`. Missing or incorrect credentials return `401`.

## Report a retailer's WhatsApp connection

After a retailer completes provider authorization, n8n can update that shop's connection record:

`POST /api/integrations/n8n/whatsapp/connection`

This is the app-side completion/update endpoint; it does not start Meta signup. The dashboard's disabled setup button still needs to be wired to the n8n onboarding flow. That flow must carry the authenticated shop ID through a tamper-resistant state value and verify it on callback.

For Meta, call this only after provider authorization and webhook subscription succeed:

```json
{
  "shopId": "shop-id-from-the-authenticated-dashboard",
  "provider": "meta",
  "status": "connected",
  "businessAccountId": "meta-whatsapp-business-account-id",
  "phoneNumberId": "meta-phone-number-id",
  "businessPhoneNumber": "+2348012345678"
}
```

`shopId`, provider IDs, and the verified business number must come from the successful onboarding flow, not from an untrusted message. `status` can be `pending`, `connected`, or `not_connected`. A Meta connection requires both Meta IDs and a verified business number; Twilio requires the verified business number. The API rejects demo/unowned shops and prevents a Meta Phone Number ID from being linked to multiple shops.

When a connection is reported as `connected`, the dashboard reflects the provider connection but leaves the assistant paused until the seller enables it. Do not report `connected` before the provider is ready to receive and send messages. To disconnect, report `status: "not_connected"`; this clears the provider IDs and pauses the assistant.

Never send provider access tokens to this API or store them in ordinary shop columns. Keep them in n8n's encrypted credentials store (or another server-side secret store), and never include them in logs or webhook responses.

## Get context for an incoming message

`POST /api/integrations/n8n/whatsapp/context`

```json
{
  "messageId": "provider-message-id",
  "fromPhone": "2348012345678",
  "phoneNumberId": "meta-phone-number-id",
  "messageText": "How many Milo tins are left?"
}
```

For Twilio, send `toBusinessPhone` instead of `phoneNumberId`. `messageId`, `fromPhone`, one business-number identity, and `messageText` are required. The endpoint resolves the shop using the exact receiving business identity, checks whether the sender is active staff, records the WhatsApp activity, and returns product data only for authorized staff. Unknown business numbers are not routed by sender phone alone. Product results omit supplier costs.

Successful authorized response:

```json
{
  "ok": true,
  "duplicate": false,
  "accessAllowed": true,
  "shop": { "id": "shop-id", "name": "Shop name" },
  "staff": { "id": "staff-id", "name": "Staff name", "role": "manager" },
  "products": [
    {
      "id": "product-id",
      "name": "Milo",
      "packSize": "400 g tin",
      "sku": "MILO-400",
      "sellingPrice": 4800,
      "stockQuantity": 12,
      "unit": "tins",
      "reorderLevel": 5
    }
  ]
}
```

When the message ID was already processed, the response is `{ "ok": true, "duplicate": true }`; do not send a second reply. Paused shops and unregistered/inactive senders return `accessAllowed: false` with no product data.

## Apply a confirmed inventory change

`POST /api/integrations/n8n/whatsapp/inventory-update`

```json
{
  "fromPhone": "2348012345678",
  "phoneNumberId": "meta-phone-number-id",
  "productId": "product-id",
  "action": "set_stock_quantity",
  "value": 20,
  "reason": "Restocked",
  "confirmed": true
}
```

Use `toBusinessPhone` instead of `phoneNumberId` for Twilio. Supported actions are `set_stock_quantity` (a non-negative integer) and `set_selling_price` (a non-negative number). `value` is the new absolute value, not a delta. Only active Owners and Managers can update inventory. n8n must set `confirmed: true` only after the user explicitly confirms the proposed change; Attendants cannot make changes.

Updates go through the app store, which updates the dashboard data and creates the existing WhatsApp activity/notification records. The response includes the updated product’s ID, name, pack size, selling price, stock quantity, unit, and update time.

## Import a confirmed WhatsApp receipt

n8n owns the receipt image download/OCR and keeps the editable draft while staff corrects fields or resolves product matches in WhatsApp. Do not send an image or draft here; call the app only after an active staff member confirms the final parsed items.

`POST /api/integrations/n8n/whatsapp/receipt-import`

```json
{
  "sourceMessageId": "provider-receipt-message-id",
  "fromPhone": "2348012345678",
  "phoneNumberId": "meta-phone-number-id",
  "supplierName": "Supplier name",
  "confirmed": true,
  "items": [
    {
      "name": "Milo",
      "packSize": "400 g tin",
      "sku": "MILO-400",
      "quantity": 12,
      "unit": "tins",
      "unitCost": 3950,
      "sellingPrice": 4800,
      "expiryDate": "2027-06-30"
    }
  ]
}
```

For Twilio, use `toBusinessPhone` instead of `phoneNumberId`. Each item requires `name`, positive integer `quantity`, non-negative `unitCost`, and `sellingPrice`; if OCR did not find a selling price, collect it from staff before confirmation. `expiryDate` is optional and must be `YYYY-MM-DD` when provided. New products also require `packSize` and `unit`.

To match an existing product, include its `productId`, or provide an exact `sku`; otherwise the app matches normalized name and pack size. If there are multiple possible matches, the API returns `409` with candidates for n8n to present to staff. Set `createNew: true` to explicitly create a new product instead. If there is no match, the app creates a product after confirmation.

Any active staff member in the resolved shop can submit a confirmed receipt. The app records each purchase, increases existing stock or creates new products, applies cost/selling prices and expiry, and logs the activity so the dashboard reflects the restock. Repeating the same `sourceMessageId` returns `duplicate: true` rather than importing it again.

## Existing WhatsApp webhooks

The app already has Meta/Twilio webhook handlers at `/api/whatsapp/webhook` and `/api/whatsapp/twilio`. If n8n is configured to receive and reply to WhatsApp messages, configure the provider to send inbound messages to n8n instead of having both n8n and the app handle the same message.
