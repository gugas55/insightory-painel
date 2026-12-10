-- Nome e tamanho dos anexos de cada email enviado. Já faz parte de sql/emails.sql;
-- este ficheiro é só para quem já tinha corrido emails.sql antes. Pode correr-se mais de uma vez.
alter table public.painel_emails add column if not exists anexos jsonb;
