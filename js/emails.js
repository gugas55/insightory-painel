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
  const moldura = h("iframe", { class: "previsao", title: "Pré-visualização do email", sandbox: "allow-scripts", src: "/previsao.html", hidden: true, onload: () => mostrar() });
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

  const mostrar = () => {
    if (!ultimoHtml) return;
    moldura.hidden = false; // só aparece quando há um email para mostrar
    moldura.contentWindow?.postMessage({ html: ultimoHtml }, "*");
  };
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
    if (m) {
      Object.assign(r, { assunto: m.assunto, corpo: m.corpo, botao_texto: m.botao_texto || "", botao_url: m.botao_url || "" });
      escrever(); // os campos passam a mostrar o modelo antes de preencher() os voltar a ler
    }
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
