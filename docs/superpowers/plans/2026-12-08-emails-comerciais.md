# Emails comerciais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Escrever emails comerciais no painel, a partir dos contactos e propostas guardados, e enviá-los com um clique pela caixa Microsoft 365 `geral@insightorylab.com`, com registo na ficha do cliente.

**Architecture:** O painel (HTML/JS estático) só edita o conteúdo. Uma Edge Function do Supabase (`enviar-email`) verifica a sessão e se é admin, resolve o destinatário pelo contacto guardado, monta o HTML fixo da marca e envia pela Microsoft Graph (credenciais de aplicação, restrita à caixa por RBAC do Exchange). O registo de envios só se escreve pela função (chave de serviço); o painel só o lê. Os dados do remetente (designação, NIF…) são campos em Definições.

**Tech Stack:** JavaScript ES modules sem build (painel e `render.js`/`graph.js`/`handler.js`/`bd.js` da função), Deno só no `index.ts` (cola), Supabase (Postgres, RLS, Edge Functions), Microsoft Graph, Node 24 (`node --test`), Postgres local para `tests/rls.sh`, Python 3 + PIL só para gerar o logótipo.

**Spec:** `docs/superpowers/specs/2026-12-08-emails-comerciais-design.md` (esta é a spec a seguir; o plano acerta-lhe sete pormenores na Task 9, step 2).

**Nota para quem executa.** O hook GateGuard recusa a primeira escrita ou edição de cada ficheiro até apresentares os factos pedidos (quem o importa, ficheiros afins, estrutura de dados, instrução do utilizador citada à letra); apresenta-os e repete a operação. Para editar um ficheiro existente, lê-o primeiro com `Read`.

## Global Constraints

- Tudo o que o utilizador vê (ecrãs, erros, README, comentários) em **português de Portugal**, tratamento por "tu".
- **Nada de commit nem push.** O utilizador só autoriza com «publica main». Cada tarefa acaba num *checkpoint* (testes verdes, `git status` visto), nunca num commit.
- Sem build e sem dependências novas no painel. A CSP do `index.html` **não muda**: nada de atributos `style=""` nem scripts inline; alterar estilos por CSSOM (`el.style.x = ...`) é permitido.
- Marca preta e branca, General Sans, painéis brancos com borda, espaços em múltiplos de 4 (`--e1…--e7`), sem gradientes, sombras ou cantos arredondados novos.
- **Nunca** guardar, escrever em ficheiros ou repetir segredos: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_MAILBOX`, chaves do Supabase. O endereço de envio vem só do segredo `MS_MAILBOX`.
- O servidor **nunca** aceita endereço de destino nem HTML vindos do pedido; o destinatário sai do contacto guardado. Todo o texto do utilizador é escapado no HTML.
- Limites (valores exatos): assunto até **150** caracteres e sem quebras de linha; corpo até **5000**; texto do botão até **40**; endereço do botão `https` até **500**; **10** envios na última hora e **30** nas últimas 24 horas; nenhum `{{…}}` por preencher.
- Variáveis de modelo: `{{contacto}}`, `{{cliente}}`, `{{proposta}}`, `{{valor}}`, `{{proximo_passo}}`. `{{valor}}` escreve-se "1 200,00 € + 150,00 €/mês + IVA" (o mesmo formato de euros do painel, com espaço de não quebra como separador de milhares).
- Estados do registo: `pendente`, `enviado`, `falhou`. Uma linha `pendente` com mais de **2 minutos** mostra-se "Por confirmar".
- Texto de remoção por omissão: `Se não quiser receber mais emails nossos, responda a esta mensagem com "remover".`
- Valores sem IVA; datas `AAAA-MM-DD`.
- **Não há Deno nem Docker nesta máquina.** A função testa-se em Node com tudo o que é externo (Supabase, Microsoft, relógio) injetado. `bd.js` e `index.ts` são finos e só se exercitam num deploy real.
- Testes: `node --test tests/*.test.mjs` e `bash tests/rls.sh`.

## File Structure

| Ficheiro | Responsabilidade |
|---|---|
| `sql/emails.sql` (novo) | Tabelas `painel_remetente`, `painel_modelos`, `painel_emails`; colunas `nao_contactar` e `entidade`; RLS. |
| `supabase/functions/enviar-email/render.js` (novo) | Validar o conteúdo e montar o HTML. JavaScript puro. |
| `supabase/functions/enviar-email/logo.js` (novo, gerado) | Logótipo branco recortado, em base64. |
| `supabase/functions/enviar-email/gerar-logo.py` (novo) | Gera o `logo.js` a partir de `logo-white.png`. |
| `supabase/functions/enviar-email/graph.js` (novo) | Token da aplicação e `sendMail` da Microsoft Graph; erros em português. |
| `supabase/functions/enviar-email/handler.js` (novo) | O fluxo de cada pedido (auth, validações, limites, envio, registo), com `deps` injetadas. |
| `supabase/functions/enviar-email/bd.js` (novo) | Acesso à base de dados para a função (sessão de quem pede; chave de serviço só para o registo). |
| `supabase/functions/enviar-email/index.ts` (novo) | Cola Deno: pedido, variáveis de ambiente, Supabase. |
| `supabase/config.toml` (novo) | `verify_jwt = false` para a função. |
| `js/logic.js` (editar) | Variáveis de modelo, valor para email, estado do email. |
| `js/store.js` (editar) | Carregar `modelos`/`emails`/`remetente`; chamar a função; demonstração. |
| `js/app.js` (editar) | Rota `/emails`, menu, ações. |
| `js/ui.js` (editar) | Textarea com `linhas` e `required`. |
| `js/views.js` (editar) | Campos novos em cliente e contacto, painel Emails na ficha, painel Remetente em Definições, `tabelaEmails`. |
| `js/emails.js` (novo) | Página Emails (enviados, modelos), detalhe e ecrã de envio. |
| `previsao.html`, `js/previsao.js` (novos) | Moldura isolada que mostra o HTML do email. |
| `css/painel.css` (editar) | Estados dos emails, `.compor`, `.previsao`. |
| `tests/email-render.test.mjs`, `tests/email-graph.test.mjs`, `tests/email-handler.test.mjs` (novos); `tests/logic.test.mjs`, `tests/rls.sh` (editar) | Testes. |
| `README.md`, spec (editar) | Guia de instalação e sete acertos à spec. |

---

### Task 1: Base de dados (`sql/emails.sql`) e testes de acesso

**Files:**
- Create: `sql/emails.sql`
- Modify: `tests/rls.sh` (carregar o SQL novo e acrescentar um bloco de testes antes do `echo` final)

**Interfaces:**
- Produces: tabelas `painel_remetente` (uma linha, `id boolean`), `painel_modelos`, `painel_emails` (`chave uuid unique`, `estado` em `pendente|enviado|falhou`); colunas `painel_contactos.nao_contactar boolean` e `painel_clientes.entidade` (`empresa|individual|null`). O painel só tem `select` em `painel_emails`.

- [ ] **Step 1: Escrever os testes primeiro**

Em `tests/rls.sh`, a seguir às duas linhas `run -f sql/custos.sql` (linhas 39-40), acrescentar:

```bash
run -f sql/emails.sql
run -f sql/emails.sql # idem
```

Ainda em `tests/rls.sh`, substituir a última linha `echo "RLS: todos os testes passaram"` por este bloco seguido da mesma linha:

```bash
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
echo "RLS: todos os testes passaram"
```

- [ ] **Step 2: Correr os testes e ver falhar**

Run: `bash tests/rls.sh`
Expected: FAIL, com erro do `psql` a dizer que `sql/emails.sql` não existe (`No such file or directory`).

- [ ] **Step 3: Escrever `sql/emails.sql`**

```sql
-- Emails comerciais do painel.
-- Colar no SQL Editor do projeto Supabase do Website HS e carregar em "Run", depois de sql/painel.sql.
-- Pode correr-se mais do que uma vez. Só mexe em objetos do painel.
-- O registo de envios (painel_emails) só se lê no painel: quem o escreve é a função enviar-email, com a chave de serviço.

-- uma só linha, com os dados que vão no rodapé e na assinatura dos emails
create table if not exists public.painel_remetente (
  id            boolean primary key default true check (id),
  designacao    text,
  nif           text,
  morada        text,
  assina_nome   text,
  assina_cargo  text,
  telefone      text,
  website       text,
  texto_remocao text,
  atualizado_em timestamptz not null default now()
);
insert into public.painel_remetente (id) values (true) on conflict do nothing;

create table if not exists public.painel_modelos (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  assunto     text not null,
  corpo       text not null,
  botao_texto text,
  botao_url   text,
  criado_em   timestamptz not null default now()
);

-- guarda uma cópia do endereço e do texto: o histórico sobrevive a apagar o contacto ou o cliente
create table if not exists public.painel_emails (
  id          uuid primary key default gen_random_uuid(),
  chave       uuid not null unique, -- gerada no ecrã: um duplo clique não envia duas vezes
  cliente_id  uuid references public.painel_clientes (id) on delete set null,
  contacto_id uuid references public.painel_contactos (id) on delete set null,
  proposta_id uuid references public.painel_propostas (id) on delete set null,
  para        text not null,
  para_nome   text,
  assunto     text not null,
  corpo       text not null,
  botao_texto text,
  botao_url   text,
  estado      text not null default 'pendente' check (estado in ('pendente', 'enviado', 'falhou')),
  erro        text,
  enviado_por uuid references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now(),
  enviado_em  timestamptz
);

create index if not exists painel_emails_cliente_idx on public.painel_emails (cliente_id, criado_em desc);
create index if not exists painel_emails_criado_idx on public.painel_emails (criado_em desc);

alter table public.painel_contactos add column if not exists nao_contactar boolean not null default false;
alter table public.painel_clientes add column if not exists entidade text check (entidade in ('empresa', 'individual'));

-- remetente: só admins; a linha única não se apaga
alter table public.painel_remetente enable row level security;
drop policy if exists "painel admins" on public.painel_remetente;
create policy "painel admins" on public.painel_remetente for all to authenticated
  using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()));
revoke all on public.painel_remetente from anon, authenticated;
grant select, insert, update on public.painel_remetente to authenticated;

-- modelos: só admins
alter table public.painel_modelos enable row level security;
drop policy if exists "painel admins" on public.painel_modelos;
create policy "painel admins" on public.painel_modelos for all to authenticated
  using ((select public.painel_is_admin())) with check ((select public.painel_is_admin()));
revoke all on public.painel_modelos from anon;
grant select, insert, update, delete on public.painel_modelos to authenticated;

-- registo de envios: os admins só leem
alter table public.painel_emails enable row level security;
drop policy if exists "painel admins leem" on public.painel_emails;
create policy "painel admins leem" on public.painel_emails for select to authenticated
  using ((select public.painel_is_admin()));
revoke all on public.painel_emails from anon, authenticated;
grant select on public.painel_emails to authenticated;
```

- [ ] **Step 4: Correr os testes e ver passar**

Run: `bash tests/rls.sh`
Expected: termina com `RLS: todos os testes passaram`. Se aparecer `FALHOU: …`, o texto diz qual regra falhou; corrige o SQL (não o teste).

- [ ] **Step 5: Checkpoint (sem commit)**

Run: `git -C "/Users/gustavohenriques/Desktop/ISLAB Painel" status --short`
Expected: aparecem `sql/emails.sql` e `tests/rls.sh`, mais os ficheiros de docs ainda por seguir. Não fazer commit.

---

### Task 2: Contas dos emails em `js/logic.js`

**Files:**
- Modify: `js/logic.js` (acrescentar no fim do ficheiro)
- Test: `tests/logic.test.mjs` (acrescentar no fim; o ficheiro já importa `L` e define o auxiliar `proposta(p = {})`)

**Interfaces:**
- Produces (exports de `js/logic.js`):
  - `VARIAVEIS_EMAIL: string[]` = `["contacto", "cliente", "proposta", "valor", "proximo_passo"]`
  - `preencherVariaveis(texto: string|null, valores: Record<string, string|undefined>): string`
  - `variaveisEmFalta(...textos: (string|null)[]): string[]` (cada `{{campo}}` por preencher, uma só vez, como aparece no texto)
  - `valorParaEmail(proposta): string`
  - `paraModelo(texto: string|null, valores): string` (o contrário de `preencherVariaveis`)
  - `estadoEmail(email: {estado, criado_em}, agora?: number): "enviado"|"falhou"|"a_enviar"|"por_confirmar"`

- [ ] **Step 1: Escrever os testes**

Acrescentar no fim de `tests/logic.test.mjs`:

```js
const sem = (texto) => texto.replace(/\s/g, " "); // o formato português usa espaços de não quebra

test("preencherVariaveis troca o que sabe e deixa visível o que não sabe", () => {
  const v = { contacto: "Rita Exemplo", cliente: "Hotel Exemplo Mar", proposta: "Website novo", valor: "", proximo_passo: undefined };
  assert.equal(
    L.preencherVariaveis("Olá {{contacto}}, sobre {{ proposta }} do {{cliente}}: {{valor}} {{proximo_passo}} {{desconhecida}}", v),
    "Olá Rita Exemplo, sobre Website novo do Hotel Exemplo Mar: {{valor}} {{proximo_passo}} {{desconhecida}}");
  assert.equal(L.preencherVariaveis(null, v), "");
});

test("variaveisEmFalta lista cada campo uma só vez", () => {
  assert.deepEqual(L.variaveisEmFalta("Olá {{contacto}}", "{{valor}} e {{valor}}", null, "{{ Mal }}"), ["{{contacto}}", "{{valor}}", "{{ Mal }}"]);
  assert.deepEqual(L.variaveisEmFalta("Tudo preenchido", ""), []);
});

test("valorParaEmail: valor único, mensalidade ou os dois, sempre sem IVA", () => {
  assert.equal(sem(L.valorParaEmail(proposta({ valor_unico: 1200, valor_mensal: 150 }))), "1 200,00 € + 150,00 €/mês + IVA");
  assert.equal(sem(L.valorParaEmail(proposta({ valor_unico: 1800 }))), "1 800,00 € + IVA");
  assert.equal(sem(L.valorParaEmail(proposta({ valor_mensal: 250 }))), "250,00 €/mês + IVA");
  assert.equal(L.valorParaEmail(proposta()), "");
});

test("paraModelo devolve os nomes a campos, só quando são palavras inteiras", () => {
  const v = { contacto: "Rita Exemplo", cliente: "Mar", proposta: "Website novo" };
  assert.equal(
    L.paraModelo("Olá Rita Exemplo, a proposta Website novo para o Mar. Marketing não muda.", v),
    "Olá {{contacto}}, a proposta {{proposta}} para o {{cliente}}. Marketing não muda.");
  assert.equal(L.paraModelo("Sem nada", {}), "Sem nada");
  assert.equal(L.paraModelo(null, v), "");
});

test("estadoEmail: um pendente com mais de 2 minutos fica por confirmar", () => {
  const agora = Date.parse("2026-12-08T12:00:00Z");
  assert.equal(L.estadoEmail({ estado: "enviado", criado_em: "2026-12-08T11:00:00Z" }, agora), "enviado");
  assert.equal(L.estadoEmail({ estado: "falhou", criado_em: "2026-12-08T11:00:00Z" }, agora), "falhou");
  assert.equal(L.estadoEmail({ estado: "pendente", criado_em: "2026-12-08T11:59:00Z" }, agora), "a_enviar");
  assert.equal(L.estadoEmail({ estado: "pendente", criado_em: "2026-12-08T11:57:00Z" }, agora), "por_confirmar");
});
```

- [ ] **Step 2: Correr e ver falhar**

Run: `node --test tests/logic.test.mjs`
Expected: FAIL nos cinco testes novos com `L.preencherVariaveis is not a function` (e análogos). Os testes antigos continuam a passar.

- [ ] **Step 3: Implementar**

Acrescentar no fim de `js/logic.js` (depois de `csv`):

```js

/* ---------- emails ---------- */

export const VARIAVEIS_EMAIL = ["contacto", "cliente", "proposta", "valor", "proximo_passo"];
const CAMPO = /\{\{\s*([a-z_]+)\s*\}\}/g;
const QUALQUER_CAMPO = /\{\{[^{}]*\}\}/g;

/** Troca {{contacto}}, {{cliente}}… pelo valor real. O que não tiver valor fica visível, para não sair um campo vazio. */
export const preencherVariaveis = (texto, valores) =>
  String(texto ?? "").replace(CAMPO, (inteiro, nome) => (valores[nome] ? String(valores[nome]) : inteiro));

/** Os {{campos}} que ainda estão por preencher nos textos, cada um uma só vez. */
export const variaveisEmFalta = (...textos) =>
  [...new Set(textos.flatMap((t) => String(t ?? "").match(QUALQUER_CAMPO) || []))];

// o mesmo formato de euros do resto do painel (ui.js)
const eurosPT = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", useGrouping: "always" });

/** "1 200,00 € + 150,00 €/mês + IVA": os valores de uma proposta, sempre sem IVA. Vazio se não tiver valores. */
export function valorParaEmail(p) {
  const partes = [
    Number(p.valor_unico) > 0 && eurosPT.format(Number(p.valor_unico)),
    Number(p.valor_mensal) > 0 && `${eurosPT.format(Number(p.valor_mensal))}/mês`,
  ].filter(Boolean);
  return partes.length ? `${partes.join(" + ")} + IVA` : "";
}

const escaparRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** O contrário de preencherVariaveis: o que no texto é o nome do contacto, do cliente… volta a ser {{contacto}}, {{cliente}}… */
export function paraModelo(texto, valores) {
  return Object.entries(valores)
    .filter(([, valor]) => valor)
    .sort((a, b) => String(b[1]).length - String(a[1]).length)
    .reduce((t, [nome, valor]) =>
      t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaparRegex(String(valor))}(?![\\p{L}\\p{N}])`, "gu"), `{{${nome}}}`), String(texto ?? ""));
}

/** O estado a mostrar: um envio "pendente" há mais de 2 minutos ficou sem confirmação. */
export function estadoEmail(email, agora = Date.now()) {
  if (email.estado !== "pendente") return email.estado;
  return agora - Date.parse(email.criado_em) > 2 * 60 * 1000 ? "por_confirmar" : "a_enviar";
}
```

- [ ] **Step 4: Correr e ver passar**

Run: `node --test tests/logic.test.mjs`
Expected: todos passam (os antigos e os cinco novos).

- [ ] **Step 5: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs`
Expected: tudo verde. Não fazer commit.

---

### Task 3: Montar e validar o email (`render.js`) e o logótipo

**Files:**
- Create: `supabase/functions/enviar-email/render.js`
- Create: `supabase/functions/enviar-email/gerar-logo.py`
- Create (gerado): `supabase/functions/enviar-email/logo.js`
- Test: `tests/email-render.test.mjs`

**Interfaces:**
- Produces (`render.js`):
  - `LIMITES = { assunto: 150, corpo: 5000, botaoTexto: 40, botaoUrl: 500 }`
  - `TEXTO_REMOCAO_PADRAO: string`
  - `class ErroPedido extends Error { constructor(mensagem, estado = 400) }` com `.estado`
  - `escapar(texto): string`
  - `validarConteudo(pedido, { permitirCampos = false } = {}): { assunto, corpo, botao: { texto, url } | null }` (lança `ErroPedido`)
  - `validarRemetente(remetente): void` (lança `ErroPedido` 422 se faltar designação ou NIF)
  - `montarHtml(conteudo, remetente, logo: { src, largura, altura }): string`
- Produces (`logo.js`): `LOGO_BASE64: string`, `LOGO_LARGURA: number`, `LOGO_ALTURA: number` (tamanho de exibição; o ficheiro tem o dobro).

- [ ] **Step 1: Escrever os testes**

Criar `tests/email-render.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  validarConteudo, validarRemetente, montarHtml, escapar, ErroPedido, LIMITES, TEXTO_REMOCAO_PADRAO,
} from "../supabase/functions/enviar-email/render.js";
import { LOGO_BASE64, LOGO_LARGURA, LOGO_ALTURA } from "../supabase/functions/enviar-email/logo.js";

const logo = { src: "cid:logo", largura: 140, altura: 28 };
const remetente = {
  designacao: "Empresa de Teste, Lda.", nif: "500000000", morada: "Rua A, 1, Lisboa",
  assina_nome: "Gustavo", assina_cargo: "Fundador", telefone: "+351 910 000 000", website: "exemplo.pt", texto_remocao: null,
};
const bom = (extra = {}) => ({ assunto: "Proposta", corpo: "Olá Rita,\n\nSegue a proposta.", ...extra });
const recusa = (pedido, trecho, opcoes) =>
  assert.throws(() => validarConteudo(pedido, opcoes), (e) => e instanceof ErroPedido && e.estado === 400 && e.message.includes(trecho));

test("validarConteudo aceita, limpa e normaliza", () => {
  const c = validarConteudo({ assunto: "  Proposta  ", corpo: "a\r\nb ", botao_texto: " Ver ", botao_url: "https://exemplo.pt" });
  assert.deepEqual(c, { assunto: "Proposta", corpo: "a\nb", botao: { texto: "Ver", url: "https://exemplo.pt/" } });
  assert.equal(validarConteudo(bom()).botao, null);
});

test("validarConteudo recusa o que falta ou passa dos limites", () => {
  recusa({}, "Falta o assunto");
  recusa(bom({ assunto: "Olá\nBcc: alguem@exemplo.pt" }), "quebras de linha");
  recusa(bom({ assunto: "a".repeat(LIMITES.assunto + 1) }), "assunto passa");
  recusa(bom({ corpo: "" }), "Falta o texto");
  recusa(bom({ corpo: "a".repeat(LIMITES.corpo + 1) }), "texto passa");
  recusa(bom({ botao_texto: "a".repeat(LIMITES.botaoTexto + 1), botao_url: "https://exemplo.pt" }), "texto do botão");
});

test("validarConteudo: o botão precisa de texto e de endereço https", () => {
  recusa(bom({ botao_texto: "Ver" }), "precisa de texto e de endereço");
  recusa(bom({ botao_url: "https://exemplo.pt" }), "precisa de texto e de endereço");
  recusa(bom({ botao_texto: "Ver", botao_url: "http://exemplo.pt" }), "https://");
  recusa(bom({ botao_texto: "Ver", botao_url: "javascript:alert(1)" }), "https://");
  recusa(bom({ botao_texto: "Ver", botao_url: "https://utilizador:segredo@exemplo.pt" }), "https://");
  recusa(bom({ botao_texto: "Ver", botao_url: "isto nao e um endereco" }), "não é válido");
  recusa(bom({ botao_texto: "Ver", botao_url: `https://exemplo.pt/${"a".repeat(LIMITES.botaoUrl)}` }), "endereço do botão");
});

test("validarConteudo: campos {{…}} por preencher só passam na pré-visualização", () => {
  recusa(bom({ corpo: "Olá {{contacto}}" }), "por preencher");
  recusa(bom({ assunto: "{{proposta}}" }), "por preencher");
  recusa(bom({ botao_texto: "Ver", botao_url: "https://exemplo.pt/{{valor}}" }), "por preencher");
  assert.equal(validarConteudo(bom({ corpo: "Olá {{contacto}}" }), { permitirCampos: true }).corpo, "Olá {{contacto}}");
});

test("validarRemetente exige designação e NIF", () => {
  const recusaR = (r) => assert.throws(() => validarRemetente(r), (e) => e instanceof ErroPedido && e.estado === 422 && e.message.includes("designação e o NIF"));
  recusaR(null);
  recusaR({});
  recusaR({ designacao: "Empresa", nif: "" });
  recusaR({ designacao: "  ", nif: "500000000" });
  validarRemetente({ designacao: "Empresa", nif: "500000000" });
});

test("montarHtml escapa tudo o que vem do utilizador", () => {
  const c = validarConteudo({
    assunto: "Rita & <Filhos>", corpo: '<script>alert(1)</script> & "aspas" \'plicas\'',
    botao_texto: "<b>Ver</b>", botao_url: 'https://exemplo.pt/?a=1&b="x"',
  });
  const html = montarHtml(c, { ...remetente, designacao: "A & B <Lda>" }, logo);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;aspas&quot; &#39;plicas&#39;"));
  assert.ok(html.includes("<title>Rita &amp; &lt;Filhos&gt;</title>"));
  assert.ok(html.includes("&lt;b&gt;Ver&lt;/b&gt;"));
  assert.ok(html.includes('href="https://exemplo.pt/?a=1&amp;b=%22x%22"'));
  assert.ok(html.includes("A &amp; B &lt;Lda&gt;"));
});

test("montarHtml: parágrafos nas linhas em branco e <br> nas quebras simples", () => {
  const html = montarHtml(validarConteudo(bom({ corpo: "Olá Rita,\n\nPrimeira linha\nsegunda linha" })), remetente, logo);
  assert.equal((html.match(/<p style/g) || []).length, 2);
  assert.ok(html.includes("Primeira linha<br>segunda linha"));
});

test("montarHtml: o rodapé legal está sempre lá, com o texto de remoção", () => {
  const html = montarHtml(validarConteudo(bom()), remetente, logo);
  assert.ok(html.includes("Empresa de Teste, Lda. &middot; NIF 500000000 &middot; Rua A, 1, Lisboa"));
  assert.ok(html.includes(escapar(TEXTO_REMOCAO_PADRAO)));
  const personalizado = montarHtml(validarConteudo(bom()), { ...remetente, texto_remocao: "Responda STOP para sair." }, logo);
  assert.ok(personalizado.includes("Responda STOP para sair."));
  assert.ok(!personalizado.includes(escapar(TEXTO_REMOCAO_PADRAO)));
});

test("montarHtml: botão e assinatura só aparecem quando existem", () => {
  const sem = montarHtml(validarConteudo(bom()), { designacao: "Empresa", nif: "500000000" }, logo);
  assert.ok(!sem.includes("<a "));
  assert.ok(!sem.includes("padding-top:16px")); // o bloco da assinatura
  const com = montarHtml(validarConteudo(bom({ botao_texto: "Ver proposta", botao_url: "https://exemplo.pt/p" })), remetente, logo);
  assert.ok(com.includes('<a href="https://exemplo.pt/p"'));
  assert.ok(com.includes("Ver proposta"));
  assert.ok(com.includes("Fundador"));
  assert.ok(com.includes("+351 910 000 000 &middot; exemplo.pt"));
});

test("montarHtml: logótipo com o tamanho dado e nenhuma imagem remota nem rastreio", () => {
  const html = montarHtml(validarConteudo(bom()), remetente, logo);
  assert.ok(html.includes('src="cid:logo" width="140" height="28"'));
  assert.doesNotMatch(html, /src="https?:/);
  assert.doesNotMatch(html, /<link|@import|<script|<iframe/);
  assert.ok(html.includes('<meta name="color-scheme" content="light">'));
});

test("logo.js: PNG recortado e leve", () => {
  const bytes = Buffer.from(LOGO_BASE64, "base64");
  assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG");
  assert.ok(bytes.length < 40_000, `o PNG tem ${bytes.length} bytes`);
  assert.equal(LOGO_ALTURA, 28);
  assert.ok(LOGO_LARGURA > LOGO_ALTURA);
});
```

- [ ] **Step 2: Correr e ver falhar**

Run: `node --test tests/email-render.test.mjs`
Expected: FAIL com `Cannot find module '…/supabase/functions/enviar-email/render.js'`.

- [ ] **Step 3: Escrever `gerar-logo.py` e gerar o `logo.js`**

Criar `supabase/functions/enviar-email/gerar-logo.py`:

```python
"""Gera o logo.js a partir do logótipo branco do painel: recorta a margem transparente e guarda em base64.
O PNG original (1920x400) tem muita margem à volta; recortado e reduzido fica com poucos KB.
    python3 supabase/functions/enviar-email/gerar-logo.py
"""
import base64
import io
import os

from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
ORIGEM = os.path.join(AQUI, "..", "..", "..", "logo-white.png")
ALTURA_EXIBIDA = 28  # px no email; o ficheiro tem o dobro, para ecrãs de alta densidade

imagem = Image.open(ORIGEM).convert("RGBA")
imagem = imagem.crop(imagem.getchannel("A").getbbox())
altura = ALTURA_EXIBIDA * 2
largura = round(imagem.width * altura / imagem.height)
imagem = imagem.resize((largura, altura), Image.LANCZOS)
saida = io.BytesIO()
imagem.save(saida, "PNG", optimize=True)

with open(os.path.join(AQUI, "logo.js"), "w", encoding="utf-8") as f:
    f.write("// Gerado por gerar-logo.py a partir de logo-white.png. Não editar à mão.\n")
    f.write(f'export const LOGO_BASE64 = "{base64.b64encode(saida.getvalue()).decode()}";\n')
    f.write(f"export const LOGO_LARGURA = {largura // 2};\n")
    f.write(f"export const LOGO_ALTURA = {ALTURA_EXIBIDA};\n")
print(f"logo.js gerado: {largura}x{altura}px, {len(saida.getvalue())} bytes")
```

Run: `cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && python3 supabase/functions/enviar-email/gerar-logo.py`
Expected: `logo.js gerado: <largura>x56px, <n> bytes` com `<n>` abaixo de 40000.

- [ ] **Step 4: Escrever `render.js`**

Criar `supabase/functions/enviar-email/render.js`:

```js
// Valida o conteúdo do email e monta o HTML. JavaScript puro, sem Deno nem DOM:
// corre na função (Deno) e nos testes (Node). O layout vive aqui, num só sítio.

export const LIMITES = { assunto: 150, corpo: 5000, botaoTexto: 40, botaoUrl: 500 };
export const TEXTO_REMOCAO_PADRAO = 'Se não quiser receber mais emails nossos, responda a esta mensagem com "remover".';

/** Erro de quem pediu (dados em falta ou inválidos). `estado` é o código HTTP a devolver. */
export class ErroPedido extends Error {
  constructor(mensagem, estado = 400) {
    super(mensagem);
    this.name = "ErroPedido";
    this.estado = estado;
  }
}

const CAMPO_POR_PREENCHER = /\{\{[^{}]*\}\}/;
const limpo = (valor) => (typeof valor === "string" ? valor.replace(/\r\n?/g, "\n").trim() : "");

export const escapar = (texto) =>
  String(texto).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Confirma e limpa o que veio do pedido. `permitirCampos`: na pré-visualização os {{campos}} ainda podem estar por preencher. */
export function validarConteudo(pedido, { permitirCampos = false } = {}) {
  const assunto = limpo(pedido?.assunto);
  const corpo = limpo(pedido?.corpo);
  const botaoTexto = limpo(pedido?.botao_texto);
  const botaoUrl = limpo(pedido?.botao_url);

  if (!assunto) throw new ErroPedido("Falta o assunto.");
  if (/[\n  ]/.test(assunto)) throw new ErroPedido("O assunto não pode ter quebras de linha.");
  if (assunto.length > LIMITES.assunto) throw new ErroPedido(`O assunto passa dos ${LIMITES.assunto} caracteres.`);
  if (!corpo) throw new ErroPedido("Falta o texto do email.");
  if (corpo.length > LIMITES.corpo) throw new ErroPedido(`O texto passa dos ${LIMITES.corpo} caracteres.`);

  let botao = null;
  if (botaoTexto || botaoUrl) {
    if (!botaoTexto || !botaoUrl) throw new ErroPedido("O botão precisa de texto e de endereço.");
    if (botaoTexto.length > LIMITES.botaoTexto) throw new ErroPedido(`O texto do botão passa dos ${LIMITES.botaoTexto} caracteres.`);
    if (botaoUrl.length > LIMITES.botaoUrl) throw new ErroPedido(`O endereço do botão passa dos ${LIMITES.botaoUrl} caracteres.`);
    let url;
    try {
      url = new URL(botaoUrl);
    } catch {
      throw new ErroPedido("O endereço do botão não é válido.");
    }
    if (url.protocol !== "https:" || url.username || url.password) throw new ErroPedido("O endereço do botão tem de começar por https://");
    botao = { texto: botaoTexto, url: url.href };
  }

  if (!permitirCampos && CAMPO_POR_PREENCHER.test([assunto, corpo, botaoTexto, botaoUrl].join("\n"))) {
    throw new ErroPedido("Há campos {{…}} por preencher no assunto ou no texto.");
  }
  return { assunto, corpo, botao };
}

/** A designação e o NIF vão no rodapé de todos os emails: sem eles não se envia. */
export function validarRemetente(remetente) {
  if (!limpo(remetente?.designacao) || !limpo(remetente?.nif)) {
    throw new ErroPedido("Preenche a designação e o NIF em Definições (Remetente dos emails) para poder enviar.", 422);
  }
}

// Tipografia de sistema: o Outlook ignora as fontes web.
const FONTE = "'Helvetica Neue',Helvetica,Arial,sans-serif";

const paragrafos = (corpo) =>
  corpo.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<p style="margin:0 0 16px 0;">${escapar(p).replace(/\n/g, "<br>")}</p>`).join("");

function assinatura(r) {
  const linhas = [
    limpo(r.assina_nome) && `<strong style="color:#0b0c0f;">${escapar(limpo(r.assina_nome))}</strong>`,
    limpo(r.assina_cargo) && escapar(limpo(r.assina_cargo)),
    [limpo(r.telefone), limpo(r.website)].filter(Boolean).map(escapar).join(" &middot; "),
  ].filter(Boolean);
  if (!linhas.length) return "";
  return `<tr><td style="padding:8px 32px 32px 32px;font-family:${FONTE};font-size:14px;line-height:1.5;color:#5f5f65;"><div style="border-top:1px solid #e6e6ea;padding-top:16px;">${linhas.join("<br>")}</div></td></tr>`;
}

function rodape(r) {
  const identificacao = [limpo(r.designacao), limpo(r.nif) && `NIF ${limpo(r.nif)}`, limpo(r.morada)].filter(Boolean).map(escapar).join(" &middot; ");
  const remocao = escapar(limpo(r.texto_remocao) || TEXTO_REMOCAO_PADRAO);
  return `<tr><td style="background:#f8f8fa;border-top:1px solid #e6e6ea;padding:20px 32px;font-family:${FONTE};font-size:12px;line-height:1.5;color:#5f5f65;">${identificacao ? `${identificacao}<br>` : ""}${remocao}</td></tr>`;
}

/** Uma coluna de 600 px, tabelas e estilos em linha. `logo`: {src, largura, altura}; `cid:logo` no envio, `data:` na pré-visualização. */
export function montarHtml({ assunto, corpo, botao }, remetente, logo) {
  const r = remetente || {};
  const botaoHtml = botao
    ? `<tr><td style="padding:8px 32px 24px 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#0b0c0f" style="background:#0b0c0f;"><a href="${escapar(botao.url)}" style="display:inline-block;padding:14px 28px;font-family:${FONTE};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;">${escapar(botao.texto)}</a></td></tr></table></td></tr>`
    : "";
  return `<!doctype html>
<html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapar(assunto)}</title></head>
<body style="margin:0;padding:0;background:#f3f3f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f3f5;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;">
<tr><td style="background:#0b0c0f;padding:20px 32px;"><img src="${escapar(logo.src)}" width="${logo.largura}" height="${logo.altura}" alt="Insightory.Lab" style="display:block;border:0;width:${logo.largura}px;height:${logo.altura}px;"></td></tr>
<tr><td style="padding:32px 32px 16px 32px;font-family:${FONTE};font-size:16px;line-height:1.6;color:#0b0c0f;">${paragrafos(corpo)}</td></tr>
${botaoHtml}${assinatura(r)}${rodape(r)}
</table></td></tr></table></body></html>`;
}
```

