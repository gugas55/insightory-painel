// Os ecrãs. Cada um recebe o contexto {d: dados, hoje, acoes, estado: filtros} e devolve elementos.
import * as L from "./logic.js";
import { h, euros, eurosCurto, dataPT, MESES, botao, tabela, barra, formulario } from "./ui.js";

/** "potencial" é uma lead (página Leads); ativos e inativos são os clientes. Os valores na base de dados ficam os mesmos. */
export const CLIENTE = { potencial: "Lead", ativo: "Ativo", antigo: "Inativo" };
const ehLead = (cliente) => cliente?.estado === "potencial";
const listaDe = (cliente) => (ehLead(cliente) ? "/leads" : "/clientes");
export const PROJETO = { por_iniciar: "Por iniciar", em_curso: "Em curso", em_pausa: "Em pausa", concluido: "Concluído", cancelado: "Cancelado" };
export const PROPOSTA = { negociacao: "Em negociação", enviada: "Enviada", rascunho: "Rascunho", aceite: "Aceite", recusada: "Recusada" };

const porNome = (a, b) => a.nome.localeCompare(b.nome, "pt");
const porVencimento = (a, b) => a.vence_em.localeCompare(b.vence_em);
const achar = (lista, id) => lista.find((x) => x.id === id);
const estadoTag = (chave, texto) => h("span", { class: `estado estado--${chave}` }, texto);
const ligacaoCliente = (cliente) => (cliente ? h("a", { href: `${listaDe(cliente)}/${cliente.id}` }, cliente.nome) : "");

function de(d, projetoId) {
  const projeto = achar(d.projetos, projetoId);
  return { projeto, cliente: projeto && achar(d.clientes, projeto.cliente_id) };
}

const valorTexto = (p) => [
  Number(p.valor_unico) > 0 && euros(p.valor_unico),
  Number(p.valor_mensal) > 0 && `${euros(p.valor_mensal)}/mês`,
].filter(Boolean).join(" + ") || euros(0);

/* ---------- formulários ---------- */

/** `padrao`: o estado de um novo ("potencial" quando se cria a partir de Leads). */
export function formCliente(c, cliente, padrao = "ativo") {
  const lead = cliente ? ehLead(cliente) : padrao === "potencial";
  formulario({
    titulo: cliente ? (lead ? "Editar lead" : "Editar cliente") : (lead ? "Nova lead" : "Novo cliente"),
    valores: cliente || { estado: padrao },
    campos: [
      { nome: "nome", rotulo: "Empresa ou nome", obrigatorio: true, largo: true },
      { nome: "estado", rotulo: "Estado", tipo: "select", opcoes: Object.entries(CLIENTE) },
      ...(c.d.emailsAtivos ? [{ nome: "entidade", rotulo: "Tipo", tipo: "select", opcoes: [["", "Por definir"], ["empresa", "Empresa"], ["individual", "Pessoa singular"]],
        ajuda: "Avisa-te antes de enviar emails comerciais a pessoas singulares." }] : []),
      { nome: "nif", rotulo: "NIF" },
      { nome: "website", rotulo: "Website", tipo: "url" },
      { nome: "origem", rotulo: "Como chegou até nós" },
      { nome: "objetivo", rotulo: "Objetivo do cliente", tipo: "textarea" },
      { nome: "notas", rotulo: "Notas", tipo: "textarea" },
      ...(cliente ? [] : [
        { nome: "contacto_nome", rotulo: "Pessoa de contacto" },
        { nome: "contacto_email", rotulo: "Email", tipo: "email" },
        { nome: "contacto_telefone", rotulo: "Telefone", tipo: "tel" },
      ]),
    ],
    guardar: ({ contacto_nome, contacto_email, contacto_telefone, ...dados }) =>
      cliente
        ? c.acoes.guardar("clientes", dados, cliente.id)
        : c.acoes.novoCliente(dados, contacto_nome && { nome: contacto_nome, email: contacto_email, telefone: contacto_telefone, principal: true }),
    apagar: cliente && (() => c.acoes.apagar("clientes", cliente.id,
      `Apagar ${cliente.nome}? Apaga também os contactos, projetos, propostas, pagamentos e faturas, incluindo os já recebidos. Não há como recuperar.`, listaDe(cliente))),
  });
}

function formContacto(c, clienteId, contacto) {
  formulario({
    titulo: contacto ? "Editar contacto" : "Novo contacto",
    valores: contacto,
    campos: [
      { nome: "nome", rotulo: "Nome", obrigatorio: true },
      { nome: "cargo", rotulo: "Cargo" },
      { nome: "email", rotulo: "Email", tipo: "email" },
      { nome: "telefone", rotulo: "Telefone", tipo: "tel" },
      { nome: "principal", rotulo: "Contacto principal", tipo: "checkbox" },
      ...(c.d.emailsAtivos ? [{ nome: "nao_contactar", rotulo: "Não contactar por email", tipo: "checkbox", ajuda: "Bloqueia o envio de emails a este contacto." }] : []),
    ],
    guardar: (dados) => c.acoes.guardar("contactos", { ...dados, cliente_id: clienteId }, contacto?.id),
    apagar: contacto && (() => c.acoes.apagar("contactos", contacto.id, `Apagar o contacto ${contacto.nome}?`)),
  });
}

