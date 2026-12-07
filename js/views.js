// Os ecrãs. Cada um recebe o contexto {d: dados, hoje, acoes, estado: filtros} e devolve elementos.
import * as L from "./logic.js";
import { h, euros, dataPT, MESES, botao, tabela, barra, formulario } from "./ui.js";

export const CLIENTE = { potencial: "Potencial", ativo: "Ativo", antigo: "Antigo" };
export const PROJETO = { por_iniciar: "Por iniciar", em_curso: "Em curso", em_pausa: "Em pausa", concluido: "Concluído", cancelado: "Cancelado" };
export const PROPOSTA = { negociacao: "Em negociação", enviada: "Enviada", rascunho: "Rascunho", aceite: "Aceite", recusada: "Recusada" };

const porNome = (a, b) => a.nome.localeCompare(b.nome, "pt");
const porVencimento = (a, b) => a.vence_em.localeCompare(b.vence_em);
const achar = (lista, id) => lista.find((x) => x.id === id);
const estadoTag = (chave, texto) => h("span", { class: `estado estado--${chave}` }, texto);
const ligacaoCliente = (cliente) => (cliente ? h("a", { href: `#/clientes/${cliente.id}` }, cliente.nome) : "");

function de(d, projetoId) {
  const projeto = achar(d.projetos, projetoId);
  return { projeto, cliente: projeto && achar(d.clientes, projeto.cliente_id) };
}

const valorTexto = (p) => [
  Number(p.valor_unico) > 0 && euros(p.valor_unico),
  Number(p.valor_mensal) > 0 && `${euros(p.valor_mensal)}/mês`,
].filter(Boolean).join(" + ") || euros(0);

/* ---------- formulários ---------- */

export function formCliente(c, cliente) {
  formulario({
    titulo: cliente ? "Editar cliente" : "Novo cliente",
    valores: cliente,
    campos: [
      { nome: "nome", rotulo: "Empresa ou nome", obrigatorio: true, largo: true },
      { nome: "estado", rotulo: "Estado", tipo: "select", opcoes: Object.entries(CLIENTE) },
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
      `Apagar ${cliente.nome}? Apaga também os contactos, projetos, propostas e pagamentos, incluindo os já recebidos. Não há como recuperar.`, "#/clientes")),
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
    apagar: projeto && (() => c.acoes.apagar("projetos", projeto.id, `Apagar o projeto ${projeto.nome}, com as suas propostas e pagamentos?`)),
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

function tabelaPagamentos(c, lista, vazio, comCliente = true) {
  const colunas = [
    ...(comCliente ? [{ titulo: "Cliente" }] : []),
    { titulo: "Descrição" }, { titulo: "Vence" }, { titulo: "Sem IVA", num: true }, { titulo: "Com IVA", num: true }, { titulo: "" },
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
        euros(p.valor), euros(L.comIva(p.valor, p.iva)), acao,
      ],
    };
  }), vazio);
}