- [ ] **Step 5: Correr e ver passar**

Run: `node --test tests/email-render.test.mjs`
Expected: todos passam. Se `montarHtml: botão e assinatura` falhar no `!sem.includes("<a ")`, confirma que o HTML de teste sem botão não tem nenhum `<a ` (o logótipo é `<img`, não `<a`).

- [ ] **Step 6: Ver o email a sério**

Gerar um exemplo e abri-lo no navegador integrado (ficheiro fora do repositório, na pasta temporária da sessão):

```bash
cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && node -e '
import("./supabase/functions/enviar-email/render.js").then(async (R) => {
  const L = await import("./supabase/functions/enviar-email/logo.js");
  const c = R.validarConteudo({ assunto: "Proposta do website novo", corpo: "Olá Rita Exemplo,\n\nSegue a proposta do website novo, com o valor de 1 200,00 € + IVA.\n\nFico a aguardar o seu retorno e disponível para qualquer dúvida.", botao_texto: "Ver proposta", botao_url: "https://exemplo.pt/proposta" });
  const r = { designacao: "Empresa de Demonstração, Lda.", nif: "500000000", morada: "Rua Exemplo 1, Lisboa", assina_nome: "Nome Exemplo", assina_cargo: "Fundador", telefone: "+351 910 000 000", website: "exemplo.pt" };
  const html = R.montarHtml(c, r, { src: `data:image/png;base64,${L.LOGO_BASE64}`, largura: L.LOGO_LARGURA, altura: L.LOGO_ALTURA });
  require("node:fs").writeFileSync(process.argv[1], html);
});
' /private/tmp/claude-501/s/633283937398/scratchpad/email-exemplo.html
```

Depois, com as ferramentas do navegador integrado: navegar para `file:///private/tmp/claude-501/s/633283937398/scratchpad/email-exemplo.html`, tirar captura em largura de ecrã e em `mobile` (`resize_window` preset `mobile`), e repor `desktop` no fim.
Expected: faixa preta com o logótipo branco nítido e com o tamanho certo (se a tinta do logótipo ficar encostada ao limite esquerdo ou pequena demais, ajustar `padding` da primeira linha da tabela em `montarHtml` e correr outra vez os testes), parágrafos legíveis, botão preto retangular, assinatura com linha por cima, rodapé cinzento com designação, NIF e texto de remoção. No telemóvel o email ocupa a largura toda sem scroll horizontal.

- [ ] **Step 7: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs`
Expected: tudo verde. Não fazer commit.

---

### Task 4: Microsoft Graph (`graph.js`)

**Files:**
- Create: `supabase/functions/enviar-email/graph.js`
- Test: `tests/email-graph.test.mjs`

**Interfaces:**
- Produces:
  - `class ErroGraph extends Error { constructor(mensagem, detalhe = "", estado = 502) }` com `.detalhe` (técnico, vai para o registo) e `.estado` (HTTP)
  - `criarGraph({ fetch, tenant, cliente, segredo, caixa, agora = () => Date.now() }): { enviar({ para, paraNome, assunto, html, logoBase64 }): Promise<void> }`

- [ ] **Step 1: Escrever os testes**

Criar `tests/email-graph.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { criarGraph, ErroGraph } from "../supabase/functions/enviar-email/graph.js";

/** `respostas`: [estado, corpo] pela ordem dos pedidos, ou um Error para simular falha de rede. */
function falso(respostas) {
  const chamadas = [];
  const pedir = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    const seguinte = respostas.shift();
    if (seguinte instanceof Error) throw seguinte;
    const [estado, corpo] = seguinte;
    return { ok: estado >= 200 && estado < 300, status: estado, json: async () => corpo ?? {} };
  };
  return { pedir, chamadas };
}
const TOKEN = [200, { access_token: "tok-1", expires_in: 3600 }];
const config = (pedir, extra = {}) => ({ fetch: pedir, tenant: "tenant-1", cliente: "cliente-1", segredo: "segredo-1", caixa: "geral@exemplo.pt", ...extra });
const mensagem = { para: "rita@exemplo.pt", paraNome: "Rita Exemplo", assunto: "Proposta", html: "<p>Olá</p>", logoBase64: "AAAA" };
const falha = (promessa, trecho, estado) =>
  assert.rejects(promessa, (e) => e instanceof ErroGraph && e.message.includes(trecho) && (estado === undefined || e.estado === estado));

test("enviar: pede o token e chama o sendMail com a mensagem certa", async () => {
  const { pedir, chamadas } = falso([TOKEN, [202]]);
  await criarGraph(config(pedir)).enviar(mensagem);
  assert.equal(chamadas.length, 2);

  const [token, envio] = chamadas;
  assert.equal(token.url, "https://login.microsoftonline.com/tenant-1/oauth2/v2.0/token");
  const form = new URLSearchParams(token.opcoes.body);
  assert.equal(form.get("grant_type"), "client_credentials");
  assert.equal(form.get("client_id"), "cliente-1");
  assert.equal(form.get("client_secret"), "segredo-1");
  assert.equal(form.get("scope"), "https://graph.microsoft.com/.default");

  assert.equal(envio.url, "https://graph.microsoft.com/v1.0/users/geral%40exemplo.pt/sendMail");
  assert.equal(envio.opcoes.headers.authorization, "Bearer tok-1");
  const corpo = JSON.parse(envio.opcoes.body);
  assert.equal(corpo.saveToSentItems, true);
  assert.equal(corpo.message.subject, "Proposta");
  assert.deepEqual(corpo.message.body, { contentType: "HTML", content: "<p>Olá</p>" });
  assert.deepEqual(corpo.message.toRecipients, [{ emailAddress: { address: "rita@exemplo.pt", name: "Rita Exemplo" } }]);
  assert.deepEqual(corpo.message.attachments, [{
    "@odata.type": "#microsoft.graph.fileAttachment", name: "logo.png", contentType: "image/png", contentBytes: "AAAA", isInline: true, contentId: "logo",
  }]);
});

test("enviar: sem nome do destinatário, só vai o endereço", async () => {
  const { pedir, chamadas } = falso([TOKEN, [202]]);
  await criarGraph(config(pedir)).enviar({ ...mensagem, paraNome: undefined });
  assert.deepEqual(JSON.parse(chamadas[1].opcoes.body).message.toRecipients, [{ emailAddress: { address: "rita@exemplo.pt" } }]);
});

test("o token guarda-se até perto de expirar", async () => {
  let agora = 1_000_000;
  const { pedir, chamadas } = falso([TOKEN, [202], [202], [200, { access_token: "tok-2", expires_in: 3600 }], [202]]);
  const graph = criarGraph(config(pedir, { agora: () => agora }));
  await graph.enviar(mensagem);
  agora += 30 * 60 * 1000; // meia hora depois, o token (1 hora) ainda serve
  await graph.enviar(mensagem);
  assert.equal(chamadas.filter((c) => c.url.includes("/token")).length, 1);
  agora += 40 * 60 * 1000; // faltam menos de 60 s para expirar: pede outro
  await graph.enviar(mensagem);
  assert.equal(chamadas.filter((c) => c.url.includes("/token")).length, 2);
  assert.equal(chamadas.at(-1).opcoes.headers.authorization, "Bearer tok-2");
});

test("erros do token", async () => {
  await falha(criarGraph(config(falso([[400, { error: "invalid_client", error_description: "AADSTS7000222: expired" }]]).pedir)).enviar(mensagem), "segredo", 500);
  await falha(criarGraph(config(falso([[400, { error: "unauthorized_client" }]]).pedir)).enviar(mensagem), "MS_TENANT_ID", 500);
  await falha(criarGraph(config(falso([[503, {}]]).pedir)).enviar(mensagem), "daqui a pouco", 502);
  await falha(criarGraph(config(falso([new Error("rede em baixo")]).pedir)).enviar(mensagem), "daqui a pouco", 502);
  const err = await criarGraph(config(falso([[400, { error: "invalid_client", error_description: "AADSTS7000222: expired" }]]).pedir)).enviar(mensagem).catch((e) => e);
  assert.match(err.detalhe, /invalid_client: AADSTS7000222/);
});

test("erros do sendMail", async () => {
  const com = (resposta) => criarGraph(config(falso([TOKEN, resposta]).pedir)).enviar(mensagem);
  await falha(com([403, { error: { code: "ErrorAccessDenied", message: "Access is denied" } }]), "permissão", 500);
  await falha(com([404, { error: { code: "ErrorInvalidUser" } }]), "MS_MAILBOX", 500);
  await falha(com([429, {}]), "daqui a pouco", 502);
  await falha(com([500, {}]), "daqui a pouco", 502);
  await falha(com([401, {}]), "recusou o acesso", 502);
  const err = await com([400, { error: { code: "ErrorInvalidRecipients", message: "Endereço mau" } }]).catch((e) => e);
  assert.match(err.message, /recusou a mensagem/);
  assert.match(err.detalhe, /400 ErrorInvalidRecipients: Endereço mau/);
  await falha(criarGraph(config(falso([TOKEN, new Error("rede em baixo")]).pedir)).enviar(mensagem), "daqui a pouco", 502);
});

test("depois de um 401 o token deita-se fora e pede-se outro", async () => {
  const { pedir, chamadas } = falso([TOKEN, [401, {}], [200, { access_token: "tok-2", expires_in: 3600 }], [202]]);
  const graph = criarGraph(config(pedir));
  await falha(graph.enviar(mensagem), "recusou o acesso");
  await graph.enviar(mensagem);
  assert.equal(chamadas.filter((c) => c.url.includes("/token")).length, 2);
  assert.equal(chamadas.at(-1).opcoes.headers.authorization, "Bearer tok-2");
});
```

- [ ] **Step 2: Correr e ver falhar**

Run: `node --test tests/email-graph.test.mjs`
Expected: FAIL com `Cannot find module '…/graph.js'`.

- [ ] **Step 3: Escrever `graph.js`**

Criar `supabase/functions/enviar-email/graph.js`:

```js
// Fala com a Microsoft: pede o token da aplicação e envia pela Graph. Tudo o que é externo entra por parâmetro.

/** Falha do lado da Microsoft. `mensagem` é para o utilizador; `detalhe` é técnico e vai para o registo. */
export class ErroGraph extends Error {
  constructor(mensagem, detalhe = "", estado = 502) {
    super(mensagem);
    this.name = "ErroGraph";
    this.detalhe = detalhe;
    this.estado = estado;
  }
}

const INDISPONIVEL = "A Microsoft não respondeu ou está ocupada. Tenta daqui a pouco.";
const recorte = (texto) => String(texto || "").slice(0, 300);

export function criarGraph({ fetch: pedir, tenant, cliente, segredo, caixa, agora = () => Date.now() }) {
  let token = null; // {valor, expira}

  async function obterToken() {
    if (token && token.expira - 60_000 > agora()) return token.valor;
    let resposta;
    try {
      resposta = await pedir(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: cliente, client_secret: segredo, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials",
        }).toString(),
      });
    } catch (erro) {
      throw new ErroGraph(INDISPONIVEL, `rede: ${erro?.message}`);
    }
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok) {
      const detalhe = `${dados.error || resposta.status}: ${recorte(dados.error_description)}`;
      if (resposta.status >= 500) throw new ErroGraph(INDISPONIVEL, detalhe);
      if (dados.error === "invalid_client") {
        throw new ErroGraph("O segredo da aplicação Microsoft é inválido ou expirou. Cria um novo e atualiza o segredo MS_CLIENT_SECRET no Supabase.", detalhe, 500);
      }
      throw new ErroGraph("A Microsoft recusou as credenciais da aplicação. Confirma MS_TENANT_ID e MS_CLIENT_ID no Supabase.", detalhe, 500);
    }
    token = { valor: dados.access_token, expira: agora() + Number(dados.expires_in || 3000) * 1000 };
    return token.valor;
  }

  /** `logoBase64`: o logótipo vai como anexo em linha (cid:logo), para não depender de nada publicado. */
  async function enviar({ para, paraNome, assunto, html, logoBase64 }) {
    const acesso = await obterToken();
    let resposta;
    try {
      resposta = await pedir(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(caixa)}/sendMail`, {
        method: "POST",
        headers: { authorization: `Bearer ${acesso}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            subject: assunto,
            body: { contentType: "HTML", content: html },
            toRecipients: [{ emailAddress: paraNome ? { address: para, name: paraNome } : { address: para } }],
            attachments: [{
              "@odata.type": "#microsoft.graph.fileAttachment", name: "logo.png", contentType: "image/png",
              contentBytes: logoBase64, isInline: true, contentId: "logo",
            }],
          },
          saveToSentItems: true,
        }),
      });
    } catch (erro) {
      throw new ErroGraph(INDISPONIVEL, `rede: ${erro?.message}`);
    }
    if (resposta.status === 202) return;

    const dados = await resposta.json().catch(() => ({}));
    const detalhe = `${[resposta.status, dados.error?.code].filter(Boolean).join(" ")}: ${recorte(dados.error?.message)}`;
    if (resposta.status === 401) {
      token = null;
      throw new ErroGraph("A Microsoft recusou o acesso. Tenta outra vez; se continuar, confirma as credenciais da aplicação.", detalhe);
    }
    if (resposta.status === 403) throw new ErroGraph("A aplicação não tem permissão para enviar por esta caixa. Confirma a atribuição no Exchange (ver o README).", detalhe, 500);
    if (resposta.status === 404) throw new ErroGraph("A caixa de envio não foi encontrada. Confirma MS_MAILBOX no Supabase.", detalhe, 500);
    if (resposta.status === 429 || resposta.status >= 500) throw new ErroGraph(INDISPONIVEL, detalhe);
    throw new ErroGraph("A Microsoft recusou a mensagem.", detalhe);
  }

  return { enviar };
}
```

- [ ] **Step 4: Correr e ver passar**

Run: `node --test tests/email-graph.test.mjs`
Expected: todos passam.

- [ ] **Step 5: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs`
Expected: tudo verde. Não fazer commit.

---

### Task 5: O fluxo de cada pedido (`handler.js`), `bd.js`, `index.ts` e configuração

**Files:**
- Create: `supabase/functions/enviar-email/handler.js`
- Create: `supabase/functions/enviar-email/bd.js`
- Create: `supabase/functions/enviar-email/index.ts`
- Create: `supabase/config.toml`
- Test: `tests/email-handler.test.mjs`

**Interfaces:**
- Consumes: `render.js` (`ErroPedido`, `validarConteudo`, `validarRemetente`, `montarHtml`), `graph.js` (`ErroGraph`), `logo.js` (só em `index.ts`).
- Produces (`handler.js`):
  - `LIMITE_HORA = 10`, `LIMITE_DIA = 30`, `ORIGENS = ["https://painel.insightorylab.com", "http://localhost:8123"]`
  - `cabecalhosCors(origem: string): Record<string, string>`
  - `tratar({ metodo, origem, jwt, corpo }, deps): Promise<{ estado: number, json: object | null }>`
  - `deps = { caixa: string, logo: { base64, largura, altura }, agora(): number, graph: { enviar(msg) }, bd: { utilizador(jwt) → {id, email}|null, ehAdmin() → boolean, contacto(id) → {id, cliente_id, nome, email, nao_contactar}|null, proposta(id) → {id, cliente_id}|null, remetente() → object|null, emailPorChave(chave) → {id, estado, erro}|null, contarEnvios(desdeISO) → number, inserirEmail(linha) → {linha, repetida}, atualizarEmail(id, campos) → void } }`
  - Respostas de sucesso: `pre-visualizar` → `{ html, de }`; `teste` → `{ estado: "enviado", para }`; `enviar` → `{ estado }` (mais `repetido: true` e `erro` se a chave já existia). Erros: `{ erro: string, estado?: "falhou" }`.
- Produces (`bd.js`): `criarBd({ sbUtilizador, sbServico })` com os métodos acima.

- [ ] **Step 1: Escrever os testes**

