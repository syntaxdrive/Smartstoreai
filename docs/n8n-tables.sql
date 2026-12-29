-- Reference extract for the n8n WhatsApp integration.
-- Do not use this as a standalone migration. The full app schema is supabase/schema.sql.

create table if not exists public.shops (
  id text primary key,
  owner_user_id uuid references auth.users(id) on delete set null,
  is_demo boolean not null default false,
  name text not null,
  location text not null,
  category text not null default 'Supermarket & Provisions',
  whatsapp_number text not null,
  whatsapp_phone_number_id text,
  whatsapp_business_account_id text,
  whatsapp_provider text,
  whatsapp_connection_status text not null default 'not_connected',
  whatsapp_connected boolean not null default false,
  plan_id text not null default 'starter',
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  name text not null,
  pack_size text not null,
  sku text not null,
  category text not null default 'General',
  cost_price numeric not null default 0,
  selling_price numeric not null default 0,
  previous_selling_price numeric,
  last_price_update_at timestamptz not null default now(),
  supplier_name text not null default 'General Distributor',
  stock_quantity integer not null default 0,
  unit text not null default 'units',
  reorder_level integer not null default 5,
  expiry_date text,
  price_review_flag boolean not null default false,
  price_review_reason text,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'Owner'
);

create table if not exists public.staff (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  name text not null,
  phone text not null,
  role text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  product_id text not null,
  product_name text not null,
  supplier_name text not null,
  quantity integer not null,
  unit text not null,
  unit_cost numeric not null,
  previous_cost_price numeric not null,
  total_cost numeric not null,
  cost_increased boolean not null default false,
  note text,
  recorded_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  type text not null,
  actor_name text not null,
  actor_role text not null,
  actor_phone text,
  product_id text,
  product_name text,
  summary text not null,
  detail text,
  channel text not null default 'dashboard',
  created_at timestamptz not null default now()
);

create table if not exists public.staff_notifications (
  id text primary key,
  shop_id text not null references public.shops(id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  actor_name text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.processed_messages (
  message_id text primary key,
  created_at timestamptz not null default now()
);
