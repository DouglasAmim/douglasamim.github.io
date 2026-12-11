-- Execute todo este arquivo no SQL Editor do seu projeto Supabase.

create extension if not exists pgcrypto;

create table if not exists public.empreendimentos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  nome text not null check (char_length(trim(nome)) between 2 and 100),
  categoria text not null check (char_length(trim(categoria)) between 2 and 50),
  cidade text not null check (char_length(trim(cidade)) between 2 and 80),
  descricao text not null check (char_length(trim(descricao)) between 5 and 500),
  produtos text check (produtos is null or char_length(produtos) <= 300),
  whatsapp text check (whatsapp is null or char_length(whatsapp) <= 20),
  foto_url text
);

alter table public.empreendimentos enable row level security;

drop policy if exists "Leitura pública dos empreendimentos" on public.empreendimentos;
create policy "Leitura pública dos empreendimentos"
on public.empreendimentos for select
to anon, authenticated using (true);

drop policy if exists "Cadastro público de empreendimentos" on public.empreendimentos;
create policy "Cadastro público de empreendimentos"
on public.empreendimentos for insert
to anon, authenticated with check (
  char_length(trim(nome)) between 2 and 100 and
  char_length(trim(categoria)) between 2 and 50 and
  char_length(trim(cidade)) between 2 and 80 and
  char_length(trim(descricao)) between 5 and 500
);

-- Bucket público: necessário para exibir as fotos sem login.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fotos-empreendimentos',
  'fotos-empreendimentos',
  true,
  5242880,
  array['image/jpeg','image/png','image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Qualquer visitante pode enviar fotos para este bucket.
drop policy if exists "Envio público de fotos de empreendimentos" on storage.objects;
create policy "Envio público de fotos de empreendimentos"
on storage.objects for insert
to anon, authenticated
with check (bucket_id = 'fotos-empreendimentos');

-- As fotos são públicas para visualização.
drop policy if exists "Visualização pública das fotos de empreendimentos" on storage.objects;
create policy "Visualização pública das fotos de empreendimentos"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'fotos-empreendimentos');

-- Cadastros iniciais que já estavam no catálogo.
insert into public.empreendimentos
  (nome, categoria, cidade, descricao, produtos, foto_url)
select
  'Preguinho Motopeça', 'Comércio', 'Serra do Mel',
  'Empreendimento local do segmento de motopeças.',
  'Motopeças e acessórios para motocicletas', 'fotos/foto1.jpg'
where not exists (
  select 1 from public.empreendimentos where lower(nome) = lower('Preguinho Motopeça')
);

insert into public.empreendimentos
  (nome, categoria, cidade, descricao, produtos, foto_url)
select
  'Casa Chico das Abelhas', 'Comércio', 'Serra do Mel',
  'Empreendimento local especializado no segmento de produtos apícolas.',
  'Produtos apícolas', 'fotos/foto2.jpg'
where not exists (
  select 1 from public.empreendimentos where lower(nome) = lower('Casa Chico das Abelhas')
);
