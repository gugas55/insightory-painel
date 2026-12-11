// Valida o conteúdo do email e monta o HTML. JavaScript puro, sem Deno nem DOM:
// corre na função (Deno) e nos testes (Node). O layout vive aqui, num só sítio.

export const LIMITES = { assunto: 150, corpo: 5000, botaoTexto: 40, botaoUrl: 500 };
/** As marcas com cabeçalho próprio (os logótipos estão em logo.js). A primeira é a de omissão. */
export const MARCAS_EMAIL = ["insightory", "hotelsolutions"];
export const TEXTO_REMOCAO_PADRAO = 'Se não quiser receber mais emails nossos, responda a esta mensagem com "remover".';

/** Anexos: o pedido à Microsoft (sendMail) não pode passar de 4 MB e o base64 cresce um terço; daí 2,5 MB no total. */
export const LIMITES_ANEXOS = { quantos: 5, total: 2_500_000, nome: 120 };
/** Só documentos e imagens. O tipo vem da extensão, não do que o navegador diz. */
export const TIPOS_ANEXO = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet", odp: "application/vnd.oasis.opendocument.presentation",
  txt: "text/plain", csv: "text/csv", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
};
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
export const tamanhoBase64 = (b64) => (b64.length * 3) / 4 - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
export const formatarTamanho = (bytes) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} MB`);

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
  const marca = limpo(pedido?.marca) || MARCAS_EMAIL[0];

  if (!MARCAS_EMAIL.includes(marca)) throw new ErroPedido("A marca do email não é válida.");
  if (!assunto) throw new ErroPedido("Falta o assunto.");
  if (/[\n\r\u2028\u2029]/.test(assunto)) throw new ErroPedido("O assunto não pode ter quebras de linha.");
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
  return { assunto, corpo, botao, marca };
}

/** Confirma os anexos: quantos, tipo, nome e tamanho. Devolve [{nome, tipo, base64, tamanho}]. */
export function validarAnexos(lista) {
  if (lista === undefined || lista === null) return [];
  if (!Array.isArray(lista)) throw new ErroPedido("Os anexos não são válidos.");
  if (lista.length > LIMITES_ANEXOS.quantos) throw new ErroPedido(`No máximo ${LIMITES_ANEXOS.quantos} anexos por email.`);
  let total = 0;
  const anexos = lista.map((a) => {
    const nome = limpo(a?.nome).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_");
    const base64 = typeof a?.base64 === "string" ? a.base64 : "";
    const extensao = nome.includes(".") ? nome.split(".").pop().toLowerCase() : "";
    if (!nome || nome.length > LIMITES_ANEXOS.nome) throw new ErroPedido(`O nome do anexo tem de ter entre 1 e ${LIMITES_ANEXOS.nome} caracteres.`);
    if (!Object.hasOwn(TIPOS_ANEXO, extensao)) throw new ErroPedido(`"${nome}": só se anexam PDF, Word, Excel, PowerPoint, OpenDocument, texto, CSV, PNG e JPG.`);
    if (!base64 || base64.length % 4 || !BASE64.test(base64)) throw new ErroPedido(`"${nome}" não se conseguiu ler.`);
    const tamanho = tamanhoBase64(base64);
    total += tamanho;
    return { nome, tipo: TIPOS_ANEXO[extensao], base64, tamanho };
  });
  if (total > LIMITES_ANEXOS.total) throw new ErroPedido(`Os anexos passam de ${formatarTamanho(LIMITES_ANEXOS.total)} no total (têm ${formatarTamanho(total)}).`);
  return anexos;
}

/* Imagens no corpo do email (uma campanha, um cartaz). Vão como anexos em linha (cid:imagem1, cid:imagem2…)
 * e contam para o mesmo limite de tamanho dos anexos. Ficam no fim do texto, ou onde estiver a marca [imagem N]
 * sozinha num parágrafo. */
export const LIMITES_IMAGENS = { quantas: 5 };
export const TIPOS_IMAGEM = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif" };
/** A largura útil do email: 600 px menos 32 px de cada lado. */
export const LARGURA_IMAGEM = 536;
export const MARCA_IMAGEM = /^\[imagem (\d+)\]$/;

/** Confirma as imagens. `semDados`: na pré-visualização só vêm o nome e a largura (o painel já tem os ficheiros).
 *  Devolve [{nome, tipo, base64, tamanho, largura}]. */
export function validarImagens(lista, { semDados = false } = {}) {
  if (lista === undefined || lista === null) return [];
  if (!Array.isArray(lista)) throw new ErroPedido("As imagens não são válidas.");
  if (lista.length > LIMITES_IMAGENS.quantas) throw new ErroPedido(`No máximo ${LIMITES_IMAGENS.quantas} imagens por email.`);
  return lista.map((i) => {
    const nome = limpo(i?.nome).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_");
    const extensao = nome.includes(".") ? nome.split(".").pop().toLowerCase() : "";
    if (!nome || nome.length > LIMITES_ANEXOS.nome) throw new ErroPedido(`O nome da imagem tem de ter entre 1 e ${LIMITES_ANEXOS.nome} caracteres.`);
    if (!Object.hasOwn(TIPOS_IMAGEM, extensao)) throw new ErroPedido(`"${nome}": as imagens do email têm de ser PNG, JPG ou GIF.`);
    const largura = Number.isInteger(i?.largura) && i.largura > 0 ? Math.min(i.largura, LARGURA_IMAGEM) : LARGURA_IMAGEM;
    if (semDados) return { nome, tipo: TIPOS_IMAGEM[extensao], base64: "", tamanho: 0, largura };
    const base64 = typeof i?.base64 === "string" ? i.base64 : "";
    if (!base64 || base64.length % 4 || !BASE64.test(base64)) throw new ErroPedido(`"${nome}" não se conseguiu ler.`);
    return { nome, tipo: TIPOS_IMAGEM[extensao], base64, tamanho: tamanhoBase64(base64), largura };
  });
}

/** Anexos e imagens seguem no mesmo pedido à Microsoft: o limite de tamanho é para os dois juntos. */
export function confirmarTamanhoTotal(anexos, imagens) {
  const total = [...anexos, ...imagens].reduce((soma, f) => soma + f.tamanho, 0);
  if (total > LIMITES_ANEXOS.total) {
    throw new ErroPedido(`Anexos e imagens passam de ${formatarTamanho(LIMITES_ANEXOS.total)} no total (têm ${formatarTamanho(total)}).`);
  }
}

/** A designação e o NIF vão no rodapé de todos os emails: sem eles não se envia. */
export function validarRemetente(remetente) {
  if (!limpo(remetente?.designacao) || !limpo(remetente?.nif)) {
    throw new ErroPedido("Preenche a designação e o NIF em Definições (Remetente dos emails) para poder enviar.", 422);
  }
}

// Tipografia de sistema: o Outlook ignora as fontes web.
const FONTE = "'Helvetica Neue',Helvetica,Arial,sans-serif";

/* Formatação do texto, com marcas simples (o servidor nunca recebe HTML):
 *   **negrito**   *itálico*   __sublinhado__
 *   [centro] / [direita] / [justificado] / [esquerda] no início de um parágrafo alinha-o
 *   linhas começadas por "- " formam uma lista
 * O texto é escapado primeiro; as marcas só acrescentam etiquetas fixas. */
export const ALINHAMENTOS = { esquerda: "left", centro: "center", direita: "right", justificado: "justify" };
export const MARCA_ALINHAMENTO = /^\[(esquerda|centro|direita|justificado)\][ \t]*\n?/;

const enfase = (texto) => escapar(texto)
  .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<strong>$1</strong>")
  .replace(/__(?=\S)(.+?)(?<=\S)__/g, "<u>$1</u>")
  // itálico só entre palavras: "2*3*4" fica como está
  .replace(/(^|[^\p{L}\p{N}*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\p{L}\p{N}*])/gu, "$1<em>$2</em>");

/** `imagem`: {src, largura, nome}. Uma tabela de largura total, para o alinhamento funcionar também no Outlook. */
function blocoImagem(imagem, alinhamento = "left") {
  const alt = escapar(imagem.nome.replace(/\.[^.]+$/, ""));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;"><tr><td align="${alinhamento}">`
    + `<img src="${escapar(imagem.src)}" width="${imagem.largura}" alt="${alt}" style="display:block;border:0;width:${imagem.largura}px;max-width:100%;height:auto;">`
    + "</td></tr></table>";
}