Criar `tests/email-handler.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { tratar, cabecalhosCors, LIMITE_HORA, LIMITE_DIA } from "../supabase/functions/enviar-email/handler.js";
import { ErroGraph } from "../supabase/functions/enviar-email/graph.js";

const C1 = "00000000-0000-4000-8000-0000000000c1"; // contacto normal
const C2 = "00000000-0000-4000-8000-0000000000c2"; // sem email
const C3 = "00000000-0000-4000-8000-0000000000c3"; // não contactar
const C4 = "00000000-0000-4000-8000-0000000000c4"; // não existe
const CL1 = "00000000-0000-4000-8000-0000000000a1";
const P1 = "00000000-0000-4000-8000-0000000000b1"; // proposta do CL1
const P2 = "00000000-0000-4000-8000-0000000000b2"; // proposta de outro cliente
const K1 = "00000000-0000-4000-8000-0000000000f1";
const K2 = "00000000-0000-4000-8000-0000000000f2";
const AGORA = Date.parse("2026-12-08T12:00:00Z");
const ORIGEM = "https://painel.insightorylab.com";

function criarDeps(extra = {}) {
  const emails = [];
  const enviados = [];
  const contactos = {
    [C1]: { id: C1, cliente_id: CL1, nome: "Rita Exemplo", email: "rita@exemplo.pt", nao_contactar: false },
    [C2]: { id: C2, cliente_id: CL1, nome: "Sem Email", email: null, nao_contactar: false },
    [C3]: { id: C3, cliente_id: CL1, nome: "Bloqueado", email: "bloqueado@exemplo.pt", nao_contactar: true },
  };
  const base = {
    caixa: "geral@exemplo.pt",
    logo: { base64: "AAAA", largura: 140, altura: 28 },
    agora: () => AGORA,
    graph: { enviar: async (m) => { enviados.push(m); } },
    bd: {
      utilizador: async (jwt) => (jwt === "jwt-admin" ? { id: "u1", email: "admin@exemplo.pt" } : null),
      ehAdmin: async () => true,
      contacto: async (id) => contactos[id] || null,
      proposta: async (id) => ({ [P1]: { id: P1, cliente_id: CL1 }, [P2]: { id: P2, cliente_id: "outro" } })[id] || null,
      remetente: async () => ({ designacao: "Empresa de Teste, Lda.", nif: "500000000" }),
      emailPorChave: async (chave) => emails.find((e) => e.chave === chave) || null,
      contarEnvios: async (desde) => emails.filter((e) => ["pendente", "enviado"].includes(e.estado) && e.criado_em >= desde).length,
      inserirEmail: async (linha) => {
        const nova = { id: `e${emails.length + 1}`, criado_em: "2026-12-08T11:59:00.000Z", erro: null, ...linha };
        emails.push(nova);
        return { linha: nova, repetida: false };
      },
      atualizarEmail: async (id, campos) => { Object.assign(emails.find((e) => e.id === id), campos); },
    },
  };
  return { deps: { ...base, ...extra, bd: { ...base.bd, ...extra.bd }, graph: extra.graph || base.graph }, emails, enviados };
}
const pedido = (corpo = {}, extra = {}) => ({
  metodo: "POST", origem: ORIGEM, jwt: "jwt-admin",
  corpo: { acao: "enviar", contacto_id: C1, chave: K1, assunto: "Proposta", corpo: "Olá Rita.", ...corpo }, ...extra,
});
const corre = (p, deps) => tratar(p, deps);

test("CORS: o pedido de verificação passa e só as origens do painel são permitidas", async () => {
  const { deps } = criarDeps();
  assert.equal((await corre({ metodo: "OPTIONS", origem: ORIGEM }, deps)).estado, 204);
  assert.equal(cabecalhosCors(ORIGEM)["access-control-allow-origin"], ORIGEM);
  assert.equal(cabecalhosCors("http://localhost:8123")["access-control-allow-origin"], "http://localhost:8123");
  assert.equal(cabecalhosCors("https://intruso.pt")["access-control-allow-origin"], undefined);
  assert.equal((await corre(pedido({}, { origem: "https://intruso.pt" }), deps)).estado, 403);
  assert.equal((await corre({ ...pedido(), metodo: "GET" }, deps)).estado, 405);
});

test("sessão e admin", async () => {
  const { deps, enviados } = criarDeps();
  assert.equal((await corre(pedido({}, { jwt: "" }), deps)).estado, 401);
  assert.equal((await corre(pedido({}, { jwt: "jwt-falso" }), deps)).estado, 401);
  const naoAdmin = criarDeps({ bd: { ehAdmin: async () => false } });
  assert.equal((await corre(pedido(), naoAdmin.deps)).estado, 403);
  assert.equal(enviados.length + naoAdmin.enviados.length, 0);
});

test("pedido mal formado", async () => {
  const { deps } = criarDeps();
  assert.equal((await corre({ ...pedido(), corpo: null }, deps)).estado, 400);
  assert.equal((await corre(pedido({ acao: "apagar" }), deps)).estado, 400);
  assert.equal((await corre(pedido({ contacto_id: "nao-e-uuid" }), deps)).estado, 400);
  assert.equal((await corre(pedido({ proposta_id: "nao-e-uuid" }), deps)).estado, 400);
  assert.equal((await corre(pedido({ chave: undefined }), deps)).estado, 400);
  assert.equal((await corre(pedido({ acao: "pre-visualizar", chave: undefined }), deps)).estado, 200);
  const semAssunto = await corre(pedido({ assunto: "" }), deps);
  assert.equal(semAssunto.estado, 400);
  assert.match(semAssunto.json.erro, /assunto/);
});

test("destinatário: tem de existir, ter email válido e poder ser contactado", async () => {
  const { deps, enviados, emails } = criarDeps();
  assert.equal((await corre(pedido({ contacto_id: C4 }), deps)).estado, 404);
  const semEmail = await corre(pedido({ contacto_id: C2 }), deps);
  assert.equal(semEmail.estado, 422);
  assert.match(semEmail.json.erro, /não tem email/);
  const bloqueado = await corre(pedido({ contacto_id: C3 }), deps);
  assert.equal(bloqueado.estado, 422);
  assert.match(bloqueado.json.erro, /não contactar/);
  const mau = criarDeps({ bd: { contacto: async () => ({ id: C1, cliente_id: CL1, nome: "X", email: "a@b.pt, c@d.pt", nao_contactar: false }) } });
  assert.equal((await corre(pedido(), mau.deps)).estado, 422);
  assert.equal(enviados.length + emails.length + mau.enviados.length, 0);
});

test("proposta: tem de ser do mesmo cliente", async () => {
  const { deps } = criarDeps();
  assert.equal((await corre(pedido({ proposta_id: P2 }), deps)).estado, 400);
  const desconhecida = await corre(pedido({ proposta_id: "00000000-0000-4000-8000-0000000000b9" }), deps);
  assert.equal(desconhecida.estado, 404);
  assert.equal((await corre(pedido({ proposta_id: P1 }), deps)).estado, 200);
});

test("pré-visualizar: devolve o HTML e a caixa, aceita {{campos}}, não envia nem regista", async () => {
  const semRemetente = criarDeps({ bd: { remetente: async () => ({}) } });
  const r = await corre(pedido({ acao: "pre-visualizar", corpo: "Olá {{contacto}}" }), semRemetente.deps);
  assert.equal(r.estado, 200);
  assert.equal(r.json.de, "geral@exemplo.pt");
  assert.ok(r.json.html.includes("data:image/png;base64,AAAA"));
  assert.ok(r.json.html.includes("Olá {{contacto}}"));
  assert.equal(semRemetente.enviados.length + semRemetente.emails.length, 0);
});

test("teste: vai para o email do admin, sem registo, e exige o remetente preenchido", async () => {
  const { deps, enviados, emails } = criarDeps();
  const r = await corre(pedido({ acao: "teste", chave: undefined }), deps);
  assert.equal(r.estado, 200);
  assert.deepEqual(r.json, { estado: "enviado", para: "admin@exemplo.pt" });
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].para, "admin@exemplo.pt");
  assert.equal(enviados[0].assunto, "[TESTE] Proposta");
  assert.ok(enviados[0].html.includes('src="cid:logo"'));
  assert.equal(enviados[0].logoBase64, "AAAA");
  assert.equal(emails.length, 0);

  const vazio = criarDeps({ bd: { remetente: async () => ({ designacao: "Só designação" }) } });
  const recusa = await corre(pedido({ acao: "teste", chave: undefined }), vazio.deps);
  assert.equal(recusa.estado, 422);
  assert.match(recusa.json.erro, /designação e o NIF/);
  assert.equal(vazio.enviados.length, 0);
  assert.equal((await corre(pedido({ acao: "teste", chave: undefined, corpo: "Olá {{valor}}" }), deps)).estado, 400);
});

test("enviar: envia ao contacto, regista e fica enviado", async () => {
  const { deps, enviados, emails } = criarDeps();
  const r = await corre(pedido({ proposta_id: P1, botao_texto: "Ver", botao_url: "https://exemplo.pt/p" }), deps);
  assert.equal(r.estado, 200);
  assert.deepEqual(r.json, { estado: "enviado" });
  assert.equal(enviados.length, 1);
  assert.deepEqual([enviados[0].para, enviados[0].paraNome, enviados[0].assunto], ["rita@exemplo.pt", "Rita Exemplo", "Proposta"]);
  assert.equal(emails.length, 1);
  assert.equal(emails[0].estado, "enviado");
  assert.equal(emails[0].enviado_em, "2026-12-08T12:00:00.000Z");
  assert.deepEqual(
    [emails[0].chave, emails[0].cliente_id, emails[0].contacto_id, emails[0].proposta_id, emails[0].para, emails[0].enviado_por, emails[0].botao_url],
    [K1, CL1, C1, P1, "rita@exemplo.pt", "u1", "https://exemplo.pt/p"]);
});

test("enviar: uma chave repetida não reenvia", async () => {
  const { deps, enviados, emails } = criarDeps();
  await corre(pedido(), deps);
  const outra = await corre(pedido(), deps);
  assert.equal(outra.estado, 200);
  assert.deepEqual(outra.json, { estado: "enviado", repetido: true, erro: null });
  assert.equal(enviados.length, 1);
  assert.equal(emails.length, 1);

  // corrida: as duas passam o emailPorChave, mas a base de dados diz que a chave já existe
  const corrida = criarDeps({ bd: { emailPorChave: async () => null, inserirEmail: async () => ({ linha: { id: "e1", estado: "pendente", erro: null }, repetida: true }) } });
  const r = await corre(pedido(), corrida.deps);
  assert.deepEqual(r.json, { estado: "pendente", repetido: true, erro: null });
  assert.equal(corrida.enviados.length, 0);
});

test("enviar: se a Microsoft falhar, fica registado como falhou e devolve o erro", async () => {
  const { deps, emails } = criarDeps({ graph: { enviar: async () => { throw new ErroGraph("A Microsoft recusou a mensagem.", "400 ErrorInvalidRecipients: mau", 502); } } });
  const r = await corre(pedido(), deps);
  assert.equal(r.estado, 502);
  assert.deepEqual(r.json, { erro: "A Microsoft recusou a mensagem.", estado: "falhou" });
  assert.equal(emails[0].estado, "falhou");
  assert.match(emails[0].erro, /ErrorInvalidRecipients/);
  assert.equal(emails[0].enviado_em, undefined);

  const config = criarDeps({ graph: { enviar: async () => { throw new ErroGraph("Sem permissão.", "403", 500); } } });
  assert.equal((await corre(pedido(), config.deps)).estado, 500);

  const inesperado = criarDeps({ graph: { enviar: async () => { throw new Error("explodiu"); } } });
  const x = await corre(pedido(), inesperado.deps);
  assert.equal(x.estado, 500);
  assert.equal(x.json.estado, "falhou");
  assert.equal(inesperado.emails[0].estado, "falhou");
});

test("enviar: depois de uma falha, uma chave nova volta a tentar", async () => {
  let falhar = true;
  const enviados = [];
  const { deps, emails } = criarDeps({
    graph: { enviar: async (m) => { if (falhar) throw new ErroGraph("Ocupada.", "429", 502); enviados.push(m); } },
  });
  assert.equal((await corre(pedido({ chave: K1 }), deps)).estado, 502);
  falhar = false;
  assert.equal((await corre(pedido({ chave: K2 }), deps)).estado, 200);
  assert.deepEqual(emails.map((e) => e.estado), ["falhou", "enviado"]);
  assert.equal(enviados.length, 1);
});

test("enviar: o email saiu mas o registo não atualizou, continua a ser sucesso", async () => {
  const { deps, enviados } = criarDeps({ bd: { atualizarEmail: async () => { throw new Error("base de dados em baixo"); } } });
  const r = await corre(pedido(), deps);
  assert.equal(r.estado, 200);
  assert.equal(r.json.estado, "enviado");
  assert.equal(enviados.length, 1);
});

test("limites: 10 por hora e 30 em 24 horas", async () => {
  const hora = criarDeps();
  for (let i = 0; i < LIMITE_HORA; i += 1) hora.emails.push({ chave: `h${i}`, estado: "enviado", criado_em: "2026-12-08T11:30:00.000Z" });
  const r1 = await corre(pedido(), hora.deps);
  assert.equal(r1.estado, 429);
  assert.match(r1.json.erro, /por hora/);
  assert.equal(hora.enviados.length, 0);

  const dia = criarDeps();
  for (let i = 0; i < LIMITE_DIA; i += 1) dia.emails.push({ chave: `d${i}`, estado: "enviado", criado_em: "2026-12-08T03:00:00.000Z" });
  const r2 = await corre(pedido(), dia.deps);
  assert.equal(r2.estado, 429);
  assert.match(r2.json.erro, /24 horas/);

  const falhados = criarDeps(); // os que falharam não contam
  for (let i = 0; i < LIMITE_HORA; i += 1) falhados.emails.push({ chave: `f${i}`, estado: "falhou", criado_em: "2026-12-08T11:30:00.000Z" });
  assert.equal((await corre(pedido(), falhados.deps)).estado, 200);
});

test("enviar: sem designação e NIF não envia nem regista", async () => {
  const { deps, enviados, emails } = criarDeps({ bd: { remetente: async () => ({ designacao: "", nif: "500000000" }) } });
  const r = await corre(pedido(), deps);
  assert.equal(r.estado, 422);
  assert.equal(enviados.length + emails.length, 0);
});

test("enviar: um {{campo}} por preencher recusa-se antes de tocar em nada", async () => {
  const { deps, enviados, emails } = criarDeps();
  const r = await corre(pedido({ corpo: "Olá {{contacto}}" }), deps);
  assert.equal(r.estado, 400);
  assert.match(r.json.erro, /por preencher/);
  assert.equal(enviados.length + emails.length, 0);
});

test("erros inesperados devolvem 500 sem expor detalhes", async () => {
  const { deps } = criarDeps({ bd: { contacto: async () => { throw new Error("segredo da base de dados"); } } });
  const r = await corre(pedido(), deps);
  assert.equal(r.estado, 500);
  assert.ok(!JSON.stringify(r.json).includes("segredo da base de dados"));
});
```

- [ ] **Step 2: Correr e ver falhar**

Run: `node --test tests/email-handler.test.mjs`
Expected: FAIL com `Cannot find module '…/handler.js'`.

- [ ] **Step 3: Escrever `handler.js`**

Criar `supabase/functions/enviar-email/handler.js`:

