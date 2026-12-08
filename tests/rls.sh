#!/bin/bash
# Testa sql/painel.sql num Postgres temporário que imita o Supabase (roles, auth.users, auth.uid()).
#   bash tests/rls.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="$(mktemp -d)"
PORT=54329
export LC_ALL=en_US.UTF-8 # sem isto o Postgres do Homebrew não arranca no macOS
initdb -D "$DIR/db" -U postgres >/dev/null
pg_ctl -D "$DIR/db" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null || { cat "$DIR/log"; exit 1; }
trap 'pg_ctl -D "$DIR/db" -m immediate stop >/dev/null 2>&1 || true' EXIT
run() { psql -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X "$@"; }

run <<'SQL'
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated;
-- o depósito de ficheiros do Supabase, em ponto pequeno: o que interessa é o RLS de storage.objects
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
-- o Supabase dá privilégios por omissão a estes roles: o SQL do painel tem de os retirar
alter default privileges in schema public grant all on tables to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'geral@insightorylab.com'),
                              ('00000000-0000-0000-0000-00000000000b', 'intruso@exemplo.com');
SQL

run -f sql/painel.sql
run -f sql/painel.sql # tem de poder correr duas vezes
run -f sql/faturas.sql
run -f sql/faturas.sql # idem
run -f sql/custos.sql
run -f sql/custos.sql # idem

run <<'SQL'
create function pg_temp.espera_erro(comando text, que text) returns void language plpgsql as $$
begin
  begin
    execute comando;
  exception when others then
    return;
  end;
  raise exception 'FALHOU: % foi permitido', que;
end $$;
create function pg_temp.confirma(condicao boolean, que text) returns void language plpgsql as $$
begin
  if condicao is not true then raise exception 'FALHOU: %', que; end if;
end $$;
grant execute on function pg_temp.espera_erro(text, text), pg_temp.confirma(boolean, text) to anon, authenticated;

