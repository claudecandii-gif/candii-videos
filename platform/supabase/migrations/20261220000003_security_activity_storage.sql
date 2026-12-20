-- =============================================================================
-- Row-level security, activity log triggers, storage buckets and policies
--
-- Roles:  admin        everything
--         ads_manager  creatives (read + status), deployments, Meta data,
--                      imports, performance, notes
--         creative     upload / edit own creatives, review statuses, see whether
--                      a creative was tested; no spend or performance data
-- A signed-up user without a role (not invited) can read nothing.
-- =============================================================================

alter table public.profiles                  enable row level security;
alter table public.invitations               enable row level security;
alter table public.products                  enable row level security;
alter table public.creative_angles           enable row level security;
alter table public.creatives                 enable row level security;
alter table public.campaigns                 enable row level security;
alter table public.adsets                    enable row level security;
alter table public.ads                       enable row level security;
alter table public.deployments               enable row level security;
alter table public.deployment_active_periods enable row level security;
alter table public.daily_performance         enable row level security;
alter table public.creative_notes            enable row level security;
alter table public.import_logs               enable row level security;
alter table public.sync_logs                 enable row level security;
alter table public.app_settings              enable row level security;
alter table public.activity_log              enable row level security;

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_member());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

-- invitations
create policy invitations_admin on public.invitations for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

-- products / angles / settings: readable by members
create policy products_select on public.products for select to authenticated using (public.is_member());
create policy products_admin on public.products for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy angles_select on public.creative_angles for select to authenticated using (public.is_member());
create policy angles_insert on public.creative_angles for insert to authenticated
  with check (public.is_member() and created_by = auth.uid() and not is_default);
create policy angles_admin on public.creative_angles for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

create policy settings_select on public.app_settings for select to authenticated using (public.is_member());
create policy settings_admin on public.app_settings for all to authenticated
  using (public.has_role('admin')) with check (public.has_role('admin'));

-- creatives
create policy creatives_select on public.creatives for select to authenticated using (public.is_member());
create policy creatives_insert on public.creatives for insert to authenticated
  with check (public.has_role('admin', 'creative', 'ads_manager') and uploaded_by = auth.uid());
-- column rules per role are enforced by the guard_creative_update trigger
create policy creatives_update on public.creatives for update to authenticated
  using (public.has_role('admin', 'ads_manager') or (public.has_role('creative')))
  with check (public.is_member());
create policy creatives_delete on public.creatives for delete to authenticated using (public.has_role('admin'));

-- Meta structure + deployments: visible to every member (so the creative team
-- can see whether and where a video was used); written by ads managers/admins.
create policy campaigns_select on public.campaigns for select to authenticated using (public.is_member());
create policy campaigns_write on public.campaigns for all to authenticated
  using (public.has_role('admin', 'ads_manager')) with check (public.has_role('admin', 'ads_manager'));

create policy adsets_select on public.adsets for select to authenticated using (public.is_member());
create policy adsets_write on public.adsets for all to authenticated
  using (public.has_role('admin', 'ads_manager')) with check (public.has_role('admin', 'ads_manager'));

create policy ads_select on public.ads for select to authenticated using (public.is_member());
create policy ads_write on public.ads for all to authenticated
  using (public.has_role('admin', 'ads_manager')) with check (public.has_role('admin', 'ads_manager'));

create policy deployments_select on public.deployments for select to authenticated using (public.is_member());
create policy deployments_insert on public.deployments for insert to authenticated
  with check (public.has_role('admin', 'ads_manager'));
create policy deployments_update on public.deployments for update to authenticated
  using (public.has_role('admin', 'ads_manager')) with check (public.has_role('admin', 'ads_manager'));
create policy deployments_delete on public.deployments for delete to authenticated using (public.has_role('admin'));

create policy periods_select on public.deployment_active_periods for select to authenticated using (public.is_member());
create policy periods_write on public.deployment_active_periods for all to authenticated
  using (public.has_role('admin', 'ads_manager')) with check (public.has_role('admin', 'ads_manager'));

-- performance data: admins and ads managers only
create policy perf_select on public.daily_performance for select to authenticated
  using (public.has_role('admin', 'ads_manager'));
create policy perf_write on public.daily_performance for insert to authenticated
  with check (public.has_role('admin', 'ads_manager'));
