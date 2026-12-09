begin;
alter table public.internships
  add column first_collected_at timestamptz,
  add column last_collected_at timestamptz,
  add constraint valid_collection_dates check (
    (first_collected_at is null and last_collected_at is null)
    or (first_collected_at is not null and last_collected_at is not null
        and first_collected_at <= last_collected_at)
  );
commit;
