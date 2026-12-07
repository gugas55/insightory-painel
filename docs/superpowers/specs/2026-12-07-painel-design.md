# Painel de receitas da Insightory.Lab

Aprovado em 2026-12-07.

## Objetivo
Um painel privado, à parte do site, para acompanhar clientes, projetos, serviços, propostas, pagamentos, contactos, objetivos e metas de faturação. Só entram admins (mais do que uma pessoa, todos com acesso total).

## Arquitetura
- HTML, CSS e módulos JavaScript, sem build. Pasta e repositório próprios, publicado em `painel.insightorylab.com` com `noindex`.
- Supabase do Website HS (`lbqlekwqylwaasleedgj`), o mesmo das funções do site. Tudo o que é do painel tem o prefixo `painel_`; as tabelas existentes não são tocadas.
- Segurança na base de dados: RLS em todas as tabelas, só para utilizadores presentes em `painel_admins`. Sem registo público. A chave no navegador é a publishable (pública).
- `js/logic.js` tem as contas (sem DOM, com testes), `js/store.js` fala com os dados (Supabase, ou memória em modo de demonstração só em localhost), `js/views.js` desenha os ecrãs, `js/app.js` trata do login e da navegação.

## Dados
clientes → contactos, projetos → propostas → pagamentos. Serviços (lista própria) associados a projetos. Metas por mês (`mes` 1 a 12) e por ano (`mes` 0). Valores sem IVA; a taxa de IVA fica na proposta e no pagamento. Datas `AAAA-MM-DD`.

## Regras
- Aceitar uma proposta gera os pagamentos: o valor único em 1 a 6 prestações mensais; a mensalidade em `meses` parcelas.
- Mensalidade sem fim: gera 12 e o painel acrescenta as que faltarem para os 3 meses seguintes, a contar da última existente. Termina-se com a data de fim da mensalidade.
- "Em atraso": por receber com vencimento anterior a hoje. "A receber": vence entre hoje e 30 dias.
- Metas comparam com o que foi recebido (sem IVA), pela data de recebimento.
- Valor de uma proposta aberta: valor único mais a mensalidade vezes os meses (12 se não tiver fim).

## Ecrãs
Início, Clientes (e ficha), Propostas, Pagamentos, Metas, Definições (serviços e exportação CSV).

## Fora desta versão
Emissão de faturas, envio de emails, anexos, recuperação de palavra-passe pelo painel (faz-se no Supabase).
