-- Apply once after setup.sql. Existing rows start as unverified.
begin;
alter table public.internships add column verified_at timestamptz;

alter table public.internships add constraint valid_listing check (
 btrim(title) <> '' and btrim(city) <> '' and btrim(field) <> '' and btrim(source) <> ''
 and array_position(skills,null) is null
 and (cardinality(skills)=0 or array_to_string(skills,',') !~ '(^|,)[[:space:]]*(,|$)')
 and (source_url is null or source_url ~ '^https://[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+(/[A-Za-z0-9._~!$&()*+,;=:@%/?#-]*)?$')
 and (verified_at is null or source_url is not null)
) not valid;
-- Preserve query parameters because they can identify separate postings.
create unique index internships_source_identity on public.internships
 ((lower(split_part(source_url,'/',3))), (rtrim(regexp_replace(split_part(source_url,'#',1),'^https://[^/]+',''),'/')))
 where source_url is not null;
create unique index internships_unlinked_identity on public.internships(lower(btrim(title)),lower(btrim(city)),lower(btrim(source)),coalesce(deadline,'infinity'::date)) where source_url is null;
alter table public.profiles add constraint owner_cv check(cv_path is null or cv_path=user_id::text || '/cv.pdf') not valid;
revoke all on public.profiles, public.saved, public.internships from public, anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, delete on public.saved to authenticated;
grant select, insert, update, delete on public.internships to authenticated;
-- Membership is managed only by a trusted database operator.
create schema stageradar_private;
revoke all on schema stageradar_private from public, anon, authenticated;
create table stageradar_private.admins(user_id uuid primary key references auth.users on delete cascade);
create function stageradar_private.is_admin() returns boolean language sql stable security definer
set search_path='' as $$ select exists(select from stageradar_private.admins where user_id=(select auth.uid())) $$;
revoke all on function stageradar_private.is_admin() from public, anon;
grant usage on schema stageradar_private to authenticated;
grant execute on function stageradar_private.is_admin() to authenticated;
revoke all on stageradar_private.admins from public, anon, authenticated;
drop policy read_listings on public.internships;
create policy verified_listings on public.internships for select to authenticated using(verified_at is not null);
create policy admin_catalog on public.internships for all to authenticated
 using((select stageradar_private.is_admin())) with check((select stageradar_private.is_admin()));
drop policy own_saves on public.saved;
create policy read_saves on public.saved for select to authenticated using(user_id=(select auth.uid()));
create policy add_save on public.saved for insert to authenticated with check(user_id=(select auth.uid()) and exists
 (select from public.internships i where i.id=internship_id and i.verified_at is not null));
create policy remove_save on public.saved for delete to authenticated using(user_id=(select auth.uid()));
-- Restrictive policies also protect this bucket if another permissive object policy exists.
create policy cv_boundary on storage.objects as restrictive for all to public
 using(bucket_id <> 'cvs' or name=(select auth.uid())::text || '/cv.pdf')
 with check(bucket_id <> 'cvs' or name=(select auth.uid())::text || '/cv.pdf');
update storage.buckets set public=false, file_size_limit=5242880, allowed_mime_types=array['application/pdf'] where id='cvs';
commit;