function formProjeto(c, clienteId, projeto) {
  const servicos = [...c.d.servicos].sort((a, b) => a.ordem - b.ordem).filter((s) => s.ativo || projeto?.servicos.includes(s.id));
  formulario({
    titulo: projeto ? "Editar projeto" : "Novo projeto",
    valores: projeto,
    campos: [
      { nome: "nome", rotulo: "Nome do projeto", obrigatorio: true, largo: true },
      { nome: "estado", rotulo: "Estado", tipo: "select", opcoes: Object.entries(PROJETO) },
      { nome: "inicio", rotulo: "Início", tipo: "date" },
      { nome: "fim", rotulo: "Fim previsto", tipo: "date" },
      { nome: "servicos", rotulo: "Serviços", tipo: "checks", opcoes: servicos.map((s) => [s.id, s.nome]) },
      { nome: "objetivo", rotulo: "Objetivo do projeto", tipo: "textarea" },
      { nome: "notas", rotulo: "Notas", tipo: "textarea" },
    ],
    guardar: (dados) => c.acoes.guardar("projetos", { ...dados, cliente_id: clienteId }, projeto?.id),
    apagar: projeto && (() => c.acoes.apagar("projetos", projeto.id, `Apagar o projeto ${projeto.nome}, com as suas propostas, pagamentos e faturas?`)),
  });
}

const opcoesProjetos = (d) => d.projetos
  .map((p) => [p.id, `${achar(d.clientes, p.cliente_id)?.nome} · ${p.nome}`])
  .sort((a, b) => a[1].localeCompare(b[1], "pt"));

export function formProposta(c, proposta, projetoId) {
  formulario({
    titulo: proposta ? "Editar proposta" : "Nova proposta",
    valores: proposta || { projeto_id: projetoId, iva: 23, prestacoes: 1 },
    campos: [
      { nome: "projeto_id", rotulo: "Cliente e projeto", tipo: "select", opcoes: opcoesProjetos(c.d), largo: true },
      { nome: "titulo", rotulo: "Título", obrigatorio: true, largo: true },
      { nome: "estado", rotulo: "Estado", tipo: "select", opcoes: ["rascunho", "enviada", "negociacao", "aceite", "recusada"].map((k) => [k, PROPOSTA[k]]),
        ajuda: "Ao aceitar, os pagamentos são criados sozinhos." },
      { nome: "iva", rotulo: "IVA (%)", tipo: "number" },
      { nome: "valor_unico", rotulo: "Valor único, sem IVA (€)", tipo: "number" },
      { nome: "prestacoes", rotulo: "Em quantas prestações", tipo: "number", passo: "1", minimo: 1, maximo: 6, vazio: 1 },
      { nome: "valor_mensal", rotulo: "Mensalidade, sem IVA (€)", tipo: "number" },
      { nome: "meses", rotulo: "Número de meses", tipo: "number", passo: "1", minimo: 1, vazio: null, ajuda: "Vazio: sem fim." },
      { nome: "inicio_em", rotulo: "Primeiro pagamento", tipo: "date", ajuda: "Vazio: a data em que for aceite." },
      { nome: "fim_mensalidade", rotulo: "Fim da mensalidade", tipo: "date", ajuda: "Para terminar uma parceria." },
      { nome: "enviada_em", rotulo: "Enviada em", tipo: "date" },
      { nome: "decidida_em", rotulo: "Decidida em", tipo: "date" },
      { nome: "proximo_passo", rotulo: "Próximo passo", largo: true },
      { nome: "proximo_contacto", rotulo: "Voltar a contactar em", tipo: "date" },
      { nome: "notas", rotulo: "Notas", tipo: "textarea" },
    ],
    guardar: (dados) => c.acoes.guardarProposta(dados, proposta),
    apagar: proposta && (() => c.acoes.apagarProposta(proposta)),
  });
}

function formPagamento(c, pagamento, projetoId) {
  formulario({
    titulo: pagamento ? "Editar pagamento" : "Novo pagamento",
    valores: pagamento || { projeto_id: projetoId, iva: 23, vence_em: c.hoje },
    campos: [
      { nome: "projeto_id", rotulo: "Cliente e projeto", tipo: "select", opcoes: opcoesProjetos(c.d), largo: true },
      { nome: "descricao", rotulo: "Descrição", obrigatorio: true, largo: true },
      { nome: "valor", rotulo: "Valor, sem IVA (€)", tipo: "number", obrigatorio: true },
      { nome: "iva", rotulo: "IVA (%)", tipo: "number" },
      { nome: "vence_em", rotulo: "Vence em", tipo: "date", obrigatorio: true },
      { nome: "recebido_em", rotulo: "Recebido em", tipo: "date", ajuda: "Vazio: por receber." },
    ],
    guardar: (dados) => c.acoes.guardar("pagamentos", dados, pagamento?.id),
    apagar: pagamento && (() => c.acoes.apagar("pagamentos", pagamento.id, `Apagar o pagamento "${pagamento.descricao}"?`)),
  });
}

/* ---------- blocos partilhados ---------- */

/** Anexar, abrir ou remover a fatura de um pagamento ou custo. Um recebido, ou um custo, sem fatura pede-a em tinta cheia. */
export function celulaFatura(c, p, deTabela = "pagamentos") {
  const escolher = h("input", {
    type: "file", accept: "application/pdf,image/png,image/jpeg", hidden: true, "aria-label": `Anexar fatura a ${p.descricao}`,
    onchange: (e) => {
      const ficheiro = e.target.files[0];
      e.target.value = "";
      if (ficheiro) c.acoes.anexarFatura(deTabela, p, ficheiro);
    },
  });
  if (!p.fatura_ficheiro) {
    const falta = deTabela === "custos" || p.recebido_em;
    return h("span", { class: `fatura${falta ? " fatura--falta" : ""}` }, escolher, botao("Anexar fatura", () => escolher.click(), "btn--texto fatura__anexar"));
  }
  return h("span", { class: "fatura" },
    botao(p.fatura_nome || "Fatura", () => c.acoes.abrirFatura(p), "btn--texto btn--item fatura__abrir"),
    botao("Remover", () => c.acoes.removerFatura(deTabela, p), "btn--texto fatura__remover"));
}

