-- Receipt photos attached to transactions.
--
-- Additive only: one nullable column, one check, one private storage bucket and
-- three storage policies. Existing rows are untouched and old app builds keep
-- working (they never send or read the column).
--
-- Apply this BEFORE using the receipt feature in the app. Until it is applied
-- the app still works: it notices the column is missing, lists transactions
-- without it, and saves without a photo.

-- ── 1. Which file belongs to which transaction ──────────────
-- The object path inside the `receipts` bucket, e.g.
--   3f2b…-user-uuid/k9x2m1ab-7q4c.jpg
-- The first folder is always the owner's user id; the check below enforces it,
-- so a row can never point at somebody else's file.
alter table public.transactions
  add column if not exists receipt_path text;

alter table public.transactions
  drop constraint if exists transactions_receipt_path_chk;

alter table public.transactions
  add constraint transactions_receipt_path_chk
    check (
      receipt_path is null
      or (
        receipt_path ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9_-]{8,64}\.(jpg|png|webp)$'
        and split_part(receipt_path, '/', 1) = user_id::text
      )
    );

-- ── 2. A private bucket ─────────────────────────────────────
-- public = false: nothing is reachable by URL. The app asks for a short-lived
-- signed link when you open a receipt. 5 MB and image types only, enforced by
-- Storage itself, not just by the app.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ── 3. Each person sees only their own folder ───────────────
-- No UPDATE policy on purpose: a receipt is replaced by uploading a new file,
-- never by overwriting an existing one.
drop policy if exists "receipts_select_own" on storage.objects;
drop policy if exists "receipts_insert_own" on storage.objects;
drop policy if exists "receipts_delete_own" on storage.objects;

create policy "receipts_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "receipts_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "receipts_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
