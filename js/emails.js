// Emails comerciais: histórico, modelos e o ecrã de envio. O HTML do email é montado no servidor
// (supabase/functions/enviar-email); aqui escreve-se o conteúdo e vê-se a pré-visualização.
import * as L from "./logic.js";
import { h, botao, confirmar, tabela } from "./ui.js";
import { cabecalho, seccao, tabelaEmails, EMAIL } from "./views.js";
import {
  validarConteudo, validarAnexos, validarImagens, confirmarTamanhoTotal, formatarTamanho, tamanhoBase64,
  TIPOS_ANEXO, TIPOS_IMAGEM, LIMITES_ANEXOS, LIMITES_IMAGENS, MARCA_ALINHAMENTO,
} from "../supabase/functions/enviar-email/render.js";

/** As marcas com cabeçalho próprio no email (os logótipos estão em supabase/functions/enviar-email/logo.js). */
const MARCAS_EMAIL = { insightory: "Insightory.Lab", hotelsolutions: "Hotel Solutions.Lab" };
const achar = (lista, id) => lista.find((x) => x.id === id);
const porNome = (a, b) => a.nome.localeCompare(b.nome, "pt");
const novoRascunho = () => ({ contacto_id: "", proposta_id: "", modelo_id: "", assunto: "", corpo: "", botao_texto: "", botao_url: "", marca: "insightory", anexos: [], imagens: [], chave: crypto.randomUUID() });
/** O rascunho que nasce de um modelo. As imagens vêm sem o conteúdo: o ecrã de envio vai buscá-lo ao depósito. */
const rascunhoDoModelo = (m) => ({
  ...novoRascunho(), modelo_id: m.id, assunto: m.assunto, corpo: m.corpo, botao_texto: m.botao_texto || "", botao_url: m.botao_url || "",
  marca: m.marca || "insightory", imagens: imagensDoModelo(m),
});
/** `doModelo`: ao trocar de modelo saem estas; as que juntaste à mão ficam. */
const imagensDoModelo = (m) => (m.imagens || []).map((i) => ({ ...i, doModelo: true }));
const inativo = () => [cabecalho("Emails"), h("section", { class: "painel" },
  h("p", { class: "vazio" }, "Os emails ainda não estão ativos na base de dados. Cole o ficheiro sql/emails.sql no SQL Editor do Supabase, carregue em Run e recarregue esta página."))];

/* ---------- pré-visualização ---------- */

/** O mesmo HTML que a função monta no servidor (render.js é partilhado), feito aqui para pré-visualizar sem contacto nem rede.
 *  Os {{campos}} ficam à vista; a validação é a mesma do servidor (assunto, tamanhos, botão). */
async function htmlLocal(c, conteudo, imagens = []) {
  const [R, Lg] = await Promise.all([import("../supabase/functions/enviar-email/render.js"), import("../supabase/functions/enviar-email/logo.js")]);
  const v = R.validarConteudo(conteudo, { permitirCampos: true });
  v.imagens = imagens.map((i) => ({ src: dadosImagem(i), largura: i.largura, nome: i.nome }));
  const marca = Lg.MARCAS[v.marca];
  return R.montarHtml(v, c.d.remetente, { ...marca, src: `data:image/png;base64,${marca.base64}` });
}

/* ---------- imagens no corpo do email ---------- */
// Cada imagem é {nome, base64, tamanho, largura} e, se já está guardada num modelo, {caminho}.
// No email ficam no fim do texto, ou onde estiver a marca [imagem N] (render.js).

const dadosImagem = (i) => `data:${TIPOS_IMAGEM[i.nome.split(".").pop().toLowerCase()] || "image/png"};base64,${i.base64}`;
/** A pré-visualização do servidor traz cid:imagemN; aqui trocam-se pelas imagens que o painel já tem. */
const comImagens = (html, imagens) => imagens.reduce((texto, i, n) => (i.base64 ? texto.replaceAll(`src="cid:imagem${n + 1}"`, `src="${dadosImagem(i)}"`) : texto), html);
/** A largura real, para o email não esticar uma imagem pequena. */
const larguraDe = (ficheiro) => createImageBitmap(ficheiro).then((b) => { const largura = b.width; b.close(); return largura; }).catch(() => undefined);
/** Vai buscar ao depósito o conteúdo das imagens que ainda não o têm (as de um modelo). Altera a lista. */
async function completarImagens(c, lista) {
  const faltam = lista.filter((i) => !i.base64 && i.caminho);
  if (!faltam.length) return;
  const lidas = await c.acoes.lerImagens(faltam);
  for (const l of lidas) Object.assign(lista.find((i) => i.caminho === l.caminho) || {}, { base64: l.base64 });
}

/* Reduzir para caber no email. Cada passo é [largura máxima, qualidade do JPG]; o primeiro aplica-se sempre ao juntar
 * (o dobro da coluna, para ficar nítida em ecrãs de alta resolução) e os seguintes só se anexos e imagens não couberem.
 * Reduz-se sempre a partir do ficheiro original, para não perder qualidade a cada passo. Os GIF ficam como estão (podem ser animados). */
const PASSOS = [[1072, 0.85], [1072, 0.72], [900, 0.68], [720, 0.62], [536, 0.58], [536, 0.45]];
const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const tipoDe = (nome) => TIPOS_IMAGEM[nome.split(".").pop().toLowerCase()] || "image/png";
const ehGif = (imagem) => tipoDe(imagem.nome) === "image/gif";
const transparente = (ctx, largura, altura) => {
  const { data } = ctx.getImageData(0, 0, largura, altura);
  for (let p = 3; p < data.length; p += 4) if (data[p] < 255) return true;
  return false;
};