```js
// O fluxo de cada pedido. Não sabe de Deno nem do Supabase: tudo o que é externo entra por `deps`
// (a base de dados, a Microsoft, o relógio), para se poder testar em Node.
import { ErroPedido, validarConteudo, validarRemetente, montarHtml } from "./render.js";
import { ErroGraph } from "./graph.js";

export const LIMITE_HORA = 10;
export const LIMITE_DIA = 30;
export const ORIGENS = ["https://painel.insightorylab.com", "http://localhost:8123"];

const ACOES = ["pre-visualizar", "teste", "enviar"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const HORA = 60 * 60 * 1000;

export const cabecalhosCors = (origem) => ({
  ...(ORIGENS.includes(origem) ? { "access-control-allow-origin": origem } : {}),
  vary: "origin",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-max-age": "86400",
});

const erro = (estado, mensagem, extra = {}) => ({ estado, json: { erro: mensagem, ...extra } });

/** Devolve {estado, json}. A função em index.ts só traduz isto para uma Response. */
export async function tratar({ metodo, origem, jwt, corpo }, deps) {
  try {
    if (metodo === "OPTIONS") return { estado: 204, json: null };
    if (metodo !== "POST") return erro(405, "Método não permitido.");
    if (origem && !ORIGENS.includes(origem)) return erro(403, "Origem não permitida.");
    if (!jwt) return erro(401, "Falta a sessão. Entra no painel outra vez.");

    const { bd } = deps;
    const utilizador = await bd.utilizador(jwt);
    if (!utilizador) return erro(401, "A sessão expirou. Entra no painel outra vez.");
    if (!(await bd.ehAdmin())) return erro(403, "Esta conta não tem acesso ao painel.");

    const acao = corpo?.acao;
    if (!ACOES.includes(acao)) return erro(400, "Ação desconhecida.");
    if (!UUID.test(corpo.contacto_id || "")) return erro(400, "Escolhe um contacto.");
    if (corpo.proposta_id && !UUID.test(corpo.proposta_id)) return erro(400, "A proposta não é válida.");
    if (acao === "enviar" && !UUID.test(corpo.chave || "")) return erro(400, "Falta a chave do envio.");

    const conteudo = validarConteudo(corpo, { permitirCampos: acao === "pre-visualizar" });

    const contacto = await bd.contacto(corpo.contacto_id);
    if (!contacto) return erro(404, "O contacto não existe.");
    if (!contacto.email) return erro(422, "Este contacto não tem email.");
    if (contacto.email.length > 254 || !EMAIL.test(contacto.email)) return erro(422, "O email deste contacto não é válido.");
    if (contacto.nao_contactar) return erro(422, 'Este contacto está marcado como "não contactar".');

    let proposta = null;
    if (corpo.proposta_id) {
      proposta = await bd.proposta(corpo.proposta_id);
      if (!proposta) return erro(404, "A proposta não existe.");
      if (proposta.cliente_id !== contacto.cliente_id) return erro(400, "A proposta não é deste cliente.");
    }

    const remetente = await bd.remetente();
    const { logo } = deps;

    if (acao === "pre-visualizar") {
      const html = montarHtml(conteudo, remetente, { src: `data:image/png;base64,${logo.base64}`, largura: logo.largura, altura: logo.altura });
      return { estado: 200, json: { html, de: deps.caixa } };
    }

    validarRemetente(remetente);
    const html = montarHtml(conteudo, remetente, { src: "cid:logo", largura: logo.largura, altura: logo.altura });

    if (acao === "teste") {
      if (!utilizador.email) return erro(422, "A tua conta não tem email.");
      await deps.graph.enviar({ para: utilizador.email, assunto: `[TESTE] ${conteudo.assunto}`, html, logoBase64: logo.base64 });
      return { estado: 200, json: { estado: "enviado", para: utilizador.email } };
    }

    // enviar: primeiro a chave (um duplo clique não envia duas vezes), depois os limites, depois o registo, só então a Microsoft
    const existente = await bd.emailPorChave(corpo.chave);
    if (existente) return { estado: 200, json: { estado: existente.estado, repetido: true, erro: existente.erro || null } };

    const agora = deps.agora();
    if ((await bd.contarEnvios(new Date(agora - HORA).toISOString())) >= LIMITE_HORA) {
      return erro(429, `Limite de ${LIMITE_HORA} envios por hora atingido. Tenta mais tarde.`);
    }
    if ((await bd.contarEnvios(new Date(agora - 24 * HORA).toISOString())) >= LIMITE_DIA) {
      return erro(429, `Limite de ${LIMITE_DIA} envios em 24 horas atingido. Tenta amanhã.`);
    }

    const { linha, repetida } = await bd.inserirEmail({
      chave: corpo.chave, cliente_id: contacto.cliente_id, contacto_id: contacto.id, proposta_id: proposta?.id ?? null,
      para: contacto.email, para_nome: contacto.nome, assunto: conteudo.assunto, corpo: conteudo.corpo,
      botao_texto: conteudo.botao?.texto ?? null, botao_url: conteudo.botao?.url ?? null, enviado_por: utilizador.id,
    });
    if (repetida) return { estado: 200, json: { estado: linha.estado, repetido: true, erro: linha.erro || null } };

    try {
      await deps.graph.enviar({ para: contacto.email, paraNome: contacto.nome, assunto: conteudo.assunto, html, logoBase64: logo.base64 });
    } catch (falha) {
      const doGraph = falha instanceof ErroGraph;
      const mensagem = doGraph ? falha.message : "Erro inesperado ao enviar. Tenta outra vez.";
      await bd.atualizarEmail(linha.id, { estado: "falhou", erro: (doGraph ? `${falha.message} [${falha.detalhe}]` : String(falha?.message || falha)).slice(0, 1000) });
      return erro(doGraph ? falha.estado : 500, mensagem, { estado: "falhou" });
    }

    try {
      await bd.atualizarEmail(linha.id, { estado: "enviado", enviado_em: new Date(deps.agora()).toISOString(), erro: null });
    } catch (falha) {
      console.error("enviar-email: o email saiu mas o registo não atualizou:", falha); // fica "por confirmar"
    }
    return { estado: 200, json: { estado: "enviado" } };
  } catch (falha) {
    if (falha instanceof ErroPedido) return erro(falha.estado, falha.message);
    console.error("enviar-email:", falha);
    return erro(500, "Erro inesperado. Tenta outra vez.");
  }
}
```

- [ ] **Step 4: Correr e ver passar**

Run: `node --test tests/email-handler.test.mjs`
Expected: todos passam. Se `enviar: o email saiu mas o registo não atualizou` imprimir o `console.error` no ecrã, é esperado.

- [ ] **Step 5: Escrever `bd.js`**

Criar `supabase/functions/enviar-email/bd.js`:

```js
// Acesso à base de dados para a função. As leituras fazem-se com a sessão de quem pediu (as regras de acesso
// aplicam-se); só o registo dos envios usa a chave de serviço. Fino de propósito: o primeiro uso real é o deploy.
export function criarBd({ sbUtilizador, sbServico }) {
  const ok = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };

  return {
    async utilizador(jwt) {
      const { data, error } = await sbUtilizador.auth.getUser(jwt);
      return error || !data?.user ? null : { id: data.user.id, email: data.user.email || null };
    },
    async ehAdmin() {
      return ok(await sbUtilizador.rpc("painel_is_admin")) === true;
    },
    async contacto(id) {
      return ok(await sbUtilizador.from("painel_contactos").select("id, cliente_id, nome, email, nao_contactar").eq("id", id).maybeSingle());
    },
    async proposta(id) {
      const p = ok(await sbUtilizador.from("painel_propostas").select("id, painel_projetos(cliente_id)").eq("id", id).maybeSingle());
      return p && { id: p.id, cliente_id: p.painel_projetos?.cliente_id ?? null };
    },
    async remetente() {
      return ok(await sbUtilizador.from("painel_remetente").select("*").maybeSingle());
    },
    async emailPorChave(chave) {
      return ok(await sbServico.from("painel_emails").select("id, estado, erro").eq("chave", chave).maybeSingle());
    },
    async contarEnvios(desde) {
      const { count, error } = await sbServico.from("painel_emails").select("id", { count: "exact", head: true })
        .in("estado", ["pendente", "enviado"]).gte("criado_em", desde);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async inserirEmail(linha) {
      const { data, error } = await sbServico.from("painel_emails").insert(linha).select("id, estado, erro").single();
      if (!error) return { linha: data, repetida: false };
      if (error.code === "23505") { // a chave já existe: foi um duplo clique
        const existente = await this.emailPorChave(linha.chave);
        if (existente) return { linha: existente, repetida: true };
      }
      throw new Error(error.message);
    },
    async atualizarEmail(id, campos) {
      ok(await sbServico.from("painel_emails").update(campos).eq("id", id));
    },
  };
}
```

- [ ] **Step 6: Escrever `index.ts` e `supabase/config.toml`**

Criar `supabase/functions/enviar-email/index.ts`:

```ts
// Entrada da função (Deno). A lógica está em handler.js; aqui só se liga o pedido, as variáveis de ambiente e o Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { tratar, cabecalhosCors } from "./handler.js";
import { criarGraph } from "./graph.js";
import { criarBd } from "./bd.js";
import { LOGO_BASE64, LOGO_LARGURA, LOGO_ALTURA } from "./logo.js";

const env = (nome: string) => Deno.env.get(nome) ?? "";
const caixa = env("MS_MAILBOX");
const sem_sessao = { auth: { persistSession: false, autoRefreshToken: false } };

// criado uma vez: o token da Microsoft fica em memória entre pedidos
const graph = criarGraph({
  fetch: (url: string, opcoes?: RequestInit) => fetch(url, opcoes),
  tenant: env("MS_TENANT_ID"),
  cliente: env("MS_CLIENT_ID"),
  segredo: env("MS_CLIENT_SECRET"),
  caixa,
});

Deno.serve(async (req: Request) => {
  const origem = req.headers.get("origin") ?? "";
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const corpo = req.method === "POST" ? await req.json().catch(() => null) : null;

  // a sessão de quem pede lê os dados (as regras de acesso aplicam-se); a chave de serviço só escreve o registo
  const chavePublica = req.headers.get("apikey") || env("SUPABASE_ANON_KEY");
  const sbUtilizador = createClient(env("SUPABASE_URL"), chavePublica, { ...sem_sessao, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const sbServico = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), sem_sessao);

  const resposta = await tratar({ metodo: req.method, origem, jwt, corpo }, {
    caixa,
    logo: { base64: LOGO_BASE64, largura: LOGO_LARGURA, altura: LOGO_ALTURA },
    agora: () => Date.now(),
    graph,
    bd: criarBd({ sbUtilizador, sbServico }),
  });

  return new Response(resposta.json === null ? null : JSON.stringify(resposta.json), {
    status: resposta.estado,
    headers: { ...cabecalhosCors(origem), ...(resposta.json === null ? {} : { "content-type": "application/json; charset=utf-8" }) },
  });
});
```

Criar `supabase/config.toml`:

```toml
# Só o necessário para fazer o deploy da função (supabase functions deploy enviar-email).
project_id = "lbqlekwqylwaasleedgj"

# A função verifica por si a sessão e se quem pede é admin (handler.js), e trata o pedido de
# verificação CORS do navegador, que não leva sessão.
[functions.enviar-email]
verify_jwt = false
```

- [ ] **Step 7: Verificar que o `index.ts` encaixa no resto**

Como não há Deno, confirmar à mão que cada nome importado em `index.ts` existe nos módulos:

Run:
```bash
cd "/Users/gustavohenriques/Desktop/ISLAB Painel/supabase/functions/enviar-email" && node -e '
Promise.all(["./handler.js", "./graph.js", "./bd.js", "./logo.js"].map((f) => import(f).then((m) => [f, Object.keys(m).sort().join(", ")]))).then((r) => r.forEach(([f, k]) => console.log(f, "→", k)));
'
```
Expected: `./handler.js → LIMITE_DIA, LIMITE_HORA, ORIGENS, cabecalhosCors, tratar`; `./graph.js → ErroGraph, criarGraph`; `./bd.js → criarBd`; `./logo.js → LOGO_ALTURA, LOGO_BASE64, LOGO_LARGURA`. Os nomes importados em `index.ts` (`tratar`, `cabecalhosCors`, `criarGraph`, `criarBd`, `LOGO_BASE64`, `LOGO_LARGURA`, `LOGO_ALTURA`) têm de estar todos nesta lista.

- [ ] **Step 8: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs && bash tests/rls.sh`
Expected: tudo verde. Não fazer commit.

---

### Task 6: Dados no painel (`store.js`, `app.js`, `ui.js`)

**Files:**
- Modify: `js/store.js`
- Modify: `js/app.js`
- Modify: `js/ui.js:203` (textarea)

**Interfaces:**
- Consumes: `render.js` e `logo.js` (só no modo de demonstração, por `import()` dinâmico).
- Produces:
  - `store.carregar()` devolve também `modelos: []`, `emails: []`, `remetente: object|null`, `emailsAtivos: boolean`.
  - `store.guardarRemetente(valores): Promise<void>`
  - `store.previsualizarEmail(pedido): Promise<{ html, de }>`
  - `store.enviarTeste(pedido): Promise<{ estado, para }>`
  - `store.enviarEmail(pedido): Promise<{ estado }>` (`pedido` leva `chave`)
  - `acoes.ir(caminho)`, `acoes.guardarRemetente(valores)`, `acoes.previsualizarEmail(pedido)`, `acoes.enviarTeste(pedido)`, `acoes.enviarEmail(pedido)` (esta última volta a ler os dados depois do envio, sem redesenhar).
  - `controlo()` em `ui.js` passa a ler `c.linhas` e `c.obrigatorio` nos `textarea`.

- [ ] **Step 1: `js/ui.js`: textarea com `linhas` e `required`**

Ler o ficheiro e substituir a linha 203:

```js
  if (c.tipo === "textarea") return h("textarea", { id, rows: 3, value: valor ?? "" });
```
por:
```js
  if (c.tipo === "textarea") return h("textarea", { id, rows: c.linhas || 3, value: valor ?? "", required: c.obrigatorio });
```

- [ ] **Step 2: `js/store.js`: mensagem de erro e o acrescento de emails em `carregar()`**

Ler o ficheiro. Depois da linha 9 (`const SEM_CUSTOS = …`) acrescentar:

```js
const SEM_EMAILS = "Os emails ainda não estão ativos na base de dados (correr sql/emails.sql).";
```

Em `mensagem()`, a seguir à linha `if (/painel_custos/i.test(texto) && …) return SEM_CUSTOS;` acrescentar:

```js
  if (/painel_(modelos|emails|remetente)/i.test(texto) && /schema cache|does not exist/i.test(texto)) return SEM_EMAILS;
```

Em `storeSupabase`, a seguir à função `tudo` (e antes do `return {`), acrescentar:

```js
  /** Chama a função enviar-email. Os erros dela vêm em português no corpo; os do gateway são traduzidos aqui. */
  const chamarEmail = async (corpo) => {
    const { data, error } = await sb.functions.invoke("enviar-email", { body: corpo });
    if (!error) return data;
    const detalhe = await error.context?.json?.().catch(() => null);
    if (detalhe?.erro) throw new Error(detalhe.erro);
    if (detalhe?.code === "NOT_FOUND" || /not found/i.test(detalhe?.message || "")) {
      throw new Error("A função de envio ainda não está instalada no Supabase (ver o README).");
    }
    throw new Error(mensagem(error));
  };
```

Em `carregar()`, substituir a linha `return { ...Object.fromEntries(TABELAS.map((nome, i) => [nome, listas[i]])), admins, custos, custosAtivos };` por:

```js
      // os emails também são um acrescento: sem sql/emails.sql o resto do painel continua a funcionar
      let modelos = [];
      let emails = [];
      let remetente = null;
      let emailsAtivos = true;
      try {
        [modelos, emails] = await Promise.all([tudo("modelos"), tudo("emails")]);
        remetente = ok(await t("remetente").select("*").maybeSingle());
      } catch (erro) {
        if (erro.message !== SEM_EMAILS) throw erro;
        emailsAtivos = false;
      }
      return { ...Object.fromEntries(TABELAS.map((nome, i) => [nome, listas[i]])), admins, custos, custosAtivos, modelos, emails, remetente, emailsAtivos };
```

Ainda em `storeSupabase`, antes do comentário `/** Envia o ficheiro e só depois o liga ao pagamento …`, acrescentar:

```js
    // a linha do remetente é única (id = true); o upsert cria-a se alguém a tiver apagado à mão
    guardarRemetente: async (valores) => ok(await t("remetente").upsert({ id: true, ...valores, atualizado_em: new Date().toISOString() }).select().single()),
    previsualizarEmail: (pedido) => chamarEmail({ acao: "pre-visualizar", ...pedido }),
    enviarTeste: (pedido) => chamarEmail({ acao: "teste", ...pedido }),
    enviarEmail: (pedido) => chamarEmail({ acao: "enviar", ...pedido }),

```

- [ ] **Step 3: `js/store.js`: dados e funções da demonstração**

Em `dadosDemo()`, a seguir ao array `contactos` (linha 132, antes de `const projetos`), acrescentar:

```js
  // acrescentos dos emails: o tipo de cada cliente e um contacto que não quer receber emails
  Object.assign(clientes[0], { entidade: "empresa" });
  Object.assign(clientes[1], { entidade: "empresa" });
  Object.assign(clientes[2], { entidade: "individual" });
  contactos.forEach((k) => { k.nao_contactar = k.id === "k2"; });
```

Ainda em `dadosDemo()`, a seguir ao bloco dos `custos` (depois de `custo(2, "Visita ao cliente", …);`) e antes do `return`, acrescentar:

```js
  const modelos = [{
    id: "t1", nome: "Seguimento de proposta (exemplo)", assunto: "{{proposta}}: alguma dúvida?",
    corpo: "Olá {{contacto}},\n\nQueria saber se teve oportunidade de ver a proposta {{proposta}} ({{valor}}).\n\n{{proximo_passo}}",
    botao_texto: null, botao_url: null, criado_em: `${somaDias(hoje, -30)}T09:00:00.000Z`,
  }];
  const emails = [{
    id: "m1", chave: "demo-1", cliente_id: "c1", contacto_id: "k1", proposta_id: "q1", para: "rita@exemplo.pt", para_nome: "Rita Exemplo",
    assunto: "Proposta do website novo", corpo: "Olá Rita Exemplo,\n\nSegue a proposta do website novo.\n\nQualquer dúvida, diga.",
    botao_texto: null, botao_url: null, estado: "enviado", erro: null, criado_em: `${somaDias(hoje, -20)}T10:30:00.000Z`, enviado_em: `${somaDias(hoje, -20)}T10:30:02.000Z`,
  }];
  const remetente = { id: true, designacao: "Empresa de Demonstração, Lda.", nif: "500000000", morada: null, assina_nome: "Nome Exemplo", assina_cargo: "Fundador", telefone: "910 000 000", website: "exemplo.pt", texto_remocao: null };
```

E substituir o `return` final de `dadosDemo()` (a linha que começa `return { servicos, clientes, contactos, projetos, propostas, pagamentos, metas, custos, custosAtivos: true, admins: …`) por uma versão que acrescenta `modelos, emails, remetente, emailsAtivos: true`, isto é, mantém tudo e fica:

```js
  return { servicos, clientes, contactos, projetos, propostas, pagamentos, metas, custos, custosAtivos: true, modelos, emails, remetente, emailsAtivos: true, admins: [{ nome: "Demonstração", criado_em: hoje }] };
```

Em `storeMemoria()`, logo a seguir à linha `const copia = (v) => JSON.parse(JSON.stringify(v));`, acrescentar:

```js
  /** As mesmas regras da função: conteúdo válido, contacto com email e que se pode contactar, remetente preenchido para enviar. */
  const emailDemo = async (pedido, soPrevia) => {
    const R = await import("../supabase/functions/enviar-email/render.js");
    const L = await import("../supabase/functions/enviar-email/logo.js");
    const conteudo = R.validarConteudo(pedido, { permitirCampos: soPrevia });
    const contacto = dados.contactos.find((k) => k.id === pedido.contacto_id);
    if (!contacto) throw new Error("O contacto não existe.");
    if (!contacto.email) throw new Error("Este contacto não tem email.");
    if (contacto.nao_contactar) throw new Error('Este contacto está marcado como "não contactar".');
    if (!soPrevia) R.validarRemetente(dados.remetente);
    const logo = { src: `data:image/png;base64,${L.LOGO_BASE64}`, largura: L.LOGO_LARGURA, altura: L.LOGO_ALTURA };
    return { contacto, conteudo, previa: { html: R.montarHtml(conteudo, dados.remetente, logo), de: "geral@insightorylab.com" } };
  };
```

Ainda em `storeMemoria()`, a seguir à linha `urlFatura: async (caminho) => URL.createObjectURL(ficheiros.get(caminho)),` (e antes do `};` que fecha o objeto devolvido), acrescentar:

```js
    guardarRemetente: async (valores) => { Object.assign(dados.remetente, valores); },
    // na demonstração não há servidor: usa-se o mesmo gerador de HTML da função, carregado só aqui
    previsualizarEmail: async (pedido) => (await emailDemo(pedido, true)).previa,
    enviarTeste: async (pedido) => {
      await emailDemo(pedido, false);
      return { estado: "enviado", para: "demonstracao@localhost" };
    },
    async enviarEmail(pedido) {
      const { contacto, conteudo } = await emailDemo(pedido, false);
      dados.emails.push({
        id: `m${dados.emails.length + 1}`, chave: pedido.chave, cliente_id: contacto.cliente_id, contacto_id: contacto.id, proposta_id: pedido.proposta_id || null,
        para: contacto.email, para_nome: contacto.nome, assunto: conteudo.assunto, corpo: conteudo.corpo,
        botao_texto: conteudo.botao?.texto ?? null, botao_url: conteudo.botao?.url ?? null,
        estado: "enviado", erro: null, criado_em: new Date().toISOString(), enviado_em: new Date().toISOString(),
      });
      return { estado: "enviado" };
    },
