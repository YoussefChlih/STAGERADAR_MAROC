begin;
create table public.profiles (
 user_id uuid primary key references auth.users on delete cascade,
 university text not null, field text not null, degree text not null,
 skills text not null, roles text not null, locations text not null, cv_path text
);
create table public.internships (
 id uuid primary key default gen_random_uuid(), title text not null, city text not null,
 field text not null, skills text[] not null default '{}', deadline date,
 source text not null, source_url text check(source_url ~ '^https://')
);
create table public.saved (
 user_id uuid references auth.users on delete cascade,
 internship_id uuid references public.internships on delete cascade,
 primary key(user_id, internship_id)
);
alter table public.profiles enable row level security;
alter table public.internships enable row level security;
alter table public.saved enable row level security;
grant select,insert,update on public.profiles to authenticated;
grant select on public.internships to authenticated;
grant select,insert,delete on public.saved to authenticated;
create policy own_profile on public.profiles for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy read_listings on public.internships for select to authenticated using(true);
create policy own_saves on public.saved for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('cvs','cvs',false,5242880,array['application/pdf']);
create policy insert_cv on storage.objects for insert to authenticated with check(bucket_id='cvs' and name=(select auth.uid())::text || '/cv.pdf');
create policy read_cv on storage.objects for select to authenticated using(bucket_id='cvs' and name=(select auth.uid())::text || '/cv.pdf');
create policy update_cv on storage.objects for update to authenticated using(bucket_id='cvs' and name=(select auth.uid())::text || '/cv.pdf') with check(bucket_id='cvs' and name=(select auth.uid())::text || '/cv.pdf');
commit;
