-- Cabeçalho (marca) guardado em cada modelo de email. Já faz parte de sql/emails.sql;
-- este ficheiro é só para quem já tinha corrido emails.sql antes. Pode correr-se mais de uma vez.
alter table public.painel_modelos add column if not exists marca text not null default 'insightory';
alter table public.painel_modelos drop constraint if exists painel_modelos_marca_check;
alter table public.painel_modelos add constraint painel_modelos_marca_check check (marca in ('insightory', 'hotelsolutions'));
