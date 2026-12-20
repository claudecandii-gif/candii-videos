-- =============================================================================
-- Attribution, metrics roll-ups and workflow functions
--
-- Rule: every ratio (CTR, CPC, CPM, CPA, ROAS, frequency) is computed in the
-- application from TOTALS returned here, never by averaging daily ratios.
-- For metrics that can be missing on some rows, the matching denominator is
-- summed only over rows where the numerator was reported
-- (e.g. ctr_impressions = impressions on rows that reported link clicks),
-- so a missing value never silently becomes a zero.
-- =============================================================================

-- One row per (daily performance row × creative it is attributed to).
-- Rows from ads that are not matched to any creative have creative_id = null.
create or replace view public.attributed_performance
with (security_invoker = on) as
select
  dp.id                       as perf_id,
  dp.report_date,
  dp.ad_id,
  a.adset_id,
  a.campaign_id,
  d.id                        as deployment_id,
  d.creative_id,
  c.product_id,
  c.angle,
  dp.spend, dp.impressions, dp.reach, dp.link_clicks, dp.outbound_clicks,
  dp.landing_page_views, dp.add_to_carts, dp.checkouts, dp.purchases,
  dp.purchase_conversion_value
from public.daily_performance dp
join public.ads a on a.id = dp.ad_id
left join public.deployments d on d.ad_id = dp.ad_id
left join public.creatives c on c.id = d.creative_id;

-- Generic roll-up. p_group: all | creative | deployment | product | angle |
-- campaign | adset | ad | day | creative_day | product_day
-- Each performance row is counted at most once per group key (DISTINCT ON),
-- so the same spend can never be added twice inside one group — e.g. a
-- carousel ad holding two Glow creatives counts once for the Glow product.
create or replace function public.performance_rollup(
  p_group text,
  p_from  date default null,
  p_to    date default null,
  p_creative_id uuid default null
)
returns table (
  group_key            text,
  rows_count           bigint,
  spend                numeric,
  impressions          numeric,
  reach_sum            numeric,
  link_clicks          numeric,
  ctr_impressions      numeric,
  cpc_spend            numeric,
  outbound_clicks      numeric,
  outbound_impressions numeric,
  landing_page_views   numeric,
  add_to_carts         numeric,
  checkouts            numeric,
  purchases            numeric,
  cpa_spend            numeric,
  purchase_value       numeric,
  roas_spend           numeric,
  first_date           date,
  last_date            date,
  days_with_spend      bigint
)
language sql stable security invoker set search_path = public as $$
  with keyed as (
    select distinct on (k.key, ap.perf_id)
      k.key, ap.*
    from public.attributed_performance ap
    cross join lateral (select case p_group
        when 'all'          then 'all'
        when 'creative'     then ap.creative_id::text
        when 'deployment'   then ap.deployment_id::text
        when 'product'      then ap.product_id::text
        when 'angle'        then case when ap.creative_id is null then null else coalesce(ap.angle, 'Unspecified') end
        when 'campaign'     then ap.campaign_id::text
        when 'adset'        then ap.adset_id::text
        when 'ad'           then ap.ad_id::text
        when 'day'          then ap.report_date::text
        when 'creative_day' then ap.creative_id::text || '|' || ap.report_date::text
        when 'product_day'  then ap.product_id::text || '|' || ap.report_date::text
        else null end as key) k
    where (p_from is null or ap.report_date >= p_from)
      and (p_to   is null or ap.report_date <= p_to)
      and (p_creative_id is null or ap.creative_id = p_creative_id)
      and k.key is not null
    order by k.key, ap.perf_id
  )
  select
    key,
    count(*),
    sum(spend),
    sum(impressions),
    sum(reach),
    sum(link_clicks),
    sum(impressions) filter (where link_clicks is not null),
    sum(spend)       filter (where link_clicks is not null),
    sum(outbound_clicks),
    sum(impressions) filter (where outbound_clicks is not null),
    sum(landing_page_views),
    sum(add_to_carts),
    sum(checkouts),
    sum(purchases),
    sum(spend)       filter (where purchases is not null),
    sum(purchase_conversion_value),
    sum(spend)       filter (where purchase_conversion_value is not null),
    min(report_date),
    max(report_date),
    count(distinct report_date) filter (where spend > 0)
  from keyed
  group by key
$$;