function paragrafo(bloco, imagens, usadas) {
  const marca = bloco.match(MARCA_ALINHAMENTO);
  const alinhar = marca ? `text-align:${ALINHAMENTOS[marca[1]]};` : "";
  const texto = marca ? bloco.slice(marca[0].length).trim() : bloco;
  if (!texto) return "";
  const marcaImagem = texto.match(MARCA_IMAGEM);
  if (marcaImagem) {
    const n = Number(marcaImagem[1]);
    if (!imagens[n - 1]) throw new ErroPedido(`O texto tem [imagem ${n}], mas o email ${imagens.length ? `só tem ${imagens.length} ${imagens.length === 1 ? "imagem" : "imagens"}` : "não tem imagens"}.`);
    usadas.add(n - 1);
    return blocoImagem(imagens[n - 1], marca ? ALINHAMENTOS[marca[1]].replace("justify", "left") : "left");
  }
  const linhas = texto.split("\n");
  if (linhas.every((l) => /^- \S/.test(l))) {
    return `<ul style="margin:0 0 16px 0;padding-left:24px;${alinhar}">${linhas.map((l) => `<li style="margin:0 0 4px 0;">${enfase(l.slice(2))}</li>`).join("")}</ul>`;
  }
  return `<p style="margin:0 0 16px 0;${alinhar}">${linhas.map(enfase).join("<br>")}</p>`;
}

