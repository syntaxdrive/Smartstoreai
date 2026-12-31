# Production setup

## Server configuration

Configure these values in the deployed server environment:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GROQ_API_KEY` or `GEMINI_API_KEY` for the app's built-in AI features

Configure these public values in the frontend build environment:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

The anon key is designed to be public; never put the service-role key in the frontend build environment. The older `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` names remain supported. Enable email/password under Supabase Authentication providers. Supabase’s email-confirmation setting controls whether a new seller must verify their address before signing in. Add the deployed app URL and local development URL to Supabase Authentication’s allowed redirect URLs.

If n8n is processing WhatsApp messages, also configure `N8N_API_TOKEN` on the app server and store the same token as an n8n credential. Configure the Meta or Twilio webhook secrets required by the provider you select.

The service-role key must never be exposed in frontend code. The dashboard uses Supabase Auth for identity and the Supabase database for shop data; email/password credentials are handled by Supabase Auth, not stored in a public app table. The app server validates Supabase access tokens before allowing shop access. Hosted deployments fail closed if Supabase is not configured or its schema cannot be reached; they do not create sellers in temporary local storage.

For a Cloudflare Pages frontend and a separate Cloudflare Worker API, follow [`cloudflare-deployment.md`](./cloudflare-deployment.md).

## Database setup

Run [`../supabase/schema.sql`](../supabase/schema.sql) in the Supabase SQL editor. The updated script links `shops.owner_user_id` to Supabase Auth, adds WhatsApp Business Account metadata and a unique Phone Number ID mapping, and drops the old `public.app_users` password table. Existing shop rows are preserved; old non-UUID owner IDs become unowned. Existing custom app accounts cannot be migrated because their passwords are not Supabase Auth credentials. This migration assumes there are no real custom accounts to preserve, as currently confirmed.

The migration preserves shop, product, staff, and activity rows; it drops only the obsolete `app_users` table and clears legacy non-UUID shop owner IDs. Legacy demo shops remain hidden from sellers.

## Seller onboarding

1. Select **Create shop account** from the landing page.
2. Enter the seller's name, email, password, shop name, location, owner WhatsApp number, and shop WhatsApp business number.
3. Supabase Auth creates the identity. If email confirmation is enabled, the seller verifies the address and signs in before the saved shop setup is completed.
4. The app creates the private shop and registers its owner as the first staff member.
5. Add products and other staff in the dashboard.
6. Open **WhatsApp settings** to save the business number and review the connection steps.

Sabi is free during the pilot. Pricing and paid plans will be introduced later; no subscription payment is currently required.

The dashboard currently provides a provider-neutral setup guide only; it does not yet authorize a number or connect WhatsApp. Choose and integrate a provider before expecting inbound messages. Do not mark a shop connected until provider authorization succeeds. For the n8n workflow and receipt-import API contract, see [`n8n-integration.md`](./n8n-integration.md).

Supabase Auth manages browser sessions and token refresh. Signing out ends the Supabase Auth session.