async function reduzir(imagem, [larguraMax, qualidade]) {
  if (ehGif(imagem)) return { ...imagem, tamanho: tamanhoBase64(imagem.base64), largura: imagem.largura ?? await larguraDe(new Blob([bytes(imagem.base64)])) };
  const original = imagem.original || { nome: imagem.nome, base64: imagem.base64 };
  const fonte = await createImageBitmap(new Blob([bytes(original.base64)], { type: tipoDe(original.nome) }));
  const larguraOriginal = fonte.width;
  const escala = Math.min(1, larguraMax / larguraOriginal);
  const [largura, altura] = [Math.max(1, Math.round(fonte.width * escala)), Math.max(1, Math.round(fonte.height * escala))];
  const tela = Object.assign(document.createElement("canvas"), { width: largura, height: altura });
  const ctx = tela.getContext("2d");
  ctx.drawImage(fonte, 0, 0, largura, altura);
  fonte.close();
  const png = tipoDe(original.nome) === "image/png" && transparente(ctx, largura, altura); // com transparência fica PNG
  const blob = await new Promise((ok) => tela.toBlob(ok, png ? "image/png" : "image/jpeg", qualidade));
  const base64 = await lerFicheiro(blob);
  const tamanhoOriginal = tamanhoBase64(original.base64);
  // uma imagem já pequena e leve fica como veio
  if (escala === 1 && tamanhoOriginal <= tamanhoBase64(base64)) return { ...imagem, ...original, original, tamanho: tamanhoOriginal, largura: larguraOriginal };
  const nome = original.nome.replace(/\.[^.]+$/, "") + (png ? ".png" : ".jpg");
  // sem caminho: num modelo, a versão reduzida é guardada como ficheiro novo
  const { caminho, ...resto } = imagem;
  return { ...resto, nome, base64, tamanho: tamanhoBase64(base64), largura, original };
}

/** Se anexos e imagens passam do limite, reduz as imagens um passo de cada vez até caberem (ou até não dar mais). */
async function caberNoEmail(imagens, outros) {
  const total = () => [...outros, ...imagens].reduce((soma, f) => soma + (f.tamanho || 0), 0);
  for (const passo of PASSOS.slice(1)) {
    if (total() <= LIMITES_ANEXOS.total) return;
    for (let k = 0; k < imagens.length; k += 1) if (imagens[k].base64) imagens[k] = await reduzir(imagens[k], passo);
  }
}

const marcaImagem = (n) => `[imagem ${n}]`;
/** Ao remover a imagem n, a marca dela sai do texto e as das seguintes descem um número. */
const tirarMarca = (texto, n) => texto
  .replace(/\[imagem (\d+)\]/g, (marca, k) => (Number(k) === n ? "" : Number(k) > n ? marcaImagem(Number(k) - 1) : marca))
  .replace(/\n{3,}/g, "\n\n");

/** Põe a marca da imagem n onde está o cursor, num parágrafo só dela; se já estava noutro sítio, sai de lá. */
function porNoCursor(el, n) {
  const marca = marcaImagem(n);
  let cursor = el.selectionStart ?? el.value.length;
  const partes = el.value.split(marca);
  let texto = partes[0];
  for (let k = 1; k < partes.length; k += 1) {
    const onde = texto.length; // a marca antiga começava aqui: o cursor depois dela recua
    if (cursor >= onde + marca.length) cursor -= marca.length;
    else if (cursor > onde) cursor = onde;
    texto += partes[k];
  }
  const antes = texto.slice(0, cursor).replace(/[ \t]+$/, "");
  const depois = texto.slice(cursor).replace(/^[ \t]+/, "");
  const separar = (lado, fim) => (!lado ? "" : (fim ? /\n\n$/ : /^\n\n/).test(lado) ? "" : (fim ? /\n$/ : /^\n/).test(lado) ? "\n" : "\n\n");
  el.value = `${antes}${separar(antes, true)}${marca}${separar(depois, false)}${depois}`;
  const fim = antes.length + separar(antes, true).length + marca.length;
  el.setSelectionRange(fim, fim);
  el.focus();
  avisarMudanca(el);
}

/** O campo "Imagens": escolher ficheiros, pôr cada um no cursor do texto, remover. `lista` é alterada aqui;
 *  `outros()` são os anexos, que contam para o mesmo limite de tamanho. */
