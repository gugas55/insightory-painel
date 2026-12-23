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
run -f sql/emails.sql
run -f sql/emails.sql # idem
run -f sql/unidades.sql
run -f sql/unidades.sql # idem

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
# emails: o painel lê o registo mas não o escreve; remetente e modelos só para admins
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

-- como superutilizador, imita o que a função enviar-email faz com a chave de serviço
insert into painel_clientes (id, nome) values ('00000000-0000-0000-0000-0000000000c3', 'Cliente de emails');
insert into painel_contactos (id, cliente_id, nome, email) values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000c3', 'Pessoa', 'pessoa@exemplo.pt');
insert into painel_emails (chave, cliente_id, contacto_id, para, assunto, corpo, estado)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000f3', 'pessoa@exemplo.pt', 'Olá', 'Texto', 'enviado');
select pg_temp.confirma((select not nao_contactar from painel_contactos where id = '00000000-0000-0000-0000-0000000000f3'), 'nao_contactar começa a falso');
select pg_temp.confirma((select count(*) = 1 from painel_remetente), 'o remetente começa com uma linha');
select pg_temp.espera_erro($c$update painel_clientes set entidade = 'inventada'$c$, 'tipo de cliente desconhecido');
select pg_temp.espera_erro($c$insert into painel_emails (chave, para, assunto, corpo) values ('00000000-0000-0000-0000-0000000000a1', 'x@y.pt', 'a', 'b')$c$, 'chave repetida');
select pg_temp.espera_erro($c$insert into painel_emails (chave, para, assunto, corpo, estado) values (gen_random_uuid(), 'x@y.pt', 'a', 'b', 'inventado')$c$, 'estado desconhecido');
select pg_temp.espera_erro($c$insert into painel_remetente (id) values (false)$c$, 'segunda linha do remetente');

-- admin: lê o registo, não o escreve; guarda o remetente e os modelos
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.confirma((select count(*) = 1 from painel_emails), 'admin vê o registo');
select pg_temp.espera_erro($c$insert into painel_emails (chave, para, assunto, corpo) values (gen_random_uuid(), 'x@y.pt', 'a', 'b')$c$, 'admin escrever no registo');
select pg_temp.espera_erro($c$update painel_emails set estado = 'falhou'$c$, 'admin alterar o registo');
select pg_temp.espera_erro($c$delete from painel_emails$c$, 'admin apagar o registo');
update painel_remetente set designacao = 'Empresa de Teste, Lda.', nif = '500000000';
select pg_temp.confirma((select designacao = 'Empresa de Teste, Lda.' from painel_remetente), 'admin guarda o remetente');
select pg_temp.espera_erro($c$delete from painel_remetente$c$, 'admin apagar o remetente');
insert into painel_modelos (nome, assunto, corpo) values ('Modelo', 'Assunto', 'Texto');
select pg_temp.confirma((select count(*) = 1 from painel_modelos), 'admin guarda modelos');
update painel_contactos set nao_contactar = true where id = '00000000-0000-0000-0000-0000000000f3';
select pg_temp.confirma((select nao_contactar from painel_contactos where id = '00000000-0000-0000-0000-0000000000f3'), 'admin marca não contactar');

-- autenticado que não é admin: não vê nem altera nada
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confirma((select count(*) = 0 from painel_emails), 'intruso não vê o registo');
select pg_temp.confirma((select count(*) = 0 from painel_remetente), 'intruso não vê o remetente');
select pg_temp.confirma((select count(*) = 0 from painel_modelos), 'intruso não vê modelos');
update painel_remetente set designacao = 'intruso';
delete from painel_modelos;
select pg_temp.espera_erro($c$insert into painel_modelos (nome, assunto, corpo) values ('x', 'y', 'z')$c$, 'intruso criar modelo');

-- anónimo: sem privilégios
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.espera_erro('select * from painel_emails', 'anónimo ler o registo');
select pg_temp.espera_erro('select * from painel_remetente', 'anónimo ler o remetente');
select pg_temp.espera_erro('select * from painel_modelos', 'anónimo ler modelos');

-- nada mudou com as tentativas; apagar o cliente e o contacto não apaga o registo do envio
reset role;
select pg_temp.confirma((select designacao = 'Empresa de Teste, Lda.' from painel_remetente), 'remetente intacto');
select pg_temp.confirma((select count(*) = 1 from painel_modelos), 'modelo intacto');
delete from painel_clientes where id = '00000000-0000-0000-0000-0000000000c3';
select pg_temp.confirma((select count(*) = 1 and count(cliente_id) = 0 and count(contacto_id) = 0 and min(para) = 'pessoa@exemplo.pt' from painel_emails), 'o registo sobrevive ao cliente e ao contacto');
SQL
# unidades: só admins; uma por cliente; vão-se com ele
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
insert into painel_clientes (id, nome, tipologia) values ('00000000-0000-0000-0000-0000000000c4', 'Hotel de teste', 'Unidade Hoteleira');
insert into painel_unidades (cliente_id, rnet, distrito, latitude, longitude) values ('00000000-0000-0000-0000-0000000000c4', 1, 'Faro', 37.1, -8.2);
insert into painel_unidades (cliente_id, distrito) values ('00000000-0000-0000-0000-0000000000c4', 'Beja') on conflict (cliente_id) do update set distrito = excluded.distrito;
select pg_temp.confirma((select count(*) = 1 and min(distrito) = 'Beja' and min(rnet) = 1 from painel_unidades), 'admin guarda e altera a unidade');
select pg_temp.espera_erro($c$update painel_unidades set latitude = 371$c$, 'latitude impossível');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confirma((select count(*) = 0 from painel_unidades), 'intruso não vê unidades');
select pg_temp.espera_erro($c$insert into painel_unidades (cliente_id) values ('00000000-0000-0000-0000-0000000000c4')$c$, 'intruso inserir unidade');
update painel_unidades set distrito = 'alterado';
delete from painel_unidades;
set role anon;
set request.jwt.claim.sub = '';
select pg_temp.espera_erro('select * from painel_unidades', 'anónimo ler unidades');
reset role;
select pg_temp.confirma((select distrito = 'Beja' from painel_unidades), 'unidade intacta');
delete from painel_clientes where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.confirma((select count(*) = 0 from painel_unidades), 'a unidade vai com o cliente');
SQL
# carga dos registos (os ficheiros têm contactos e não estão no repositório): bash tests/rls.sh pasta/com/carregar-NN.sql
if [ -n "${1:-}" ]; then
  antes=$(run -At -c "select count(*) from painel_clientes")
  for f in "$1"/carregar-*.sql; do run -f "$f"; done
  for f in "$1"/carregar-*.sql; do run -f "$f"; done # repetir não duplica
  run -At -F ' · ' -c "select 'carga', (select count(*) from painel_clientes) - $antes, (select count(*) from painel_contactos k join painel_unidades u using (cliente_id) where k.email like '%@%'), count(*), count(distinct rnet), sum(camas), count(latitude), count(*) filter (where localizacao_aproximada), pg_size_pretty(pg_total_relation_size('painel_unidades') + pg_total_relation_size('painel_contactos') + pg_total_relation_size('painel_clientes')) from painel_unidades"
  run -At -F ' · ' -c "select tipologia, estado, count(*) from painel_clientes where tipologia is not null group by 1, 2"
fi
echo "RLS: todos os testes passaram"