const cabecalho = (titulo, ...acoes) => h("header", { class: "topo" }, h("h1", null, titulo), h("div", { class: "topo__acoes" }, acoes));
const seccao = (titulo, acao, ...conteudo) => h("section", { class: "seccao" }, h("div", { class: "seccao__topo" }, h("h2", null, titulo), acao), ...conteudo);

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

  const numero = (rotulo, valor, nota, classe = "") =>
    h("div", { class: `numero ${classe}` }, h("span", null, rotulo), h("strong", null, valor), h("small", null, nota));
  const metaTexto = (recebido, meta) => (meta ? `de ${euros(meta)} (${Math.round((recebido / meta) * 100)}%)` : "sem meta definida");

  return [
    cabecalho("Início", botao("Novo cliente", () => formCliente(c), "btn--cheio")),
    h("section", { class: "destaque" },
      h("div", null,
        h("span", null, `Recebido em ${MESES[mes - 1].toLowerCase()}`),
        h("strong", null, euros(r.recebidoMes)),
        barra(r.recebidoMes, r.metaMes),
        h("small", null, metaTexto(r.recebidoMes, r.metaMes))),
      h("div", null,
        h("span", null, `Recebido em ${ano}`),
        h("strong", null, euros(r.recebidoAno)),
        barra(r.recebidoAno, r.metaAno),
        h("small", null, metaTexto(r.recebidoAno, r.metaAno)))),
    h("section", { class: "numeros" },
      numero("Em atraso", euros(r.emAtraso), "por receber, já vencido", r.emAtraso > 0 ? "numero--alerta" : ""),
      numero("A receber", euros(r.aReceber30), "nos próximos 30 dias"),
      numero("Propostas em aberto", euros(r.valorAberto), r.nAbertas === 1 ? "1 proposta" : `${r.nAbertas} propostas`),
      numero("Mensalidades ativas", euros(r.mensal), "por mês, sem IVA")),
    seccao("Recebido nos últimos 12 meses", null,
      h("div", { class: "grafico" }, meses.map((m, i) => {
        const coluna = h("i", null);
        coluna.style.height = `${(valores[i] / maximo) * 100}%`;
        return h("div", { title: `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}: ${euros(valores[i])}` },
          h("div", null, coluna), h("span", null, MESES[Number(m.slice(5)) - 1].slice(0, 3)));
      }))),
    seccao("A cobrar", h("a", { href: "#/pagamentos" }, "Todos os pagamentos"),
      tabelaPagamentos(c, cobrar, "Nada em atraso nem a vencer nos próximos 30 dias.")),
    seccao("A seguir", h("a", { href: "#/propostas" }, "Todas as propostas"),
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
  const desenhar = () => {
    const procura = (c.estado.procura || "").toLowerCase();
    const lista = [...c.d.clientes].sort(porNome).filter((cl) => {
      if (c.estado.filtroCliente && cl.estado !== c.estado.filtroCliente) return false;
      const contactos = c.d.contactos.filter((k) => k.cliente_id === cl.id).map((k) => `${k.nome} ${k.email} ${k.telefone}`);
      return !procura || [cl.nome, cl.nif, ...contactos].join(" ").toLowerCase().includes(procura);
    });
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
          h("a", { href: `#/clientes/${cl.id}`, class: "forte" }, cl.nome),
          estadoTag(cl.estado, CLIENTE[cl.estado]),
          principal ? [principal.nome, principal.telefone && ` · ${principal.telefone}`] : "",
          projetos.length,
          euros(L.soma(pagos.filter((p) => p.recebido_em).map((p) => p.valor))),
          h("span", { class: atraso ? "atraso" : "" }, euros(atraso)),
        ] };
      }),
      c.d.clientes.length ? "Nenhum cliente corresponde à procura." : "Ainda não há clientes. Comece por criar o primeiro."));
  };
  desenhar();
  return [
    cabecalho("Clientes", botao("Novo cliente", () => formCliente(c), "btn--cheio")),
    h("div", { class: "filtros" },
      h("input", { type: "search", placeholder: "Procurar por nome, NIF, email ou telefone", "aria-label": "Procurar clientes", value: c.estado.procura || "",
        oninput: (e) => { c.estado.procura = e.target.value; desenhar(); } }),
      h("select", { "aria-label": "Filtrar por estado", onchange: (e) => { c.estado.filtroCliente = e.target.value; desenhar(); } },
        [["", "Todos os estados"], ...Object.entries(CLIENTE)].map(([v, t]) => h("option", { value: v, selected: v === (c.estado.filtroCliente || "") }, t)))),
    corpo,
  ];
}