-- Deployment facts per creative: tests, campaigns, ad sets, ads, dates, days live.
-- Days live = distinct calendar days covered by any active period of any of the
-- creative's deployments (union, so overlapping deployments are not double-counted).
-- Deployment-days = the same per deployment, summed (overlaps counted per deployment).
create or replace view public.creative_deployment_stats
with (security_invoker = on) as
with period_days as (
  select d.creative_id, d.id as deployment_id, g.day::date as day
  from public.deployments d
  join public.deployment_active_periods p on p.deployment_id = d.id
  cross join lateral generate_series(
    p.started_on,
    least(coalesce(p.ended_on, (now() at time zone 'Asia/Kolkata')::date), greatest(p.started_on, (now() at time zone 'Asia/Kolkata')::date)),
    interval '1 day') g(day)
),
days as (
  select creative_id,
         count(distinct day) as days_live,
         count(distinct (deployment_id, day)) as deployment_days,
         max(day) as last_active_date
  from period_days group by creative_id
)
select
  c.id                                                   as creative_id,
  count(d.id)                                            as deployments_count,
  count(distinct d.ad_id)                                as ads_count,
  count(distinct a.campaign_id)                          as campaigns_count,
  count(distinct a.adset_id)                             as adsets_count,
  count(d.id) filter (where d.deployment_status = 'active') as active_deployments,
  count(d.id) filter (where d.deployment_status = 'paused') as paused_deployments,
  min(d.start_date)                                      as first_launch_date,
  max(d.start_date)                                      as latest_launch_date,
  coalesce(max(days.days_live), 0)                       as days_live,
  coalesce(max(days.deployment_days), 0)                 as deployment_days,
  max(days.last_active_date)                             as last_active_date
from public.creatives c
left join public.deployments d on d.creative_id = c.id
left join public.ads a on a.id = d.ad_id
left join days on days.creative_id = c.id
group by c.id;

-- Per-deployment days live (for the timeline).
create or replace view public.deployment_stats
with (security_invoker = on) as
select
  d.id as deployment_id,
  count(p.id) as periods_count,
  coalesce(sum(
    (least(coalesce(p.ended_on, (now() at time zone 'Asia/Kolkata')::date), greatest(p.started_on, (now() at time zone 'Asia/Kolkata')::date)) - p.started_on) + 1
  ), 0)::int as days_live,
  max(coalesce(p.ended_on, (now() at time zone 'Asia/Kolkata')::date)) as last_active_date
from public.deployments d
left join public.deployment_active_periods p on p.deployment_id = d.id
group by d.id;

-- Meta ads that are not attached to any creative yet, with what they spent.
create or replace view public.unmatched_ads
with (security_invoker = on) as
select
  a.id, a.meta_ad_id, a.ad_name, a.effective_status, a.first_seen_at,
  ca.meta_campaign_id, ca.campaign_name, s.meta_adset_id, s.adset_name,
  coalesce(sum(dp.spend), 0)  as spend,
  sum(dp.purchases)           as purchases,
  min(dp.report_date)         as first_report_date,
  max(dp.report_date)         as last_report_date,
  substring(upper(a.ad_name) from 'CND-[A-Z]{3}-[0-9]{3,}') as code_in_name
from public.ads a
left join public.campaigns ca on ca.id = a.campaign_id
left join public.adsets s on s.id = a.adset_id
left join public.daily_performance dp on dp.ad_id = a.id
where not exists (select 1 from public.deployments d where d.ad_id = a.id)
group by a.id, ca.meta_campaign_id, ca.campaign_name, s.meta_adset_id, s.adset_name;

-- =============================================================================
-- Creative status automation
-- A creative with an active deployment becomes Live; when its last active
-- deployment stops, a Live creative becomes Paused. Outcome statuses set by the
-- ads manager (winner, underperforming, failed, archived) are never overridden.
-- =============================================================================
create or replace function public.refresh_creative_status(p_creative_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_status public.creative_status;
  v_has_active boolean;
  v_has_any boolean;
begin
  select status into v_status from public.creatives where id = p_creative_id;
  select bool_or(deployment_status = 'active'), count(*) > 0
    into v_has_active, v_has_any
    from public.deployments where creative_id = p_creative_id;

  if v_status in ('received', 'under_review', 'approved', 'ready_for_testing', 'testing', 'paused') and coalesce(v_has_active, false) then
    update public.creatives set status = 'live' where id = p_creative_id;
  elsif v_status = 'live' and not coalesce(v_has_active, false) and v_has_any then
    update public.creatives set status = 'paused' where id = p_creative_id;
  end if;
end $$;
revoke all on function public.refresh_creative_status(uuid) from public;

create or replace function public.after_deployment_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- A deployment created as active opens its first active period on its launch date.
  if tg_op = 'INSERT' and new.deployment_status = 'active' then
    insert into public.deployment_active_periods (deployment_id, started_on, start_reason, recorded_by)
    values (new.id, new.start_date, 'Launched', new.created_by);
  end if;
  perform public.refresh_creative_status(new.creative_id);
  return null;
end $$;
create trigger deployments_after_change after insert or update of deployment_status on public.deployments
  for each row execute function public.after_deployment_change();

-- =============================================================================
-- Change a deployment's status and keep its active periods consistent.
--   -> active        : opens a period on p_date (resume = same deployment)
--   active -> other  : closes the open period on p_date
--   completed / rejected / archived also set end_date
-- =============================================================================
create or replace function public.change_deployment_status(
  p_deployment_id uuid,
  p_status public.deployment_status,
  p_date date default null,
  p_reason text default null
)
returns public.deployments
language plpgsql security invoker set search_path = public as $$
declare
  v_dep public.deployments;
  v_date date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date);
  v_open public.deployment_active_periods;
