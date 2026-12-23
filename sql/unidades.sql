-- Morada, localização e características de cada lead ou cliente (mapa das páginas Leads e Clientes).
-- Colar no SQL Editor do projeto Supabase do Website HS e carregar em "Run", depois de sql/painel.sql.
-- Pode correr-se mais do que uma vez. Só mexe em objetos do painel.
-- Só cria a estrutura: os contactos não passam por este repositório, que é público (ver "Mapa" no README).

-- o que a lead é para nós ("Unidade Hoteleira"…); o tipo de empreendimento (hotel, casa de campo…) está em painel_unidades
alter table public.painel_clientes add column if not exists tipologia text;

create table if not exists public.painel_unidades (
  cliente_id             uuid primary key references public.painel_clientes (id) on delete cascade,
  rnet                   int unique, -- número no Registo Nacional dos Empreendimentos Turísticos; vazio nas criadas à mão
  tipo                   text,
  categoria              text,
  proprietaria           text,
  exploradora            text,
  morada                 text,
  codigo_postal          text,
  localidade             text,
  freguesia              text,
  concelho               text,
  distrito               text, -- os arquipélagos contam como "Madeira" e "Açores"
  regiao_turismo         text,
  alojamentos            int check (alojamentos >= 0),
  camas                  int check (camas >= 0),
  quartos                int check (quartos >= 0),
  suites                 int check (suites >= 0),
  apartamentos           int check (apartamentos >= 0),
  moradias               int check (moradias >= 0),
  campistas              int check (campistas >= 0),
  abertura               date,
  classificacao          text,
  imovel_classificado    text,
  conjunto_turistico     text,
  golfe                  boolean,
  salas_reuniao          boolean,
  salas_capacidade       int check (salas_capacidade >= 0),
  spa                    boolean,
  outros_equipamentos    text,
  clean_safe             boolean,
  latitude               double precision check (latitude between -90 and 90),
  longitude              double precision check (longitude between -180 and 180),
  localizacao_aproximada boolean not null default false -- o ponto é o centro da freguesia ou do concelho, não a morada
);

-- acesso: só admins, como as outras tabelas do painel
alter table public.painel_unidades enable row level security;
drop policy if exists "painel admins" on public.painel_unidades;
create policy "painel admins" on public.painel_unidades for all to authenticated
  using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()));
revoke all on public.painel_unidades from anon, authenticated;
grant select, insert, update, delete on public.painel_unidades to authenticated;

notify pgrst, 'reload schema'; -- a API passa a conhecer a tabela e a coluna logo a seguir
