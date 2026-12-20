-- =============================================================================
-- Candii Creative Intelligence — core schema
--
-- Model:  CREATIVE (the video)  1──*  DEPLOYMENT (one use in one Meta ad)
--         DEPLOYMENT 1──* ACTIVE PERIOD (pause / resume of the same ad)
--         AD 1──* DAILY PERFORMANCE (date + ad + reporting scope)
-- Performance is stored per Meta ad and attributed to creatives through
-- deployments, so attaching an ad to a creative later automatically attributes
-- all of that ad's history, and nothing is ever stored twice.
-- =============================================================================

create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('admin', 'ads_manager', 'creative');

create type public.creative_status as enum (
  'received', 'under_review', 'approved', 'ready_for_testing', 'testing',
  'live', 'paused', 'winner', 'underperforming', 'failed', 'archived'
);

create type public.deployment_status as enum (
  'scheduled', 'active', 'paused', 'completed', 'rejected', 'archived'
);

-- ---------------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Users (profiles mirror auth.users) and invitations
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '',
  email       text not null,
  role        public.app_role,            -- null = signed up but not invited: no access
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- An admin invites an e-mail address with a role. Roles are only ever granted
-- through this table (never from user-editable sign-up metadata).
create table public.invitations (
  email        text primary key check (email = lower(email)),
  role         public.app_role not null,
  name         text,
  invited_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz
);

-- Role helpers (security definer so policies can read profiles without recursion)
create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

create or replace function public.has_role(variadic roles public.app_role[])
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() = any (roles), false)
$$;

create or replace function public.is_member()
returns boolean
language sql stable security definer set search_path = public as $$
  select public.current_app_role() is not null
$$;

-- New auth user -> profile. Role comes from an invitation; the very first user
-- of a fresh installation becomes the admin (owner).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_inv public.invitations;
  v_role public.app_role;
  v_name text;
begin
  select * into v_inv from public.invitations where email = lower(new.email);
  if found then
    v_role := v_inv.role;
    v_name := coalesce(v_inv.name, '');
    update public.invitations set accepted_at = now() where email = v_inv.email;
  elsif not exists (select 1 from public.profiles where role = 'admin') then
    v_role := 'admin';
  end if;
  v_name := coalesce(nullif(v_name, ''), new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1));
  insert into public.profiles (id, email, name, role) values (new.id, lower(new.email), v_name, v_role);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Only admins may change role / active flag (users may edit their own name).
create or replace function public.guard_profile_update()
returns trigger language plpgsql as $$
begin
  if (new.role is distinct from old.role or new.active is distinct from old.active or new.email is distinct from old.email)
     and auth.uid() is not null and not public.has_role('admin') then
    raise exception 'Only an admin can change roles or deactivate users';
  end if;
  if old.id = auth.uid() and old.role = 'admin' and (new.role is distinct from 'admin' or not new.active)
     and (select count(*) from public.profiles where role = 'admin' and active) <= 1 then
    raise exception 'You are the only admin; promote another admin first';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
