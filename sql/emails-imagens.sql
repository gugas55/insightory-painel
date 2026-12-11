-- Imagens nos modelos de email (uma campanha, um cartaz). Já faz parte de sql/emails.sql;
-- este ficheiro é só para quem já tinha corrido emails.sql antes. Pode correr-se mais de uma vez.
--
-- Cada modelo guarda a lista das suas imagens ([{nome, caminho, tamanho, largura}]); os ficheiros ficam num
-- depósito PRIVADO "painel-imagens" (PNG, JPG ou GIF, até 3 MB). Só admins leem, enviam, trocam e apagam.

alter table public.painel_modelos add column if not exists imagens jsonb;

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