```

- [ ] **Step 4: `js/app.js`: ações novas (a rota e o menu ficam para a Task 8)**

Ler o ficheiro. Em `acoes`, a seguir à linha `avisar: (texto) => aviso(texto),` acrescentar:

```js
  ir,
  guardarRemetente: (valores) => alterar(() => store.guardarRemetente(valores)),
  previsualizarEmail: (pedido) => store.previsualizarEmail(pedido),
  enviarTeste: (pedido) => store.enviarTeste(pedido),
  /** Os erros chegam a quem chamou (aparecem no ecrã de envio). Bem ou mal sucedido, o registo do envio entra nos dados sem redesenhar. */
  async enviarEmail(pedido) {
    try {
      return await store.enviarEmail(pedido);
    } finally {
      dados = await store.carregar().catch(() => dados);
    }
  },
```

- [ ] **Step 5: Verificar no navegador (modo de demonstração)**

Arrancar o servidor local a partir da pasta do painel: Run (em segundo plano): `cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && python3 tests/servidor.py 8123`. Se der `Operation not permitted`, tentar `python3 -m http.server 8123` na mesma pasta (os endereços profundos como `/emails/novo` só funcionam com o `servidor.py`; para esta tarefa basta `/`).

Com o navegador integrado: abrir `http://localhost:8123/?demo` (forçar recarga: `fetch(location.href, {cache: "reload"})` e `location.reload()`), e executar com `javascript_tool`:

```js
const { criarStore } = await import("/js/store.js");
const s = criarStore();
const d = await s.carregar();
const previa = await s.previsualizarEmail({ contacto_id: "k1", assunto: "Teste", corpo: "Olá {{contacto}}" });
let bloqueio = null;
try { await s.previsualizarEmail({ contacto_id: "k2", assunto: "Teste", corpo: "Olá" }); } catch (e) { bloqueio = e.message; }
let campos = null;
try { await s.enviarEmail({ contacto_id: "k1", chave: "x", assunto: "Teste", corpo: "Olá {{contacto}}" }); } catch (e) { campos = e.message; }
await s.enviarEmail({ contacto_id: "k1", chave: "x", assunto: "Teste", corpo: "Olá" });
({ ativos: d.emailsAtivos, emails: d.emails.length, modelos: d.modelos.length, remetente: d.remetente.designacao, de: previa.de, html: previa.html.includes("data:image/png;base64,"), bloqueio, campos, depois: (await s.carregar()).emails.length })
```
Expected: `ativos: true, emails: 1, modelos: 1, remetente: "Empresa de Demonstração, Lda.", de: "geral@insightorylab.com", html: true, bloqueio: 'Este contacto está marcado como "não contactar".', campos: "Há campos {{…}} por preencher no assunto ou no texto.", depois: 2`. E `read_console_messages` sem erros. Se `criarStore` não for o nome exportado por `js/store.js`, ler o ficheiro e usar o export real (o modo de demonstração escolhe a `storeMemoria` por `?demo` em localhost).

- [ ] **Step 6: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs && bash tests/rls.sh`
Expected: tudo verde. A página de demonstração continua a abrir sem erros na consola. Não fazer commit.

---

### Task 7: Pré-visualização isolada (`previsao.html`, `js/previsao.js`) e CSS

**Files:**
- Create: `previsao.html`
- Create: `js/previsao.js`
- Modify: `css/painel.css` (antes do bloco `/* entrada: … */`, linha 266)

**Interfaces:**
- Produces: a página `/previsao.html`, pensada para estar num `<iframe sandbox="allow-scripts">`. Recebe `postMessage({ html: string })` **só do `window.parent`** e mostra o corpo desse HTML. Classes CSS novas: `.estado--enviado`, `.estado--falhou`, `.estado--a_enviar`, `.estado--por_confirmar`, `.compor`, `.previsao`, `.email__texto`.

- [ ] **Step 1: Escrever `previsao.html`**

```html
<!doctype html>
<html lang="pt-PT">
<head>
  <meta charset="utf-8">
  <meta name="robots" content="noindex, nofollow">
  <!-- CSP própria, só para esta página: o HTML de um email precisa de estilos em linha, que o resto do painel não aceita.
       Sem scripts em linha, sem rede, só imagens data: (o logótipo). -->
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'self'">
  <title>Pré-visualização</title>
</head>
<body></body>
<script src="/js/previsao.js"></script>
</html>
```

- [ ] **Step 2: Escrever `js/previsao.js`**

```js
// Mostra o HTML do email que o painel lhe envia. Corre numa moldura isolada (sandbox, sem acesso ao painel):
// o que o email faz fica dentro desta página.
window.addEventListener("message", (e) => {
  if (e.source !== window.parent || typeof e.data?.html !== "string") return;
  const doc = new DOMParser().parseFromString(e.data.html, "text/html");
  document.body.replaceChildren(...doc.body.childNodes);
  document.body.style.cssText = doc.body.style.cssText;
});

// a pré-visualização não navega: o botão do email só se vê, não se clica
document.addEventListener("click", (e) => {
  if (e.target.closest("a")) e.preventDefault();
});
```

- [ ] **Step 3: CSS**

Em `css/painel.css`, inserir imediatamente antes de `/* entrada: só os campos, ao meio, num painel */`:

```css
/* emails: estado de cada envio, ecrã de envio com a pré-visualização ao lado */
.estado--enviado { background: var(--tinta); border-color: var(--tinta); color: var(--papel); }
.estado--falhou { color: var(--alerta); border-color: var(--alerta); }
.estado--a_enviar, .estado--por_confirmar { border-style: dashed; color: var(--suave); }
.compor { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--e5); align-items: start; }
.compor > .painel:last-child { position: sticky; top: calc(60px + var(--e4)); }
.compor textarea { min-height: 220px; resize: vertical; }
.previsao { display: block; width: 100%; height: min(760px, 80dvh); border: 0; border-top: 1px solid var(--linha); background: var(--fundo); }
.email__texto { white-space: pre-line; overflow-wrap: anywhere; max-width: 68ch; }
@media (max-width: 1100px) {
  .compor { grid-template-columns: 1fr; }
  .compor > .painel:last-child { position: static; }
}

```

Antes de colar, confirmar que as variáveis `--tinta`, `--papel`, `--alerta`, `--suave`, `--linha`, `--fundo` e `--e4`/`--e5` existem em `css/painel.css` (`grep -n -- "--tinta\|--papel\|--alerta\|--suave\|--linha\|--fundo\|--e4\|--e5" css/painel.css | head`) e ajustar os nomes ao que o ficheiro realmente usa para a tinta, o papel, o alerta, o texto suave, a linha e o fundo do painel.

- [ ] **Step 4: Verificar a moldura isolada no navegador**

Com o servidor da Task 6 ainda a correr, abrir `http://localhost:8123/?demo` e executar com `javascript_tool`:

```js
const R = await import("/supabase/functions/enviar-email/render.js");
const Lg = await import("/supabase/functions/enviar-email/logo.js");
const html = R.montarHtml(
  R.validarConteudo({ assunto: "Teste", corpo: "Olá Rita,\n\nIsto é uma pré-visualização.", botao_texto: "Ver proposta", botao_url: "https://exemplo.pt/p" }),
  { designacao: "Empresa de Demonstração, Lda.", nif: "500000000", assina_nome: "Nome Exemplo", assina_cargo: "Fundador" },
  { src: `data:image/png;base64,${Lg.LOGO_BASE64}`, largura: Lg.LOGO_LARGURA, altura: Lg.LOGO_ALTURA });
document.getElementById("teste-previsao")?.remove();
const moldura = document.createElement("iframe");
moldura.id = "teste-previsao";
moldura.setAttribute("sandbox", "allow-scripts");
moldura.src = "/previsao.html";
moldura.style.cssText = "position:fixed;right:16px;top:80px;width:520px;height:640px;z-index:50;background:#fff;border:1px solid #000";
moldura.addEventListener("load", () => moldura.contentWindow.postMessage({ html }, "*"));
document.body.append(moldura);
"ok"
```
Expected: a moldura aparece com o email desenhado (faixa preta com logótipo, texto, botão preto, rodapé), **com os estilos aplicados** (não texto solto). `read_console_messages` não mostra bloqueios de CSP da moldura que impeçam a apresentação. Confirmar ainda que clicar no botão do email dentro da moldura **não** navega. Depois remover a moldura (`document.getElementById("teste-previsao").remove()`).

Se os estilos não se aplicarem, o `script-src 'self'` pode estar a falhar na moldura sem origem: ver a consola da moldura e, em último caso, trocar para `sandbox="allow-scripts allow-same-origin"` **só se** `previsao.js` continuar a validar `e.source === window.parent` (e dizer isso ao utilizador antes de avançar).

- [ ] **Step 5: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs`
Expected: tudo verde (o teste do `404.html` continua igual ao `index.html`, que não foi tocado). Não fazer commit.

---

### Task 8: Ecrãs: página Emails, ecrã de envio, ficha do cliente e Definições

**Files:**
- Create: `js/emails.js`
- Modify: `js/views.js`
- Modify: `js/app.js` (menu, vistas, rota)

**Interfaces:**
- Consumes: `L.preencherVariaveis`, `L.variaveisEmFalta`, `L.valorParaEmail`, `L.paraModelo`, `L.estadoEmail` (Task 2); `acoes.ir`, `acoes.guardarRemetente`, `acoes.previsualizarEmail`, `acoes.enviarTeste`, `acoes.enviarEmail` (Task 6); `/previsao.html` (Task 7).
- Produces (`js/views.js`): `seccao` passa a exportada; `EMAIL = { enviado: "Enviado", falhou: "Falhou", a_enviar: "A enviar", por_confirmar: "Por confirmar" }`; `tabelaEmails(c, lista, vazio, comCliente = true)`.
- Produces (`js/emails.js`): `emails(c)` (página `/emails`), `paginaEmail(c, id)` (`/emails/novo` ou `/emails/<id>`), `formModelo(c, modelo)`.
- Estado partilhado em `c.estado`: `rascunho` (o email em preparação, sobrevive a redesenhos), `contactoInicial`, `procuraEmail`, `filtroEmail`.

- [ ] **Step 1: `js/views.js`: peças partilhadas**

Ler o ficheiro. Substituir (linha 182)

```js
const seccao = (titulo, acao, ...conteudo) =>
```
por
```js
export const seccao = (titulo, acao, ...conteudo) =>
```

A seguir à função `tabelaPagamentos` (antes de `export const cabecalho`), acrescentar:

```js
export const EMAIL = { enviado: "Enviado", falhou: "Falhou", a_enviar: "A enviar", por_confirmar: "Por confirmar" };

/** Os emails enviados (ou tentados), do mais recente para o mais antigo quando a lista já vem ordenada. */
export function tabelaEmails(c, lista, vazio, comCliente = true) {
  return tabela(
    [{ titulo: "Data" }, ...(comCliente ? [{ titulo: "Cliente" }] : []), { titulo: "Para" }, { titulo: "Assunto" }, { titulo: "Estado" }],
    lista.map((e) => {
      const estado = L.estadoEmail(e);
      return { celulas: [
        dataPT(e.criado_em),
        ...(comCliente ? [ligacaoCliente(achar(c.d.clientes, e.cliente_id))] : []),
        h("span", null, e.para_nome || e.para, e.para_nome ? h("small", null, ` ${e.para}`) : null),
        h("a", { href: `/emails/${e.id}`, class: "forte" }, e.assunto),
        estadoTag(estado, EMAIL[estado]),
      ] };
    }), vazio);
}
```

Os nomes `tabela`, `dataPT`, `achar`, `ligacaoCliente`, `estadoTag` e `L` têm de existir em `js/views.js`. `tabela` e `dataPT` vêm de `js/ui.js`. Antes de escrever, confirmar com `grep -n "const achar\|ligacaoCliente\|estadoTag\|import \* as L\|dataPT" js/views.js | head` e usar os nomes reais que o ficheiro já tem para o mesmo fim (se a ligação ao cliente ou a etiqueta de estado tiverem outro nome, usar esse).

- [ ] **Step 2: `js/views.js`: campos novos no cliente e no contacto**

Em `formCliente`, substituir

```js
      { nome: "estado", rotulo: "Estado", tipo: "select", opcoes: Object.entries(CLIENTE) },
      { nome: "nif", rotulo: "NIF" },
```
por
```js
      { nome: "estado", rotulo: "Estado", tipo: "select", opcoes: Object.entries(CLIENTE) },
      ...(c.d.emailsAtivos ? [{ nome: "entidade", rotulo: "Tipo", tipo: "select", opcoes: [["", "Por definir"], ["empresa", "Empresa"], ["individual", "Pessoa singular"]],
        ajuda: "Avisa-te antes de enviar emails comerciais a pessoas singulares." }] : []),
      { nome: "nif", rotulo: "NIF" },
```

Em `formContacto`, substituir

```js
      { nome: "principal", rotulo: "Contacto principal", tipo: "checkbox" },
    ],
```
por
```js
      { nome: "principal", rotulo: "Contacto principal", tipo: "checkbox" },
      ...(c.d.emailsAtivos ? [{ nome: "nao_contactar", rotulo: "Não contactar por email", tipo: "checkbox", ajuda: "Bloqueia o envio de emails a este contacto." }] : []),
    ],
```

- [ ] **Step 3: `js/views.js`: ficha do cliente**

Em `cliente()`, substituir a linha do nome do contacto

```js
          h("span", null, botao(k.nome, () => formContacto(c, id, k), "btn--texto btn--item"), k.principal ? h("small", null, " principal") : null),
```
por
```js
          h("span", null, botao(k.nome, () => formContacto(c, id, k), "btn--texto btn--item"), k.principal ? h("small", null, " principal") : null,
            k.nao_contactar ? h("small", null, " não contactar") : null),
