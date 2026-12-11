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
    logos: {
      insightory: { nome: "Insightory.Lab", cor: "#0b0c0f", base64: "AAAA", largura: 140, altura: 28 },
      hotelsolutions: { nome: "Hotel Solutions.Lab", cor: "#1b365d", base64: "BBBB", largura: 160, altura: 40 },
    },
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

  const hs = await corre(pedido({ acao: "teste", chave: undefined, marca: "hotelsolutions" }), deps);
  assert.equal(hs.estado, 200);
  assert.equal(enviados[1].logoBase64, "BBBB");
  assert.ok(enviados[1].html.includes('alt="Hotel Solutions.Lab"'));
  const outra = await corre(pedido({ acao: "teste", chave: undefined, marca: "outra" }), deps);
  assert.equal(outra.estado, 400);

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

test("enviar: anexos seguem para a Microsoft e só o nome e o tamanho ficam no registo", async () => {
  const { deps, enviados, emails } = criarDeps();
  const r = await corre(pedido({ anexos: [{ nome: "Proposta.pdf", base64: "JVBERi0=" }] }), deps);
  assert.equal(r.estado, 200);
  assert.deepEqual(enviados[0].anexos, [{ nome: "Proposta.pdf", tipo: "application/pdf", base64: "JVBERi0=", tamanho: 5 }]);
  assert.deepEqual(emails[0].anexos, [{ nome: "Proposta.pdf", tamanho: 5 }]);

  const sem = criarDeps();
  await corre(pedido(), sem.deps);
  assert.equal("anexos" in sem.emails[0], false); // sem anexos não se escreve a coluna

  const mau = criarDeps();
  const recusa = await corre(pedido({ anexos: [{ nome: "programa.exe", base64: "AAAA" }] }), mau.deps);
  assert.equal(recusa.estado, 400);
  assert.equal(mau.enviados.length + mau.emails.length, 0);
});

test("imagens: seguem em linha no envio, ficam no registo como imagens e a pré-visualização não precisa dos ficheiros", async () => {
  const { deps, emails, enviados } = criarDeps();
  const r = await corre(pedido({ corpo: "Olá.\n\n[imagem 1]", imagens: [{ nome: "campanha.png", base64: "iVBORw==", largura: 800 }] }), deps);
  assert.equal(r.estado, 200);
  assert.equal(enviados[0].imagens[0].base64, "iVBORw==");
  assert.match(enviados[0].html, /src="cid:imagem1" width="536"/);
  assert.deepEqual(emails[0].anexos, [{ nome: "campanha.png", tamanho: 4, imagem: true }]);

  const previa = await corre(pedido({ acao: "pre-visualizar", imagens: [{ nome: "campanha.png", largura: 300 }] }), criarDeps().deps);
  assert.equal(previa.estado, 200);
  assert.match(previa.json.html, /src="cid:imagem1" width="300"/);

  const semFicheiro = await corre(pedido({ imagens: [{ nome: "campanha.png", largura: 300 }] }), criarDeps().deps);
  assert.equal(semFicheiro.estado, 400);
});
