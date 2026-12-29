# Cloudflare deployment

The frontend is a static Vite build deployed to Cloudflare Pages. The existing Express API runs in a separate Cloudflare Worker through Cloudflare's Node.js HTTP server compatibility layer. Supabase remains the persistent database.

## Deploy the API Worker

1. Install dependencies with `npm install`.
2. Add the server-only values as Worker secrets:

   ```powershell
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put N8N_API_TOKEN
   npx wrangler secret put GROQ_API_KEY
   ```

   Use `GEMINI_API_KEY` instead of `GROQ_API_KEY` if Gemini is the configured AI provider. Add only the selected WhatsApp provider's credentials: Meta uses `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, and `WHATSAPP_PHONE_NUMBER_ID`; Twilio uses `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN`. Set `WAITLIST_SECRET_ROUTE` and `WAITLIST_ADMIN_KEY` only if the private waitlist export endpoint is enabled.
3. Start the API locally with `npm run cf:dev`, or deploy it with `npm run cf:deploy:api`.
4. In the Cloudflare dashboard, add a Worker route for `your-domain.example/api/*` to `sabi-ai-api`. Keep the Pages project on the same custom domain so browser requests to `/api/*` reach the API Worker and all other paths reach Pages.

The current frontend uses same-origin `/api/...` requests, so the `pages.dev` preview hostname will not reach the API Worker by itself; use the shared custom domain for end-to-end testing. The Worker marks itself as hosted so the API requires Supabase and never treats temporary Worker filesystem storage as a database. A dependency override selects the Worker-compatible `iconv-lite` implementation used by Express's body parser.

## Deploy the frontend to Pages

Configure the Pages project with:

- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: repository root

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as Pages build variables. These are public browser values; do not add the Supabase service-role key or any API/WhatsApp secret as a `VITE_*` variable.

If deploying from the command line, build first and run `npm run cf:deploy:pages`. Wrangler will ask for the Pages project name if it is not already configured.

## Database and secrets

Run [`../supabase/schema.sql`](../supabase/schema.sql) in Supabase before deploying. Keep the Worker secrets in Cloudflare's secret store. Configure the same `N8N_API_TOKEN` in n8n, and update the n8n callback/webhook URLs to the Pages custom domain's `/api/...` paths.

The Worker download of the waitlist spreadsheet is generated in memory from Supabase data. Cloudflare Worker filesystem storage is never used as persistent application data; local Node development retains its existing JSON and spreadsheet files.