create table public.products (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  code         text not null unique check (code ~ '^[A-Z]{3}$'),
  description  text,
  active       boolean not null default true,
  next_number  integer not null default 1 check (next_number > 0),  -- Creative ID counter
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

insert into public.products (name, code, description, sort_order) values
  ('Candii Glow', 'GLO', 'Glutathione, vitamin C, zinc, biotin, amla, beetroot — daily skin-care support', 1),
  ('Candii Chill', 'CHI', 'Ashwagandha (KSM-66), L-theanine, L-tyrosine, B6, B12 — calm focus', 2),
  ('Candii Anti-Odour', 'AOD', 'Chlorophyllin, parsley, peppermint — freshness from within', 3);

-- Product code may not change once creatives use it (IDs embed the code).
create or replace function public.guard_product_update()
returns trigger language plpgsql as $$
begin
  if new.code is distinct from old.code and exists (select 1 from public.creatives where product_id = old.id) then
    raise exception 'Product code % is already used in Creative IDs and cannot change', old.code;
  end if;
  if new.next_number < old.next_number then
    raise exception 'The Creative ID counter can never go backwards';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Creative angles (dropdown, users can add custom ones)
-- ---------------------------------------------------------------------------
create table public.creative_angles (
  name        text primary key check (length(trim(name)) between 1 and 60),
  is_default  boolean not null default false,
  sort_order  integer not null default 100,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
insert into public.creative_angles (name, is_default, sort_order) values
  ('Doctor Recommendation', true, 1), ('UGC', true, 2), ('Customer Testimonial', true, 3),
  ('Product Demonstration', true, 4), ('Problem/Solution', true, 5), ('Educational', true, 6),
  ('Founder Story', true, 7), ('Influencer Review', true, 8), ('Lifestyle', true, 9),
  ('Before and After', true, 10), ('Offer/Discount', true, 11), ('Comparison', true, 12),
  ('Entertainment', true, 13), ('Other', true, 99);

-- ---------------------------------------------------------------------------
-- Creatives — the central record. One row per distinct video asset.
-- ---------------------------------------------------------------------------
create table public.creatives (
  id                      uuid primary key default gen_random_uuid(),
  creative_code           text not null unique,         -- CND-GLO-001, generated, immutable
  sequence_number         integer not null,
  name                    text not null check (length(trim(name)) between 1 and 200),
  product_id              uuid not null references public.products (id),
  parent_creative_id      uuid references public.creatives (id) on delete set null,  -- edited variant of
  video_storage_path      text not null unique,
  thumbnail_storage_path  text,
  original_filename       text not null,
  duration_seconds        numeric(8, 2) check (duration_seconds is null or duration_seconds >= 0),
  file_size               bigint check (file_size is null or file_size >= 0),
  mime_type               text,
  width                   integer,
  height                  integer,
  angle                   text references public.creative_angles (name) on update cascade,
  hook                    text,
  content_type            text,
  creator_name            text,
  editor_name             text,
  language                text,
  campaign_brief          text,
  tags                    text[] not null default '{}',
  notes                   text,
  status                  public.creative_status not null default 'received',
  uploaded_by             uuid references public.profiles (id) on delete set null,
  received_at             date not null default (now() at time zone 'Asia/Kolkata')::date,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  archived_at             timestamptz,
  unique (product_id, sequence_number),
  check (parent_creative_id is null or parent_creative_id <> id)
);
create index creatives_product_idx on public.creatives (product_id);
create index creatives_status_idx on public.creatives (status);
create index creatives_received_idx on public.creatives (received_at desc);
create index creatives_uploaded_by_idx on public.creatives (uploaded_by);
create index creatives_tags_idx on public.creatives using gin (tags);
create index creatives_search_idx on public.creatives using gin (
  to_tsvector('simple', creative_code || ' ' || name || ' ' || coalesce(hook, '') || ' ' || coalesce(creator_name, ''))
);
create trigger creatives_touch before update on public.creatives
  for each row execute function public.touch_updated_at();

create trigger products_guard before update on public.products
  for each row execute function public.guard_product_update();

-- Creative ID generation: CND-<PRODUCT CODE>-<NNN>, incremented per product.
-- The UPDATE ... RETURNING takes a row lock on the product, so concurrent
-- uploads are serialised and can never receive the same number.
create or replace function public.assign_creative_code()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
  v_code text;
begin
  update public.products set next_number = next_number + 1
   where id = new.product_id
   returning next_number - 1, code into v_n, v_code;
  if v_n is null then
    raise exception 'Unknown product %', new.product_id;
  end if;
  new.sequence_number := v_n;
  new.creative_code := 'CND-' || v_code || '-' || case when v_n < 1000 then lpad(v_n::text, 3, '0') else v_n::text end;
  return new;
end $$;
create trigger creatives_assign_code before insert on public.creatives
  for each row execute function public.assign_creative_code();

-- Immutable identity + role-based column rules for updates.
create or replace function public.guard_creative_update()
returns trigger language plpgsql as $$
declare
  v_role public.app_role := public.current_app_role();
begin
  if new.creative_code is distinct from old.creative_code or new.sequence_number is distinct from old.sequence_number then
    raise exception 'Creative IDs are permanent and cannot be changed';
  end if;
  if new.product_id is distinct from old.product_id then
    raise exception 'The product of a creative cannot change because it is part of its Creative ID. Archive it and upload it again under the right product.';
  end if;
  if new.video_storage_path is distinct from old.video_storage_path then
    raise exception 'The video of a creative cannot be replaced. Upload the edited video as a new creative (variant).';
  end if;
  if new.uploaded_by is distinct from old.uploaded_by or new.created_at is distinct from old.created_at then
    raise exception 'Upload history cannot be changed';
  end if;

  if auth.uid() is null then  -- service role / migrations
    return new;
  end if;

  if v_role = 'ads_manager' then
    -- Ads managers record testing outcomes: status only.
    if (to_jsonb(new) - array['status', 'updated_at', 'archived_at']) is distinct from (to_jsonb(old) - array['status', 'updated_at', 'archived_at']) then
      raise exception 'Ads managers can change the status of a creative, not its details';
    end if;
  elsif v_role = 'creative' then
    if old.uploaded_by is distinct from auth.uid() then
      if (to_jsonb(new) - array['status', 'updated_at']) is distinct from (to_jsonb(old) - array['status', 'updated_at']) then
        raise exception 'You can only edit creatives you uploaded';
      end if;
    end if;
    if new.status is distinct from old.status
       and not (new.status in ('received', 'under_review', 'approved', 'ready_for_testing')
                and old.status in ('received', 'under_review', 'approved', 'ready_for_testing')) then
      raise exception 'The creative team can only move a creative between review statuses';
    end if;
  end if;

  if new.status = 'archived' and old.status <> 'archived' then
    new.archived_at := now();
  elsif new.status <> 'archived' then
    new.archived_at := null;
  end if;
  return new;
end $$;
create trigger creatives_guard before update on public.creatives
  for each row execute function public.guard_creative_update();

-- ---------------------------------------------------------------------------
-- Meta structure: campaigns, ad sets, ads (keyed by Meta's own IDs)
-- ---------------------------------------------------------------------------
create table public.campaigns (
  id                uuid primary key default gen_random_uuid(),
  meta_campaign_id  text not null unique check (meta_campaign_id ~ '^[0-9]{3,30}$'),
  campaign_name     text not null,
  objective         text,
  product_id        uuid references public.products (id) on delete set null,
  status            text,
  first_seen_at     timestamptz not null default now(),
  last_synced_at    timestamptz
);
create index campaigns_name_idx on public.campaigns (lower(campaign_name));

create table public.adsets (
  id               uuid primary key default gen_random_uuid(),
  meta_adset_id    text not null unique check (meta_adset_id ~ '^[0-9]{3,30}$'),
  campaign_id      uuid not null references public.campaigns (id) on delete restrict,
  adset_name       text not null,
  audience_type    text,
  targeting_notes  text,
  status           text,
  first_seen_at    timestamptz not null default now(),
  last_synced_at   timestamptz
);
create index adsets_campaign_idx on public.adsets (campaign_id);

create table public.ads (
  id                uuid primary key default gen_random_uuid(),
  meta_ad_id        text not null unique check (meta_ad_id ~ '^[0-9]{3,30}$'),
  campaign_id       uuid references public.campaigns (id) on delete restrict,
  adset_id          uuid references public.adsets (id) on delete restrict,
  ad_name           text not null,
  meta_status       text,
  effective_status  text,
  first_seen_at     timestamptz not null default now(),
  last_synced_at    timestamptz
);
create index ads_adset_idx on public.ads (adset_id);
create index ads_campaign_idx on public.ads (campaign_id);

-- An ad's campaign always follows its ad set.
create or replace function public.sync_ad_campaign()
returns trigger language plpgsql as $$
begin
  if new.adset_id is not null then
    select campaign_id into new.campaign_id from public.adsets where id = new.adset_id;
  end if;
  return new;
end $$;
create trigger ads_sync_campaign before insert or update of adset_id, campaign_id on public.ads
  for each row execute function public.sync_ad_campaign();

-- ---------------------------------------------------------------------------
-- Deployments: one use of one creative in one Meta ad.
-- (creative_id, ad_id) is unique, so a creative can never be counted twice for
-- the same ad. An ad with several assets (carousel) has one deployment per
-- creative; see docs/ARCHITECTURE.md for how that is attributed.
-- ---------------------------------------------------------------------------
create table public.deployments (
  id                 uuid primary key default gen_random_uuid(),
  creative_id        uuid not null references public.creatives (id) on delete restrict,
  ad_id              uuid not null references public.ads (id) on delete restrict,
  deployment_number  integer not null,
  deployment_status  public.deployment_status not null default 'active',
  start_date         date not null,
  end_date           date,
  audience_type      text,
  objective          text,
  placement          text,
  targeting_notes    text,
  test_hypothesis    text,
  notes              text,
  match_source       text not null default 'manual' check (match_source in ('manual', 'ad_name', 'import_mapping', 'meta_sync')),
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (creative_id, ad_id),
  unique (creative_id, deployment_number),
  check (end_date is null or end_date >= start_date)
);
create index deployments_ad_idx on public.deployments (ad_id);
create index deployments_status_idx on public.deployments (deployment_status);
create trigger deployments_touch before update on public.deployments
  for each row execute function public.touch_updated_at();

create or replace function public.assign_deployment_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.creatives where id = new.creative_id for update;  -- serialise per creative
  select coalesce(max(deployment_number), 0) + 1 into new.deployment_number
    from public.deployments where creative_id = new.creative_id;
  new.created_by := coalesce(new.created_by, auth.uid());
  return new;
end $$;
create trigger deployments_number before insert on public.deployments
  for each row execute function public.assign_deployment_number();

create or replace function public.guard_deployment_update()
returns trigger language plpgsql as $$
begin
  if new.creative_id is distinct from old.creative_id or new.ad_id is distinct from old.ad_id
     or new.deployment_number is distinct from old.deployment_number then
    raise exception 'A deployment always belongs to the same creative and ad. Create a new deployment instead.';
  end if;
  return new;
end $$;
create trigger deployments_guard before update on public.deployments
  for each row execute function public.guard_deployment_update();

-- ---------------------------------------------------------------------------
-- Active periods: pause/resume of the same ad = new period, same deployment.
-- ---------------------------------------------------------------------------
create table public.deployment_active_periods (
  id             uuid primary key default gen_random_uuid(),
  deployment_id  uuid not null references public.deployments (id) on delete cascade,
  started_on     date not null,
  ended_on       date,
  start_reason   text,
  stop_reason    text,
  recorded_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at     timestamptz not null default now(),
  check (ended_on is null or ended_on >= started_on),
  -- periods of one deployment never overlap
  constraint deployment_periods_no_overlap exclude using gist (
    deployment_id with =,
    daterange(started_on, coalesce(ended_on, 'infinity'::date), '[]') with &&
  )
);
create unique index deployment_one_open_period on public.deployment_active_periods (deployment_id) where ended_on is null;

-- ---------------------------------------------------------------------------
-- Import and sync logs
-- ---------------------------------------------------------------------------
create table public.import_logs (
  id                   uuid primary key default gen_random_uuid(),
  file_name            text not null,
  file_storage_path    text,
  uploaded_by          uuid references public.profiles (id) on delete set null default auth.uid(),
  import_started_at    timestamptz not null default now(),
  import_completed_at  timestamptz,
  total_rows           integer not null default 0,
  successful_rows      integer not null default 0,
  inserted_rows        integer not null default 0,
  updated_rows         integer not null default 0,
  duplicate_rows       integer not null default 0,   -- identical to what was already stored
  failed_rows          integer not null default 0,
  matched_ads          integer not null default 0,
  status               text not null default 'in_progress' check (status in ('in_progress', 'completed', 'completed_with_errors', 'failed')),
  column_mapping       jsonb,
  error_details        jsonb not null default '[]'
);

create table public.sync_logs (
  id                 uuid primary key default gen_random_uuid(),
  provider           text not null default 'meta',
  sync_type          text not null,                  -- scheduled | manual | backfill | test
  triggered_by       uuid references public.profiles (id) on delete set null,
  started_at         timestamptz not null default now(),
  completed_at       timestamptz,
  status             text not null default 'running' check (status in ('running', 'success', 'partial', 'failed')),
  date_from          date,
  date_to            date,
  records_processed  integer not null default 0,
  details            jsonb not null default '{}',
  error_message      text
);

-- ---------------------------------------------------------------------------
-- Daily performance: one row per date + Meta ad + reporting scope.
-- Nullable metrics mean "not reported" (shown as N/A), never zero.
-- ---------------------------------------------------------------------------
create table public.daily_performance (
  id                         uuid primary key default gen_random_uuid(),
  report_date                date not null,
  ad_id                      uuid not null references public.ads (id) on delete restrict,
  reporting_scope            text not null default 'ad_daily',
  currency                   text not null default 'INR',
  spend                      numeric(14, 2) not null check (spend >= 0),
  impressions                bigint not null check (impressions >= 0),
  reach                      bigint check (reach >= 0),
  frequency                  numeric(10, 4),
  link_clicks                bigint check (link_clicks >= 0),
  outbound_clicks            bigint check (outbound_clicks >= 0),
  link_ctr                   numeric(10, 4),
  outbound_ctr               numeric(10, 4),
  cpc                        numeric(14, 4),
  cpm                        numeric(14, 4),
  landing_page_views         bigint check (landing_page_views >= 0),
  add_to_carts               numeric(12, 2) check (add_to_carts >= 0),
  checkouts                  numeric(12, 2) check (checkouts >= 0),
  purchases                  numeric(12, 2) check (purchases >= 0),
  purchase_conversion_value  numeric(14, 2) check (purchase_conversion_value >= 0),
  cost_per_purchase          numeric(14, 4),
  purchase_roas              numeric(10, 4),
  extra_metrics              jsonb not null default '{}',
  source                     text not null check (source in ('csv_import', 'meta_api', 'manual')),
  import_id                  uuid references public.import_logs (id) on delete set null,
  imported_at                timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  constraint daily_performance_unique unique (report_date, ad_id, reporting_scope)
);
create index daily_performance_ad_date_idx on public.daily_performance (ad_id, report_date);
create index daily_performance_date_idx on public.daily_performance (report_date);

-- ---------------------------------------------------------------------------
-- Notes / observations
-- ---------------------------------------------------------------------------
create table public.creative_notes (
  id             uuid primary key default gen_random_uuid(),
  creative_id    uuid not null references public.creatives (id) on delete cascade,
  deployment_id  uuid references public.deployments (id) on delete set null,
  user_id        uuid references public.profiles (id) on delete set null default auth.uid(),
  note           text not null check (length(trim(note)) between 1 and 5000),
  note_type      text not null default 'observation' check (note_type in ('observation', 'hook', 'audience', 'conversion', 'relaunch', 'edit_request', 'general')),
  created_at     timestamptz not null default now()
);
create index creative_notes_creative_idx on public.creative_notes (creative_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Settings (performance thresholds etc.)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_by  uuid references public.profiles (id) on delete set null,
  updated_at  timestamptz not null default now()
);
insert into public.app_settings (key, value) values ('performance_thresholds', '{
  "minSpendForSignal": 1000,
  "minPurchasesForSignal": 3,
  "winnerMinSpend": 5000,
  "winnerMinPurchases": 10,
  "targetRoas": 2.0,
  "breakEvenRoas": 1.0,
  "highSpend": 5000,
  "highCtr": 1.5,
  "lowCtr": 0.6,
  "minClicksForConversion": 100,
  "lowConversionRate": 1.0
}');

-- ---------------------------------------------------------------------------
-- Activity log (written only by triggers / definer functions)
-- ---------------------------------------------------------------------------
create table public.activity_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid references public.profiles (id) on delete set null,
  action       text not null,
  entity_type  text not null,
  entity_id    uuid,
  creative_id  uuid references public.creatives (id) on delete set null,
  summary      text not null,
  details      jsonb not null default '{}',
  created_at   timestamptz not null default now()
);
create index activity_log_created_idx on public.activity_log (created_at desc);
create index activity_log_creative_idx on public.activity_log (creative_id, created_at desc);
