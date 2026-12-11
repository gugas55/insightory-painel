-- Emails comerciais do painel.
-- Colar no SQL Editor do projeto Supabase do Website HS e carregar em "Run", depois de sql/painel.sql.
-- Pode correr-se mais do que uma vez. Só mexe em objetos do painel.
-- O registo de envios (painel_emails) só se lê no painel: quem o escreve é a função enviar-email, com a chave de serviço.

-- uma só linha, com os dados que vão no rodapé e na assinatura dos emails
create table if not exists public.painel_remetente (
  id            boolean primary key default true check (id),
  designacao    text,
  nif           text,
  morada        text,
  assina_nome   text,
  assina_cargo  text,
  telefone      text,
  website       text,
  texto_remocao text,
  atualizado_em timestamptz not null default now()
);
insert into public.painel_remetente (id) values (true) on conflict do nothing;

create table if not exists public.painel_modelos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  assunto     text not null,
  corpo       text not null,
  botao_texto text,
  botao_url   text,
  criado_em   timestamptz not null default now()
);
-- o cabeçalho do email (as marcas estão em supabase/functions/enviar-email/logo.js)
alter table public.painel_modelos add column if not exists marca text not null default 'insightory';
alter table public.painel_modelos drop constraint if exists painel_modelos_marca_check;
alter table public.painel_modelos add constraint painel_modelos_marca_check check (marca in ('insightory', 'hotelsolutions'));
-- imagens do corpo do email ([{nome, caminho, tamanho, largura}]); os ficheiros ficam no depósito painel-imagens (fim do ficheiro)
alter table public.painel_modelos add column if not exists imagens jsonb;

-- guarda uma cópia do endereço e do texto: o histórico sobrevive a apagar o contacto ou o cliente
create table if not exists public.painel_emails (
  id          uuid primary key default gen_random_uuid(),
  chave       uuid not null unique, -- gerada no ecrã: um duplo clique não envia duas vezes
  cliente_id  uuid references public.painel_clientes (id) on delete set null,
  contacto_id uuid references public.painel_contactos (id) on delete set null,
  proposta_id uuid references public.painel_propostas (id) on delete set null,
  para        text not null,
  para_nome   text,
  assunto     text not null,
  corpo       text not null,
  botao_texto text,
  botao_url   text,
  estado      text not null default 'pendente' check (estado in ('pendente', 'enviado', 'falhou')),
  erro        text,
  enviado_por uuid references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now(),
  enviado_em  timestamptz
);
-- nome e tamanho dos anexos de cada envio ([{nome, tamanho}]); os ficheiros não se guardam
alter table public.painel_emails add column if not exists anexos jsonb;

create index if not exists painel_emails_cliente_idx on public.painel_emails (cliente_id, criado_em desc);
create index if not exists painel_emails_criado_idx on public.painel_emails (criado_em desc);

alter table public.painel_contactos add column if not exists nao_contactar boolean not null default false;
alter table public.painel_clientes add column if not exists entidade text check (entidade in ('empresa', 'individual'));

-- remetente: só admins; a linha única não se apaga
alter table public.painel_remetente enable row level security;
drop policy if exists "painel admins" on public.painel_remetente;
create policy "painel admins" on public.painel_remetente for all to authenticated
  using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()));
revoke all on public.painel_remetente from anon, authenticated;
grant select, insert, update on public.painel_remetente to authenticated;

-- modelos: só admins
alter table public.painel_modelos enable row level security;
drop policy if exists "painel admins" on public.painel_modelos;
create policy "painel admins" on public.painel_modelos for all to authenticated
  using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()));
revoke all on public.painel_modelos from anon;
grant select, insert, update, delete on public.painel_modelos to authenticated;

-- registo de envios: os admins só leem
alter table public.painel_emails enable row level security;
drop policy if exists "painel admins leem" on public.painel_emails;
create policy "painel admins leem" on public.painel_emails for select to authenticated
  using ((select public.painel_is_admin()));
revoke all on public.painel_emails from anon, authenticated;
grant select on public.painel_emails to authenticated;

-- imagens dos modelos: depósito PRIVADO (PNG, JPG ou GIF, até 3 MB); só admins
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('painel-imagens', 'painel-imagens', false, 3145728, array['image/png', 'image/jpeg', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "painel imagens select" on storage.objects;
create policy "painel imagens select" on storage.objects for select to authenticated
  using (bucket_id = 'painel-imagens' and (select public.painel_is_admin()));

drop policy if exists "painel imagens insert" on storage.objects;
create policy "painel imagens insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'painel-imagens' and (select public.painel_is_admin()));

drop policy if exists "painel imagens update" on storage.objects;
create policy "painel imagens update" on storage.objects for update to authenticated
  using (bucket_id = 'painel-imagens' and (select public.painel_is_admin()))
  with check (bucket_id = 'painel-imagens' and (select public.painel_is_admin()));

drop policy if exists "painel imagens delete" on storage.objects;
create policy "painel imagens delete" on storage.objects for delete to authenticated
  using (bucket_id = 'painel-imagens' and (select public.painel_is_admin()));