-- admin: cria e lê tudo
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.confirma(public.painel_is_admin(), 'geral é admin');
select pg_temp.confirma((select count(*) = 5 from painel_servicos), 'cinco serviços iniciais');
insert into painel_clientes (id, nome) values ('00000000-0000-0000-0000-0000000000c1', 'Cliente de teste');
insert into painel_projetos (id, cliente_id, nome) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'Site');
insert into painel_propostas (id, projeto_id, titulo) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 'Proposta');
insert into painel_pagamentos (projeto_id, proposta_id, descricao, valor, vence_em) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1', 'P1', 10, '2026-12-01');
insert into painel_contactos (cliente_id, nome) values ('00000000-0000-0000-0000-0000000000c1', 'Pessoa');
insert into painel_metas (ano, mes, valor) values (2026, 12, 100);
select pg_temp.espera_erro($c$insert into painel_pagamentos (projeto_id, proposta_id, descricao, valor, vence_em) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000e1', 'P1', 10, '2026-12-01')$c$, 'parcela repetida');
select pg_temp.espera_erro($c$insert into painel_admins (user_id) values ('00000000-0000-0000-0000-00000000000b')$c$, 'criar admins a partir do painel');

-- autenticado que não é admin: não vê nem altera nada
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confirma(not public.painel_is_admin(), 'intruso não é admin');
select pg_temp.confirma((select count(*) = 0 from painel_clientes), 'intruso não vê clientes');
select pg_temp.confirma((select count(*) = 0 from painel_pagamentos), 'intruso não vê pagamentos');
select pg_temp.confirma((select count(*) = 0 from painel_servicos), 'intruso não vê serviços');
select pg_temp.confirma((select count(*) = 0 from painel_admins), 'intruso não vê admins');
select pg_temp.espera_erro($c$insert into painel_clientes (nome) values ('x')$c$, 'intruso inserir cliente');
select pg_temp.espera_erro($c$insert into painel_admins (user_id) values ('00000000-0000-0000-0000-00000000000b')$c$, 'intruso tornar-se admin');
update painel_clientes set nome = 'alterado';
delete from painel_pagamentos;

-- anónimo: sem privilégios
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.espera_erro('select * from painel_clientes', 'anónimo ler clientes');
select pg_temp.espera_erro('select * from painel_admins', 'anónimo ler admins');
select pg_temp.espera_erro('select public.painel_is_admin()', 'anónimo chamar a função');

-- nada mudou com as tentativas do intruso; apagar o cliente leva o resto
reset role;
select pg_temp.confirma((select nome = 'Cliente de teste' from painel_clientes), 'cliente intacto');
select pg_temp.confirma((select count(*) = 1 from painel_pagamentos), 'pagamento intacto');
delete from painel_clientes;
select pg_temp.confirma((select count(*) = 0 from painel_pagamentos) and (select count(*) = 0 from painel_propostas), 'cascata');

-- faturas: depósito privado, só admins
select pg_temp.confirma(exists (select 1 from information_schema.columns where table_name = 'painel_pagamentos' and column_name in ('fatura_ficheiro')), 'coluna da fatura');
select pg_temp.confirma((select not public and file_size_limit = 10485760 from storage.buckets where id = 'painel-faturas'), 'depósito privado, até 10 MB');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into storage.objects (bucket_id, name) values ('painel-faturas', 'pagamento/1-fatura.pdf');
select pg_temp.confirma((select count(*) = 1 from storage.objects), 'admin guarda e vê a fatura');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confirma((select count(*) = 0 from storage.objects), 'intruso não vê faturas');
select pg_temp.espera_erro($c$insert into storage.objects (bucket_id, name) values ('painel-faturas', 'pagamento/2-intruso.pdf')$c$, 'intruso enviar fatura');
update storage.objects set name = 'alterada';
delete from storage.objects;
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.espera_erro($c$insert into storage.objects (bucket_id, name) values ('painel-faturas', 'pagamento/3-anonimo.pdf')$c$, 'anónimo enviar fatura');
select pg_temp.confirma((select count(*) = 0 from storage.objects), 'anónimo não vê faturas');
reset role;
select pg_temp.confirma((select count(*) = 1 and min(name) = 'pagamento/1-fatura.pdf' from storage.objects), 'fatura intacta');
SQL
# custos: só admins, e não desaparecem com o cliente
run <<'SQL'
create function pg_temp.espera_erro(comando text, que text) returns void language plpgsql as $$
begin
  begin execute comando; exception when others then return; end;
  raise exception 'FALHOU: % foi permitido', que;
end $$;
create function pg_temp.confirma(condicao boolean, que text) returns void language plpgsql as $$
begin
  if condicao is not true then raise exception 'FALHOU: %', que; end if;
end $$;
grant execute on function pg_temp.espera_erro(text, text), pg_temp.confirma(boolean, text) to anon, authenticated;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into painel_clientes (id, nome) values ('00000000-0000-0000-0000-0000000000c2', 'Cliente com custos');
insert into painel_custos (descricao, categoria, valor, data, cliente_id) values ('Anúncios', 'marketing', 50, '2026-12-01', '00000000-0000-0000-0000-0000000000c2');
select pg_temp.espera_erro($c$insert into painel_custos (descricao, categoria, valor, data) values ('x', 'inventada', 1, '2026-12-01')$c$, 'categoria desconhecida');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confirma((select count(*) = 0 from painel_custos), 'intruso não vê custos');
select pg_temp.espera_erro($c$insert into painel_custos (descricao, valor, data) values ('x', 1, '2026-12-01')$c$, 'intruso inserir custo');
update painel_custos set valor = 0;
delete from painel_custos;
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.espera_erro('select * from painel_custos', 'anónimo ler custos');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
delete from painel_clientes where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.confirma((select count(*) = 1 and min(valor) = 50 and count(cliente_id) = 0 from painel_custos), 'o custo fica, sem cliente');
SQL
echo "RLS: todos os testes passaram"