export function cliente(c, id) {
  const cl = achar(c.d.clientes, id);
  if (!cl) return [cabecalho("Cliente não encontrado"), h("p", null, h("a", { href: "#/clientes" }, "Voltar aos clientes"))];
  const contactos = c.d.contactos.filter((k) => k.cliente_id === id).sort((a, b) => b.principal - a.principal);
  const projetos = c.d.projetos.filter((p) => p.cliente_id === id);
  const ficha = [["NIF", cl.nif], ["Origem", cl.origem], ["Website", /^https?:\/\//i.test(cl.website || "") ? h("a", { href: cl.website, target: "_blank", rel: "noopener noreferrer" }, cl.website) : cl.website],
    ["Objetivo", cl.objetivo], ["Notas", cl.notas]].filter(([, v]) => v);

  return [
    h("p", { class: "voltar" }, h("a", { href: "#/clientes" }, "← Clientes")),
    cabecalho([cl.nome, " ", estadoTag(cl.estado, CLIENTE[cl.estado])], botao("Editar cliente", () => formCliente(c, cl))),
    ficha.length ? h("dl", { class: "ficha" }, ficha.map(([t, v]) => h("div", null, h("dt", null, t), h("dd", null, v)))) : null,
    seccao("Contactos", botao("Adicionar contacto", () => formContacto(c, id), "btn--linha"),
      tabela([{ titulo: "Nome" }, { titulo: "Cargo" }, { titulo: "Email" }, { titulo: "Telefone" }],
        contactos.map((k) => ({ celulas: [
          h("span", null, botao(k.nome, () => formContacto(c, id, k), "btn--texto btn--item"), k.principal ? h("small", null, " principal") : null),
          k.cargo || "",
          k.email ? h("a", { href: `mailto:${k.email}` }, k.email) : "",
          k.telefone ? h("a", { href: `tel:${k.telefone.replace(/\s/g, "")}` }, k.telefone) : "",
        ] })), "Sem contactos.")),
    seccao("Projetos", botao("Novo projeto", () => formProjeto(c, id), "btn--cheio"),
      projetos.length ? null : h("p", { class: "vazio" }, "Sem projetos. Crie um para poder fazer propostas."),
      projetos.map((p) => {
        const propostas = c.d.propostas.filter((x) => x.projeto_id === p.id);
        const pagamentos = c.d.pagamentos.filter((x) => x.projeto_id === p.id).sort(porVencimento);
        const servicos = p.servicos.map((s) => achar(c.d.servicos, s)?.nome).filter(Boolean);
        const aberto = c.estado.verPagamentos?.[p.id];
        // por omissão: o que está vencido ou a vencer e as próximas 3 parcelas; o resto fica a um clique
        const proximos = pagamentos.filter((x) => !x.recebido_em).slice(0, Math.max(3, pagamentos.filter((x) => !x.recebido_em && x.vence_em <= c.hoje).length));
        return h("article", { class: "projeto" },
          h("div", { class: "projeto__topo" },
            h("h3", null, p.nome, " ", estadoTag(p.estado, PROJETO[p.estado])),
            botao("Editar projeto", () => formProjeto(c, id, p), "btn--texto")),
          h("p", { class: "projeto__meta" }, [servicos.join(" · "), p.inicio && `desde ${dataPT(p.inicio)}`, p.fim && `até ${dataPT(p.fim)}`].filter(Boolean).join("  ·  ")),
          p.objetivo && h("p", null, h("b", null, "Objetivo: "), p.objetivo),
          p.notas && h("p", { class: "projeto__meta" }, p.notas),
          tabela([{ titulo: "Proposta" }, { titulo: "Estado" }, { titulo: "Próximo passo" }, { titulo: "Valor", num: true }],
            propostas.map((q) => ({ celulas: [
              botao(q.titulo, () => formProposta(c, q), "btn--texto btn--item"),
              estadoTag(q.estado, PROPOSTA[q.estado]),
              [q.proximo_passo, q.proximo_contacto && ` (${dataPT(q.proximo_contacto)})`],
              valorTexto(q),
            ] })), "Sem propostas."),
          pagamentos.length ? tabelaPagamentos(c, aberto ? pagamentos : proximos, "Tudo recebido.", false) : null,
          h("div", { class: "projeto__acoes" },
            botao("Nova proposta", () => formProposta(c, null, p.id), "btn--linha"),
            botao("Novo pagamento", () => formPagamento(c, null, p.id), "btn--linha"),
            pagamentos.length ? botao(aberto ? "Mostrar só os próximos" : `Ver todos os pagamentos (${pagamentos.length})`,
              () => { c.estado.verPagamentos = { ...c.estado.verPagamentos, [p.id]: !aberto }; c.acoes.desenhar(); }, "btn--texto") : null));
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
      return seccao(nome, h("span", { class: "total" }, `${lista.length} · ${euros(L.soma(lista.map(L.valorProposta)))}`),
        tabela([{ titulo: "Cliente" }, { titulo: "Proposta" }, { titulo: "Próximo passo" }, { titulo: "Contactar" }, { titulo: "Valor", num: true }, { titulo: "Mudar estado" }],
          lista.map((p) => ({ celulas: [
            ligacaoCliente(de(c.d, p.projeto_id).cliente),
            botao(p.titulo, () => formProposta(c, p), "btn--texto btn--item"),
            p.proximo_passo || "",
            dataPT(p.proximo_contacto),
            valorTexto(p),
            h("select", { "aria-label": `Estado de ${p.titulo}`, onchange: (e) => c.acoes.mudarEstado(p, e.target.value) },
              Object.entries(PROPOSTA).map(([v, t]) => h("option", { value: v, selected: v === p.estado }, t))),
          ] })), "Nenhuma."));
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
  const mudar = (n) => { c.estado.mes = L.somaMeses(`${mes}-01`, n).slice(0, 7); c.estado.soAtraso = false; c.acoes.desenhar(); };
  const novo = () => (c.d.projetos.length ? formPagamento(c) : c.acoes.avisar("Crie primeiro um cliente e um projeto."));
  return [
    cabecalho("Pagamentos", botao("Novo pagamento", novo, "btn--cheio")),
    h("div", { class: "filtros" },
      h("div", { class: "mes" },
        botao("←", () => mudar(-1), "btn--linha"),
        h("strong", null, `${MESES[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}`),
        botao("→", () => mudar(1), "btn--linha")),
      botao(atraso ? "Voltar ao mês" : "Ver só em atraso", () => { c.estado.soAtraso = !atraso; c.acoes.desenhar(); }, "btn--linha")),
    h("p", { class: "totais" },
      h("span", null, "Recebido ", h("b", null, euros(atraso ? 0 : L.recebidoEm(c.d.pagamentos, mes)))),
      h("span", null, atraso ? "Em atraso " : "Por receber ", h("b", null, euros(L.soma(lista.filter((p) => !p.recebido_em).map((p) => p.valor)))))),
    tabelaPagamentos(c, lista, atraso ? "Nada em atraso." : "Sem pagamentos neste mês."),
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
  const linha = (rotulo, mes, recebido) => {
    const meta = L.metaDe(c.d.metas, ano, mes);
    return { celulas: [h("b", null, rotulo), campo(mes, rotulo), euros(recebido), meta ? `${Math.round((recebido / meta) * 100)}%` : "", barra(recebido, meta)] };
  };
  const somaMensais = L.soma(MESES.map((_, i) => L.metaDe(c.d.metas, ano, i + 1)));
  return [
    cabecalho("Metas", h("div", { class: "mes" }, botao("←", () => mudar(-1), "btn--linha"), h("strong", null, ano), botao("→", () => mudar(1), "btn--linha"))),
    tabela([{ titulo: "Período" }, { titulo: "Meta (€, sem IVA)" }, { titulo: "Recebido", num: true }, { titulo: "Cumprido", num: true }, { titulo: "Progresso" }],
      [linha(`Ano de ${ano}`, 0, L.recebidoEm(c.d.pagamentos, String(ano))),
        ...MESES.map((nome, i) => linha(nome, i + 1, L.recebidoEm(c.d.pagamentos, `${ano}-${String(i + 1).padStart(2, "0")}`)))], ""),
    h("p", { class: "nota" }, `As metas dos meses somam ${euros(somaMensais)}. Conta o que foi recebido, pela data de recebimento.`),
  ];
}

/* ---------- Definições ---------- */

const EXPORTAR = {
  clientes: ["nome", "nif", "estado", "website", "origem", "objetivo", "notas"],
  contactos: ["cliente", "nome", "cargo", "email", "telefone", "principal"],
  projetos: ["cliente", "nome", "estado", "inicio", "fim", "servicos", "objetivo", "notas"],
  propostas: ["cliente", "projeto", "titulo", "estado", "valor_unico", "prestacoes", "valor_mensal", "meses", "iva", "enviada_em", "decidida_em", "proximo_passo", "proximo_contacto", "notas"],
  pagamentos: ["cliente", "projeto", "descricao", "valor", "iva", "vence_em", "recebido_em"],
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

export function definicoes(c) {
  return [
    cabecalho("Definições"),
    seccao("Serviços", botao("Novo serviço", () => formServico(c), "btn--linha"),
      tabela([{ titulo: "Serviço" }, { titulo: "Disponível" }, { titulo: "Projetos", num: true }],
        [...c.d.servicos].sort((a, b) => a.ordem - b.ordem).map((s) => ({ celulas: [
          botao(s.nome, () => formServico(c, s), "btn--texto btn--item"),
          s.ativo ? "Sim" : "Não",
          c.d.projetos.filter((p) => p.servicos.includes(s.id)).length,
        ] })), "Sem serviços.")),
    seccao("Cópia de segurança", null,
      h("p", { class: "nota" }, "Ficheiros CSV que abrem no Excel ou no Numbers. Contêm dados pessoais: guarde-os num local seguro."),
      h("div", { class: "projeto__acoes" }, Object.keys(EXPORTAR).map((n) => botao(`Exportar ${n}`, () => exportar(c, n), "btn--linha")))),
    seccao("Admins", null,
      h("p", null, c.d.admins.map((a) => a.nome || "Sem nome").join(", ")),
      h("p", { class: "nota" }, "Juntam-se e retiram-se no Supabase (ver o README).")),
  ];
}
