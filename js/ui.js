// Peças de interface. Todo o texto entra como texto (nunca como HTML), por isso os dados não executam nada.
import { hojeISO, somaDias, somaMeses, textoParaISO, isoParaTexto, semanasDoMes } from "./logic.js";

export function h(tag, props, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k.startsWith("data-") || k.startsWith("aria-") || k === "role" || k === "for" || k === "list") el.setAttribute(k, v);
    else el[k] = v;
  }
  el.append(...filhos.flat(Infinity).filter((f) => f !== null && f !== undefined && f !== false));
  return el;
}

const formatoEuros = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", useGrouping: "always" });
export const euros = (v) => formatoEuros.format(Number(v || 0));
const formatoEurosCurto = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", useGrouping: "always", maximumFractionDigits: 0 });
export const eurosCurto = (v) => formatoEurosCurto.format(Number(v || 0));
export const dataPT = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export const botao = (texto, onclick, classe = "") => h("button", { type: "button", class: `btn ${classe}`.trim(), onclick }, texto);

/** Colunas: {titulo, num, largura}. Com `largura` em todas, as colunas ficam alinhadas entre tabelas irmãs. */
export function tabela(colunas, linhas, vazio) {
  if (!linhas.length) return vazio ? h("p", { class: "vazio" }, vazio) : null;
  const fixa = colunas.every((c) => c.largura);
  return h("table", { class: fixa ? "tabela tabela--fixa" : "tabela" },
    h("thead", null, h("tr", null, colunas.map((c) => {
      const th = h("th", { class: c.num ? "num" : "" }, c.titulo);
      if (c.largura) th.style.width = c.largura;
      return th;
    }))),
    h("tbody", null, linhas.map((l) =>
      h("tr", { class: l.classe || "" }, l.celulas.map((valor, i) =>
        h("td", { class: colunas[i].num ? "num" : "", "data-r": colunas[i].titulo }, valor))))));
}

export function barra(parte, total) {
  const fill = h("span", null);
  fill.style.width = `${total > 0 ? Math.min(100, (parte / total) * 100) : 0}%`;
  return h("div", { class: "barra", role: "progressbar", "aria-valuenow": Math.round(total > 0 ? (parte / total) * 100 : 0), "aria-valuemin": 0, "aria-valuemax": 100 }, fill);
}

export function aviso(texto, erro = false) {
  const el = h("div", { class: `toast${erro ? " toast--erro" : ""}`, role: "status" }, texto);
  document.body.append(el);
  setTimeout(() => el.remove(), erro ? 6000 : 2600);
}