/** As imagens sem marca no texto ficam no fim, pela ordem em que foram juntas. */
function paragrafos(corpo, imagens) {
  const usadas = new Set();
  const html = corpo.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => paragrafo(p, imagens, usadas)).join("");
  return html + imagens.filter((_, i) => !usadas.has(i)).map((imagem) => blocoImagem(imagem)).join("");
}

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
  return `<tr><td style="background:#f8f8fa;border-top:1px solid #e6e6ea;border-radius:0 0 12px 12px;padding:20px 32px;font-family:${FONTE};font-size:12px;line-height:1.5;color:#5f5f65;">${identificacao ? `${identificacao}<br>` : ""}${remocao}</td></tr>`;
}

/** Uma coluna de 600 px, tabelas e estilos em linha. `logo`: {src, largura, altura, nome, cor}; `cid:logo` no envio,
 *  `data:` na pré-visualização. `cor` pinta o cabeçalho e o botão (cada marca tem a sua).
 *  `imagens`: [{src, largura, nome}], com `cid:imagemN` no envio. */
export function montarHtml({ assunto, corpo, botao, imagens = [] }, remetente, logo) {
  const r = remetente || {};
  const cor = /^#[0-9a-f]{6}$/i.test(logo.cor || "") ? logo.cor : "#0b0c0f";
  const botaoHtml = botao
    ? `<tr><td style="padding:8px 32px 24px 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${cor}" style="background:${cor};"><a href="${escapar(botao.url)}" style="display:inline-block;padding:14px 28px;font-family:${FONTE};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;">${escapar(botao.texto)}</a></td></tr></table></td></tr>`
    : "";
  return `<!doctype html>
<html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapar(assunto)}</title></head>
<body style="margin:0;padding:0;background:#f3f3f5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f3f5;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border-collapse:separate;">
<tr><td bgcolor="${cor}" style="background:${cor};padding:20px 32px;border-radius:12px 12px 0 0;"><img src="${escapar(logo.src)}" width="${logo.largura}" height="${logo.altura}" alt="${escapar(logo.nome || "Insightory.Lab")}" style="display:block;border:0;width:${logo.largura}px;max-width:100%;height:auto;"></td></tr>
<tr><td style="padding:32px 32px 16px 32px;font-family:${FONTE};font-size:16px;line-height:1.6;color:#0b0c0f;">${paragrafos(corpo, imagens)}</td></tr>
${botaoHtml}${assinatura(r)}${rodape(r)}
</table></td></tr></table></body></html>`;
}