function campoImagens(lista, corpo, mudou, erro, outros = () => []) {
  const itens = h("ul", { class: "anexos" });
  const desenhar = () => itens.replaceChildren(...lista.map((i, n) => h("li", null,
    h("span", { class: "anexos__marca" }, marcaImagem(n + 1)),
    h("span", { class: "anexos__nome" }, i.nome),
    h("small", null, i.tamanho ? formatarTamanho(i.tamanho) : ""),
    h("button", { type: "button", class: "anexos__remover", title: "Põe a imagem no texto, onde está o cursor",
      onmousedown: (e) => e.preventDefault(), onclick: () => porNoCursor(corpo, n + 1) }, "Pôr no cursor"),
    h("button", { type: "button", class: "anexos__remover", "aria-label": `Remover ${i.nome}`,
      onclick: () => {
        lista.splice(n, 1);
        corpo.value = tirarMarca(corpo.value, n + 1);
        avisarMudanca(corpo);
        desenhar();
        mudou();
      } }, "Remover"))));
  const escolher = h("input", {
    type: "file", multiple: true, accept: Object.keys(TIPOS_IMAGEM).map((e) => `.${e}`).join(","), "aria-label": "Juntar imagens",
    onchange: async (e) => {
      const ficheiros = [...e.target.files];
      e.target.value = "";
      erro.textContent = "";
      try {
        validarImagens([...lista, ...ficheiros.map((f) => ({ nome: f.name }))], { semDados: true }); // tipo e quantidade, antes de ler
        const novas = await Promise.all(ficheiros.map(async (f) => reduzir({ nome: f.name, base64: await lerFicheiro(f) }, PASSOS[0])));
        const juntas = [...lista, ...novas];
        await caberNoEmail(juntas, outros());
        const validas = validarImagens(juntas);
        confirmarTamanhoTotal(outros(), validas);
        // as que já lá estavam guardam o caminho no depósito (se vieram de um modelo e não foram reduzidas)
        lista.splice(0, lista.length, ...validas.map(({ nome, base64, tamanho, largura }, k) => ({ ...juntas[k], nome, base64, tamanho, largura })));
      } catch (falha) {
        erro.textContent = falha.message;
      }
      desenhar();
      mudou();
    },
  });
  desenhar();
  return { elemento: h("div", null, escolher, itens), desenhar };
}
const AJUDA_IMAGENS = `PNG, JPG ou GIF, até ${LIMITES_IMAGENS.quantas}. Ficam no fim do texto; para pôr uma noutro sítio, deixa o cursor no texto e carrega em "Pôr no cursor". Se não couberem com os anexos em ${formatarTamanho(LIMITES_ANEXOS.total)}, são reduzidas automaticamente (os GIF não).`;

/** Enquanto o assunto ou o texto estão vazios, a pré-visualização mostra um exemplo no lugar deles:
 *  vê-se logo o cabeçalho, a assinatura e o rodapé, e o exemplo vai sendo trocado pelo que escreves. */
const EXEMPLO = { assunto: "Assunto do email", corpo: "O texto que escreveres aparece aqui.\n\nCada linha em branco começa um parágrafo novo." };
/** O que falta ou está errado no botão (null se não há botão ou está bem). As mesmas regras do servidor. */
const problemaBotao = (texto, url) => {
  if (!texto?.trim() && !url?.trim()) return null;
  try { validarConteudo({ assunto: "x", corpo: "x", botao_texto: texto, botao_url: url }, { permitirCampos: true }); return null; } catch (falha) { return falha.message; }
};
/** Na pré-visualização um botão a meio aparece na mesma (com um endereço de exemplo); o aviso fica junto aos campos. */
const comExemplo = (v) => ({
  ...v,
  assunto: v.assunto?.trim() ? v.assunto : EXEMPLO.assunto,
  corpo: v.corpo?.trim() ? v.corpo : EXEMPLO.corpo,
  ...(problemaBotao(v.botao_texto, v.botao_url) ? { botao_texto: v.botao_texto?.trim() || "Botão", botao_url: "https://exemplo.pt" } : {}),
});
const avisoBotao = () => h("p", { class: "erro campo campo--largo", role: "status" });
const lerFicheiro = (ficheiro) => new Promise((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result).split(",")[1] || "");
  leitor.onerror = () => falha(new Error(`"${ficheiro.name}" não se conseguiu ler.`));
  leitor.readAsDataURL(ficheiro);
});

/** Escolha do cabeçalho (marca). Os logótipos estão em supabase/functions/enviar-email/logo.js. */
const seletorMarca = (id, atual) => h("select", { id }, Object.entries(MARCAS_EMAIL).map(([valor, nome]) => h("option", { value: valor, selected: valor === atual }, nome)));

/** Painel com a moldura isolada (previsao.html). A moldura só aparece quando há um email para mostrar. */
function painelPrevisao(vazio) {
  let html = "";
  const mensagem = h("p", { class: "nota painel__corpo" }, vazio);
  const assunto = h("p", { class: "previsao__assunto", hidden: true });
  const moldura = h("iframe", { class: "previsao", title: "Pré-visualização do email", sandbox: "allow-scripts", src: "/previsao.html", hidden: true, onload: () => entregar() });
  const entregar = () => {
    if (!html) return;
    moldura.hidden = false;
    moldura.contentWindow?.postMessage({ html }, "*");
  };
  return {
    seccao: h("section", { class: "painel" }, h("header", { class: "painel__topo" }, h("h2", null, "Pré-visualização")), mensagem, assunto, moldura),
    ligada: () => moldura.isConnected,
    /** O assunto não faz parte do corpo do email: mostra-se por cima, como na caixa de entrada. */
    mostrar: (novo, titulo, anexos = []) => {
      html = novo;
      mensagem.textContent = "";
      assunto.replaceChildren(h("small", null, "Assunto"), titulo,
        ...(anexos.length ? [h("small", { class: "previsao__anexos" }, `Anexos: ${anexos.map((a) => `${a.nome} (${formatarTamanho(a.tamanho)})`).join(", ")}`)] : []));
      assunto.hidden = false;
      entregar();
    },
    avisar: (texto) => { mensagem.textContent = texto; },
  };
}

/* ---------- editor: formatação e campos ---------- */
// A formatação são marcas simples no texto (**negrito**, [centro]…), que render.js transforma no email.

const avisarMudanca = (el) => el.dispatchEvent(new Event("input", { bubbles: true }));

/** Mete texto onde está o cursor (ou no lugar do que está selecionado). */
function inserir(el, texto) {
  const a = el.selectionStart ?? el.value.length;
  el.setRangeText(texto, a, el.selectionEnd ?? a, "end");
  el.focus();
  avisarMudanca(el);
}

