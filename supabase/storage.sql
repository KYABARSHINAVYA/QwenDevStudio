-- Supabase Storage setup for generated project files.

insert into storage.buckets (id, name, public)
values ('project-files', 'project-files', false)
on conflict (id) do nothing;

create policy "project owners can read stored project files"
  on storage.objects for select
  using (
    bucket_id = 'project-files'
    and exists (
      select 1
      from public.projects p
      where p.id = split_part(name, '/', 1)
      and p.owner_id = auth.uid()
    )
  );

create policy "project owners can upload stored project files"
  on storage.objects for insert
  with check (
    bucket_id = 'project-files'
    and exists (
      select 1
      from public.projects p
      where p.id = split_part(name, '/', 1)
      and p.owner_id = auth.uid()
    )
  );

create policy "project owners can update stored project files"
  on storage.objects for update
  using (
    bucket_id = 'project-files'
    and exists (
      select 1
      from public.projects p
      where p.id = split_part(name, '/', 1)
      and p.owner_id = auth.uid()
    )
  );
