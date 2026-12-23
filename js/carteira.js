// As páginas Leads e Clientes: o mesmo mapa, os mesmos filtros e a mesma lista; cada uma começa no seu tipo.
import * as L from "./logic.js";
import { h, euros, botao, tabela, aviso } from "./ui.js";
import * as R from "./regioes.js";
import { CLIENTE, cabecalho, numero, estadoTag, formCliente } from "./views.js";
import { fichaUnidade } from "./unidade.js";

const PAGINA = 50;
const VER = [["todos", "Todos"], ["leads", "Leads"], ["clientes", "Clientes"]];
const contar = new Intl.NumberFormat("pt-PT", { useGrouping: "always" });
const nomes = new Intl.Collator("pt");
const plural = (n, um, varios) => `${contar.format(n)} ${n === 1 ? um : varios}`;

export const leads = (c) => pagina(c, "leads");
export const clientes = (c) => pagina(c, "clientes");

// juntar milhares de linhas só quando os dados mudam, não a cada tecla
const juntas = new WeakMap();
function linhasDe(d) {
  if (!juntas.has(d)) {
    const criada = (l) => (l.unidade?.rnet ? "" : (l.cliente.criado_em || "").slice(0, 10) || "0"); // as do registo vão para o fim
    juntas.set(d, R.juntar(d).sort((a, b) => criada(b).localeCompare(criada(a)) || nomes.compare(a.cliente.nome, b.cliente.nome)));
  }
  return juntas.get(d);
}

/** O que interessa de cada um para a lista: projetos, recebido e em atraso. */
function contasDe(c, cliente) {
  const projetos = new Set(c.d.projetos.filter((p) => p.cliente_id === cliente.id).map((p) => p.id));
  const pagos = c.d.pagamentos.filter((p) => projetos.has(p.projeto_id));
  return {
    projetos: projetos.size,
    propostas: c.d.propostas.filter((p) => projetos.has(p.projeto_id)).length,
    recebido: L.soma(pagos.filter((p) => p.recebido_em).map((p) => p.valor)),
    atraso: L.soma(pagos.filter((p) => L.estadoPagamento(p, c.hoje) === "atraso").map((p) => p.valor)),
  };
}

