// Gráficos sem bibliotecas. A primeira série é a tinta cheia e a segunda cinzento: distinguem-se pela
// luminosidade, com legenda, valores ao passar o rato (ou com o teclado) e uma tabela em cada gráfico.
import { h, euros, eurosCurto, MESES } from "./ui.js";

export const mesCurto = (m) => MESES[Number(m.slice(5)) - 1].slice(0, 3);
export const mesLongo = (m) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;

let dica;
export const esconderDica = () => dica?.remove();

/** Caixa com um título e linhas [nome, valor], centrada em x e acima de y. */
export function mostrarDica(x, y, titulo, linhas) {
  esconderDica();
  dica = h("div", { class: "dica", role: "tooltip" }, h("strong", null, titulo), linhas.map(([nome, valor]) => h("div", null, h("span", null, nome), h("b", null, valor))));
  document.body.append(dica);
  dica.style.left = `${Math.max(8, Math.min(x - dica.offsetWidth / 2, innerWidth - dica.offsetWidth - 8))}px`;
  dica.style.top = `${Math.max(8, y - dica.offsetHeight - 6)}px`;
}

/** Valores de um mês numa caixa junto à coluna; o mesmo texto serve de nome acessível. */
function comDica(el, titulo, linhas) {
  const mostrar = () => {
    const alvo = el.getBoundingClientRect();
    mostrarDica(alvo.left + alvo.width / 2, alvo.top, titulo, linhas);
  };
  el.tabIndex = 0;
  el.setAttribute("aria-label", `${titulo}: ${linhas.map(([n, v]) => `${n} ${v}`).join(", ")}`);
  el.addEventListener("pointerenter", mostrar);
  el.addEventListener("focus", mostrar);
  el.addEventListener("pointerleave", esconderDica);
  el.addEventListener("blur", esconderDica);
  return el;
}

/** Topo "redondo" da escala: 1, 2, 2,5 ou 5 vezes uma potência de dez. */
function topoDe(valor) {
  if (valor <= 0) return 100;
  const base = 10 ** Math.floor(Math.log10(valor));
  return [1, 2, 2.5, 5, 10].map((f) => f * base).find((t) => t >= valor);
}

const legenda = (series) => h("div", { class: "legenda" }, series.map((s, i) => h("span", null, h("i", { class: `serie-${i + 1}` }), s.nome)));
const eixoMeses = (meses) => h("div", { class: "gr__meses" }, meses.map((m) => h("span", { title: mesLongo(m) }, mesCurto(m))));
const eixoValores = (valores) => h("div", { class: "gr__escala", "aria-hidden": "true" }, valores.map((v) => h("span", null, eurosCurto(v))));
const vazio = (semDados, texto) => (semDados ? h("p", { class: "gr__vazio" }, texto) : null);

/** Colunas por mês: lado a lado, ou empilhadas (partes de um total). */
export function colunas({ meses, series, empilhadas = false, semTexto = "Sem valores neste período." }) {
  const totais = meses.map((_, i) => series.reduce((t, s) => t + s.valores[i], 0));
  const topo = topoDe(Math.max(...(empilhadas ? totais : series.flatMap((s) => s.valores))));
  return h("figure", { class: "gr" },
    series.length > 1 ? legenda(series) : null,
    h("div", { class: "gr__corpo" },
      eixoValores([topo, topo / 2, 0]),
      h("div", { class: "gr__area" },
        meses.map((m, i) => comDica(
          h("div", { class: `gr__grupo${empilhadas ? " gr__grupo--pilha" : ""}` }, series.map((s, j) => {
            const barra = h("i", { class: `serie-${j + 1}` });
            barra.style.setProperty("--h", s.valores[i] / topo);
            return s.valores[i] > 0 ? barra : h("i", { class: "gr__nada" });
          })),
          mesLongo(m),
          [...series.map((s) => [s.nome, euros(s.valores[i])]), ...(empilhadas ? [["Total", euros(totais[i])]] : [])])),
        vazio(totais.every((t) => t === 0), semTexto))),
    eixoMeses(meses));
}

const SVG = "http://www.w3.org/2000/svg";
export function svg(tag, atributos) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
  return el;
}

/** Uma só série ao longo dos meses; aceita valores negativos, com a linha do zero. */
export function linha({ meses, valores, nome, semTexto = "Sem valores neste período." }) {
  const maximo = Math.max(...valores, 0) > 0 ? topoDe(Math.max(...valores)) : 0;
  const minimo = Math.min(...valores, 0) < 0 ? -topoDe(-Math.min(...valores)) : 0;
  const amplitude = maximo - minimo || 100;
  const x = (i) => ((i + 0.5) / meses.length) * 100;
  const y = (v) => ((maximo - v) / amplitude) * 100;

  const desenho = svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", class: "gr__svg", "aria-hidden": "true" });
  desenho.append(
    svg("line", { x1: 0, x2: 100, y1: y(0), y2: y(0), class: "gr__zero" }),
    svg("polyline", { points: valores.map((v, i) => `${x(i)},${y(v)}`).join(" "), class: "gr__traco" }));

  const pontos = valores.map((v, i) => {
    const ponto = h("i", { class: `gr__ponto${v < 0 ? " gr__ponto--negativo" : ""}` });
    ponto.style.left = `${x(i)}%`;
    ponto.style.top = `${y(v)}%`;
    return ponto;
  });
  return h("figure", { class: "gr" },
    h("div", { class: "gr__corpo" },
      eixoValores(minimo < 0 ? [maximo, (maximo + minimo) / 2, minimo] : [maximo || 100, (maximo || 100) / 2, 0]),
      h("div", { class: "gr__area gr__area--linha" },
        desenho, pontos,
        meses.map((m, i) => comDica(h("div", { class: "gr__faixa" }), mesLongo(m), [[nome, euros(valores[i])]])),
        vazio(valores.every((v) => v === 0), semTexto))),
    eixoMeses(meses));
}

/** Comparar categorias: uma barra por linha, já ordenadas, com o valor escrito. */
export function barras(itens, semTexto) {
  if (!itens.length) return h("p", { class: "vazio" }, semTexto);
  const maximo = Math.max(...itens.map((i) => i.valor), 1);
  const total = itens.reduce((t, i) => t + i.valor, 0);
  return h("ul", { class: "gr-barras" }, itens.map((item) => {
    const barra = h("i", null);
    barra.style.width = `${(item.valor / maximo) * 100}%`;
    return h("li", null,
      h("span", { class: "gr-barras__nome" }, item.nome),
      h("span", { class: "gr-barras__pista" }, barra),
      h("b", null, euros(item.valor)),
      h("small", null, `${total ? Math.round((item.valor / total) * 100) : 0}%`));
  }));
}