function tabelaPagamentos(c, lista, vazio, comCliente = true) {
  const colunas = [
    ...(comCliente ? [{ titulo: "Cliente" }] : []),
    { titulo: "Descrição" }, { titulo: "Vence" }, { titulo: "Sem IVA", num: true }, { titulo: "Com IVA", num: true }, { titulo: "Fatura" }, { titulo: "" },
  ];
  return tabela(colunas, lista.map((p) => {
    const estado = L.estadoPagamento(p, c.hoje);
    const acao = p.recebido_em
      ? h("span", { class: "recebido" }, `Recebido ${dataPT(p.recebido_em)}`, botao("Anular", () => c.acoes.receber(p, null), "btn--texto"))
      : botao("Marcar recebido", () => c.acoes.receber(p, c.hoje), "btn--linha");
    return {
      classe: estado,
      celulas: [
        ...(comCliente ? [ligacaoCliente(de(c.d, p.projeto_id).cliente)] : []),
        botao(p.descricao, () => formPagamento(c, p), "btn--texto btn--item"),
        h("span", { class: estado === "atraso" ? "atraso" : "" }, dataPT(p.vence_em), estado === "atraso" ? " (em atraso)" : ""),
        euros(p.valor), euros(L.comIva(p.valor, p.iva)), celulaFatura(c, p), acao,
      ],
    };
  }), vazio);
}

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

export const cabecalho = (titulo, ...acoes) => h("header", { class: "topo" }, h("h1", null, titulo), h("div", { class: "topo__acoes" }, acoes));
/** Painel: cabeçalho com título e ação, depois o conteúdo encostado às bordas. */
export const seccao = (titulo, acao, ...conteudo) => h("section", { class: "painel" }, h("header", { class: "painel__topo" }, h("h2", null, titulo), acao), ...conteudo);
/** Faixa de subtítulo dentro de um painel que tem mais do que uma tabela. */
const sub = (titulo, acao) => h("div", { class: "painel__sub" }, h("h4", null, titulo), acao);
const painelVazio = (texto) => h("div", { class: "painel" }, h("p", { class: "vazio" }, texto));
export const numero = (rotulo, valor, nota, classe = "") =>
  h("div", { class: `numero ${classe}`.trim() }, h("span", null, rotulo), h("strong", null, valor), h("small", null, nota));

/* ---------- Início ---------- */

export function inicio(c) {
  const r = L.resumo(c.d, c.hoje);
  const [ano, mes] = c.hoje.split("-").map(Number);
  const meses = Array.from({ length: 12 }, (_, i) => L.somaMeses(`${c.hoje.slice(0, 7)}-01`, i - 11).slice(0, 7));
  const valores = meses.map((m) => L.recebidoEm(c.d.pagamentos, m));
  const maximo = Math.max(...valores, 1);
  const limite = L.somaDias(c.hoje, 30);
  const cobrar = c.d.pagamentos.filter((p) => !p.recebido_em && p.vence_em <= limite).sort(porVencimento);
  const seguir = c.d.propostas
    .filter((p) => L.ABERTAS.includes(p.estado))
    .sort((a, b) => (a.proximo_contacto || "9999").localeCompare(b.proximo_contacto || "9999"));

  const metaTexto = (recebido, meta) => (meta ? `de ${euros(meta)} (${Math.round((recebido / meta) * 100)}%)` : "sem meta definida");
  const recebido = (rotulo, valor, meta) =>
    h("div", null, h("span", null, rotulo), h("strong", null, euros(valor)), barra(valor, meta), h("small", null, metaTexto(valor, meta)));
  const total12 = L.soma(valores);

  const grafico = h("div", { class: "grafico" },
    h("div", { class: "grafico__area" }, meses.map((m, i) => {
      const coluna = h("i", null);
      coluna.style.setProperty("--h", valores[i] / maximo);
      return h("div", { class: "grafico__col", title: `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}: ${euros(valores[i])}` },
        valores[i] > 0 ? h("span", { class: "grafico__valor" }, eurosCurto(valores[i])) : null, coluna);
    })),
    h("div", { class: "grafico__eixo" }, meses.map((m, i) =>
      h("span", { class: i === meses.length - 1 ? "atual" : "" }, MESES[Number(m.slice(5)) - 1].slice(0, 3)))),
    total12 === 0 ? h("p", { class: "grafico__vazio" }, "Ainda sem recebimentos nestes 12 meses.") : null);

  return [
    cabecalho("Início", botao("Novo cliente", () => formCliente(c), "btn--cheio")),
    h("section", { class: "painel", "aria-label": "Resumo" },
      h("div", { class: "destaque" },
        recebido(`Recebido em ${MESES[mes - 1].toLowerCase()}`, r.recebidoMes, r.metaMes),
        recebido(`Recebido em ${ano}`, r.recebidoAno, r.metaAno)),
      h("div", { class: "numeros" },
        numero("Em atraso", euros(r.emAtraso), "por receber, já vencido", r.emAtraso > 0 ? "numero--alerta" : ""),
        numero("A receber", euros(r.aReceber30), "nos próximos 30 dias"),
        numero("Propostas em aberto", euros(r.valorAberto), r.nAbertas === 1 ? "1 proposta" : `${r.nAbertas} propostas`),
        numero("Mensalidades ativas", euros(r.mensal), "por mês, sem IVA"))),
    seccao("Recebido nos últimos 12 meses", h("span", { class: "total" }, `${euros(total12)} no total`), grafico),
    seccao("A cobrar", h("a", { href: "/pagamentos" }, "Todos os pagamentos"),
      tabelaPagamentos(c, cobrar, "Nada em atraso nem a vencer nos próximos 30 dias.")),
    seccao("A seguir", h("a", { href: "/propostas" }, "Todas as propostas"),
      tabela([{ titulo: "Cliente" }, { titulo: "Proposta" }, { titulo: "Próximo passo" }, { titulo: "Contactar" }, { titulo: "Valor", num: true }],
        seguir.map((p) => ({ celulas: [
          ligacaoCliente(de(c.d, p.projeto_id).cliente),
          botao(p.titulo, () => formProposta(c, p), "btn--texto btn--item"),
          p.proximo_passo || "",
          h("span", { class: p.proximo_contacto && p.proximo_contacto <= c.hoje ? "atraso" : "" }, dataPT(p.proximo_contacto)),
          valorTexto(p),
        ] })), "Sem propostas enviadas à espera de resposta.")),
  ];
}