```

E substituir

```js
        ] })), "Sem contactos.")),
    h("section", { class: "grupo" },
```
por
```js
        ] })), "Sem contactos.")),
    c.d.emailsAtivos ? seccao("Emails",
      botao("Escrever email", () => {
        c.estado.rascunho = null;
        c.estado.contactoInicial = contactos.find((k) => k.email && !k.nao_contactar)?.id || null;
        c.acoes.ir("/emails/novo");
      }, "btn--linha"),
      tabelaEmails(c, c.d.emails.filter((e) => e.cliente_id === id).sort((a, b) => b.criado_em.localeCompare(a.criado_em)),
        "Ainda não enviaste emails a este cliente.", false)) : null,
    h("section", { class: "grupo" },
```

- [ ] **Step 4: `js/views.js`: painel "Remetente dos emails" em Definições**

Antes de `export function definicoes(c) {`, acrescentar:

```js
function formRemetente(c) {
  formulario({
    titulo: "Remetente dos emails",
    valores: c.d.remetente || {},
    campos: [
      { nome: "designacao", rotulo: "Designação legal", largo: true, ajuda: "Como aparece nas faturas. Vai no rodapé de cada email." },
      { nome: "nif", rotulo: "NIF" },
      { nome: "morada", rotulo: "Morada (opcional)" },
      { nome: "assina_nome", rotulo: "Nome de quem assina (opcional)" },
      { nome: "assina_cargo", rotulo: "Cargo (opcional)" },
      { nome: "telefone", rotulo: "Telefone (opcional)", tipo: "tel" },
      { nome: "website", rotulo: "Site (opcional)" },
      { nome: "texto_remocao", rotulo: "Texto de remoção", tipo: "textarea", largo: true,
        ajuda: "Vazio: «Se não quiser receber mais emails nossos, responda a esta mensagem com \"remover\".»" },
    ],
    guardar: (dados) => c.acoes.guardarRemetente(dados),
  });
}

```

Em `definicoes`, substituir

```js
export function definicoes(c) {
  return [
```
por
```js
export function definicoes(c) {
  const r = c.d.remetente || {};
  return [
```

e substituir

```js
    seccao("Cópia de segurança", null,
```
por
```js
    c.d.emailsAtivos ? seccao("Remetente dos emails", botao("Editar", () => formRemetente(c), "btn--linha"),
      h("dl", { class: "ficha painel__corpo" }, [
        ["Designação legal", r.designacao], ["NIF", r.nif], ["Morada", r.morada],
        ["Assina", [r.assina_nome, r.assina_cargo].filter(Boolean).join(", ")], ["Telefone", r.telefone], ["Site", r.website],
      ].map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v || h("span", { class: "nota" }, "Por preencher"))))),
      h("p", { class: "painel__rodape nota" }, r.designacao && r.nif
        ? "O email sai da caixa definida no Supabase (segredo MS_MAILBOX)."
        : "Sem a designação e o NIF o painel não envia emails: vão no rodapé de todos.")) : null,
    seccao("Cópia de segurança", null,
```

- [ ] **Step 5: Escrever `js/emails.js`**

```js
// Emails comerciais: histórico, modelos e o ecrã de envio. O HTML do email é montado no servidor
// (supabase/functions/enviar-email); aqui escreve-se o conteúdo e vê-se a pré-visualização.
import * as L from "./logic.js";
import { h, botao, formulario, confirmar, tabela } from "./ui.js";
import { cabecalho, seccao, tabelaEmails, EMAIL } from "./views.js";

const achar = (lista, id) => lista.find((x) => x.id === id);
const porNome = (a, b) => a.nome.localeCompare(b.nome, "pt");
const novoRascunho = () => ({ contacto_id: "", proposta_id: "", modelo_id: "", assunto: "", corpo: "", botao_texto: "", botao_url: "", chave: crypto.randomUUID() });
const inativo = () => [cabecalho("Emails"), h("section", { class: "painel" },
  h("p", { class: "vazio" }, "Os emails ainda não estão ativos na base de dados. Cole o ficheiro sql/emails.sql no SQL Editor do Supabase, carregue em Run e recarregue esta página."))];

/* ---------- modelos ---------- */

const CAMPOS_MODELO = [
  { nome: "nome", rotulo: "Nome do modelo", obrigatorio: true, largo: true },
  { nome: "assunto", rotulo: "Assunto", obrigatorio: true, largo: true },
  { nome: "corpo", rotulo: "Texto", tipo: "textarea", linhas: 10, obrigatorio: true,
    ajuda: "Podes usar {{contacto}}, {{cliente}}, {{proposta}}, {{valor}} e {{proximo_passo}}: são trocados pelos dados reais ao escrever o email." },
  { nome: "botao_texto", rotulo: "Texto do botão (opcional)" },
  { nome: "botao_url", rotulo: "Endereço do botão (https, opcional)", tipo: "url" },
];

/** Sem `modelo.id` cria um modelo novo (também serve para guardar o email em preparação como modelo). */
export function formModelo(c, modelo) {
  formulario({
    titulo: modelo?.id ? "Editar modelo" : "Novo modelo",
    valores: modelo,
    campos: CAMPOS_MODELO,
    guardar: (dados) => c.acoes.guardar("modelos", dados, modelo?.id),
    apagar: modelo?.id && (() => c.acoes.apagar("modelos", modelo.id, `Apagar o modelo "${modelo.nome}"?`)),
  });
}

/* ---------- a página Emails: enviados e modelos ---------- */

export function emails(c) {
  if (!c.d.emailsAtivos) return inativo();
  const corpo = h("div", null);
  const contagem = h("span", { class: "total" });
  const desenhar = () => {
    const procura = (c.estado.procuraEmail || "").toLowerCase();
    const lista = [...c.d.emails].sort((a, b) => b.criado_em.localeCompare(a.criado_em)).filter((e) => {
      if (c.estado.filtroEmail && L.estadoEmail(e) !== c.estado.filtroEmail) return false;
      return !procura || [e.para, e.para_nome, e.assunto, achar(c.d.clientes, e.cliente_id)?.nome].join(" ").toLowerCase().includes(procura);
    });
    contagem.textContent = lista.length === 1 ? "1 email" : `${lista.length} emails`;
    corpo.replaceChildren(tabelaEmails(c, lista, c.d.emails.length ? "Nenhum email corresponde à procura." : "Ainda não enviaste nenhum email."));
  };
  desenhar();

  const usar = (m) => {
    c.estado.rascunho = { ...novoRascunho(), modelo_id: m.id, assunto: m.assunto, corpo: m.corpo, botao_texto: m.botao_texto || "", botao_url: m.botao_url || "" };
    c.acoes.ir("/emails/novo");
  };
  return [
    cabecalho("Emails", botao("Novo email", () => { c.estado.rascunho = null; c.acoes.ir("/emails/novo"); }, "btn--cheio")),
    h("section", { class: "painel" },
      h("header", { class: "painel__topo" }, h("h2", null, "Enviados")),
      h("div", { class: "painel__barra" },
        h("input", { type: "search", placeholder: "Procurar por destinatário, cliente ou assunto", "aria-label": "Procurar emails", value: c.estado.procuraEmail || "",
          oninput: (e) => { c.estado.procuraEmail = e.target.value; desenhar(); } }),
        h("select", { "aria-label": "Filtrar por estado", onchange: (e) => { c.estado.filtroEmail = e.target.value; desenhar(); } },
          [["", "Todos os estados"], ...Object.entries(EMAIL)].map(([v, t]) => h("option", { value: v, selected: v === (c.estado.filtroEmail || "") }, t))),
        contagem),
      corpo),
    seccao("Modelos", botao("Novo modelo", () => formModelo(c), "btn--linha"),
      tabela([{ titulo: "Modelo" }, { titulo: "Assunto" }, { titulo: "" }],
        [...c.d.modelos].sort(porNome).map((m) => ({ celulas: [
          botao(m.nome, () => formModelo(c, m), "btn--texto btn--item"),
          m.assunto,
          botao("Usar", () => usar(m), "btn--linha"),
        ] })), "Ainda não tens modelos. Escreve um email e guarda-o como modelo, ou cria um aqui.")),
  ];
}

/* ---------- um email enviado ---------- */

function detalheEmail(c, id) {
  const e = achar(c.d.emails, id);
  if (!e) return [cabecalho("Email não encontrado"), h("p", null, h("a", { href: "/emails" }, "Voltar aos emails"))];
  const estado = L.estadoEmail(e);
  const cliente = achar(c.d.clientes, e.cliente_id);
  const quando = new Date(e.criado_em).toLocaleString("pt-PT", { dateStyle: "long", timeStyle: "short" });
  const linhas = [
    ["Para", `${e.para_nome ? `${e.para_nome} ` : ""}<${e.para}>`],
    ["Cliente", cliente && h("a", { href: `/clientes/${cliente.id}` }, cliente.nome)],
    ["Estado", h("span", { class: `estado estado--${estado}` }, EMAIL[estado])],
    ["Data", quando],
    ["Erro", e.estado === "falhou" ? e.erro : null],
  ].filter(([, v]) => v);
  return [
    h("p", { class: "voltar" }, h("a", { href: "/emails" }, "← Emails")),
    cabecalho(e.assunto),
    h("section", { class: "painel" },
      h("dl", { class: "ficha painel__corpo" }, linhas.map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v)))),
      estado === "por_confirmar" ? h("p", { class: "painel__rodape nota" }, "A Microsoft não confirmou este envio. Vê os Itens Enviados do Outlook para saber se saiu.") : null),
    h("section", { class: "painel" },
      h("div", { class: "painel__corpo" },
        h("p", { class: "email__texto" }, e.corpo),
        e.botao_texto ? h("p", { class: "nota" }, `Botão: ${e.botao_texto} → ${e.botao_url}`) : null)),
  ];
}

/* ---------- escrever e enviar ---------- */

export const paginaEmail = (c, id) => (id === "novo" ? novoEmail(c) : detalheEmail(c, id));

function novoEmail(c) {
  if (!c.d.emailsAtivos) return inativo();
  // o rascunho vive em c.estado: sobrevive a redesenhos (por exemplo ao guardar um modelo)
  const r = (c.estado.rascunho ||= novoRascunho());
  if (c.estado.contactoInicial) {
    Object.assign(r, { contacto_id: c.estado.contactoInicial, proposta_id: "" });
    c.estado.contactoInicial = null;
  }
  let de = ""; // a caixa de onde sai, dita pelo servidor na pré-visualização
  let ultimoHtml = "";
  let tempo;
  let versao = 0;

  const contactoAtual = () => achar(c.d.contactos, r.contacto_id);
  const clienteAtual = () => achar(c.d.clientes, contactoAtual()?.cliente_id);
  const bloqueio = (k) => (!k.email ? "sem email" : k.nao_contactar ? "não contactar" : "");
  const valores = () => {
    const proposta = achar(c.d.propostas, r.proposta_id);
    return { contacto: contactoAtual()?.nome, cliente: clienteAtual()?.nome, proposta: proposta?.titulo, valor: proposta && L.valorParaEmail(proposta), proximo_passo: proposta?.proximo_passo };
  };
  const remetenteOk = Boolean(c.d.remetente?.designacao && c.d.remetente?.nif);

  const campo = (rotulo, nome, controlo, ajuda, largo = true) =>
    h("div", { class: `campo${largo ? " campo--largo" : ""}` }, h("label", { for: `email-${nome}` }, rotulo), controlo, ajuda && h("small", null, ajuda));

  const contactos = h("select", { id: "email-contacto" },
    h("option", { value: "" }, "Escolhe um contacto"),
    [...c.d.clientes].sort(porNome).map((cl) => {
      const ks = c.d.contactos.filter((k) => k.cliente_id === cl.id);
      return ks.length ? h("optgroup", { label: cl.nome }, ks.map((k) =>
        h("option", { value: k.id, disabled: Boolean(bloqueio(k)), selected: k.id === r.contacto_id },
          `${k.nome}${k.email ? ` <${k.email}>` : ""}${bloqueio(k) ? ` (${bloqueio(k)})` : ""}`))) : null;
    }));
  const propostas = h("select", { id: "email-proposta" });
  const modelos = h("select", { id: "email-modelo", disabled: !c.d.modelos.length },
    h("option", { value: "" }, c.d.modelos.length ? "Em branco" : "Ainda não tens modelos"),
    [...c.d.modelos].sort(porNome).map((m) => h("option", { value: m.id, selected: m.id === r.modelo_id }, m.nome)));
  const assunto = h("input", { id: "email-assunto", value: r.assunto, maxLength: 150, autocomplete: "off" });
  const corpo = h("textarea", { id: "email-corpo", rows: 14, value: r.corpo, maxLength: 5000 });
  const botaoTexto = h("input", { id: "email-botao-texto", value: r.botao_texto, maxLength: 40, autocomplete: "off" });
  const botaoUrl = h("input", { id: "email-botao-url", type: "url", value: r.botao_url, placeholder: "https://" });

  const aviso = h("p", { class: "nota" });
  const falta = h("p", { class: "erro", role: "alert" });
  const erro = h("p", { class: "erro", role: "alert" });
  const semRemetente = h("p", { class: "nota" }, remetenteOk ? null : [
    "Preenche a designação e o NIF em ", h("a", { href: "/definicoes" }, "Definições"), " (Remetente dos emails) para poder enviar."]);
  const mensagemPrevisao = h("p", { class: "nota painel__corpo" }, "A pré-visualização aparece quando escolheres o contacto e escreveres o assunto e o texto.");
  const moldura = h("iframe", { class: "previsao", title: "Pré-visualização do email", sandbox: "allow-scripts", src: "/previsao.html", onload: () => mostrar() });
  const enviar = botao("Enviar", () => submeter("enviar"), "btn--cheio");
  const teste = botao("Enviar teste para mim", () => submeter("teste"), "btn--linha");

  const ler = () => { r.assunto = assunto.value; r.corpo = corpo.value; r.botao_texto = botaoTexto.value; r.botao_url = botaoUrl.value; };
  const escrever = () => { assunto.value = r.assunto; corpo.value = r.corpo; botaoTexto.value = r.botao_texto; botaoUrl.value = r.botao_url; };
  /** Troca os {{campos}} que já se conseguem preencher pelo texto real. O que não se consegue fica visível e impede o envio. */
  const preencher = () => {
    ler();
    for (const k of ["assunto", "corpo", "botao_texto"]) r[k] = L.preencherVariaveis(r[k], valores());
    escrever();
  };
  const opcoesPropostas = () => {
    const cliente = clienteAtual();
    const lista = cliente ? c.d.propostas.filter((p) => achar(c.d.projetos, p.projeto_id)?.cliente_id === cliente.id) : [];
    propostas.replaceChildren(
      h("option", { value: "" }, cliente ? (lista.length ? "Sem proposta" : "Este cliente não tem propostas") : "Escolhe primeiro o contacto"),
      ...lista.map((p) => h("option", { value: p.id, selected: p.id === r.proposta_id }, p.titulo)));
    propostas.disabled = !lista.length;
  };
  const estado = () => {
    ler();
    const k = contactoAtual();
    const cl = clienteAtual();
    const emFalta = L.variaveisEmFalta(r.assunto, r.corpo, r.botao_texto, r.botao_url);
    falta.textContent = emFalta.length ? `Faltam preencher: ${emFalta.join(", ")}. Troca-os pelo texto real antes de enviar.` : "";
    aviso.textContent = !k || !cl || cl.entidade === "empresa" ? ""
      : cl.entidade === "individual"
        ? "Este cliente é uma pessoa singular. Em geral, o envio de emails comerciais a pessoas singulares exige consentimento prévio: confirma a base legal antes de enviar."
        : "O tipo deste cliente (empresa ou pessoa singular) ainda não está definido. Define-o na ficha do cliente e confirma a base legal antes de enviar.";
    enviar.disabled = teste.disabled = !(k && r.assunto.trim() && r.corpo.trim() && !emFalta.length && remetenteOk);
  };

  const mostrar = () => { if (ultimoHtml) moldura.contentWindow?.postMessage({ html: ultimoHtml }, "*"); };
  const pedido = () => ({ contacto_id: r.contacto_id, proposta_id: r.proposta_id || null, assunto: r.assunto, corpo: r.corpo, botao_texto: r.botao_texto || null, botao_url: r.botao_url || null });
  const previsao = () => {
    clearTimeout(tempo);
    tempo = setTimeout(async () => {
      if (!moldura.isConnected) return; // já saíste desta página
      ler();
      if (!r.contacto_id || !r.assunto.trim() || !r.corpo.trim()) return;
      const minha = ++versao;
      try {
        const resposta = await c.acoes.previsualizarEmail(pedido());
        if (minha !== versao) return;
        de = resposta.de || de;
        ultimoHtml = resposta.html;
        mensagemPrevisao.textContent = "";
        mostrar();
      } catch (falha) {
        if (minha === versao) mensagemPrevisao.textContent = falha.message;
      }
    }, 500);
  };

  async function submeter(acao) {
    ler();
    erro.textContent = "";
    const k = contactoAtual();
    if (acao === "enviar" && !(await confirmar(`Enviar a ${k.nome} <${k.email}>${de ? ` a partir de ${de}` : ""}? Não se pode anular.`, "Enviar"))) return;
    enviar.disabled = teste.disabled = true;
    try {
      if (acao === "teste") {
        const resposta = await c.acoes.enviarTeste(pedido());
        c.acoes.avisar(`Teste enviado para ${resposta.para}`);
      } else {
        await c.acoes.enviarEmail({ ...pedido(), chave: r.chave });
        c.estado.rascunho = null;
        c.acoes.avisar("Email enviado");
        c.acoes.ir("/emails");
        return;
      }
    } catch (falha) {
      erro.textContent = falha.message;
      if (acao === "enviar") r.chave = crypto.randomUUID(); // uma nova tentativa é um novo envio
    }
    estado();
  }

  contactos.addEventListener("change", () => { r.contacto_id = contactos.value; r.proposta_id = ""; opcoesPropostas(); preencher(); estado(); previsao(); });
  propostas.addEventListener("change", () => { r.proposta_id = propostas.value; preencher(); estado(); previsao(); });
  modelos.addEventListener("change", async () => {
    const m = achar(c.d.modelos, modelos.value);
    ler();
    if (m && (r.assunto.trim() || r.corpo.trim()) && !(await confirmar("Substituir o texto atual pelo do modelo?", "Substituir"))) {
      modelos.value = r.modelo_id;
      return;
    }
    r.modelo_id = modelos.value;
    if (m) Object.assign(r, { assunto: m.assunto, corpo: m.corpo, botao_texto: m.botao_texto || "", botao_url: m.botao_url || "" });
    preencher(); estado(); previsao();
  });
  for (const el of [assunto, corpo, botaoTexto, botaoUrl]) el.addEventListener("input", () => { estado(); previsao(); });

  const guardarComoModelo = () => {
    ler();
    const v = valores();
    formModelo(c, { assunto: L.paraModelo(r.assunto, v), corpo: L.paraModelo(r.corpo, v), botao_texto: L.paraModelo(r.botao_texto, v), botao_url: r.botao_url });
  };

  opcoesPropostas();
  if (r.contacto_id) preencher();
  estado();
  previsao();

  return [
    h("p", { class: "voltar" }, h("a", { href: "/emails" }, "← Emails")),
    cabecalho("Novo email"),
    h("div", { class: "compor" },
      h("section", { class: "painel" },
        h("div", { class: "painel__corpo campos" },
          campo("Para", "contacto", contactos),
          campo("Proposta (opcional)", "proposta", propostas, "Preenche {{proposta}}, {{valor}} e {{proximo_passo}}.", false),
          campo("Modelo (opcional)", "modelo", modelos, "Mudar o contacto depois de preencher não altera o texto já escrito.", false),
          campo("Assunto", "assunto", assunto),
          campo("Texto", "corpo", corpo, "Parágrafos separados por uma linha em branco."),
          campo("Texto do botão (opcional)", "botao-texto", botaoTexto, null, false),
          campo("Endereço do botão (https)", "botao-url", botaoUrl, null, false),
          h("div", { class: "campo campo--largo" }, aviso, falta, semRemetente, erro)),
        h("footer", { class: "painel__rodape" },
          enviar, teste, botao("Guardar como modelo", guardarComoModelo, "btn--linha"),
          h("span", { class: "folga" }),
          botao("Limpar", () => { c.estado.rascunho = null; c.acoes.desenhar(); }, "btn--texto"))),
      h("section", { class: "painel" },
        h("header", { class: "painel__topo" }, h("h2", null, "Pré-visualização")),
        mensagemPrevisao, moldura)),
  ];
}
```

Já confirmado contra o código: `c.estado`, `c.acoes.guardar(tabela, valores, id)`, `c.acoes.apagar(tabela, id, pergunta)`, `c.acoes.desenhar()` e `c.acoes.avisar(texto)` existem em `js/app.js` (`contexto()` e `acoes`); `formulario({ titulo, campos, valores, guardar, apagar })`, `confirmar(texto, acao)`, `botao(texto, onclick, classe)` e `tabela(colunas, linhas, vazio)` vêm de `js/ui.js`; `cabecalho(titulo, ...acoes)` vem de `js/views.js`. Falta confirmar só as classes CSS `.voltar`, `.nota`, `.erro`, `.total`, `.folga` e `.vazio` (`grep -n "\.voltar\|\.nota\|\.erro\|\.total\|\.folga\|\.vazio" css/painel.css`): para cada uma que não exista, usar a equivalente que o painel já tem (por exemplo a que o `login` usa para erros) e só acrescentar CSS novo se não houver nenhuma.

- [ ] **Step 6: `js/app.js`: menu, vistas e rota**

Ler o ficheiro. Depois de `import { analise } from "./analise.js";` acrescentar:

```js
import { emails, paginaEmail } from "./emails.js";
```

Substituir a linha `const ECRAS = { … };` por:

```js
const ECRAS = { inicio: "Início", clientes: "Clientes", propostas: "Propostas", emails: "Emails", pagamentos: "Pagamentos", custos: "Custos", analise: "Análise", metas: "Metas", definicoes: "Definições" };
```

Substituir `const VISTAS = { ...V, custos, analise };` por:

```js
const VISTAS = { ...V, custos, analise, emails };
```

Em `desenhar()`, substituir

```js
  const conteudo = nome === "clientes" && id ? V.cliente(c, id) : VISTAS[nome](c);
```
por
```js
  const conteudo = nome === "clientes" && id ? V.cliente(c, id) : nome === "emails" && id ? paginaEmail(c, id) : VISTAS[nome](c);
```

- [ ] **Step 7: Verificar no navegador (demonstração), em ecrã largo e no telemóvel**

Com o `servidor.py` a correr (Task 6), abrir `http://localhost:8123/emails?demo` (recarga forçada primeiro). Verificar, e corrigir o código se algo falhar:

1. Menu: "Emails" aparece entre Propostas e Pagamentos e fica ativo em `/emails`. Sem erros na consola (`read_console_messages`).
2. **Emails:** tabela "Enviados" com 1 linha (Rita Exemplo, estado "Enviado" a preto); filtro e pesquisa funcionam; tabela "Modelos" com o modelo de exemplo e botão "Usar".
3. **Novo email** (botão): o seletor "Para" mostra os clientes com os contactos; Paulo Exemplo (clínica) aparece **desativado** com "(não contactar)". Escolher Rita Exemplo: a lista de propostas passa a ter "Website novo" e "Parceria contínua". O botão Enviar continua desativado (falta assunto e texto).
4. Escolher o modelo de exemplo, depois a proposta "Website novo": o assunto passa a "Website novo: alguma dúvida?", o corpo fica com "Olá Rita Exemplo", a proposta e o valor ("3 200,00 € + IVA") e `{{proximo_passo}}` **continua visível**, com o aviso a vermelho "Faltam preencher: {{proximo_passo}}…". Apagar essa linha no texto: o aviso desaparece e Enviar ativa-se.
5. A pré-visualização (à direita no ecrã largo) mostra o email desenhado, ao fim de ~0,5 s, com os estilos aplicados.
6. Escolher um cliente do tipo pessoa singular (Quinta Fictícia, contacto Marta Exemplo): aparece o aviso sobre consentimento.
7. "Guardar como modelo": o diálogo abre com o assunto e o corpo já com `{{contacto}}`, `{{proposta}}`, `{{valor}}` no lugar dos nomes reais; guardar e confirmar que o rascunho (o que estava escrito) **não se perdeu** depois do redesenho.
8. "Enviar teste para mim": aviso "Teste enviado para demonstracao@localhost". "Enviar": pede confirmação com o nome, o email e "a partir de geral@insightorylab.com"; ao confirmar, volta a `/emails` com 2 linhas e o aviso "Email enviado". Clicar na linha nova: `/emails/<id>` mostra os dados e o texto.
9. **Ficha do cliente** (`/clientes/c1?demo`): painel "Emails" com o histórico e botão "Escrever email" que abre o ecrã já com o contacto escolhido. Editar o contacto: o interruptor "Não contactar por email" existe; editar o cliente: o campo "Tipo" existe.
10. **Definições:** painel "Remetente dos emails" com os dados da demonstração e botão "Editar"; abrir, esvaziar a designação, guardar: o painel mostra "Por preencher" e a nota de aviso; no ecrã de envio, "Enviar" fica desativado e aparece a ligação para Definições.
11. **Telemóvel** (`resize_window` preset `mobile`, depois recarregar): o ecrã de envio fica numa só coluna, com a pré-visualização **por baixo** do formulário e sem scroll horizontal; as tabelas passam a blocos. Repor `desktop` no fim.

Tirar capturas do ecrã de envio (largo e telemóvel) e do email na pré-visualização para mostrar ao utilizador.

- [ ] **Step 8: Verificação de design do ecrã**

Correr o detetor do Impeccable na pasta do painel e resolver o que for relevante:

Run: `cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && ~/.claude/skills/impeccable/scripts/impeccable detect --json --scope layout`
Expected: sem achados novos nas páginas de emails; se o detetor apontar espaçamentos fora da escala de 4 ou cartões a mais, corrigir no CSS novo (não no resto do painel). Se o comando não existir com estes argumentos, correr `~/.claude/skills/impeccable/scripts/impeccable --help` e usar o equivalente, ou dizer ao utilizador que esta verificação não correu.

- [ ] **Step 9: Checkpoint (sem commit)**

Run: `node --test tests/*.test.mjs && bash tests/rls.sh && git -C "/Users/gustavohenriques/Desktop/ISLAB Painel" status --short`
Expected: testes verdes; o `git status` lista só os ficheiros desta funcionalidade (`js/`, `css/`, `sql/`, `supabase/`, `tests/`, `previsao.html`, `docs/`, `README.md` ainda por tocar). Não fazer commit.

---

### Task 9: README, acertos à spec e verificação final

**Files:**
- Modify: `README.md`
- Modify: `docs/superpowers/specs/2026-12-08-emails-comerciais-design.md`

- [ ] **Step 1: README: passo 9 e testes**

Ler o ficheiro. Depois do passo 8 (a linha que começa `8. **Custos**`), acrescentar (o bloco abaixo é o texto a inserir, em Markdown):

````markdown
9. **Emails** (página Emails). São três coisas: a base de dados, a ligação à tua caixa Microsoft 365 e a função que envia.

   **a) Base de dados.** No SQL Editor, colar `sql/emails.sql` e **Run**. Sem este passo, o resto do painel funciona e a página Emails avisa que não está ativa.

   **b) Aplicação no Entra** (precisas de ser administrador do Microsoft 365; entra.microsoft.com):
   1. *Aplicações → Registos de aplicações → Novo registo.* Nome "Painel Insightory", só esta organização. Guarda o **ID da aplicação (cliente)** e o **ID do diretório (tenant)**.
   2. *Certificados e segredos → Novo segredo do cliente* (validade de 24 meses). Copia já o **Valor**: só aparece uma vez. **Marca no calendário a data de expiração**: quando expirar, os envios falham.
   3. **Não** adiciones nem consintas a permissão `Mail.Send` em *Permissões de API*. Uma permissão dada no Entra vale para todas as caixas da empresa e anula a restrição do passo seguinte (a Microsoft pede para remover as permissões a nível da organização quando se usa RBAC para aplicações).
   4. Em *Aplicações empresariais*, abre "Painel Insightory" e copia o **ID do objeto**. É diferente do ID do registo: a Microsoft avisa para não usar os IDs da página de registos.

   **c) Restringir à caixa geral@** ([documentação da Microsoft](https://learn.microsoft.com/en-gb/exchange/permissions-exo/application-rbac)). No PowerShell, com o módulo `ExchangeOnlineManagement` (`Install-Module ExchangeOnlineManagement`; no Mac, PowerShell instala-se com `brew install powershell`) e o papel *Organization Management*:

   ```powershell
   Connect-ExchangeOnline
   New-ServicePrincipal -AppId <ID da aplicação (cliente)> -ObjectId <ID do objeto da aplicação empresarial> -DisplayName "Painel Insightory"
   New-ManagementScope -Name "Caixa geral" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'geral@insightorylab.com'"
   New-ManagementRoleAssignment -App "Painel Insightory" -Role "Application Mail.Send" -CustomResourceScope "Caixa geral"
   ```

   A documentação da Microsoft não traz um exemplo para uma só caixa: o filtro acima é nosso. Se o Exchange o recusar, usar `"Alias -eq 'geral'"`. **O que prova que ficou certo** é o teste seguinte, que tem de dar `InScope` verdadeiro para a geral@ e falso para qualquer outra caixa:

   ```powershell
   Test-ServicePrincipalAuthorization -Identity "Painel Insightory" -Resource geral@insightorylab.com | Format-Table
   Test-ServicePrincipalAuthorization -Identity "Painel Insightory" -Resource <outra caixa da empresa> | Format-Table
   ```

   As alterações de permissões podem demorar entre 30 minutos e 2 horas a aplicar-se (o teste não depende dessa espera).

   **d) A função.** No Supabase (projeto Website HS), *Edge Functions → Secrets*, criar os quatro segredos: `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET` e `MS_MAILBOX` (`geral@insightorylab.com`). Depois, num terminal, nesta pasta:

   ```bash
   supabase login
   supabase functions deploy enviar-email --project-ref lbqlekwqylwaasleedgj --no-verify-jwt
   ```

   O `--no-verify-jwt` é de propósito: a função verifica por si a sessão e se quem pede é admin.

   **e) Dados do remetente.** Em *Definições → Remetente dos emails*, preencher a designação legal e o NIF (obrigatórios: vão no rodapé de todos os emails) e, se quiseres, a morada, quem assina, o telefone e o site.

   **f) Prova final.** Em *Emails → Novo email*, escolher um contacto, escrever um assunto e um texto e carregar em **Enviar teste para mim**. Confirmar no Outlook (computador e telemóvel) que o email chegou, que o logótipo aparece e que ficou nos Itens Enviados da geral@.

   O painel guarda cada envio na ficha do cliente. "Enviado" quer dizer "entregue ao Outlook para envio": a Microsoft não confirma a entrega, e se o endereço não existir o aviso de devolução chega à caixa geral@. Um contacto marcado "Não contactar" nunca recebe emails.
