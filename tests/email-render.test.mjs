import test from "node:test";
import assert from "node:assert/strict";
import {
  validarConteudo, validarRemetente, montarHtml, escapar, ErroPedido, LIMITES, TEXTO_REMOCAO_PADRAO, MARCAS_EMAIL, validarAnexos, LIMITES_ANEXOS,
} from "../supabase/functions/enviar-email/render.js";
import { MARCAS, MARCA_PADRAO } from "../supabase/functions/enviar-email/logo.js";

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
  assert.deepEqual(c, { assunto: "Proposta", corpo: "a\nb", botao: { texto: "Ver", url: "https://exemplo.pt/" }, marca: "insightory" });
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

test("logo.js: um PNG leve por marca, as mesmas marcas que render.js aceita", () => {
  assert.deepEqual(Object.keys(MARCAS), MARCAS_EMAIL);
  assert.equal(MARCA_PADRAO, MARCAS_EMAIL[0]);
  for (const [chave, m] of Object.entries(MARCAS)) {
    const bytes = Buffer.from(m.base64, "base64");
    assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG", chave);
    assert.ok(bytes.length < 40_000, `${chave}: o PNG tem ${bytes.length} bytes`);
    assert.ok(m.largura > m.altura && m.altura >= 16, chave);
    assert.match(m.cor, /^#[0-9a-f]{6}$/i, chave);
  }
});

test("marca: por omissão Insightory.Lab; Hotel Solutions.Lab muda o cabeçalho e o botão; outra marca é recusada", () => {
  assert.equal(validarConteudo(bom()).marca, "insightory");
  const hs = validarConteudo(bom({ marca: "hotelsolutions", botao_texto: "Ver", botao_url: "https://exemplo.pt" }));
  const html = montarHtml(hs, remetente, { ...logo, nome: "Hotel Solutions.Lab", cor: "#1b365d" });
  assert.ok(html.includes('alt="Hotel Solutions.Lab"'));
  assert.equal((html.match(/background:#1b365d/g) || []).length, 2);
  assert.doesNotMatch(html, /background:#0b0c0f/);
  assert.throws(() => validarConteudo(bom({ marca: "outra" })), /marca/);
  const malicioso = montarHtml(validarConteudo(bom()), remetente, { ...logo, cor: "red;background:url(x)" });
  assert.ok(malicioso.includes("background:#0b0c0f"));
});

test("validarAnexos: tipo pela extensão, nome limpo, limites de quantidade e de tamanho", () => {
  assert.deepEqual(validarAnexos(undefined), []);
  const [a] = validarAnexos([{ nome: " pasta/Proposta.PDF ", base64: "JVBERi0=" }]);
  assert.equal(a.nome, "pasta_Proposta.PDF");
  assert.equal(a.tipo, "application/pdf");
  assert.equal(a.tamanho, 5);
  assert.throws(() => validarAnexos([{ nome: "virus.exe", base64: "AAAA" }]), /só se anexam/);
  assert.throws(() => validarAnexos([{ nome: "sem-extensao", base64: "AAAA" }]), /só se anexam/);
  assert.throws(() => validarAnexos([{ nome: "a.pdf", base64: "não é base64" }]), /não se conseguiu ler/);
  assert.throws(() => validarAnexos([{ nome: "a.pdf", base64: "" }]), /não se conseguiu ler/);
  assert.throws(() => validarAnexos(Array.from({ length: 6 }, (_, i) => ({ nome: `${i}.pdf`, base64: "AAAA" }))), /No máximo 5/);
  const grande = "A".repeat(Math.ceil((LIMITES_ANEXOS.total + 3) / 3) * 4);
  assert.throws(() => validarAnexos([{ nome: "grande.pdf", base64: grande }]), /passam de/);
  assert.throws(() => validarAnexos("x"), /não são válidos/);
});

test("montarHtml: cartão com cantos arredondados", () => {
  const html = montarHtml(validarConteudo(bom()), remetente, logo);
  assert.ok(html.includes("border-radius:12px;overflow:hidden"));
  assert.ok(html.includes("border-radius:12px 12px 0 0"));
  assert.ok(html.includes("border-radius:0 0 12px 12px"));
});

test("formatação: negrito, itálico, sublinhado, alinhamento e listas, sempre com o texto escapado", () => {
  const corpo = "Olá **Rita**, *importante* e __sublinhado__. 2*3*4 fica.\n\n[centro] Centrado\n\n[justificado]\nCom <b>tags</b> **<i>**\n\n- um **item**\n- dois\n\n[outro] fica literal";
  const html = montarHtml(validarConteudo(bom({ corpo })), remetente, logo);
  assert.ok(html.includes("Olá <strong>Rita</strong>, <em>importante</em> e <u>sublinhado</u>. 2*3*4 fica."));
  assert.ok(html.includes('<p style="margin:0 0 16px 0;text-align:center;">Centrado</p>'));
  assert.ok(html.includes('text-align:justify;">Com &lt;b&gt;tags&lt;/b&gt; <strong>&lt;i&gt;</strong></p>'));
  assert.ok(html.includes('<li style="margin:0 0 4px 0;">um <strong>item</strong></li><li style="margin:0 0 4px 0;">dois</li></ul>'));
  assert.ok(html.includes("[outro] fica literal"));
  assert.doesNotMatch(html, /<b>|<i>/);
});

test("validarImagens: PNG, JPG ou GIF, largura limitada à coluna, sem dados na pré-visualização", async () => {
  const { validarImagens, confirmarTamanhoTotal, LARGURA_IMAGEM } = await import("../supabase/functions/enviar-email/render.js");
  assert.deepEqual(validarImagens(undefined), []);
  const [grande, pequena] = validarImagens([{ nome: "Campanha.PNG", base64: "iVBORw==", largura: 1200 }, { nome: "selo.gif", base64: "R0lGOA==", largura: 120 }]);
  assert.equal(grande.tipo, "image/png");
  assert.equal(grande.largura, LARGURA_IMAGEM);
  assert.equal(pequena.largura, 120);
  assert.equal(validarImagens([{ nome: "a.jpg", base64: "AAAA" }])[0].largura, LARGURA_IMAGEM); // sem largura: a da coluna
  assert.throws(() => validarImagens([{ nome: "proposta.pdf", base64: "AAAA" }]), /PNG, JPG ou GIF/);
  assert.throws(() => validarImagens([{ nome: "a.png", base64: "" }]), /não se conseguiu ler/);
  assert.throws(() => validarImagens(Array.from({ length: 6 }, (_, i) => ({ nome: `${i}.png`, base64: "AAAA" }))), /No máximo 5/);
  assert.deepEqual(validarImagens([{ nome: "a.png", largura: 300 }], { semDados: true })[0], { nome: "a.png", tipo: "image/png", base64: "", tamanho: 0, largura: 300 });
  const metade = { tamanho: LIMITES_ANEXOS.total / 2 + 1 };
  assert.throws(() => confirmarTamanhoTotal([metade], [metade]), /Anexos e imagens passam/);
  assert.doesNotThrow(() => confirmarTamanhoTotal([metade], []));
});

test("montarHtml: imagens no fim do texto, ou onde está a marca [imagem N]", () => {
  const imagens = [{ src: "cid:imagem1", largura: 536, nome: "campanha.png" }, { src: "cid:imagem2", largura: 200, nome: "selo.png" }];
  const html = montarHtml({ assunto: "a", corpo: "Primeiro.\n\n[centro] [imagem 2]\n\nÚltimo.", imagens }, remetente, logo);
  const [i1, i2, primeiro, ultimo] = ["cid:imagem1", "cid:imagem2", "Primeiro.", "Último."].map((t) => html.indexOf(t));
  assert.ok(primeiro < i2 && i2 < ultimo, "a imagem 2 fica onde está a marca");
  assert.ok(ultimo < i1, "a imagem 1, sem marca, fica no fim do texto");
  assert.match(html, /<td align="center"><img src="cid:imagem2" width="200" alt="selo"/);
  assert.ok(!html.includes("[imagem"), "a marca não aparece no email");
  assert.throws(() => montarHtml({ assunto: "a", corpo: "[imagem 3]", imagens }, remetente, logo), /só tem 2 imagens/);
  assert.throws(() => montarHtml({ assunto: "a", corpo: "[imagem 1]" }, remetente, logo), /não tem imagens/);
  assert.ok(montarHtml({ assunto: "a", corpo: "Veja [imagem 1] aqui." , imagens }, remetente, logo).includes("Veja [imagem 1] aqui."), "a marca a meio de uma frase fica como texto");
});