begin
  if auth.role() is distinct from 'service_role' and not public.has_role('admin', 'ads_manager') then
    raise exception 'Only admins and ads managers can change deployment status';
  end if;

  select * into v_dep from public.deployments where id = p_deployment_id for update;
  if not found then raise exception 'Deployment not found'; end if;
  if v_date < v_dep.start_date then
    raise exception 'The date (%) cannot be before the launch date (%)', v_date, v_dep.start_date;
  end if;

  select * into v_open from public.deployment_active_periods
   where deployment_id = p_deployment_id and ended_on is null;

  if p_status = 'active' then
    if v_open.id is null then
      -- If the ad was stopped and resumed on the same day, reopen that period.
      if exists (select 1 from public.deployment_active_periods where deployment_id = p_deployment_id and ended_on >= v_date) then
        update public.deployment_active_periods set ended_on = null, stop_reason = null
         where id = (select id from public.deployment_active_periods where deployment_id = p_deployment_id order by started_on desc limit 1);
      else
        insert into public.deployment_active_periods (deployment_id, started_on, start_reason)
        values (p_deployment_id, v_date, coalesce(p_reason, case when v_dep.deployment_status = 'scheduled' then 'Launched' else 'Resumed' end));
      end if;
    end if;
    update public.deployments set deployment_status = 'active', end_date = null where id = p_deployment_id returning * into v_dep;
  else
    if v_open.id is not null then
      if v_date < v_open.started_on then
        raise exception 'The stop date (%) is before the current active period started (%)', v_date, v_open.started_on;
      end if;
      update public.deployment_active_periods
         set ended_on = v_date, stop_reason = coalesce(p_reason, initcap(p_status::text))
       where id = v_open.id;
    end if;
    update public.deployments
       set deployment_status = p_status,
           end_date = case when p_status in ('completed', 'rejected', 'archived') then coalesce(end_date, v_date) else end_date end
     where id = p_deployment_id returning * into v_dep;
  end if;
  return v_dep;
end $$;

-- =============================================================================
-- Matching Meta ads to creatives
-- =============================================================================

-- Attach every unmatched ad whose name contains a valid Creative ID
-- (e.g. "CND-GLO-001 | Doctor Explains Glow | Test 01"). Returns the number of
-- deployments created. Ads whose name has no / an unknown ID stay unmatched
-- for manual mapping.
create or replace function public.auto_match_ads(p_source text default 'ad_name')
returns integer
language plpgsql security invoker set search_path = public as $$
declare
  v_count integer := 0;
  r record;
begin
  if auth.role() is distinct from 'service_role' and not public.has_role('admin', 'ads_manager') then
    raise exception 'Not allowed';
  end if;
  for r in
    select u.id as ad_id, c.id as creative_id, u.first_report_date, u.effective_status
      from public.unmatched_ads u
      join public.creatives c on c.creative_code = u.code_in_name
  loop
    insert into public.deployments (creative_id, ad_id, start_date, deployment_status, match_source, notes)
    values (
      r.creative_id, r.ad_id,
      coalesce(r.first_report_date, (now() at time zone 'Asia/Kolkata')::date),
      case when r.effective_status is null or r.effective_status = 'ACTIVE' then 'active'::public.deployment_status
           else 'paused'::public.deployment_status end,
      p_source,
      'Matched automatically from the Creative ID in the Meta ad name')
    on conflict (creative_id, ad_id) do nothing;
    if found then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end $$;