````

No fim do ficheiro, na secção `## Testes`, substituir o primeiro bloco

```bash
node --test tests/logic.test.mjs
```
por
```bash
node --test tests/*.test.mjs
```

e acrescentar, depois da frase "O segundo precisa do Postgres instalado (Homebrew) e testa as regras de acesso num servidor temporário.", a frase: `Os testes dos emails (render, Graph e fluxo da função) correm em Node com a Microsoft e a base de dados simuladas: o primeiro envio real só se pode provar no passo 9f.`

- [ ] **Step 2: Acertos à spec**

Ler `docs/superpowers/specs/2026-12-08-emails-comerciais-design.md` e fazer sete substituições:

1. Em "Em cada pedido", o ponto 1:
   `1. Exige sessão (`verify_jwt`) e confirma `painel_is_admin()`. As leituras (contacto, cliente, remetente) fazem-se **com a sessão de quem pediu**, para que as regras de acesso se apliquem.`
   passa a:
   `1. Exige sessão: a função verifica o token com `auth.getUser` e confirma `painel_is_admin()`. O `verify_jwt` do gateway fica desligado (`supabase/config.toml`) para o pedido de verificação CORS do navegador, que não leva sessão, ser sempre tratado pela função. As leituras (contacto, proposta, remetente) fazem-se **com a sessão de quem pediu**, para que as regras de acesso se apliquem.`

2. Em "Ecrãs → Emails → Enviados", a frase `Clicar numa linha mostra o email tal como saiu.` passa a `Clicar numa linha mostra o que foi enviado (assunto, texto e botão) e o estado.`

3. Na descrição de `pre-visualizar`, a frase `**`pre-visualizar`:** devolve o HTML pronto, com o logótipo como `data:` URI para o browser o mostrar.` passa a `**`pre-visualizar`:** devolve `{html, de}`: o HTML pronto, com o logótipo como `data:` URI para o browser o mostrar, e a caixa de envio (`de`) para o ecrã a mostrar na confirmação.`

4. Na linha das variáveis (ponto 5 de "Novo email"), `"1.200,00 € + 150,00 €/mês + IVA"` passa a `"1 200,00 € + 150,00 €/mês + IVA"` (o mesmo formato de euros do resto do painel, com espaço de não quebra como separador de milhares).

5. Na secção "Função `enviar-email`", a frase `Código em `supabase/functions/enviar-email/` do repositório do painel: `index.ts` (pedido, autenticação, Graph), `render.js` (HTML e validações, JavaScript puro para ser testado em Node), `logo.js` (logótipo branco do painel em base64, gerado por script).` passa a `Código em `supabase/functions/enviar-email/` do repositório do painel: `index.ts` (cola Deno: pedido, variáveis de ambiente, Supabase), `handler.js` (o fluxo de cada pedido, com as dependências injetadas), `render.js` (HTML e validações), `graph.js` (token e `sendMail` da Microsoft), `bd.js` (acesso à base de dados) e `logo.js` (logótipo branco do painel em base64, gerado por `gerar-logo.py`). Tudo menos `index.ts` e `bd.js` é JavaScript puro, testado em Node com fakes.`

6. Em "Passos do utilizador depois de construído", o passo 3: acrescentar `--no-verify-jwt` ao comando (`supabase functions deploy enviar-email --project-ref lbqlekwqylwaasleedgj --no-verify-jwt`).

7. Em "Testes", a primeira linha: `estado dos contactos para o seletor` passa a `estado do email (a enviar, por confirmar) e a conversão do texto em modelo`.

- [ ] **Step 3: Verificação final**

Run: `cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && node --test tests/*.test.mjs && bash tests/rls.sh`
Expected: todos os testes passam (os de `logic`, `email-render`, `email-graph`, `email-handler`) e `RLS: todos os testes passaram`.

Run: `cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && grep -rnE "MS_CLIENT_SECRET *=|client_secret *: *\"[^\"]|sb_secret|service_role *=|eyJ[A-Za-z0-9_-]{20,}" --include=*.js --include=*.ts --include=*.toml --include=*.md --include=*.sql --include=*.html . | grep -v "^./js/vendor/" | grep -v "^./.git/"`
Expected: sem resultados (nenhum segredo ou chave no código; a única chave presente em `js/config.js` é a publishable, que já lá estava e não coincide com estes padrões).

Run: `cd "/Users/gustavohenriques/Desktop/ISLAB Painel" && git status --short`
Expected: aparecem só os ficheiros da funcionalidade e os docs. Não fazer commit nem push.

- [ ] **Step 4: Repor o ambiente**

Parar o servidor local (`servidor.py`) e repor a janela do navegador para `desktop` se ainda estiver em `mobile`.

- [ ] **Step 5: Relatório ao utilizador**

Dizer, em português e sem hedging: o que está feito e testado (lista), o que **não** pôde ser provado aqui (o primeiro envio real, o deploy e o registo no Entra: precisam do utilizador), os cinco passos do utilizador pela ordem do README (SQL, Entra, restrição à caixa, segredos e deploy, remetente e envio de teste), a nota de que o filtro `PrimarySmtpAddress` não vem da página da Microsoft e é o `Test-ServicePrincipalAuthorization` que o prova, e que nada foi commitado (esperar por «publica main»).
