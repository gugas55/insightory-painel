// O fluxo de cada pedido. Não sabe de Deno nem do Supabase: tudo o que é externo entra por `deps`
// (a base de dados, a Microsoft, o relógio), para se poder testar em Node.
import { ErroPedido, validarConteudo, validarAnexos, validarImagens, confirmarTamanhoTotal, validarRemetente, montarHtml } from "./render.js";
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
    const anexos = validarAnexos(corpo.anexos);
    // na pré-visualização as imagens vêm sem os ficheiros: o painel troca cid:imagemN pelas suas cópias
    const imagens = validarImagens(corpo.imagens, { semDados: acao === "pre-visualizar" });
    confirmarTamanhoTotal(anexos, imagens);
    conteudo.imagens = imagens.map((i, n) => ({ src: `cid:imagem${n + 1}`, largura: i.largura, nome: i.nome }));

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
    const logo = deps.logos[conteudo.marca];
    const imagem = (src) => ({ src, largura: logo.largura, altura: logo.altura, nome: logo.nome, cor: logo.cor });

    if (acao === "pre-visualizar") {
      const html = montarHtml(conteudo, remetente, imagem(`data:image/png;base64,${logo.base64}`));
      return { estado: 200, json: { html, de: deps.caixa } };
    }

    validarRemetente(remetente);
    const html = montarHtml(conteudo, remetente, imagem("cid:logo"));

    if (acao === "teste") {
      if (!utilizador.email) return erro(422, "A tua conta não tem email.");
      await deps.graph.enviar({ para: utilizador.email, assunto: `[TESTE] ${conteudo.assunto}`, html, logoBase64: logo.base64, anexos, imagens });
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
      // só o nome e o tamanho; o conteúdo dos ficheiros não se guarda. Sem anexos nem imagens não se escreve a coluna.
      ...(anexos.length || imagens.length ? { anexos: [
        ...anexos.map(({ nome, tamanho }) => ({ nome, tamanho })),
        ...imagens.map(({ nome, tamanho }) => ({ nome, tamanho, imagem: true })),
      ] } : {}),
    });
    if (repetida) return { estado: 200, json: { estado: linha.estado, repetido: true, erro: linha.erro || null } };

    try {
      await deps.graph.enviar({ para: contacto.email, paraNome: contacto.nome, assunto: conteudo.assunto, html, logoBase64: logo.base64, anexos, imagens });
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