-- =============================================================================
-- Import of Meta performance rows (CSV/XLSX import and API sync share this).
-- p_rows: [{report_date, meta_campaign_id, campaign_name, meta_adset_id,
--           adset_name, meta_ad_id, ad_name, spend, impressions, ...}]
-- Upserts on (report_date, ad, scope): re-importing the same report never
-- duplicates spend; changed numbers (Meta attribution updates, corrections)
-- overwrite the stored row. Returns counts.
-- =============================================================================
create or replace function public.upsert_performance_rows(
  p_rows jsonb,
  p_source text,
  p_import_id uuid default null,
  p_scope text default 'ad_daily'
)
returns jsonb
language plpgsql security invoker set search_path = public as $$
declare
  r jsonb;
  v_campaign uuid;
  v_adset uuid;
  v_ad uuid;
  v_old public.daily_performance;
  v_new public.daily_performance;
  v_ins integer := 0;
  v_upd integer := 0;
  v_same integer := 0;
  v_now timestamptz := now();
begin
  if auth.role() is distinct from 'service_role' and not public.has_role('admin', 'ads_manager') then
    raise exception 'Only admins and ads managers can import performance data';
  end if;
  if p_source not in ('csv_import', 'meta_api', 'manual') then
    raise exception 'Unknown source %', p_source;
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    if coalesce(r ->> 'meta_ad_id', '') = '' or coalesce(r ->> 'report_date', '') = '' then
      raise exception 'Every row needs a report date and a Meta Ad ID';
    end if;

    v_campaign := null; v_adset := null;
    if coalesce(r ->> 'meta_campaign_id', '') <> '' then
      insert into public.campaigns (meta_campaign_id, campaign_name, objective, status, last_synced_at)
      values (r ->> 'meta_campaign_id', coalesce(nullif(r ->> 'campaign_name', ''), 'Campaign ' || (r ->> 'meta_campaign_id')),
              nullif(r ->> 'objective', ''), nullif(r ->> 'campaign_status', ''), v_now)
      on conflict (meta_campaign_id) do update set
        campaign_name  = coalesce(nullif(excluded.campaign_name, 'Campaign ' || excluded.meta_campaign_id), public.campaigns.campaign_name),
        objective      = coalesce(excluded.objective, public.campaigns.objective),
        status         = coalesce(excluded.status, public.campaigns.status),
        last_synced_at = v_now
      returning id into v_campaign;
    end if;

    if coalesce(r ->> 'meta_adset_id', '') <> '' and v_campaign is not null then
      insert into public.adsets (meta_adset_id, campaign_id, adset_name, status, last_synced_at)
      values (r ->> 'meta_adset_id', v_campaign, coalesce(nullif(r ->> 'adset_name', ''), 'Ad set ' || (r ->> 'meta_adset_id')),
              nullif(r ->> 'adset_status', ''), v_now)
      on conflict (meta_adset_id) do update set
        adset_name     = coalesce(nullif(excluded.adset_name, 'Ad set ' || excluded.meta_adset_id), public.adsets.adset_name),
        status         = coalesce(excluded.status, public.adsets.status),
        last_synced_at = v_now
      returning id into v_adset;
    end if;

    insert into public.ads (meta_ad_id, campaign_id, adset_id, ad_name, meta_status, effective_status, last_synced_at)
    values (r ->> 'meta_ad_id', v_campaign, v_adset, coalesce(nullif(r ->> 'ad_name', ''), 'Ad ' || (r ->> 'meta_ad_id')),
            nullif(r ->> 'meta_status', ''), nullif(r ->> 'effective_status', ''), v_now)
    on conflict (meta_ad_id) do update set
      ad_name          = coalesce(nullif(excluded.ad_name, 'Ad ' || excluded.meta_ad_id), public.ads.ad_name),
      campaign_id      = coalesce(excluded.campaign_id, public.ads.campaign_id),
      adset_id         = coalesce(excluded.adset_id, public.ads.adset_id),
      meta_status      = coalesce(excluded.meta_status, public.ads.meta_status),
      effective_status = coalesce(excluded.effective_status, public.ads.effective_status),
      last_synced_at   = v_now
    returning id into v_ad;

    v_new := jsonb_populate_record(null::public.daily_performance, r);

    select * into v_old from public.daily_performance
     where report_date = v_new.report_date and ad_id = v_ad and reporting_scope = p_scope
     for update;

    if not found then
      insert into public.daily_performance (
        report_date, ad_id, reporting_scope, currency, spend, impressions, reach, frequency,
        link_clicks, outbound_clicks, link_ctr, outbound_ctr, cpc, cpm, landing_page_views,
        add_to_carts, checkouts, purchases, purchase_conversion_value, cost_per_purchase,
        purchase_roas, extra_metrics, source, import_id, imported_at, updated_at)
      values (
        v_new.report_date, v_ad, p_scope, coalesce(v_new.currency, 'INR'), coalesce(v_new.spend, 0), coalesce(v_new.impressions, 0),
        v_new.reach, v_new.frequency, v_new.link_clicks, v_new.outbound_clicks, v_new.link_ctr, v_new.outbound_ctr,
        v_new.cpc, v_new.cpm, v_new.landing_page_views, v_new.add_to_carts, v_new.checkouts, v_new.purchases,
        v_new.purchase_conversion_value, v_new.cost_per_purchase, v_new.purchase_roas,
        coalesce(v_new.extra_metrics, '{}'), p_source, p_import_id, v_now, v_now);
      v_ins := v_ins + 1;
    elsif (coalesce(v_new.spend, 0), coalesce(v_new.impressions, 0), v_new.reach, v_new.frequency, v_new.link_clicks,
           v_new.outbound_clicks, v_new.link_ctr, v_new.outbound_ctr, v_new.cpc, v_new.cpm, v_new.landing_page_views,
           v_new.add_to_carts, v_new.checkouts, v_new.purchases, v_new.purchase_conversion_value,
           v_new.cost_per_purchase, v_new.purchase_roas, coalesce(v_new.currency, 'INR'))
          is distinct from
          (v_old.spend, v_old.impressions, v_old.reach, v_old.frequency, v_old.link_clicks,
           v_old.outbound_clicks, v_old.link_ctr, v_old.outbound_ctr, v_old.cpc, v_old.cpm, v_old.landing_page_views,
           v_old.add_to_carts, v_old.checkouts, v_old.purchases, v_old.purchase_conversion_value,
           v_old.cost_per_purchase, v_old.purchase_roas, v_old.currency) then
      update public.daily_performance set
        currency = coalesce(v_new.currency, 'INR'),
        spend = coalesce(v_new.spend, 0), impressions = coalesce(v_new.impressions, 0), reach = v_new.reach,
        frequency = v_new.frequency, link_clicks = v_new.link_clicks, outbound_clicks = v_new.outbound_clicks,
        link_ctr = v_new.link_ctr, outbound_ctr = v_new.outbound_ctr, cpc = v_new.cpc, cpm = v_new.cpm,
        landing_page_views = v_new.landing_page_views, add_to_carts = v_new.add_to_carts, checkouts = v_new.checkouts,
        purchases = v_new.purchases, purchase_conversion_value = v_new.purchase_conversion_value,
        cost_per_purchase = v_new.cost_per_purchase, purchase_roas = v_new.purchase_roas,
        extra_metrics = coalesce(v_new.extra_metrics, '{}'),
        source = p_source, import_id = coalesce(p_import_id, import_id), updated_at = v_now
      where id = v_old.id;
      v_upd := v_upd + 1;
    else
      v_same := v_same + 1;
    end if;
  end loop;

  return jsonb_build_object('inserted', v_ins, 'updated', v_upd, 'unchanged', v_same);