create policy perf_update on public.daily_performance for update to authenticated
  using (public.has_role('admin', 'ads_manager')) with check (public.has_role('admin', 'ads_manager'));
create policy perf_delete on public.daily_performance for delete to authenticated using (public.has_role('admin'));

-- notes
create policy notes_select on public.creative_notes for select to authenticated using (public.is_member());
create policy notes_insert on public.creative_notes for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());
create policy notes_delete on public.creative_notes for delete to authenticated
  using (user_id = auth.uid() or public.has_role('admin'));

-- import / sync logs
create policy imports_select on public.import_logs for select to authenticated using (public.has_role('admin', 'ads_manager'));
create policy imports_insert on public.import_logs for insert to authenticated
  with check (public.has_role('admin', 'ads_manager') and uploaded_by = auth.uid());
create policy imports_update on public.import_logs for update to authenticated
  using (public.has_role('admin') or (public.has_role('ads_manager') and uploaded_by = auth.uid()))
  with check (public.has_role('admin', 'ads_manager'));

create policy sync_select on public.sync_logs for select to authenticated using (public.has_role('admin', 'ads_manager'));
-- sync_logs are written by the server with the service role only

-- activity log: admins read everything; members read entries about creatives
create policy activity_select on public.activity_log for select to authenticated
  using (public.has_role('admin') or (public.is_member() and creative_id is not null));

-- Function grants: workflow functions check roles themselves.
revoke execute on function public.auto_match_ads(text) from anon;
revoke execute on function public.upsert_performance_rows(jsonb, text, uuid, text) from anon;
revoke execute on function public.change_deployment_status(uuid, public.deployment_status, date, text) from anon;
revoke execute on function public.map_ad_to_creative(uuid, uuid, date, public.deployment_status, text) from anon;
revoke execute on function public.performance_rollup(text, date, date, uuid) from anon;

-- =============================================================================
-- Activity log triggers
-- =============================================================================
create or replace function public.log_activity(
  p_action text, p_entity_type text, p_entity_id uuid, p_creative_id uuid, p_summary text, p_details jsonb default '{}'
) returns void language sql security definer set search_path = public as $$
  insert into public.activity_log (actor_id, action, entity_type, entity_id, creative_id, summary, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, p_creative_id, p_summary, coalesce(p_details, '{}'));
$$;
revoke all on function public.log_activity(text, text, uuid, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.trg_log_creative()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_changed text[];
begin
  if tg_op = 'INSERT' then
    perform public.log_activity('creative.uploaded', 'creative', new.id, new.id,
      'Uploaded ' || new.creative_code || ' — ' || new.name,
      jsonb_build_object('file', new.original_filename, 'size', new.file_size));
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      perform public.log_activity('creative.status_changed', 'creative', new.id, new.id,
        new.creative_code || ' status: ' || old.status || ' → ' || new.status,
        jsonb_build_object('from', old.status, 'to', new.status));
    end if;
    select array_agg(key order by key) into v_changed
      from jsonb_each(to_jsonb(new)) n
     where n.key not in ('status', 'updated_at', 'archived_at')
       and n.value is distinct from (to_jsonb(old) -> n.key);
    if v_changed is not null then
      perform public.log_activity('creative.edited', 'creative', new.id, new.id,
        'Edited ' || new.creative_code || ' (' || array_to_string(v_changed, ', ') || ')',
        jsonb_build_object('fields', v_changed,
          'before', (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_changed) k),
          'after',  (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_changed) k)));
    end if;
  elsif tg_op = 'DELETE' then
    perform public.log_activity('creative.deleted', 'creative', old.id, null,
      'Deleted ' || old.creative_code || ' — ' || old.name, to_jsonb(old));
  end if;
  return null;
end $$;
create trigger creatives_activity after insert or update or delete on public.creatives
  for each row execute function public.trg_log_creative();

create or replace function public.trg_log_deployment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_code text;
  v_ad text;
