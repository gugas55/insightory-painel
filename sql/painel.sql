-- Painel de receitas da Insightory.Lab.
-- Colar no SQL Editor do projeto Supabase do Website HS e carregar em "Run".
-- Só cria objetos "painel_*": não mexe nas tabelas do site. Pode correr-se mais do que uma vez.
--
-- Antes: em Authentication, desligar "Allow new users to sign up" e criar as contas dos admins
-- (Add user). A conta geral@insightorylab.com, se existir, fica admin automaticamente.
-- Para juntar outro admin, depois de criar a conta:
--   insert into public.painel_admins (user_id, nome)
--   select id, 'Nome' from auth.users where email = 'email@exemplo.com' on conflict do nothing;

create table if not exists public.painel_admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  nome      text,
  criado_em timestamptz not null default now()
);

create or replace function public.painel_is_admin() returns boolean
  language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.painel_admins where user_id = (select auth.uid())) $$;

revoke all on function public.painel_is_admin() from public, anon;
grant execute on function public.painel_is_admin() to authenticated;

create table if not exists public.painel_servicos (
  id    uuid primary key default gen_random_uuid(),
  nome  text not null unique,
  ativo boolean not null default true,
  ordem int not null default 0
);

create table if not exists public.painel_clientes (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null,
  nif       text,
  estado    text not null default 'potencial' check (estado in ('potencial', 'ativo', 'antigo')),
  website   text,
  origem    text,
  objetivo  text,
  notas     text,
  criado_em timestamptz not null default now()
);

create table if not exists public.painel_contactos (
  id         uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.painel_clientes (id) on delete cascade,
  nome       text not null,
  cargo      text,
  email      text,
  telefone   text,
  principal  boolean not null default false
);

create table if not exists public.painel_projetos (
  id         uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.painel_clientes (id) on delete cascade,
  nome       text not null,
  objetivo   text,
  estado     text not null default 'por_iniciar'
             check (estado in ('por_iniciar', 'em_curso', 'em_pausa', 'concluido', 'cancelado')),
  inicio     date,
  fim        date,
  servicos   uuid[] not null default '{}',
  notas      text,
  criado_em  timestamptz not null default now()
);

create table if not exists public.painel_propostas (
  id               uuid primary key default gen_random_uuid(),
  projeto_id       uuid not null references public.painel_projetos (id) on delete cascade,
  titulo           text not null,
  estado           text not null default 'rascunho'
                   check (estado in ('rascunho', 'enviada', 'negociacao', 'aceite', 'recusada')),
  valor_unico      numeric(12, 2) not null default 0 check (valor_unico >= 0),
  prestacoes       int not null default 1 check (prestacoes between 1 and 6),
  valor_mensal     numeric(12, 2) not null default 0 check (valor_mensal >= 0),
  meses            int check (meses > 0),
  iva              numeric(4, 2) not null default 23 check (iva >= 0),
  enviada_em       date,
  decidida_em      date,
  inicio_em        date,
  fim_mensalidade  date,
  proximo_passo    text,
  proximo_contacto date,
  notas            text,
  criado_em        timestamptz not null default now()
);

create table if not exists public.painel_pagamentos (
  id          uuid primary key default gen_random_uuid(),
  projeto_id  uuid not null references public.painel_projetos (id) on delete cascade,
  proposta_id uuid references public.painel_propostas (id) on delete set null,
  tipo        text not null default 'unico' check (tipo in ('unico', 'mensal')),
  parcela     int not null default 1,
  descricao   text not null,
  valor       numeric(12, 2) not null check (valor >= 0),
  iva         numeric(4, 2) not null default 23 check (iva >= 0),
  vence_em    date not null,
  recebido_em date,
  criado_em   timestamptz not null default now(),
  unique (proposta_id, tipo, parcela)
);

create table if not exists public.painel_metas (
  id    uuid primary key default gen_random_uuid(),
  ano   int not null,
  mes   int not null check (mes between 0 and 12), -- 0 = meta do ano
  valor numeric(12, 2) not null check (valor >= 0),
  unique (ano, mes)
);

create index if not exists painel_contactos_cliente_idx on public.painel_contactos (cliente_id);
create index if not exists painel_projetos_cliente_idx on public.painel_projetos (cliente_id);
create index if not exists painel_propostas_projeto_idx on public.painel_propostas (projeto_id);
create index if not exists painel_pagamentos_projeto_idx on public.painel_pagamentos (projeto_id);

-- Acesso: só admins. Os anónimos não têm sequer privilégios.
do $$
declare t text;
begin
  foreach t in array array['painel_servicos', 'painel_clientes', 'painel_contactos', 'painel_projetos',
                           'painel_propostas', 'painel_pagamentos', 'painel_metas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "painel admins" on public.%I', t);
    execute format('create policy "painel admins" on public.%I for all to authenticated
                    using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- A lista de admins só se altera no SQL Editor.
alter table public.painel_admins enable row level security;
revoke all on public.painel_admins from anon, authenticated;
grant select on public.painel_admins to authenticated;
drop policy if exists "painel admins leem" on public.painel_admins;
create policy "painel admins leem" on public.painel_admins for select to authenticated
  using ((select public.painel_is_admin()));

insert into public.painel_servicos (nome, ordem) values
  ('Identidade & marca', 1),
  ('Websites & e-commerce', 2),
  ('Plataformas & dashboards', 3),
  ('Automação de processos', 4),
  ('Parceria contínua', 5)
on conflict (nome) do nothing;

insert into public.painel_admins (user_id, nome)
select id, 'Insightory.Lab' from auth.users where email = 'geral@insightorylab.com'
on conflict do nothing;