/* ---------- Clientes ---------- */

export function clientes(c) {
  const corpo = h("div", null);
  const contagem = h("span", { class: "total" });
  const desenhar = () => {
    const procura = (c.estado.procura || "").toLowerCase();
    const lista = [...c.d.clientes].sort(porNome).filter((cl) => {
      if (ehLead(cl)) return false; // as leads têm a sua página
      if (c.estado.filtroCliente && cl.estado !== c.estado.filtroCliente) return false;
      const contactos = c.d.contactos.filter((k) => k.cliente_id === cl.id).map((k) => `${k.nome} ${k.email} ${k.telefone}`);
      return !procura || [cl.nome, cl.nif, ...contactos].join(" ").toLowerCase().includes(procura);
    });
    contagem.textContent = lista.length === 1 ? "1 cliente" : `${lista.length} clientes`;
    corpo.replaceChildren(tabela(
      [{ titulo: "Cliente" }, { titulo: "Estado" }, { titulo: "Contacto" }, { titulo: "Projetos", num: true }, { titulo: "Recebido", num: true }, { titulo: "Em atraso", num: true }],
      lista.map((cl) => {
        const projetos = c.d.projetos.filter((p) => p.cliente_id === cl.id);
        const ids = new Set(projetos.map((p) => p.id));
        const pagos = c.d.pagamentos.filter((p) => ids.has(p.projeto_id));
        const contactos = c.d.contactos.filter((k) => k.cliente_id === cl.id);
        const principal = contactos.find((k) => k.principal) || contactos[0];
        const atraso = L.soma(pagos.filter((p) => L.estadoPagamento(p, c.hoje) === "atraso").map((p) => p.valor));
        return { celulas: [
          h("a", { href: `/clientes/${cl.id}`, class: "forte" }, cl.nome),
          estadoTag(cl.estado, CLIENTE[cl.estado]),
          principal ? [principal.nome, principal.telefone && ` · ${principal.telefone}`] : "",
          projetos.length,
          euros(L.soma(pagos.filter((p) => p.recebido_em).map((p) => p.valor))),
          h("span", { class: atraso ? "atraso" : "" }, euros(atraso)),
        ] };
      }),
      c.d.clientes.some((cl) => !ehLead(cl)) ? "Nenhum cliente corresponde à procura." : "Ainda não há clientes. Uma lead passa a cliente quando a convertes ou quando uma proposta é aceite."));
  };
  desenhar();
  return [
    cabecalho("Clientes", botao("Novo cliente", () => formCliente(c), "btn--cheio")),
    h("section", { class: "painel" },
      h("div", { class: "painel__barra" },
        h("input", { type: "search", placeholder: "Procurar por nome, NIF, email ou telefone", "aria-label": "Procurar clientes", value: c.estado.procura || "",
          oninput: (e) => { c.estado.procura = e.target.value; desenhar(); } }),
        h("select", { "aria-label": "Filtrar por estado", onchange: (e) => { c.estado.filtroCliente = e.target.value; desenhar(); } },
          [["", "Ativos e inativos"], ["ativo", CLIENTE.ativo], ["antigo", CLIENTE.antigo]].map(([v, t]) => h("option", { value: v, selected: v === (c.estado.filtroCliente || "") }, t))),
        contagem),
      corpo),
  ];
}

/* ---------- Leads ---------- */