function dialogo(...conteudo) {
  const dlg = h("dialog", { class: "dlg", onclose: () => dlg.remove() }, ...conteudo);
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function confirmar(texto, acao = "Apagar") {
  return new Promise((resolve) => {
    let resposta = false;
    const dlg = dialogo(
      h("p", { class: "dlg__texto" }, texto),
      h("div", { class: "dlg__acoes" },
        botao("Cancelar", () => dlg.close()),
        botao(acao, () => { resposta = true; dlg.close(); }, "btn--cheio btn--perigo")));
    dlg.addEventListener("close", () => resolve(resposta));
  });
}

const DIAS_SEMANA = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const PASSO_TECLA = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const FORMATO_DATA = "escreva a data como dd/mm/aaaa.";

/** Campo de data: escreve-se dd/mm/aaaa ou escolhe-se no calendário. */
function campoData(id, valor, obrigatorio) {
  const input = h("input", {
    id, type: "text", value: isoParaTexto(valor), required: obrigatorio, placeholder: "dd/mm/aaaa", autocomplete: "off",
    // num ecrã de toque o teclado taparia o calendário
    inputMode: matchMedia("(pointer: coarse)").matches ? "none" : "numeric", "aria-haspopup": "dialog",
  });
  const abridor = h("button", { type: "button", class: "data__abrir", "aria-label": "Abrir calendário" });
  const calendario = h("div", { class: "cal", popover: "auto", role: "dialog", "aria-label": "Escolher data" });
  const caixa = h("div", { class: "data" }, input, abridor, calendario);
  const aberto = () => calendario.matches(":popover-open");
  let dia; // o dia que tem o foco no calendário

  const validar = () => input.setCustomValidity(input.value.trim() && !textoParaISO(input.value) ? `Data inválida: ${FORMATO_DATA}` : "");
  const focarDia = () => calendario.querySelector('[tabindex="0"]')?.focus();
  const escolher = (iso) => {
    input.value = isoParaTexto(iso);
    validar();
    calendario.hidePopover();
    input.focus();
  };

  const desenhar = () => {
    const [ano, mes] = dia.split("-").map(Number);
    const escolhido = textoParaISO(input.value);
    const hoje = hojeISO();
    const nav = (sinal, rotulo, meses) => h("button", {
      type: "button", class: "cal__nav", "aria-label": rotulo,
      onclick: () => {
        dia = somaMeses(dia, meses);
        desenhar();
        calendario.querySelector(`[aria-label="${rotulo}"]`).focus();
      },
    }, sinal);
    calendario.replaceChildren(
      h("div", { class: "cal__topo" },
        nav("«", "Ano anterior", -12), nav("‹", "Mês anterior", -1),
        h("strong", { "aria-live": "polite" }, `${MESES[mes - 1]} ${ano}`),
        nav("›", "Mês seguinte", 1), nav("»", "Ano seguinte", 12)),
      h("div", { class: "cal__grelha" },
        DIAS_SEMANA.map((nome) => h("span", null, nome)),
        semanasDoMes(ano, mes).map((d) => h("button", {
          type: "button", class: `cal__dia${d.doMes ? "" : " cal__dia--fora"}`, "data-iso": d.iso, tabIndex: d.iso === dia ? 0 : -1,
          "aria-label": `${d.dia} de ${MESES[Number(d.iso.slice(5, 7)) - 1].toLowerCase()} de ${d.iso.slice(0, 4)}`,
          "aria-pressed": String(d.iso === escolhido), "aria-current": d.iso === hoje ? "date" : null,
          onclick: () => escolher(d.iso),
        }, d.dia))),
      h("div", { class: "cal__rodape" },
        botao("Hoje", () => escolher(hoje), "btn--texto"),
        !obrigatorio && botao("Limpar", () => escolher(""), "btn--texto")));
  };

  // por baixo do campo; por cima quando não couber
  const posicionar = () => {
    const campo = input.getBoundingClientRect();
    const { offsetWidth: largura, offsetHeight: altura } = calendario;
    const porBaixo = campo.bottom + 6;
    calendario.style.left = `${Math.max(8, Math.min(campo.left, innerWidth - largura - 8))}px`;
    calendario.style.top = `${porBaixo + altura <= innerHeight - 8 ? porBaixo : Math.max(8, campo.top - altura - 6)}px`;
  };
  const abrir = () => {
    if (!aberto()) {
      dia = textoParaISO(input.value) || hojeISO();
      desenhar();
      calendario.showPopover();
    }
    posicionar();
  };

  // o Esc fecha só o calendário, esteja o foco onde estiver: sem isto o navegador fecha também o formulário
  const fecharComEsc = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    calendario.hidePopover();
    input.focus();
  };
  calendario.addEventListener("toggle", (e) => {
    const ligar = e.newState === "open" ? addEventListener : removeEventListener;
    ligar("keydown", fecharComEsc, true);
    ligar("scroll", posicionar, true);
    ligar("resize", posicionar);
  });
  calendario.addEventListener("keydown", (e) => {
    if (!e.target.classList.contains("cal__dia")) return;
    if (e.key in PASSO_TECLA) dia = somaDias(e.target.dataset.iso, PASSO_TECLA[e.key]);
    else if (e.key === "PageUp" || e.key === "PageDown") dia = somaMeses(e.target.dataset.iso, e.key === "PageUp" ? -1 : 1);
    else return;
    e.preventDefault();
    desenhar();
    focarDia();
  });
  input.addEventListener("click", abrir);
  input.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown") return;
    e.preventDefault();
    abrir();
    focarDia();
  });
  input.addEventListener("input", () => {
    validar();
    const iso = textoParaISO(input.value);
    if (iso && aberto()) {
      dia = iso;
      desenhar();
    }
  });
  input.addEventListener("blur", () => {
    const iso = textoParaISO(input.value);
    if (iso) input.value = isoParaTexto(iso);
  });
  abridor.addEventListener("click", () => {
    abrir();
    focarDia();
  });
  caixa.addEventListener("focusout", (e) => {
    if (aberto() && e.relatedTarget && !caixa.contains(e.relatedTarget)) calendario.hidePopover();
  });
  return caixa;
}

