-- Only for an empty disposable PostgreSQL instance. Never run against Supabase.
create schema auth;
create schema storage;
create role anon;
create role authenticated;
create table auth.users(id uuid primary key,email text unique,raw_user_meta_data jsonb, raw_app_meta_data jsonb,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema auth,storage to authenticated,anon;
grant select,insert,delete on storage.objects to authenticated;
create role service_role;
create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