export function leads(c) {
  const corpo = h("div", null);
  const contagem = h("span", { class: "total" });
  const desenhar = () => {
    const procura = (c.estado.procuraLead || "").toLowerCase();
    const lista = c.d.clientes.filter(ehLead)
      .sort((a, b) => (b.criado_em || "").localeCompare(a.criado_em || "") || porNome(a, b)) // as mais recentes primeiro
      .filter((cl) => {
        const contactos = c.d.contactos.filter((k) => k.cliente_id === cl.id).map((k) => `${k.nome} ${k.email} ${k.telefone}`);
        return !procura || [cl.nome, cl.nif, cl.origem, ...contactos].join(" ").toLowerCase().includes(procura);
      });
    contagem.textContent = lista.length === 1 ? "1 lead" : `${lista.length} leads`;
    corpo.replaceChildren(tabela(
      [{ titulo: "Lead" }, { titulo: "Contacto" }, { titulo: "Email" }, { titulo: "Origem" }, { titulo: "Propostas", num: true }, { titulo: "" }],
      lista.map((cl) => {
        const contactos = c.d.contactos.filter((k) => k.cliente_id === cl.id);
        const principal = contactos.find((k) => k.principal) || contactos[0];
        const projetos = new Set(c.d.projetos.filter((p) => p.cliente_id === cl.id).map((p) => p.id));
        return { celulas: [
          h("a", { href: `/leads/${cl.id}`, class: "forte" }, cl.nome),
          principal ? [principal.nome, principal.telefone && ` · ${principal.telefone}`] : "",
          principal?.email ? h("a", { href: `mailto:${principal.email}` }, principal.email) : "",
          cl.origem || "",
          c.d.propostas.filter((p) => projetos.has(p.projeto_id)).length,
          botao("Converter em cliente", () => c.acoes.converterEmCliente(cl), "btn--linha"),
        ] };
      }),
      c.d.clientes.some(ehLead) ? "Nenhuma lead corresponde à procura." : "Ainda não há leads. Importa uma lista de emails ou cria a primeira."));
  };
  desenhar();
  return [
    cabecalho("Leads", [
      botao("Importar emails", () => c.acoes.ir("/leads/importar"), "btn--linha"),
      botao("Nova lead", () => formCliente(c, undefined, "potencial"), "btn--cheio"),
    ]),
    h("section", { class: "painel" },
      h("div", { class: "painel__barra" },
        h("input", { type: "search", placeholder: "Procurar por nome, email, telefone ou origem", "aria-label": "Procurar leads", value: c.estado.procuraLead || "",
          oninput: (e) => { c.estado.procuraLead = e.target.value; desenhar(); } }),
        contagem),
      corpo),
  ];
}

/** Colar emails (ou escolher um CSV), ver o que entra e importar como leads, cada uma com o seu contacto. */
export function importarLeads(c) {
  const existentes = c.d.contactos.map((k) => k.email);
  const texto = h("textarea", { id: "importar-texto", rows: 10, value: c.estado.importarTexto || "",
    placeholder: "rita@hotelmar.pt\nPaulo Silva <paulo@quinta.pt>\n\nou uma tabela com cabeçalho:\nnome;email;empresa;telefone" });
  const origem = h("input", { id: "importar-origem", value: c.estado.importarOrigem ?? "Importação", maxLength: 80, autocomplete: "off" });
  const entidade = h("select", { id: "importar-entidade" },
    [["", "Por definir"], ["empresa", "Empresa"], ["individual", "Pessoa singular"]].map(([v, t]) => h("option", { value: v }, t)));
  const ficheiro = h("input", { id: "importar-ficheiro", type: "file", accept: ".csv,.txt,text/csv,text/plain",
    onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      texto.value = await f.text();
      e.target.value = "";
      ver();
    } });
  const resumo = h("p", { class: "nota" });
  const lista = h("div", null);
  const erro = h("p", { class: "erro", role: "alert" });
  const importar = botao("Importar", () => fazer(), "btn--cheio");
  let lidas = [];
  const SITUACAO = { nova: "Nova", repetida: "Já existe", invalida: "Email inválido" };

  const ver = () => {
    c.estado.importarTexto = texto.value;
    lidas = L.lerLeads(texto.value, existentes);
    const novas = lidas.filter((l) => l.situacao === "nova");
    const outras = lidas.length - novas.length;
    importar.disabled = !novas.length;
    importar.textContent = novas.length === 1 ? "Importar 1 lead" : `Importar ${novas.length} leads`;
    resumo.textContent = !lidas.length ? "" : `${novas.length} ${novas.length === 1 ? "nova" : "novas"}${outras ? `; ${outras} ficam de fora (repetidas ou inválidas)` : ""}.`;
    lista.replaceChildren(lidas.length ? tabela([{ titulo: "Linha", num: true }, { titulo: "Email" }, { titulo: "Nome" }, { titulo: "Empresa" }, { titulo: "" }],
      lidas.map((l) => ({ celulas: [l.linha, l.email, l.nome || "", l.empresa || "",
        h("span", { class: `estado estado--${l.situacao === "nova" ? "ativo" : "cancelado"}` }, SITUACAO[l.situacao])] })), "") : "");
  };

  async function fazer() {
    erro.textContent = "";
    c.estado.importarOrigem = origem.value;
    const novas = lidas.filter((l) => l.situacao === "nova");
    // a lead fica com o nome da empresa (ou da pessoa, ou o email); o contacto com o nome da pessoa (ou o início do email)
    const linhas = novas.map((l) => {
      const id = crypto.randomUUID();
      return {
        cliente: { id, nome: l.empresa || l.nome || l.email, estado: "potencial", origem: origem.value.trim() || null, ...(c.d.emailsAtivos ? { entidade: entidade.value || null } : {}) },
        contacto: { id: crypto.randomUUID(), cliente_id: id, nome: l.nome || l.email.split("@")[0], email: l.email, telefone: l.telefone || null, principal: true },
      };
    });
    importar.disabled = true;
    try {
      await c.acoes.importarLeads(linhas);
      c.estado.importarTexto = "";
    } catch (falha) {
      erro.textContent = falha.message;
      importar.disabled = false;
    }
  }

  texto.addEventListener("input", ver);
  ver();
  const campo = (rotulo, id, controlo, ajuda, largo = true) =>
    h("div", { class: `campo${largo ? " campo--largo" : ""}` }, h("label", { for: id }, rotulo), controlo, ajuda && h("small", null, ajuda));
  return [
    h("p", { class: "voltar" }, h("a", { href: "/leads" }, "← Leads")),
    cabecalho("Importar emails"),
    h("section", { class: "painel" },
      h("div", { class: "painel__corpo campos" },
        campo("Emails", "importar-texto", texto,
          "Um por linha, \"Nome <email>\", vários separados por vírgulas, ou uma tabela copiada do Excel com cabeçalho (nome, email, empresa, telefone). Os emails que já existem num contacto ficam de fora."),
        campo("Ou um ficheiro CSV", "importar-ficheiro", ficheiro, null, false),
        campo("Origem", "importar-origem", origem, "Fica em todas as leads desta importação (por exemplo, o evento ou a lista de onde vieram).", false),
        ...(c.d.emailsAtivos ? [campo("Tipo", "importar-entidade", entidade, "Para o aviso antes de enviar emails a pessoas singulares.", false)] : []),
        h("div", { class: "campo campo--largo" }, resumo, erro)),
      lista,
      h("footer", { class: "painel__rodape" }, importar, botao("Cancelar", () => c.acoes.ir("/leads"), "btn--linha"))),
  ];
}

