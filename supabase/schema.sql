-- Claudable cloud-native persistence schema for Supabase PostgreSQL.
-- Run this in Supabase SQL Editor after creating the project.

create extension if not exists "pgcrypto";

create table if not exists public.projects (
  id text primary key,
  owner_id uuid references auth.users(id) on delete cascade,
  name text not null,
  description text,
  status text not null default 'idle',
  repo_path text,
  preview_url text,
  preview_port integer,
  initial_prompt text,
  template_type text default 'nextjs',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  role text not null,
  message_type text not null default 'chat',
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  request_id text,
  session_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  path text not null,
  size_bytes bigint not null default 0,
  checksum text,
  mime_type text,
  storage_bucket text,
  storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, path)
);

create table if not exists public.workspace_containers (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  container_id text not null,
  container_name text,
  image text,
  status text not null default 'starting',
  workspace_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_env_vars (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.projects(id) on delete cascade,
  key text not null,
  value_encrypted text not null,
  scope text not null default 'runtime',
  is_secret boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, key)
);

alter table public.projects enable row level security;
alter table public.chat_messages enable row level security;
alter table public.project_files enable row level security;
alter table public.workspace_containers enable row level security;
alter table public.project_env_vars enable row level security;

create policy "project owners can read projects"
  on public.projects for select
  using (owner_id = auth.uid());

create policy "project owners can manage projects"
  on public.projects for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "project owners can read chat"
  on public.chat_messages for select
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

create policy "project owners can manage chat"
  on public.chat_messages for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

create policy "project owners can manage files"
  on public.project_files for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

create policy "project owners can manage containers"
  on public.workspace_containers for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

create policy "project owners can manage env vars"
  on public.project_env_vars for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid()));

create index if not exists chat_messages_project_created_idx on public.chat_messages(project_id, created_at);
create index if not exists project_files_project_path_idx on public.project_files(project_id, path);
create index if not exists workspace_containers_project_idx on public.workspace_containers(project_id);
