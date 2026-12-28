-- Fix ambiguous column resolution in asset Storage RLS policies.
-- In the EXISTS subquery, assets also has a "name" column. Qualifying the
-- outer Storage column ensures folder checks use the uploaded object's path.
drop policy if exists nota_asset_storage_insert on storage.objects;
create policy nota_asset_storage_insert on storage.objects for insert to authenticated
with check (
  bucket_id in ('nota-public-asset-images','nota-private-asset-files')
  and (storage.foldername(objects.name))[1] ~* '^NT-[0-9A-F]{32}$'
  and exists (
    select 1 from public.assets a
    where a.nota_id = (storage.foldername(objects.name))[1]
      and private.can_manage_asset(a.id)
      and (objects.bucket_id <> 'nota-public-asset-images' or a.is_public)
  )
);

drop policy if exists nota_asset_private_storage_read on storage.objects;
create policy nota_asset_private_storage_read on storage.objects for select to authenticated
using (
  objects.bucket_id = 'nota-private-asset-files'
  and (storage.foldername(objects.name))[1] ~* '^NT-[0-9A-F]{32}$'
  and exists (
    select 1 from public.assets a
    where a.nota_id = (storage.foldername(objects.name))[1]
      and private.can_access_asset(a.id)
  )
);
