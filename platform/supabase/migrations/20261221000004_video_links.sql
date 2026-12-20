-- Video links: a creative's video can live outside Supabase Storage (Google Drive,
-- Canva, Dropbox…) so large masters don't count against the storage quota.
-- Exactly one of video_storage_path / video_url is set. The storage path stays
-- immutable (guard_creative_update); the link may be corrected but, because of the
-- check below, never removed or swapped for an upload.

alter table public.creatives
  alter column video_storage_path drop not null,
  add column video_url text
    check (video_url is null or (video_url ~ '^https://[^\s]+$' and length(video_url) <= 2000)),
  add constraint creatives_one_video_source
    check (num_nonnulls(video_storage_path, video_url) = 1);

comment on column public.creatives.video_url is
  'Share link to a video stored outside the app (e.g. Google Drive, Canva). Null when the video was uploaded.';