function pagina(c, ecra) {
  // a zona e a tipologia são as mesmas nas duas páginas; o tipo e a procura são de cada uma
  const e = (c.estado.carteira ||= { zona: {}, tipologia: "", ver: {}, procura: {} });
  const ver = () => e.ver[ecra] || ecra;
  const linhas = linhasDe(c.d);
  const tipologias = [...new Set(linhas.map((l) => l.cliente.tipologia).filter(Boolean))].sort(nomes.compare);
  if (e.tipologia && !tipologias.includes(e.tipologia)) e.tipologia = "";
  let limite = PAGINA;
  let mapa = null;

  const migalhas = h("nav", { class: "migalhas", "aria-label": "Região escolhida" });
  const resumo = h("div", { class: "numeros numeros--3" });
  const regioes = h("div", { class: "regioes" });
  const tituloLista = h("h2", null);
  const contagem = h("span", { class: "total" });
  // com o mapa por cima da lista (ecrãs estreitos), leva da região escolhida às suas leads
  const paraLista = botao("", () => quadroLista.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), "btn--texto para-lista");
  const lista = h("div", null);
  const mais = h("footer", { class: "painel__rodape" });

  const base = () => (e.tipologia ? linhas.filter((l) => l.cliente.tipologia === e.tipologia) : linhas);
  const escolher = (zona) => {
    e.zona = zona;
    limite = PAGINA;
    desenhar();
  };

  function desenharRegioes(daZona) {
    const { zona } = e;
    const t = R.totais(daZona);
    const caminho = R.NIVEIS.filter((n) => zona[n]);
    migalhas.replaceChildren(...["", ...caminho].flatMap((n, i) => {
      const nome = n ? zona[n] : "Portugal";
      const ultimo = i === caminho.length;
      return [i ? h("span", { "aria-hidden": "true" }, "/") : null, ultimo ? h("strong", { "aria-current": "true" }, nome) : botao(nome, () => escolher(n ? R.ate(zona, n) : {}), "btn--texto")].filter(Boolean);
    }));
    resumo.replaceChildren(
      numero("Leads", contar.format(t.leads), "por converter"),
      numero("Clientes", contar.format(t.clientes), "ativos e inativos"),
      numero("Taxa de conversão", R.taxaTexto(t.taxa), "clientes no total de leads e clientes"));

    const nivel = R.nivelSeguinte(zona);
    const partes = nivel && zona.distrito !== R.SEM_REGIAO && zona.concelho !== R.SEM_REGIAO ? R.porRegiao(daZona, nivel) : [];
    // no mapa todo aparecem também as regiões ainda vazias (as ilhas, por exemplo)
    if (nivel === "distrito") {
      const existem = new Set(partes.map((p) => p.nome));
      const vazias = R.DISTRITOS.filter((d) => !existem.has(d)).map((nome) => ({ nome, leads: 0, clientes: 0, taxa: null }));
      const fim = partes.findIndex((p) => p.nome === R.SEM_REGIAO);
      partes.splice(fim < 0 ? partes.length : fim, 0, ...vazias);
    }
    regioes.hidden = !partes.length;
    regioes.classList.toggle("regioes--zona", Boolean(zona.distrito));
    const TITULO = { distrito: "Distrito", concelho: "Concelho", freguesia: "Freguesia" };
    const quadro = partes.length ? tabela([{ titulo: TITULO[nivel] }, { titulo: "Leads", num: true }, { titulo: "Clientes", num: true }, { titulo: "Conversão", num: true }],
      partes.map((p) => ({ classe: p.leads + p.clientes ? "" : "regioes__vazia", celulas: [
        botao(p.nome, () => escolher({ ...zona, [nivel]: p.nome }), "btn--texto btn--item"), contar.format(p.leads), contar.format(p.clientes), R.taxaTexto(p.taxa)] }))) : null;
    quadro?.querySelectorAll("tbody tr").forEach((tr, i) => {
      tr.addEventListener("pointerenter", () => mapa?.realcar(partes[i].nome));
      tr.addEventListener("pointerleave", () => mapa?.realcar(null));
      // toda a linha escolhe a região; o botão fica para o teclado
      tr.addEventListener("click", (ev) => { if (!ev.target.closest("button")) escolher({ ...zona, [nivel]: partes[i].nome }); });
    });
    regioes.replaceChildren(...(quadro ? [quadro] : []));
    regioes.scrollTop = 0;
    return new Map(partes.map((p) => [p.nome, p]));
  }

  function detalhes(l) {
    const { cliente, contacto: k } = l;
    const contas = contasDe(c, cliente);
    const site = /^https?:\/\//i.test(cliente.website || "") ? h("a", { href: cliente.website, target: "_blank", rel: "noopener noreferrer" }, cliente.website.replace(/^https?:\/\//i, "")) : cliente.website;
    const campos = [["Contacto", k?.nome], ["Email", k?.email && h("a", { href: `mailto:${k.email}` }, k.email)], ["Telefone", k?.telefone && h("a", { href: `tel:${k.telefone.replace(/\s/g, "")}` }, k.telefone)],
      ["Website", site], ["Tipologia", cliente.tipologia], ["NIF", cliente.nif], ["Origem", cliente.origem], ["Projetos", contas.projetos], ["Propostas", contas.propostas], ["Notas", cliente.notas]].filter(([, v]) => v);
    return fichaUnidade(l.unidade, [["Contacto", campos]]);
  }

  function desenharLista(daZona) {
    const so = ver();
    const encontradas = R.procurar(R.doTipo(daZona, so), e.procura[ecra]);
    const { zona } = e;
    const onde = zona.freguesia || zona.concelho || zona.distrito;
    tituloLista.textContent = `${{ todos: "Leads e clientes", leads: "Leads", clientes: "Clientes" }[so]}${onde ? `: ${onde}` : ""}`;
    contagem.textContent = so === "leads" ? plural(encontradas.length, "lead", "leads") : so === "clientes" ? plural(encontradas.length, "cliente", "clientes") : plural(encontradas.length, "registo", "registos");
    paraLista.textContent = `Ver ${contagem.textContent} ↓`;
    const visiveis = encontradas.slice(0, limite);
    const soClientes = so === "clientes";
    const colunas = (soClientes
      ? [["Cliente", 20], ["Estado", 10], ["Contacto", 18], ["Morada", 13], ["Projetos", 9, true], ["Recebido", 13, true], [""]]
      : so === "leads" ? [["Lead", 24], ["Contacto", 24], ["Morada", 21], ["Capacidade", 14], [""]]
        : [["Nome", 20], ["Estado", 10], ["Contacto", 20], ["Morada", 19], ["Capacidade", 13], [""]])
      .map(([titulo, largura, num]) => ({ titulo, num, largura: largura ? `${largura}%` : "var(--coluna-botao)" })); // a dos botões tem a medida deles, para nunca ficarem por cima do valor ao lado
    const vazio = linhas.some((l) => so === "todos" || l.lead === (so === "leads"))
      ? (onde ? `Nenhum resultado em ${onde} com estes filtros.` : "Nenhum resultado com estes filtros.")
      : soClientes ? "Ainda não há clientes. Uma lead passa a cliente quando a convertes ou quando uma proposta é aceite." : "Ainda não há leads. Importa uma lista de emails ou cria a primeira.";
    const quadro = tabela(colunas, visiveis.map((l) => {
      const { cliente, contacto: k, unidade: u } = l;
      const contas = soClientes ? contasDe(c, cliente) : null;
      const pequeno = (...partes) => { const t = partes.filter(Boolean).join(" · "); return t ? h("small", null, t) : null; };
      const local = [u?.codigo_postal, u?.localidade].filter(Boolean).join(" ");
      return { celulas: [
        h("div", { class: "celula" }, h("a", { href: `/${l.lead ? "leads" : "clientes"}/${cliente.id}`, class: "forte" }, cliente.nome),
          pequeno(u?.tipo || cliente.tipologia, /^\d/.test(u?.categoria || "") && u.categoria)),
        ...(so === "leads" ? [] : [estadoTag(cliente.estado, CLIENTE[cliente.estado])]),
        k ? h("div", { class: "celula" }, h("span", null, k.nome), k.email ? h("a", { href: `mailto:${k.email}` }, k.email) : null, pequeno(k.telefone)) : "",
        u ? h("div", { class: "celula" }, u.morada ? h("span", null, u.morada) : null, local ? h("span", null, local) : null, pequeno(u.freguesia !== u.concelho && u.freguesia, u.concelho, u.distrito !== u.concelho && u.distrito)) : "",
        ...(soClientes ? [contas.projetos, h("div", { class: "celula" }, h("span", null, euros(contas.recebido)), contas.atraso ? h("small", { class: "atraso" }, `${euros(contas.atraso)} em atraso`) : null)]
          : [u && (u.alojamentos || u.camas || u.campistas) ? h("div", { class: "celula" }, u.alojamentos ? h("span", null, plural(u.alojamentos, "unidade", "unidades")) : null, pequeno(u.camas && plural(u.camas, "cama", "camas"), u.campistas && plural(u.campistas, "campista", "campistas"))) : ""]),
        h("div", { class: "celula__acoes" },
          h("button", { type: "button", class: "btn btn--linha", "aria-expanded": "false", "aria-label": `Ver todos os dados de ${cliente.nome}`, onclick: (ev) => {
            const tr = ev.currentTarget.closest("tr");
            const aberto = tr.nextElementSibling?.classList.contains("detalhe");
            if (aberto) tr.nextElementSibling.remove();
            else tr.after(h("tr", { class: "detalhe" }, h("td", { colSpan: colunas.length }, detalhes(l))));
            ev.currentTarget.setAttribute("aria-expanded", String(!aberto));
            ev.currentTarget.textContent = aberto ? "Ver tudo" : "Fechar";
          } }, "Ver tudo"),
          l.lead ? h("button", { type: "button", class: "btn btn--linha", "aria-label": `Converter ${cliente.nome} em cliente`, onclick: () => c.acoes.converterEmCliente(cliente) }, "Converter") : null),
      ] };
    }), vazio);
    quadro.classList.add("tabela--carteira");
    lista.replaceChildren(quadro);
    mais.hidden = encontradas.length <= limite;
    mais.replaceChildren(botao(`Mostrar mais ${Math.min(PAGINA, encontradas.length - limite)}`, () => { limite += PAGINA; desenharLista(daZona); }, "btn--linha"),
      h("span", { class: "total" }, `${contar.format(visiveis.length)} de ${contar.format(encontradas.length)}`));
  }

  function desenhar() {
    const daZona = R.naZona(base(), e.zona);
    const contagens = desenharRegioes(daZona);
    // com um concelho aberto, a tabela mostra freguesias; o mapa continua a precisar das contagens dos concelhos vizinhos
    const noMapa = e.zona.concelho ? new Map(R.porRegiao(R.naZona(base(), { distrito: e.zona.distrito }), "concelho").map((p) => [p.nome, p])) : contagens;
    // os nossos clientes ficam sempre no mapa, a vermelho, mesmo quando a lista só tem leads
    mapa?.atualizar({ zona: e.zona, contagens: noMapa, linhas: ver() === "clientes" ? R.doTipo(daZona, "clientes") : daZona });
    desenharLista(daZona);
  }

  const seletor = h("div", { class: "segmentos", role: "group", "aria-label": "Mostrar" }, VER.map(([v, t]) =>
    h("button", { type: "button", "aria-pressed": String(v === ver()), onclick: (ev) => {
      e.ver[ecra] = v;
      limite = PAGINA;
      seletor.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === ev.currentTarget)));
      desenhar();
    } }, t)));
  const porTipologia = tipologias.length ? h("select", { "aria-label": "Filtrar por tipologia", onchange: (ev) => { e.tipologia = ev.target.value; escolher(e.zona); } },
    [["", "Todas as tipologias"], ...tipologias.map((t) => [t, t])].map(([v, t]) => h("option", { value: v, selected: v === e.tipologia }, t))) : null;

  const lugarDoMapa = h("div", { class: "mapa mapa--espera" }, h("p", { class: "nota" }, "A abrir o mapa…"));
  if (c.d.unidadesAtivas) {
    import("./mapa.js").then(({ criarMapa }) => {
      mapa = criarMapa({ aoEscolher: escolher, aoAbrir: (l) => c.acoes.ir(`/${l.lead ? "leads" : "clientes"}/${l.cliente.id}`) });
      lugarDoMapa.replaceWith(mapa.elemento);
      desenhar();
    }).catch(() => { lugarDoMapa.replaceChildren(h("p", { class: "nota" }, "O mapa não abriu. Recarrega a página.")); aviso("O mapa não abriu.", true); });
  }
  desenhar();

  const cabeca = ecra === "leads"
    ? cabecalho("Leads", [botao("Importar emails", () => c.acoes.ir("/leads/importar"), "btn--linha"), botao("Nova lead", () => formCliente(c, undefined, "potencial"), "btn--cheio")])
    : cabecalho("Clientes", botao("Novo cliente", () => formCliente(c), "btn--cheio"));
  const quadroLista = h("section", { class: "painel carteira__lista" },
    h("header", { class: "painel__topo" }, tituloLista, contagem),
    h("div", { class: "painel__barra" },
      h("input", { type: "search", placeholder: "Procurar por nome, email, morada ou nº RNET", "aria-label": "Procurar na lista", value: e.procura[ecra] || "",
        oninput: (ev) => { e.procura[ecra] = ev.target.value; limite = PAGINA; desenharLista(R.naZona(base(), e.zona)); } })),
    lista, mais);
  const filtros = h("div", { class: "filtros" }, seletor, porTipologia);
  if (!c.d.unidadesAtivas) return [cabeca, h("p", { class: "nota" }, "O mapa ainda não está ativo: falta correr sql/unidades.sql no Supabase."), filtros, quadroLista];
  return [
    cabeca,
    filtros,
    h("div", { class: "carteira" },
      h("section", { class: "painel carteira__mapa", "aria-label": "Mapa" },
        h("div", { class: "painel__topo" }, migalhas, paraLista),
        lugarDoMapa,
        h("footer", { class: "mapa__legenda" },
          h("div", { class: "legenda" }, h("span", null, h("i", { class: "ponto-lead" }), "Lead"), h("span", null, h("i", { class: "ponto-cliente" }), "Cliente")),
          h("small", null, "Limites: CAOP 2025, Direção-Geral do Território. Unidades: Turismo de Portugal (CC BY 4.0)."))),
      h("div", { class: "carteira__lado" },
        h("section", { class: "painel", "aria-label": "Conversão por região" }, resumo, regioes),
        quadroLista)),
  ];
}