export function cliente(c, id) {
  const cl = achar(c.d.clientes, id);
  if (!cl) return [cabecalho("Não encontrado"), h("p", null, h("a", { href: "/clientes" }, "Voltar aos clientes"))];
  const lead = ehLead(cl);
  const contactos = c.d.contactos.filter((k) => k.cliente_id === id).sort((a, b) => b.principal - a.principal);
  const projetos = c.d.projetos.filter((p) => p.cliente_id === id);
  const ficha = [["NIF", cl.nif], ["Origem", cl.origem], ["Website", /^https?:\/\//i.test(cl.website || "") ? h("a", { href: cl.website, target: "_blank", rel: "noopener noreferrer" }, cl.website) : cl.website],
    ["Objetivo", cl.objetivo], ["Notas", cl.notas]].filter(([, v]) => v);

  return [
    h("p", { class: "voltar" }, h("a", { href: listaDe(cl) }, lead ? "← Leads" : "← Clientes")),
    cabecalho([cl.nome, " ", estadoTag(cl.estado, CLIENTE[cl.estado])],
      lead ? botao("Converter em cliente", () => c.acoes.converterEmCliente(cl), "btn--cheio") : null,
      botao(lead ? "Editar lead" : "Editar cliente", () => formCliente(c, cl))),
    ficha.length ? h("section", { class: "painel" }, h("dl", { class: "ficha painel__corpo" }, ficha.map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v))))) : null,
    seccao("Contactos", botao("Adicionar contacto", () => formContacto(c, id), "btn--linha"),
      tabela([{ titulo: "Nome" }, { titulo: "Cargo" }, { titulo: "Email" }, { titulo: "Telefone" }],
        contactos.map((k) => ({ celulas: [
          h("span", null, botao(k.nome, () => formContacto(c, id, k), "btn--texto btn--item"), k.principal ? h("small", null, " principal") : null,
            k.nao_contactar ? h("small", null, " não contactar") : null),
          k.cargo || "",
          k.email ? h("a", { href: `mailto:${k.email}` }, k.email) : "",
          k.telefone ? h("a", { href: `tel:${k.telefone.replace(/\s/g, "")}` }, k.telefone) : "",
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
      h("header", { class: "grupo__topo" }, h("h2", null, "Projetos"), botao("Novo projeto", () => formProjeto(c, id), "btn--cheio")),
      projetos.length ? null : painelVazio("Sem projetos. Crie um para poder fazer propostas."),
      projetos.map((p) => {
        const propostas = c.d.propostas.filter((x) => x.projeto_id === p.id);
        const pagamentos = c.d.pagamentos.filter((x) => x.projeto_id === p.id).sort(porVencimento);
        const servicos = p.servicos.map((s) => achar(c.d.servicos, s)?.nome).filter(Boolean);
        const aberto = c.estado.verPagamentos?.[p.id];
        // por omissão: o que está vencido ou a vencer e as próximas 3 parcelas; o resto fica a um clique
        const proximos = pagamentos.filter((x) => !x.recebido_em).slice(0, Math.max(3, pagamentos.filter((x) => !x.recebido_em && x.vence_em <= c.hoje).length));
        const meta = [servicos.join(" · "), p.inicio && `desde ${dataPT(p.inicio)}`, p.fim && `até ${dataPT(p.fim)}`].filter(Boolean).join("  ·  ");
        const detalhes = [meta && h("p", { class: "projeto__meta" }, meta), p.objetivo && h("p", null, h("b", null, "Objetivo: "), p.objetivo),
          p.notas && h("p", { class: "projeto__meta" }, p.notas)].filter(Boolean);
        return h("article", { class: "painel projeto" },
          h("header", { class: "painel__topo" },
            h("h3", null, p.nome, " ", estadoTag(p.estado, PROJETO[p.estado])),
            botao("Editar projeto", () => formProjeto(c, id, p), "btn--texto")),
          detalhes.length ? h("div", { class: "painel__corpo projeto__detalhes" }, detalhes) : null,
          sub("Propostas"),
          tabela([{ titulo: "Proposta" }, { titulo: "Estado" }, { titulo: "Próximo passo" }, { titulo: "Valor", num: true }],
            propostas.map((q) => ({ celulas: [
              botao(q.titulo, () => formProposta(c, q), "btn--texto btn--item"),
              estadoTag(q.estado, PROPOSTA[q.estado]),
              [q.proximo_passo, q.proximo_contacto && ` (${dataPT(q.proximo_contacto)})`],
              valorTexto(q),
            ] })), "Sem propostas."),
          pagamentos.length ? [
            sub("Pagamentos", botao(aberto ? "Mostrar só os próximos" : `Ver todos (${pagamentos.length})`,
              () => { c.estado.verPagamentos = { ...c.estado.verPagamentos, [p.id]: !aberto }; c.acoes.desenhar(); }, "btn--texto")),
            tabelaPagamentos(c, aberto ? pagamentos : proximos, "Tudo recebido.", false),
          ] : null,
          h("footer", { class: "painel__rodape" },
            botao("Nova proposta", () => formProposta(c, null, p.id), "btn--linha"),
            botao("Novo pagamento", () => formPagamento(c, null, p.id), "btn--linha")));
      })),
  ];
}

/* ---------- Propostas ---------- */

export function propostas(c) {
  const novo = () => (c.d.projetos.length ? formProposta(c) : c.acoes.avisar("Crie primeiro um cliente e um projeto."));
  return [
    cabecalho("Propostas", botao("Nova proposta", novo, "btn--cheio")),
    Object.entries(PROPOSTA).map(([estado, nome]) => {
      const lista = c.d.propostas.filter((p) => p.estado === estado);
      return seccao(nome, h("span", { class: "total" }, lista.length ? `${lista.length} · ${euros(L.soma(lista.map(L.valorProposta)))}` : "Nenhuma"),
        tabela([{ titulo: "Cliente", largura: "16%" }, { titulo: "Proposta", largura: "18%" }, { titulo: "Próximo passo", largura: "17%" }, { titulo: "Contactar", largura: "11%" },
          { titulo: "Valor", num: true, largura: "20%" }, { titulo: "Mudar estado", largura: "18%" }],
          lista.map((p) => ({ celulas: [
            ligacaoCliente(de(c.d, p.projeto_id).cliente),
            botao(p.titulo, () => formProposta(c, p), "btn--texto btn--item"),
            p.proximo_passo || "",
            dataPT(p.proximo_contacto),
            valorTexto(p),
            h("select", { "aria-label": `Estado de ${p.titulo}`, onchange: (e) => c.acoes.mudarEstado(p, e.target.value) },
              Object.entries(PROPOSTA).map(([v, t]) => h("option", { value: v, selected: v === p.estado }, t))),
          ] })), ""));
    }),
    h("p", { class: "nota" }, "O total soma o valor único e a mensalidade vezes os meses (12 quando não tem fim)."),
  ];
}

/* ---------- Pagamentos ---------- */

export function pagamentos(c) {
  const mes = c.estado.mes || c.hoje.slice(0, 7);
  const atraso = c.estado.soAtraso;
  const lista = c.d.pagamentos
    .filter((p) => (atraso ? L.estadoPagamento(p, c.hoje) === "atraso" : p.vence_em.startsWith(mes) || p.recebido_em?.startsWith(mes)))
    .sort(porVencimento);
  const pendentes = lista.filter((p) => !p.recebido_em);
  const porReceber = L.soma(pendentes.map((p) => p.valor));
  const nPorReceber = pendentes.length;
  const mudar = (n) => { c.estado.mes = L.somaMeses(`${mes}-01`, n).slice(0, 7); c.estado.soAtraso = false; c.acoes.desenhar(); };
  const novo = () => (c.d.projetos.length ? formPagamento(c) : c.acoes.avisar("Crie primeiro um cliente e um projeto."));
  return [
    cabecalho("Pagamentos", botao("Novo pagamento", novo, "btn--cheio")),
    h("section", { class: "painel" },
      h("div", { class: "painel__barra" },
        h("div", { class: "mes" },
          botao("←", () => mudar(-1), "btn--linha"),
          h("strong", null, `${MESES[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}`),
          botao("→", () => mudar(1), "btn--linha")),
        h("span", { class: "folga" }),
        botao(atraso ? "Voltar ao mês" : "Ver só em atraso", () => { c.estado.soAtraso = !atraso; c.acoes.desenhar(); }, "btn--linha")),
      h("div", { class: `numeros ${atraso ? "numeros--1" : "numeros--2"}` },
        atraso ? null : numero("Recebido", euros(L.recebidoEm(c.d.pagamentos, mes)), "neste mês, sem IVA"),
        numero(atraso ? "Em atraso" : "Por receber", euros(porReceber), nPorReceber === 1 ? "1 pagamento, sem IVA" : `${nPorReceber} pagamentos, sem IVA`, atraso && porReceber > 0 ? "numero--alerta" : "")),
      tabelaPagamentos(c, lista, atraso ? "Nada em atraso." : "Sem pagamentos neste mês.")),
  ];
}

/* ---------- Metas ---------- */

export function metas(c) {
  const ano = c.estado.ano || Number(c.hoje.slice(0, 4));
  const mudar = (n) => { c.estado.ano = ano + n; c.acoes.desenhar(); };
  const campo = (mes, rotulo) => h("input", {
    type: "number", min: 0, step: "0.01", "aria-label": `Meta: ${rotulo}`, value: L.metaDe(c.d.metas, ano, mes) || "", placeholder: "Sem meta",
    onchange: (e) => c.acoes.guardarMeta({ ano, mes, valor: Number(e.target.value || 0) }),
  });
  const linha = (rotulo, mes, recebido, classe = "") => {
    const meta = L.metaDe(c.d.metas, ano, mes);
    return { classe, celulas: [h("b", null, rotulo), campo(mes, rotulo), euros(recebido), meta ? `${Math.round((recebido / meta) * 100)}%` : "", barra(recebido, meta)] };
  };
  const somaMensais = L.soma(MESES.map((_, i) => L.metaDe(c.d.metas, ano, i + 1)));
  return [
    cabecalho("Metas", h("div", { class: "mes" }, botao("←", () => mudar(-1), "btn--linha"), h("strong", null, ano), botao("→", () => mudar(1), "btn--linha"))),
    h("section", { class: "painel" },
      tabela([{ titulo: "Período" }, { titulo: "Meta (€, sem IVA)" }, { titulo: "Recebido", num: true }, { titulo: "Cumprido", num: true }, { titulo: "Progresso" }],
        [linha(`Ano de ${ano}`, 0, L.recebidoEm(c.d.pagamentos, String(ano)), "linha--total"),
          ...MESES.map((nome, i) => linha(nome, i + 1, L.recebidoEm(c.d.pagamentos, `${ano}-${String(i + 1).padStart(2, "0")}`)))], ""),
      h("p", { class: "painel__rodape nota" }, `As metas dos meses somam ${euros(somaMensais)}. Conta o que foi recebido, pela data de recebimento.`)),
  ];
}

/* ---------- Definições ---------- */

const EXPORTAR = {
  clientes: ["nome", "nif", "estado", "website", "origem", "objetivo", "notas"],
  contactos: ["cliente", "nome", "cargo", "email", "telefone", "principal"],
  projetos: ["cliente", "nome", "estado", "inicio", "fim", "servicos", "objetivo", "notas"],
  propostas: ["cliente", "projeto", "titulo", "estado", "valor_unico", "prestacoes", "valor_mensal", "meses", "iva", "enviada_em", "decidida_em", "proximo_passo", "proximo_contacto", "notas"],
  pagamentos: ["cliente", "projeto", "descricao", "valor", "iva", "vence_em", "recebido_em", "fatura_nome"],
  custos: ["cliente", "projeto", "descricao", "categoria", "fornecedor", "valor", "iva", "data", "fatura_nome", "notas"],
};

function exportar(c, nome) {
  const linhas = c.d[nome].map((l) => {
    const { projeto, cliente: dono } = l.projeto_id ? de(c.d, l.projeto_id) : {};
    return {
      ...l,
      cliente: (dono || achar(c.d.clientes, l.cliente_id))?.nome,
      projeto: projeto?.nome,
      servicos: l.servicos?.map((s) => achar(c.d.servicos, s)?.nome),
    };
  });
  const url = URL.createObjectURL(new Blob(["﻿", L.csv(linhas, EXPORTAR[nome])], { type: "text/csv;charset=utf-8" }));
  h("a", { href: url, download: `${nome}-${c.hoje}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formServico(c, servico) {
  formulario({
    titulo: servico ? "Editar serviço" : "Novo serviço",
    valores: servico || { ativo: true, ordem: c.d.servicos.length + 1 },
    campos: [
      { nome: "nome", rotulo: "Nome", obrigatorio: true, largo: true },
      { nome: "ordem", rotulo: "Ordem", tipo: "number", passo: "1" },
      { nome: "ativo", rotulo: "Disponível em novos projetos", tipo: "checkbox" },
    ],
    guardar: (dados) => c.acoes.guardar("servicos", dados, servico?.id),
  });
}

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

export function definicoes(c) {
  const r = c.d.remetente || {};
  return [
    cabecalho("Definições"),
    seccao("Serviços", botao("Novo serviço", () => formServico(c), "btn--linha"),
      tabela([{ titulo: "Serviço" }, { titulo: "Disponível" }, { titulo: "Projetos", num: true }],
        [...c.d.servicos].sort((a, b) => a.ordem - b.ordem).map((s) => ({ celulas: [
          botao(s.nome, () => formServico(c, s), "btn--texto btn--item"),
          s.ativo ? "Sim" : "Não",
          c.d.projetos.filter((p) => p.servicos.includes(s.id)).length,
        ] })), "Sem serviços.")),
    c.d.emailsAtivos ? seccao("Remetente dos emails", botao("Editar", () => formRemetente(c), "btn--linha"),
      h("dl", { class: "ficha painel__corpo" }, [
        ["Designação legal", r.designacao], ["NIF", r.nif], ["Morada", r.morada],
        ["Assina", [r.assina_nome, r.assina_cargo].filter(Boolean).join(", ")], ["Telefone", r.telefone], ["Site", r.website],
      ].map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v || h("span", { class: "nota" }, "Por preencher"))))),
      h("p", { class: "painel__rodape nota" }, r.designacao && r.nif
        ? "O email sai da caixa definida no Supabase (segredo MS_MAILBOX)."
        : "Sem a designação e o NIF o painel não envia emails: vão no rodapé de todos.")) : null,
    seccao("Cópia de segurança", null,
      h("p", { class: "painel__corpo nota" }, "Ficheiros CSV que abrem no Excel ou no Numbers. Contêm dados pessoais: guarde-os num local seguro."),
      h("div", { class: "painel__rodape" }, Object.keys(EXPORTAR).map((n) => botao(`Exportar ${n}`, () => exportar(c, n), "btn--linha")))),
    seccao("Admins", null,
      h("p", { class: "painel__corpo" }, c.d.admins.map((a) => a.nome || "Sem nome").join(", ")),
      h("p", { class: "painel__rodape nota" }, "Juntam-se e retiram-se no Supabase (ver o README).")),
  ];
}
