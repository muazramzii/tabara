-- Let a PDF be kept as proof, next to photos.
--
-- Additive: the path check gains one extension and the bucket gains one type.
-- Existing rows and files are untouched, and old app builds never produce a
-- .pdf path, so they keep working. Apply after 20261218100000_receipt_attachments.sql.

alter table public.transactions
  drop constraint if exists transactions_receipt_path_chk;

alter table public.transactions
  add constraint transactions_receipt_path_chk
    check (
      receipt_path is null
      or (
        receipt_path ~ '^[0-9a-fA-F-]{36}/[A-Za-z0-9_-]{8,64}\.(jpg|png|webp|pdf)$'
        and split_part(receipt_path, '/', 1) = user_id::text
      )
    );

-- Storage enforces the type itself, not just the app.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
 where id = 'receipts';