end $$;

-- Ads manager maps an unmatched ad to a creative (creates the deployment).
create or replace function public.map_ad_to_creative(
  p_ad_id uuid,
  p_creative_id uuid,
  p_start_date date default null,
  p_status public.deployment_status default null,
  p_notes text default null
)
returns public.deployments
language plpgsql security invoker set search_path = public as $$
declare
  v_ad public.ads;
  v_first date;
  v_dep public.deployments;
begin
  if not public.has_role('admin', 'ads_manager') then
    raise exception 'Only admins and ads managers can map ads';
  end if;
  select * into v_ad from public.ads where id = p_ad_id;
  if not found then raise exception 'Ad not found'; end if;
  select min(report_date) into v_first from public.daily_performance where ad_id = p_ad_id;
  insert into public.deployments (creative_id, ad_id, start_date, deployment_status, match_source, notes)
  values (p_creative_id, p_ad_id,
          coalesce(p_start_date, v_first, (now() at time zone 'Asia/Kolkata')::date),
          coalesce(p_status, case when v_ad.effective_status is null or v_ad.effective_status = 'ACTIVE' then 'active'::public.deployment_status else 'paused'::public.deployment_status end),
          'import_mapping', p_notes)
  returning * into v_dep;
  return v_dep;
end $$;
