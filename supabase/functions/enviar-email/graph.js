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

export function criarGraph({ fetch: pedir, tenant, cliente, segredo, caixa, agora = () => Date.now() }) {
  let token = null; // {valor, expira}

  // O `detalhe` vai para o registo: tira-lhe o tenant, o cliente, o segredo e a caixa (também como vêm nos endereços).
  const ocultar = [...new Set([tenant, cliente, segredo, caixa].flatMap((v) => (v ? [String(v), encodeURIComponent(v)] : [])))]
    .sort((a, b) => b.length - a.length);
  const limpar = (texto) => ocultar.reduce((t, valor) => t.split(valor).join("***"), String(texto));
  // Limpa antes de cortar, para um valor a cavalo no corte não ficar meio à vista.
  const recorte = (texto) => limpar(texto || "").slice(0, 300);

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
      throw new ErroGraph(INDISPONIVEL, `rede: ${limpar(erro?.message)}`);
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

  /** `logoBase64`: o logótipo vai como anexo em linha (cid:logo), para não depender de nada publicado.
   *  `anexos`: [{nome, tipo, base64}] já validados (validarAnexos em render.js).
   *  `imagens`: as do corpo do email, também em linha (cid:imagem1, cid:imagem2…; validarImagens em render.js). */
  async function enviar({ para, paraNome, assunto, html, logoBase64, anexos = [], imagens = [] }) {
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
            }, ...imagens.map((i, n) => ({
              "@odata.type": "#microsoft.graph.fileAttachment", name: i.nome, contentType: i.tipo,
              contentBytes: i.base64, isInline: true, contentId: `imagem${n + 1}`,
            })), ...anexos.map((a) => ({
              "@odata.type": "#microsoft.graph.fileAttachment", name: a.nome, contentType: a.tipo, contentBytes: a.base64, isInline: false,
            }))],
          },
          saveToSentItems: true,
        }),
      });
    } catch (erro) {
      throw new ErroGraph(INDISPONIVEL, `rede: ${limpar(erro?.message)}`);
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
