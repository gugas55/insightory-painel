-- Faturas dos pagamentos do painel.
-- Colar no SQL Editor do projeto Supabase do Website HS e carregar em "Run", depois de sql/painel.sql.
-- Pode correr-se mais do que uma vez. Só mexe em objetos do painel.
--
-- Cria um depósito PRIVADO "painel-faturas" (PDF, PNG ou JPG, até 10 MB) e duas colunas nos pagamentos
-- para guardar o caminho e o nome original do ficheiro. Só admins leem, enviam, trocam e apagam.

alter table public.painel_pagamentos
  add column if not exists fatura_ficheiro text,
  add column if not exists fatura_nome text;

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
