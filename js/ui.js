// Peças de interface. Todo o texto entra como texto (nunca como HTML), por isso os dados não executam nada.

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

function controlo(c, valor) {
  const id = `f-${c.nome}`;
  if (c.tipo === "select") {
    const opcoes = c.opcoes.map(([v, t]) => h("option", { value: v, selected: String(v) === String(valor ?? c.opcoes[0]?.[0]) }, t));
    return h("select", { id, required: c.obrigatorio }, opcoes);
  }
  if (c.tipo === "textarea") return h("textarea", { id, rows: 3, value: valor ?? "" });
  if (c.tipo === "checkbox") return h("input", { id, type: "checkbox", checked: Boolean(valor) });
  if (c.tipo === "checks") {
    const marcados = new Set(valor || []);
    return h("div", { class: "checks", id }, c.opcoes.map(([v, t]) =>
      h("label", null, h("input", { type: "checkbox", value: v, checked: marcados.has(v) }), t)));
  }
  return h("input", {
    id, type: c.tipo || "text", value: valor ?? "", required: c.obrigatorio,
    step: c.tipo === "number" ? c.passo || "0.01" : null, min: c.tipo === "number" ? c.minimo ?? 0 : null, max: c.maximo,
  });
}

function ler(c, el) {
  if (c.tipo === "checkbox") return el.checked;
  if (c.tipo === "checks") return [...el.querySelectorAll("input:checked")].map((i) => i.value);
  const texto = el.value.trim();
  if (c.tipo === "number") return texto === "" ? (c.vazio === undefined ? 0 : c.vazio) : Number(texto);
  return texto === "" ? null : texto;
}

/** Formulário num diálogo. campos: {nome, rotulo, tipo, opcoes, obrigatorio, ajuda, largo}. */
export function formulario({ titulo, campos, valores = {}, guardar, apagar }) {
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
  const dlg = dialogo(form);
}
