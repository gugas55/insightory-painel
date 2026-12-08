-- Custos do painel.
-- Colar no SQL Editor do projeto Supabase do Website HS e carregar em "Run", depois de sql/painel.sql.
-- Pode correr-se mais do que uma vez. Só mexe em objetos do painel. Só admins leem e alteram.

create table if not exists public.painel_custos (
  id              uuid primary key default gen_random_uuid(),
  descricao       text not null,
  categoria       text not null default 'outros'
                  check (categoria in ('software', 'equipamento', 'marketing', 'subcontratacao', 'contabilidade', 'deslocacoes', 'instalacoes', 'outros')),
  fornecedor      text,
  valor           numeric(12, 2) not null check (valor >= 0),
  iva             numeric(4, 2) not null default 23 check (iva >= 0),
  data            date not null,
  -- apagar o cliente ou o projeto não apaga o custo: o dinheiro foi gasto
  cliente_id      uuid references public.painel_clientes (id) on delete set null,
  projeto_id      uuid references public.painel_projetos (id) on delete set null,
  notas           text,
  fatura_ficheiro text,
  fatura_nome     text,
  criado_em       timestamptz not null default now()
);

create index if not exists painel_custos_data_idx on public.painel_custos (data);

alter table public.painel_custos enable row level security;
drop policy if exists "painel admins" on public.painel_custos;
create policy "painel admins" on public.painel_custos for all to authenticated
  using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()));
revoke all on public.painel_custos from anon;
grant select, insert, update, delete on public.painel_custos to authenticated;

-- as faturas dos custos vão para o mesmo depósito privado das faturas dos pagamentos (sql/faturas.sql)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('painel-faturas', 'painel-faturas', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "painel faturas select" on storage.objects;
create policy "painel faturas select" on storage.objects for select to authenticated
  using (bucket_id = 'painel-faturas' and (select public.painel_is_admin()));

drop policy if exists "painel faturas insert" on storage.objects;
create policy "painel faturas insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'painel-faturas' and (select public.painel_is_admin()));

drop policy if exists "painel faturas update" on storage.objects;
create policy "painel faturas update" on storage.objects for update to authenticated
  using (bucket_id = 'painel-faturas' and (select public.painel_is_admin()))
  with check (bucket_id = 'painel-faturas' and (select public.painel_is_admin()));

drop policy if exists "painel faturas delete" on storage.objects;
create policy "painel faturas delete" on storage.objects for delete to authenticated
  using (bucket_id = 'painel-faturas' and (select public.painel_is_admin()));
