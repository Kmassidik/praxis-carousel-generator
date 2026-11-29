-- Praxis Carousel Generator — Supabase Schema & RLS Migration
-- Covers Phase 1 (Drafts/Versions), Phase 2 (Brand Kits), Phase 3 (Pillars, Calendar, Performance)

create table if not exists carousel_brand_kits (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  brand_id uuid not null,
  name text not null,
  primary_color text not null default '#4f46e5',
  secondary_color text not null default '#1e1b4b',
  accent_color text not null default '#fbbf24',
  background_color text not null default '#0f172a',
  text_color text not null default '#f8fafc',
  display_font text not null default 'Plus Jakarta Sans',
  body_font text not null default 'Plus Jakarta Sans',
  logo_storage_path text,
  guidelines text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists carousel_content_pillars (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  brand_id uuid not null,
  name text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  unique (brand_id, name)
);

create table if not exists carousel_documents (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  brand_id uuid not null,
  created_by uuid not null,
  pillar_id uuid references carousel_content_pillars(id) on delete set null,
  brand_kit_id uuid references carousel_brand_kits(id) on delete set null,
  title text not null,
  aspect text not null check (aspect in ('4:5', '1:1')),
  style_set_id text not null default 'editorial-dark',
  document jsonb not null,
  status text not null default 'draft' check (status in ('draft', 'ready', 'published')),
  revision int not null default 1 check (revision >= 1),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_carousel_documents_brand on carousel_documents (brand_id, updated_at desc) where deleted_at is null;

create table if not exists carousel_versions (
  id uuid primary key default gen_random_uuid(),
  carousel_id uuid not null references carousel_documents(id) on delete cascade,
  revision int not null,
  document jsonb not null,
  created_at timestamptz not null default now(),
  unique (carousel_id, revision)
);

create table if not exists carousel_calendar_entries (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  brand_id uuid not null,
  carousel_id uuid not null references carousel_documents(id) on delete cascade,
  scheduled_for timestamptz not null,
  scheduled_revision int not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists carousel_performance_logs (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  brand_id uuid not null,
  carousel_id uuid not null references carousel_documents(id) on delete cascade,
  published_at timestamptz not null,
  reach int check (reach is null or reach >= 0),
  likes int check (likes is null or likes >= 0),
  comments int check (comments is null or comments >= 0),
  saves int check (saves is null or saves >= 0),
  shares int check (shares is null or shares >= 0),
  created_at timestamptz not null default now()
);

-- Enable Row Level Security (agency-scoped)
alter table carousel_brand_kits enable row level security;
alter table carousel_content_pillars enable row level security;
alter table carousel_documents enable row level security;
alter table carousel_versions enable row level security;
alter table carousel_calendar_entries enable row level security;
alter table carousel_performance_logs enable row level security;

-- Helper policy pattern (requires profiles(id, agency_id) in Praxis Supabase)
create policy "agency_access_carousel_documents" on carousel_documents
  for all using (
    agency_id in (select agency_id from profiles where id = auth.uid())
  );

create policy "agency_access_carousel_brand_kits" on carousel_brand_kits
  for all using (
    agency_id in (select agency_id from profiles where id = auth.uid())
  );

create policy "agency_access_carousel_pillars" on carousel_content_pillars
  for all using (
    agency_id in (select agency_id from profiles where id = auth.uid())
  );

create policy "agency_access_carousel_calendar" on carousel_calendar_entries
  for all using (
    agency_id in (select agency_id from profiles where id = auth.uid())
  );

create policy "agency_access_carousel_performance" on carousel_performance_logs
  for all using (
    agency_id in (select agency_id from profiles where id = auth.uid())
  );

create policy "agency_access_carousel_versions" on carousel_versions
  for all using (
    carousel_id in (
      select id from carousel_documents
      where agency_id in (select agency_id from profiles where id = auth.uid())
    )
  );
