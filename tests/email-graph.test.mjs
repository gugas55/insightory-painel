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

// O `detalhe` vai para o registo na base de dados: nunca pode repetir o tenant, o cliente, o segredo nem a caixa.
const VALORES = { tenant: "tenant-oculto-7", cliente: "cliente-oculto-7", segredo: "segredo-oculto-7", caixa: "caixa.oculta@exemplo.pt" };
const configOculta = (pedir) => config(pedir, VALORES);
const semValores = (texto) => {
  for (const valor of [...Object.values(VALORES), encodeURIComponent(VALORES.caixa)]) {
    assert.ok(!texto.includes(valor), `o detalhe repete "${valor}": ${texto}`);
  }
};

test("detalhe: a falha de rede no token não repete o tenant do endereço", async () => {
  const rede = new Error(`error sending request for url (https://login.microsoftonline.com/${VALORES.tenant}/oauth2/v2.0/token): connection refused`);
  const err = await criarGraph(configOculta(falso([rede]).pedir)).enviar(mensagem).catch((e) => e);
  assert.ok(err instanceof ErroGraph);
  assert.match(err.detalhe, /^rede: error sending request/);
  assert.match(err.detalhe, /\*\*\*/);
  semValores(err.detalhe);
});

test("detalhe: a falha de rede no sendMail não repete a caixa do endereço", async () => {
  const rede = new Error(`error sending request for url (https://graph.microsoft.com/v1.0/users/${encodeURIComponent(VALORES.caixa)}/sendMail), de ${VALORES.caixa}: timed out`);
  const err = await criarGraph(configOculta(falso([TOKEN, rede]).pedir)).enviar(mensagem).catch((e) => e);
  assert.ok(err instanceof ErroGraph);
  assert.match(err.detalhe, /^rede: error sending request/);
  assert.match(err.detalhe, /\*\*\*/);
  semValores(err.detalhe);
});

test("detalhe: o error_description do token (AADSTS700016) não repete o cliente nem o tenant", async () => {
  const descricao = `AADSTS700016: Application with identifier '${VALORES.cliente}' was not found in the directory '${VALORES.tenant}'.`;
  const err = await criarGraph(configOculta(falso([[400, { error: "unauthorized_client", error_description: descricao }]]).pedir)).enviar(mensagem).catch((e) => e);
  assert.ok(err instanceof ErroGraph);
  assert.match(err.detalhe, /^unauthorized_client: AADSTS700016: Application with identifier '\*\*\*' was not found in the directory '\*\*\*'\./);
  semValores(err.detalhe);
});

test("detalhe: a mensagem de erro do sendMail não repete a caixa, mesmo no limite dos 300 caracteres", async () => {
  // A caixa começa antes do corte e acaba depois: se o corte viesse primeiro, ficava um bocado dela à vista.
  const mensagemMa = `${"x".repeat(280)}${VALORES.caixa} não existe`;
  const err = await criarGraph(configOculta(falso([TOKEN, [404, { error: { code: "ErrorInvalidUser", message: mensagemMa } }]]).pedir)).enviar(mensagem).catch((e) => e);
  assert.ok(err instanceof ErroGraph);
  assert.match(err.detalhe, /^404 ErrorInvalidUser: x{280}\*\*\* não existe$/);
  semValores(err.detalhe);
  assert.ok(!err.detalhe.includes("caixa.o"), `ficou um bocado da caixa: ${err.detalhe}`);
});

test("enviar: os anexos seguem a seguir ao logótipo, como ficheiros normais", async () => {
  const { pedir, chamadas } = falso([TOKEN, [202]]);
  await criarGraph(config(pedir)).enviar({ ...mensagem, anexos: [{ nome: "Proposta.pdf", tipo: "application/pdf", base64: "JVBERg==" }] });
  const { attachments } = JSON.parse(chamadas[1].opcoes.body).message;
  assert.equal(attachments.length, 2);
  assert.deepEqual(attachments[1], {
    "@odata.type": "#microsoft.graph.fileAttachment", name: "Proposta.pdf", contentType: "application/pdf", contentBytes: "JVBERg==", isInline: false,
  });
});

test("enviar: as imagens do corpo seguem em linha, com cid:imagemN", async () => {
  const { pedir, chamadas } = falso([TOKEN, [202]]);
  await criarGraph(config(pedir)).enviar({ ...mensagem, imagens: [{ nome: "campanha.png", tipo: "image/png", base64: "iVBORw==" }] });
  const { attachments } = JSON.parse(chamadas[1].opcoes.body).message;
  assert.deepEqual(attachments[1], {
    "@odata.type": "#microsoft.graph.fileAttachment", name: "campanha.png", contentType: "image/png", contentBytes: "iVBORw==", isInline: true, contentId: "imagem1",
  });
});