/** Põe a marca à volta da seleção; se já lá estiver, tira-a. Sem seleção, escreve "texto" já selecionado. */
function envolver(el, marca) {
  const { selectionStart: a, selectionEnd: b, value: v } = el;
  if (a !== b && v.slice(a - marca.length, a) === marca && v.slice(b, b + marca.length) === marca) {
    el.setRangeText(v.slice(a, b), a - marca.length, b + marca.length, "select");
  } else {
    const escolhido = v.slice(a, b) || "texto";
    el.setRangeText(`${marca}${escolhido}${marca}`, a, b, "end");
    el.setSelectionRange(a + marca.length, a + marca.length + escolhido.length);
  }
  el.focus();
  avisarMudanca(el);
}

/** Aplica `mudar` a cada parágrafo tocado pela seleção (parágrafos separados por uma linha em branco). */
function porParagrafo(el, mudar) {
  const { selectionStart: a, selectionEnd: b, value: v } = el;
  const antes = v.lastIndexOf("\n\n", Math.max(0, a - 1));
  const inicio = antes === -1 ? 0 : antes + 2;
  const depois = v.indexOf("\n\n", b);
  const fim = depois === -1 ? v.length : depois;
  el.setRangeText(v.slice(inicio, fim).split(/(\n{2,})/).map((p, i) => (i % 2 ? p : mudar(p))).join(""), inicio, fim, "end");
  el.focus();
  avisarMudanca(el);
}
const alinhar = (el, tipo) => porParagrafo(el, (p) => {
  const sem = p.replace(MARCA_ALINHAMENTO, "");
  return !sem.trim() || tipo === "esquerda" ? sem : `[${tipo}] ${sem}`;
});
const alternarLista = (el) => porParagrafo(el, (p) => {
  const marca = p.match(MARCA_ALINHAMENTO)?.[0] || "";
  const linhas = p.slice(marca.length).split("\n");
  const lista = linhas.filter((l) => l.trim()).every((l) => l.startsWith("- "));
  return marca + linhas.map((l) => (!l.trim() ? l : lista ? l.slice(2) : l.startsWith("- ") ? l : `- ${l}`)).join("\n");
});

/** O mousedown não tira o foco à caixa de texto: a seleção fica onde estava. */
const ferramenta = (conteudo, titulo, acao, classe = "") => h("button", {
  type: "button", class: `ferramenta ${classe}`.trim(), title: titulo, "aria-label": titulo,
  onmousedown: (e) => e.preventDefault(), onclick: acao,
}, conteudo);

function ferramentasTexto(el) {
  return h("div", { class: "ferramentas", role: "toolbar", "aria-label": "Formatação do texto" },
    ferramenta(h("strong", null, "N"), "Negrito", () => envolver(el, "**")),
    ferramenta(h("em", null, "I"), "Itálico", () => envolver(el, "*")),
    ferramenta(h("u", null, "S"), "Sublinhado", () => envolver(el, "__")),
    ferramenta("Lista", "Lista com marcas", () => alternarLista(el)),
    h("span", { class: "ferramentas__separador", "aria-hidden": "true" }),
    ferramenta("Esquerda", "Alinhar à esquerda", () => alinhar(el, "esquerda")),
    ferramenta("Centro", "Centrar", () => alinhar(el, "centro")),
    ferramenta("Direita", "Alinhar à direita", () => alinhar(el, "direita")),
    ferramenta("Justificado", "Justificar", () => alinhar(el, "justificado")));
}

/** Os campos para inserir com um clique, no assunto ou no texto (onde estiver o cursor).
 *  `valorDe(nome)`: o valor real, se já se sabe (no envio); senão entra {{nome}}, trocado mais tarde. */
function camposParaInserir(alvo, valorDe = () => undefined) {
  return h("div", { class: "campos-inserir", role: "group", "aria-label": "Inserir campo" },
    h("span", { class: "campos-inserir__titulo" }, "Inserir"),
    L.CAMPOS_EMAIL.map(([nome, rotulo]) => ferramenta(rotulo, `Inserir ${rotulo.toLowerCase()}`, () => inserir(alvo(), valorDe(nome) || `{{${nome}}}`), "ferramenta--campo")));
}

/** A caixa de texto com a barra de formatação por cima e os campos por baixo. `campos` segue o último campo com o cursor. */
function editor(corpo, outros, valorDe) {
  let alvo = corpo;
  for (const el of [corpo, ...outros]) el.addEventListener("focus", () => { alvo = el; });
  return h("div", { class: "editor" }, ferramentasTexto(corpo), corpo, camposParaInserir(() => alvo, valorDe));
}

const campoEmail = (prefixo) => (rotulo, nome, controlo, ajuda, largo = true) =>
  h("div", { class: `campo${largo ? " campo--largo" : ""}` }, h("label", { for: `${prefixo}-${nome}` }, rotulo), controlo, ajuda && h("small", null, ajuda));

/* ---------- um modelo: formulário e, ao lado, como fica ---------- */

const AJUDA_MODELO = "Os campos entram onde está o cursor (no assunto ou no texto) e são trocados pelos dados do cliente quando usares o modelo. Parágrafos separados por uma linha em branco.";