function controlo(c, valor) {
  const id = `f-${c.nome}`;
  if (c.tipo === "date") return campoData(id, valor, c.obrigatorio);
  if (c.tipo === "select") {
    const opcoes = c.opcoes.map(([v, t]) => h("option", { value: v, selected: String(v) === String(valor ?? c.opcoes[0]?.[0]) }, t));
    return h("select", { id, required: c.obrigatorio }, opcoes);
  }
  if (c.tipo === "textarea") return h("textarea", { id, rows: c.linhas || 3, value: valor ?? "", required: c.obrigatorio });
  if (c.tipo === "checkbox") return h("input", { id, type: "checkbox", checked: Boolean(valor) });
  if (c.tipo === "checks") {
    const marcados = new Set(valor || []);
    return h("div", { class: "checks", id }, c.opcoes.map(([v, t]) =>
      h("label", null, h("input", { type: "checkbox", value: v, checked: marcados.has(v) }), t)));
  }
  const campo = h("input", {
    id, type: c.tipo || "text", value: valor ?? "", required: c.obrigatorio, list: c.sugestoes ? `${id}-sugestoes` : null, autocomplete: c.sugestoes ? "off" : null,
    step: c.tipo === "number" ? c.passo || "0.01" : null, min: c.tipo === "number" ? c.minimo ?? 0 : null, max: c.maximo,
  });
  return c.sugestoes ? h("span", { class: "campo__sugestoes" }, campo, h("datalist", { id: `${id}-sugestoes` }, c.sugestoes.map((v) => h("option", { value: v })))) : campo;
}

function ler(c, el) {
  if (c.tipo === "checkbox") return el.checked;
  if (c.tipo === "checks") return [...el.querySelectorAll("input:checked")].map((i) => i.value);
  if (c.tipo === "date") {
    const escrito = el.querySelector("input").value.trim();
    const iso = textoParaISO(escrito);
    if (escrito && !iso) throw new Error(`${c.rotulo}: ${FORMATO_DATA}`);
    return iso;
  }
  const texto = (c.sugestoes ? el.querySelector("input") : el).value.trim();
  if (c.tipo === "number") return texto === "" ? (c.vazio === undefined ? 0 : c.vazio) : Number(texto);
  return texto === "" ? null : texto;
}

/** Formulário num diálogo. campos: {nome, rotulo, tipo, opcoes, sugestoes, obrigatorio, ajuda, largo}.
 *  `aoMudar(nome, f)`: para campos que dependem uns dos outros. Corre ao abrir (nome null) e sempre que um campo muda;
 *  `f` lê e altera os campos pelo nome: valor, por, sugerir e mostrar. */
export function formulario({ titulo, campos, valores = {}, guardar, apagar, aoMudar }) {
  const controlos = new Map(campos.map((c) => [c, controlo(c, valores[c.nome])]));
  const erro = h("p", { class: "erro", role: "alert" });
  const submeter = h("button", { type: "submit", class: "btn btn--cheio" }, "Guardar");
  const form = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      submeter.disabled = true;
      erro.textContent = "";
      try {
        await guardar(Object.fromEntries([...controlos].map(([c, el]) => [c.nome, ler(c, el)])));
        dlg.close();
      } catch (falha) {
        erro.textContent = falha.message;
        submeter.disabled = false;
      }
    },
  },
  h("h2", null, titulo),
  h("div", { class: "campos" }, [...controlos].map(([c, el]) =>
    h("div", { class: `campo${c.largo || c.tipo === "textarea" || c.tipo === "checks" ? " campo--largo" : ""}` },
      h("label", { for: `f-${c.nome}` }, c.rotulo), el, c.ajuda && h("small", null, c.ajuda)))),
  erro,
  h("div", { class: "dlg__acoes" },
    apagar && botao("Apagar", async () => { if (await apagar()) dlg.close(); }, "btn--texto btn--perigo"),
    h("span", { class: "folga" }),
    botao("Cancelar", () => dlg.close()),
    submeter));
  if (aoMudar) {
    const de = (nome) => [...controlos].find(([c]) => c.nome === nome)[1];
    const entrada = (nome) => (de(nome).matches("input, select, textarea") ? de(nome) : de(nome).querySelector("input"));
    const f = {
      valor: (nome) => entrada(nome).value.trim(),
      por: (nome, valor) => { entrada(nome).value = valor; },
      sugerir: (nome, lista) => de(nome).querySelector("datalist").replaceChildren(...lista.map((v) => h("option", { value: v }))),
      mostrar: (nome, sim) => { de(nome).closest(".campo").hidden = !sim; },
    };
    for (const [c, el] of controlos) el.addEventListener("change", () => aoMudar(c.nome, f));
    aoMudar(null, f);
  }
  const dlg = dialogo(form);
}