begin
  select creative_code into v_code from public.creatives where id = new.creative_id;
  select meta_ad_id || ' (' || ad_name || ')' into v_ad from public.ads where id = new.ad_id;
  if tg_op = 'INSERT' then
    perform public.log_activity('deployment.created', 'deployment', new.id, new.creative_id,
      v_code || ' test #' || new.deployment_number || ' registered on ad ' || v_ad,
      jsonb_build_object('status', new.deployment_status, 'start_date', new.start_date, 'match_source', new.match_source));
  elsif new.deployment_status is distinct from old.deployment_status then
    perform public.log_activity('deployment.status_changed', 'deployment', new.id, new.creative_id,
      v_code || ' test #' || new.deployment_number || ': ' || old.deployment_status || ' → ' || new.deployment_status,
      jsonb_build_object('from', old.deployment_status, 'to', new.deployment_status));
  elsif (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    perform public.log_activity('deployment.edited', 'deployment', new.id, new.creative_id,
      'Edited ' || v_code || ' test #' || new.deployment_number, '{}');
  end if;
  return null;
end $$;
create trigger deployments_activity after insert or update on public.deployments
  for each row execute function public.trg_log_deployment();

create or replace function public.trg_log_note()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.log_activity('note.added', 'note', new.id, new.creative_id,
    'Note on ' || (select creative_code from public.creatives where id = new.creative_id) || ': ' || left(new.note, 120), '{}');
  return null;
end $$;
create trigger notes_activity after insert on public.creative_notes
  for each row execute function public.trg_log_note();

create or replace function public.trg_log_import()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'in_progress' and old.status = 'in_progress' then
    perform public.log_activity('import.completed', 'import', new.id, null,
      'Imported ' || new.file_name || ': ' || new.inserted_rows || ' new, ' || new.updated_rows || ' updated, '
        || new.duplicate_rows || ' unchanged, ' || new.failed_rows || ' failed',
      jsonb_build_object('status', new.status));
  end if;
  return null;
end $$;
create trigger imports_activity after update on public.import_logs
  for each row execute function public.trg_log_import();

create or replace function public.trg_log_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and (new.role is distinct from old.role or new.active is distinct from old.active) then
    perform public.log_activity('user.role_changed', 'user', new.id, null,
      new.email || ': role ' || coalesce(old.role::text, 'none') || ' → ' || coalesce(new.role::text, 'none')
        || case when new.active then '' else ' (deactivated)' end, '{}');
  end if;
  return null;
end $$;
create trigger profiles_activity after update on public.profiles
  for each row execute function public.trg_log_profile();

create or replace function public.trg_log_settings()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.log_activity('settings.changed', 'settings', null, null, 'Changed setting ' || new.key,
    jsonb_build_object('before', case when tg_op = 'UPDATE' then old.value end, 'after', new.value));
  return null;
end $$;
create trigger settings_activity after insert or update on public.app_settings
  for each row execute function public.trg_log_settings();

-- =============================================================================
-- Storage: private buckets; files are served with short-lived signed URLs.
-- creatives/<creative uuid>/video.<ext> and thumbnail.jpg
-- imports/<import uuid>/<original file name>
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('creatives', 'creatives', false, null,
   array['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/x-matroska', 'video/mpeg', 'image/jpeg', 'image/png', 'image/webp']),
  ('imports', 'imports', false, 104857600,
   array['text/csv', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/octet-stream', 'text/plain'])
on conflict (id) do nothing;

create policy "creatives: members read" on storage.objects for select to authenticated
  using (bucket_id = 'creatives' and public.is_member());
create policy "creatives: uploaders write" on storage.objects for insert to authenticated
  with check (bucket_id = 'creatives' and public.has_role('admin', 'creative', 'ads_manager'));
-- needed by resumable uploads that retry; never overwrites a file that a creative row points to
create policy "creatives: uploaders update unclaimed" on storage.objects for update to authenticated
  using (bucket_id = 'creatives' and owner_id = auth.uid()::text
         and not exists (select 1 from public.creatives c where c.video_storage_path = name))
  with check (bucket_id = 'creatives');
create policy "creatives: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'creatives' and (public.has_role('admin')
         or (owner_id = auth.uid()::text and not exists (select 1 from public.creatives c where c.video_storage_path = name))));

create policy "imports: ads team read" on storage.objects for select to authenticated
  using (bucket_id = 'imports' and public.has_role('admin', 'ads_manager'));
create policy "imports: ads team write" on storage.objects for insert to authenticated
  with check (bucket_id = 'imports' and public.has_role('admin', 'ads_manager'));