/** `/emails/modelos/novo` ou `/emails/modelos/<id>`. Um modelo novo pode vir preenchido do ecrã de envio (c.estado.modeloNovo). */
function paginaModelo(c, id) {
  const novo = id === "novo";
  const m = novo ? c.estado.modeloNovo || {} : achar(c.d.modelos, id);
  if (!m) return [cabecalho("Modelo não encontrado"), h("p", null, h("a", { href: "/emails" }, "Voltar aos emails"))];
  const voltar = c.estado.voltarModelo || "/emails";
  const previa = painelPrevisao("A preparar a pré-visualização…");
  const ctl = {
    nome: h("input", { id: "modelo-nome", value: m.nome || "", maxLength: 80, autocomplete: "off" }),
    marca: seletorMarca("modelo-marca", m.marca || "insightory"),
    assunto: h("input", { id: "modelo-assunto", value: m.assunto || "", maxLength: 150, autocomplete: "off" }),
    corpo: h("textarea", { id: "modelo-corpo", rows: 14, value: m.corpo || "", maxLength: 5000 }),
    botao_texto: h("input", { id: "modelo-botao-texto", value: m.botao_texto || "", maxLength: 40, autocomplete: "off" }),
    botao_url: h("input", { id: "modelo-botao-url", type: "url", value: m.botao_url || "", placeholder: "https://" }),
  };
  const erro = h("p", { class: "erro", role: "alert" });
  const botaoMal = avisoBotao();
  const valores = () => Object.fromEntries(Object.entries(ctl).map(([k, el]) => [k, el.value.trim()]));
  // as imagens de um modelo guardado chegam sem o conteúdo: vai-se buscá-lo ao depósito
  const imagens = (m.imagens || []).map((i) => ({ ...i }));
  let tempo;
  const atualizar = () => {
    clearTimeout(tempo);
    tempo = setTimeout(async () => {
      if (!previa.ligada()) return;
      const atuais = valores();
      botaoMal.textContent = problemaBotao(atuais.botao_texto, atuais.botao_url) || "";
      if (imagens.some((i) => !i.base64)) { previa.avisar("A carregar as imagens do modelo…"); return; }
      const v = comExemplo(atuais);
      try { previa.mostrar(await htmlLocal(c, v, imagens), v.assunto); } catch (falha) { previa.avisar(falha.message); }
    }, 300);
  };
  for (const el of Object.values(ctl)) el.addEventListener("input", atualizar);
  const campoImg = campoImagens(imagens, ctl.corpo, atualizar, erro);
  completarImagens(c, imagens).then(() => { campoImg.desenhar(); atualizar(); }).catch((falha) => { erro.textContent = falha.message; });

  const sair = () => { c.estado.modeloNovo = null; c.estado.voltarModelo = null; c.acoes.ir(voltar); };
  async function guardar() {
    const v = valores();
    erro.textContent = "";
    if (!v.nome) { erro.textContent = "Dá um nome ao modelo."; return; }
    if (imagens.some((i) => !i.base64)) { erro.textContent = "Espera que as imagens do modelo acabem de carregar."; return; }
    let guardadas = [];
    try {
      await htmlLocal(c, v, imagens); // as mesmas regras do envio: assunto, texto, botão com https, marcas [imagem N]
      // primeiro os ficheiros novos, depois o modelo; as imagens que saíram apagam-se no fim
      guardadas = await c.acoes.guardarImagens(imagens);
      const comImagensGuardadas = guardadas.length || m.imagens?.length ? { imagens: guardadas.length ? guardadas : null } : {};
      await c.acoes.guardar("modelos", { ...v, botao_texto: v.botao_texto || null, botao_url: v.botao_url || null, ...comImagensGuardadas }, novo ? undefined : id);
      c.acoes.removerImagens((m.imagens || []).filter((i) => !guardadas.some((g) => g.caminho === i.caminho)).map((i) => i.caminho));
      sair();
    } catch (falha) {
      const antigas = new Set(imagens.map((i) => i.caminho).filter(Boolean));
      c.acoes.removerImagens(guardadas.filter((g) => !antigas.has(g.caminho)).map((g) => g.caminho));
      erro.textContent = falha.message;
    }
  }
  const usar = () => {
    c.estado.rascunho = rascunhoDoModelo(m);
    c.acoes.ir("/emails/novo");
  };
  const apagar = async () => {
    if (await c.acoes.apagar("modelos", id, `Apagar o modelo "${m.nome}"?`, "/emails")) c.acoes.removerImagens((m.imagens || []).map((i) => i.caminho));
  };

  const campo = campoEmail("modelo");
  atualizar();
  return [
    h("p", { class: "voltar" }, h("a", { href: voltar }, voltar === "/emails" ? "← Emails" : "← Voltar ao email")),
    cabecalho(novo ? "Novo modelo" : m.nome, novo ? null : botao("Usar num email", usar, "btn--linha")),
    h("div", { class: "compor" },
      h("section", { class: "painel" },
        h("div", { class: "painel__corpo campos" },
          campo("Nome do modelo", "nome", ctl.nome, "Só tu o vês: serve para o escolheres na lista."),
          campo("Cabeçalho", "marca", ctl.marca, "A marca no topo do email. Ao usar o modelo, o email fica com este cabeçalho.", false),
          campo("Assunto", "assunto", ctl.assunto),
          campo("Texto", "corpo", editor(ctl.corpo, [ctl.assunto, ctl.botao_texto]), AJUDA_MODELO),
          campo("Imagens (opcional)", "imagens", campoImg.elemento, AJUDA_IMAGENS),
          campo("Texto do botão (opcional)", "botao-texto", ctl.botao_texto, null, false),
          campo("Endereço do botão (https)", "botao-url", ctl.botao_url, null, false),
          botaoMal,
          h("div", { class: "campo campo--largo" }, erro)),
        h("footer", { class: "painel__rodape" },
          botao(novo ? "Criar modelo" : "Guardar", guardar, "btn--cheio"),
          botao("Cancelar", sair, "btn--linha"),
          h("span", { class: "folga" }),
          novo ? null : botao("Apagar modelo", apagar, "btn--texto"))),
      previa.seccao),
  ];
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
    c.estado.rascunho = rascunhoDoModelo(m);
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
    seccao("Modelos", botao("Novo modelo", () => { c.estado.modeloNovo = null; c.estado.voltarModelo = null; c.acoes.ir("/emails/modelos/novo"); }, "btn--linha"),
      tabela([{ titulo: "Modelo" }, { titulo: "Cabeçalho" }, { titulo: "Assunto" }, { titulo: "" }],
        [...c.d.modelos].sort(porNome).map((m) => ({ celulas: [
          h("a", { href: `/emails/modelos/${m.id}`, class: "forte", onclick: () => { c.estado.voltarModelo = null; } }, m.nome),
          MARCAS_EMAIL[m.marca] || MARCAS_EMAIL.insightory,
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
    ...[["Anexos", false], ["Imagens", true]].map(([titulo, imagem]) => {
      const lista = (e.anexos || []).filter((a) => Boolean(a.imagem) === imagem);
      return [titulo, lista.length ? lista.map((a) => `${a.nome} (${formatarTamanho(a.tamanho)})`).join(", ") : null];
    }),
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

export const paginaEmail = (c, id, sub) => (id === "novo" ? novoEmail(c) : id === "modelos" ? paginaModelo(c, sub || "novo") : detalheEmail(c, id));

function novoEmail(c) {
  if (!c.d.emailsAtivos) return inativo();
  // o rascunho vive em c.estado: sobrevive a redesenhos (por exemplo ao guardar um modelo)
  const r = (c.estado.rascunho ||= novoRascunho());
  if (c.estado.contactoInicial) {
    Object.assign(r, { contacto_id: c.estado.contactoInicial, proposta_id: "" });
    c.estado.contactoInicial = null;
  }
  let de = ""; // a caixa de onde sai, dita pelo servidor na pré-visualização
  let tempo;
  let versao = 0;

  const contactoAtual = () => achar(c.d.contactos, r.contacto_id);
  const clienteAtual = () => achar(c.d.clientes, contactoAtual()?.cliente_id);
  const bloqueio = (k) => (!k.email ? "sem email" : k.nao_contactar ? "não contactar" : "");
  const valores = () => {
    return L.valoresEmail({ contacto: contactoAtual(), cliente: clienteAtual(), proposta: achar(c.d.propostas, r.proposta_id), hoje: c.hoje });
  };
  const remetenteOk = Boolean(c.d.remetente?.designacao && c.d.remetente?.nif);

  const campo = campoEmail("email");

  // são milhares de contactos: a lista mostra os primeiros e a caixa de procura encontra os outros
  const MAX_CONTACTOS = 200;
  const contactosDe = new Map();
  for (const k of c.d.contactos) contactosDe.set(k.cliente_id, [...(contactosDe.get(k.cliente_id) || []), k]);
  const comContactos = [...c.d.clientes].filter((cl) => contactosDe.has(cl.id)).sort((a, b) => (a.estado === "potencial") - (b.estado === "potencial") || porNome(a, b));
  const contactos = h("select", { id: "email-contacto" });
  const listarContactos = (procura = "") => {
    const palavras = L.semAcentos(procura).split(/\s+/).filter(Boolean);
    const grupos = [];
    let encontrados = 0;
    for (const cl of comContactos) {
      const ks = contactosDe.get(cl.id).filter((k) => k.id === r.contacto_id || palavras.every((p) => L.semAcentos(`${cl.nome} ${k.nome} ${k.email}`).includes(p)));
      encontrados += ks.length;
      if (ks.length && (encontrados <= MAX_CONTACTOS || ks.some((k) => k.id === r.contacto_id))) grupos.push(h("optgroup", { label: cl.nome }, ks.map((k) =>
        h("option", { value: k.id, disabled: Boolean(bloqueio(k)), selected: k.id === r.contacto_id },
          `${k.nome}${k.email ? ` <${k.email}>` : ""}${bloqueio(k) ? ` (${bloqueio(k)})` : ""}`))));
    }
    contactos.replaceChildren(h("option", { value: "" }, palavras.length ? (encontrados ? "Escolhe um dos encontrados" : "Nenhum contacto encontrado") : "Escolhe um contacto"), ...grupos,
      ...(encontrados > MAX_CONTACTOS ? [h("option", { disabled: true }, `Mais ${encontrados - MAX_CONTACTOS}: procura pelo nome ou email`)] : []));
  };
  listarContactos();
  const procurarContacto = h("input", { type: "search", placeholder: "Procurar por nome ou email", "aria-label": "Procurar contacto", autocomplete: "off",
    oninput: (e) => listarContactos(e.target.value) });
  const propostas = h("select", { id: "email-proposta" });
  const modelos = h("select", { id: "email-modelo", disabled: !c.d.modelos.length },
    h("option", { value: "" }, c.d.modelos.length ? "Em branco" : "Ainda não tens modelos"),
    [...c.d.modelos].sort(porNome).map((m) => h("option", { value: m.id, selected: m.id === r.modelo_id }, m.nome)));
  const marca = seletorMarca("email-marca", r.marca);
  const assunto = h("input", { id: "email-assunto", value: r.assunto, maxLength: 150, autocomplete: "off" });
  const corpo = h("textarea", { id: "email-corpo", rows: 14, value: r.corpo, maxLength: 5000 });
  const botaoTexto = h("input", { id: "email-botao-texto", value: r.botao_texto, maxLength: 40, autocomplete: "off" });
  const botaoUrl = h("input", { id: "email-botao-url", type: "url", value: r.botao_url, placeholder: "https://" });
  const botaoMal = avisoBotao();

  // anexos: lidos aqui em base64 e enviados com o email; só o nome e o tamanho ficam no histórico
  r.anexos ||= [];
  const listaAnexos = h("ul", { class: "anexos" });
  const desenharAnexos = () => listaAnexos.replaceChildren(...r.anexos.map((a, i) => h("li", null,
    h("span", { class: "anexos__nome" }, a.nome), h("small", null, formatarTamanho(a.tamanho)),
    h("button", { type: "button", class: "anexos__remover", "aria-label": `Remover ${a.nome}`,
      onclick: () => { r.anexos.splice(i, 1); desenharAnexos(); previsao(); } }, "Remover"))));
  const escolherAnexos = h("input", {
    id: "email-anexos", type: "file", multiple: true, accept: Object.keys(TIPOS_ANEXO).map((e) => `.${e}`).join(","),
    onchange: async (e) => {
      const ficheiros = [...e.target.files];
      e.target.value = "";
      erro.textContent = "";
      try {
        const novos = await Promise.all(ficheiros.map(async (f) => ({ nome: f.name, base64: await lerFicheiro(f) })));
        const validos = validarAnexos([...r.anexos, ...novos].map(({ nome, base64 }) => ({ nome, base64 })));
        await caberNoEmail(r.imagens, validos); // se não cabem, as imagens do corpo encolhem antes de recusar
        confirmarTamanhoTotal(validos, r.imagens.map((i) => ({ tamanho: i.tamanho || 0 })));
        r.anexos = validos;
        campoImg.desenhar();
      } catch (falha) {
        erro.textContent = falha.message;
      }
      desenharAnexos();
      previsao();
    },
  });
  desenharAnexos();

  const aviso = h("p", { class: "nota" });
  const falta = h("p", { class: "erro", role: "alert" });
  const erro = h("p", { class: "erro", role: "alert" });
  const avisoFuncao = h("p", { class: "erro", role: "alert" });
  let funcaoSemImagens = false; // decidido na pré-visualização feita pelo servidor

  // imagens no corpo: as de um modelo chegam sem o conteúdo e vão-se buscar ao depósito
  r.imagens ||= [];
  const imagensProntas = () => r.imagens.every((i) => i.base64);
  const campoImg = campoImagens(r.imagens, corpo, () => { estado(); previsao(); }, erro, () => r.anexos);
  // depois de carregar, se as do modelo e as tuas não cabem com os anexos, encolhem como ao juntar
  const carregarImagens = () => completarImagens(c, r.imagens)
    .then(() => caberNoEmail(r.imagens, r.anexos))
    .then(() => { campoImg.desenhar(); estado(); previsao(); })
    .catch((falha) => { erro.textContent = falha.message; });
  const semRemetente = h("p", { class: "nota" }, remetenteOk ? null : [
    "Preenche a designação e o NIF em ", h("a", { href: "/definicoes" }, "Definições"), " (Remetente dos emails) para poder enviar."]);
  const previa = painelPrevisao("A preparar a pré-visualização…");
  const enviar = botao("Enviar", () => submeter("enviar"), "btn--cheio");
  const teste = botao("Enviar teste para mim", () => submeter("teste"), "btn--linha");

  const ler = () => { r.marca = marca.value; r.assunto = assunto.value; r.corpo = corpo.value; r.botao_texto = botaoTexto.value; r.botao_url = botaoUrl.value; };
  const escrever = () => { marca.value = r.marca; assunto.value = r.assunto; corpo.value = r.corpo; botaoTexto.value = r.botao_texto; botaoUrl.value = r.botao_url; };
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
    botaoMal.textContent = problemaBotao(r.botao_texto, r.botao_url) || "";
    avisoFuncao.textContent = funcaoSemImagens
      ? "A função de envio no Supabase ainda não tem as imagens: o email sairia sem elas. Volta a publicar a função enviar-email (ou tira as imagens) para poder enviar."
      : "";
    enviar.disabled = teste.disabled = !(k && r.assunto.trim() && r.corpo.trim() && !emFalta.length && remetenteOk && !botaoMal.textContent && imagensProntas() && !funcaoSemImagens);
  };

  // na pré-visualização as imagens seguem só com o nome e a largura; o conteúdo vai no envio
  const pedido = () => ({ contacto_id: r.contacto_id, proposta_id: r.proposta_id || null, assunto: r.assunto, corpo: r.corpo, botao_texto: r.botao_texto || null, botao_url: r.botao_url || null, marca: r.marca,
    imagens: r.imagens.map(({ nome, largura }) => ({ nome, largura })) });
  const previsao = () => {
    clearTimeout(tempo);
    tempo = setTimeout(async () => {
      if (!previa.ligada()) return; // já saíste desta página
      ler();
      const minha = ++versao;
      try {
        // com contacto, o servidor monta o email com os dados reais e diz de que caixa sai;
        // sem contacto (por exemplo ao usar um modelo), vê-se já como fica, com os {{campos}} à vista
        // sem assunto ou texto, um exemplo no lugar deles (feito aqui: o servidor só pré-visualiza emails completos)
        const completo = r.assunto.trim() && r.corpo.trim() && !problemaBotao(r.botao_texto, r.botao_url);
        if (!imagensProntas()) { previa.avisar("A carregar as imagens do modelo…"); return; }
        const doServidor = Boolean(r.contacto_id && completo);
        let resposta = doServidor ? await c.acoes.previsualizarEmail(pedido()) : { html: await htmlLocal(c, comExemplo(pedido()), r.imagens) };
        // uma função enviar-email anterior às imagens ignora-as e o email sairia sem elas: vê-se aqui e trava-se o envio
        const semImagens = doServidor && r.imagens.length > 0 && !resposta.html.includes("cid:imagem");
        if (semImagens) resposta = { ...resposta, html: await htmlLocal(c, comExemplo(pedido()), r.imagens) };
        if (minha !== versao) return;
        funcaoSemImagens = semImagens;
        estado();
        de = resposta.de || de;
        previa.mostrar(comImagens(resposta.html, r.imagens), comExemplo(r).assunto.trim(), r.anexos);
      } catch (falha) {
        if (minha === versao) previa.avisar(falha.message);
      }
    }, 500);
  };

  /** Os ficheiros só seguem no envio; a pré-visualização não precisa deles. */
  const comAnexos = () => r.anexos.map(({ nome, base64 }) => ({ nome, base64 }));
  const comFicheirosDasImagens = () => r.imagens.map(({ nome, base64, largura }) => ({ nome, base64, largura }));
  async function submeter(acao) {
    ler();
    erro.textContent = "";
    const k = contactoAtual();
    if (acao === "enviar" && !(await confirmar(`Enviar a ${k.nome} <${k.email}>${de ? ` a partir de ${de}` : ""}? Não se pode anular.`, "Enviar"))) return;
    enviar.disabled = teste.disabled = true;
    try {
      if (acao === "teste") {
        const resposta = await c.acoes.enviarTeste({ ...pedido(), anexos: comAnexos(), imagens: comFicheirosDasImagens() });
        c.acoes.avisar(`Teste enviado para ${resposta.para}`);
      } else {
        await c.acoes.enviarEmail({ ...pedido(), anexos: comAnexos(), imagens: comFicheirosDasImagens(), chave: r.chave });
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
    if (m) {
      Object.assign(r, { assunto: m.assunto, corpo: m.corpo, botao_texto: m.botao_texto || "", botao_url: m.botao_url || "", marca: m.marca || "insightory" });
      // as do modelo à frente; as que juntaste à mão ficam (sem marca no texto novo, vão para o fim). A mesma lista: o campo Imagens segue-a.
      const juntas = [...imagensDoModelo(m), ...r.imagens.filter((i) => !i.doModelo)];
      if (juntas.length > LIMITES_IMAGENS.quantas) erro.textContent = `O modelo e as tuas imagens passam de ${LIMITES_IMAGENS.quantas}: ficaram as primeiras ${LIMITES_IMAGENS.quantas}.`;
      r.imagens.splice(0, r.imagens.length, ...juntas.slice(0, LIMITES_IMAGENS.quantas));
      campoImg.desenhar();
      escrever(); // os campos passam a mostrar o modelo antes de preencher() os voltar a ler
    }
    preencher(); estado(); previsao();
    if (m) carregarImagens();
  });
  for (const el of [assunto, corpo, botaoTexto, botaoUrl]) el.addEventListener("input", () => { estado(); previsao(); });
  marca.addEventListener("change", () => { ler(); previsao(); });

  const guardarComoModelo = () => {
    ler();
    const v = valores();
    c.estado.modeloNovo = { assunto: L.paraModelo(r.assunto, v), corpo: L.paraModelo(r.corpo, v), botao_texto: L.paraModelo(r.botao_texto, v), botao_url: r.botao_url, marca: r.marca,
      // sem o caminho: o modelo novo guarda as suas próprias cópias, para apagar um modelo não levar as imagens de outro
      imagens: r.imagens.filter((i) => i.base64).map(({ caminho, ...imagem }) => imagem) };
    c.estado.voltarModelo = "/emails/novo"; // o rascunho fica em c.estado e reaparece ao voltar
    c.acoes.ir("/emails/modelos/novo");
  };

  opcoesPropostas();
  preencher(); // o mês, o ano e a data sabem-se sempre; o resto quando houver contacto
  estado();
  previsao();
  carregarImagens();

  return [
    h("p", { class: "voltar" }, h("a", { href: "/emails" }, "← Emails")),
    cabecalho("Novo email"),
    h("div", { class: "compor" },
      h("section", { class: "painel" },
        h("div", { class: "painel__corpo campos" },
          campo("Para", "contacto", h("div", { class: "escolha" }, procurarContacto, contactos)),
          campo("Proposta (opcional)", "proposta", propostas, "Preenche {{proposta}}, {{valor}} e {{proximo_passo}}.", false),
          campo("Modelo (opcional)", "modelo", modelos, "Mudar o contacto depois de preencher não altera o texto já escrito.", false),
          campo("Cabeçalho", "marca", marca, "A marca no topo do email. Sai sempre de geral@insightorylab.com.", false),
          campo("Assunto", "assunto", assunto),
          campo("Texto", "corpo", editor(corpo, [assunto, botaoTexto], (nome) => valores()[nome]),
            "Os campos entram onde está o cursor, já com os dados do contacto escolhido. Parágrafos separados por uma linha em branco."),
          campo("Imagens (opcional)", "imagens", campoImg.elemento, AJUDA_IMAGENS),
          campo("Texto do botão (opcional)", "botao-texto", botaoTexto, null, false),
          campo("Endereço do botão (https)", "botao-url", botaoUrl, null, false),
          botaoMal,
          campo("Anexos (opcional)", "anexos", h("div", null, escolherAnexos, listaAnexos),
            `PDF, Word, Excel, PowerPoint, texto ou imagens. Até ${LIMITES_ANEXOS.quantos} ficheiros e ${formatarTamanho(LIMITES_ANEXOS.total)} no total.`),
          h("div", { class: "campo campo--largo" }, aviso, falta, semRemetente, avisoFuncao, erro)),
        h("footer", { class: "painel__rodape" },
          enviar, teste, botao("Guardar como modelo", guardarComoModelo, "btn--linha"),
          h("span", { class: "folga" }),
          botao("Limpar", () => { c.estado.rascunho = null; c.acoes.desenhar(); }, "btn--texto"))),
      previa.seccao),
  ];
}
