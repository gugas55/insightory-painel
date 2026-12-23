// O mapa de Portugal das páginas Leads e Clientes: distritos, concelhos e um ponto por unidade, em SVG.
// Só desenha e avisa do que se escolheu; quem guarda a zona e os filtros é carteira.js.
import { h } from "./ui.js";
import { svg, mostrarDica, esconderDica } from "./graficos.js";
import { MAPA } from "./mapa-dados.js";
import { SEM_REGIAO, ponto, taxaTexto } from "./regioes.js";

const PORTUGAL = MAPA.vista;
const DURACAO = 320;
const PERTO = 11; // distância, em píxeis, a que um ponto responde ao rato
const numero = new Intl.NumberFormat("pt-PT", { useGrouping: "always" });
const parado = matchMedia("(prefers-reduced-motion: reduce)");

/** Um só traçado com todos os pontos: segmentos quase nulos de pontas redondas. Milhares de pontos, um elemento. */
const tracado = (pontos) => pontos.map(([x, y]) => `M${x} ${y}h.1`).join("");

function enquadrar([x, y, l, a], folga = 0.08) {
  const f = Math.max(l, a) * folga;
  return [x - f, y - f, l + 2 * f, a + 2 * f];
}

/** aoEscolher(zona) ao carregar numa região; aoAbrir(linha) ao carregar num ponto. */
export function criarMapa({ aoEscolher, aoAbrir }) {
  const fundo = svg("g", {});
  const ilhas = svg("g", { class: "mapa__ilhas" });
  for (const [chave, [x, y, width, height]] of Object.entries(MAPA.ilhas)) {
    // as ilhas são pequenas para acertar: toda a caixa responde
    const nome = chave === "madeira" ? "Madeira" : "Açores";
    const caixa = svg("rect", { x, y, width, height, rx: 60 });
    caixa.addEventListener("click", () => { esconderDica(); aoEscolher({ distrito: nome }); });
    caixa.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") dicaDe(nome, e); });
    caixa.addEventListener("pointerleave", esconderDica);
    ilhas.append(caixa);
  }
  const pontosLead = svg("path", { class: "mapa__pontos mapa__pontos--lead" });
  const anelCliente = svg("path", { class: "mapa__pontos mapa__pontos--anel" });
  const pontosCliente = svg("path", { class: "mapa__pontos mapa__pontos--cliente" });
  const nomes = svg("g", { class: "mapa__nomes" });
  const desenho = svg("svg", { class: "mapa__svg", viewBox: PORTUGAL.join(" "), role: "img" });
  desenho.append(ilhas, fundo, pontosLead, nomes, anelCliente, pontosCliente); // um nome nunca tapa um cliente
  const elemento = h("div", { class: "mapa" }, desenho);

  let atual = { zona: {}, contagens: new Map(), linhas: [] };
  let vista = [...PORTUGAL];
  let destino = PORTUGAL;
  let situados = []; // [{linha, x, y}] do que está desenhado
  let formas = new Map(); // nome da região → traçado, para realçar a partir da tabela
  let animacao = 0;

  const escala = (v) => Math.min(desenho.clientWidth / v[2], desenho.clientHeight / v[3]) || 0.05;

  function mover(para) {
    cancelAnimationFrame(animacao);
    destino = para;
    const de = vista;
    const aplicar = (v) => { vista = v; desenho.setAttribute("viewBox", v.map((n) => Math.round(n)).join(" ")); };
    if (parado.matches || document.hidden || de.every((n, i) => n === para[i])) return aplicar(para);
    const inicio = performance.now();
    const passo = (agora) => {
      const t = Math.min(1, Math.max(0, (agora - inicio) / DURACAO));
      const s = 1 - (1 - t) ** 3;
      aplicar(para.map((n, i) => de[i] + (n - de[i]) * s));
      if (t < 1) animacao = requestAnimationFrame(passo);
    };
    animacao = requestAnimationFrame(passo);
  }

  const dicaDe = (nome, e) => {
    const c = atual.contagens.get(nome);
    mostrarDica(e.clientX, e.clientY - 6, nome, c
      ? [["Leads", numero.format(c.leads)], ["Clientes", numero.format(c.clientes)], ["Conversão", taxaTexto(c.taxa)]]
      : [["Leads", "0"], ["Clientes", "0"]]);
  };

  function regiao(r, classe, escolher, comDica) {
    const el = svg("path", { d: r.d, class: `mapa__regiao ${classe}` });
    if (escolher) el.addEventListener("click", () => { esconderDica(); escolher(); });
    if (comDica) {
      el.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch" && !pontoEm(e)) dicaDe(r.nome, e); });
      el.addEventListener("pointerleave", esconderDica);
    }
    return el;
  }

  /** Nomes das regiões que cabem no seu espaço (numa linha ou em duas), no tamanho certo para a vista de chegada. */
  function escreverNomes() {
    const { zona } = atual;
    const distrito = MAPA.distritos.find((d) => d.nome === zona.distrito);
    const k = escala(destino);
    const letra = 11 / k;
    const lista = zona.concelho ? [] : distrito ? distrito.concelhos : MAPA.distritos;
    const ocupado = []; // retângulos já escritos, em píxeis: um nome que tape outro não se escreve
    const porTamanho = [...lista].sort((a, b) => b.caixa[2] * b.caixa[3] - a.caixa[2] * a.caixa[3]);
    nomes.replaceChildren(...porTamanho.flatMap((r) => {
      const [, , largura, altura] = r.caixa.map((n) => n * k);
      const cabe = (t) => t.length * 6 <= largura * 0.92;
      const meio = r.nome.split(" ").reduce((linhas, palavra) => {
        const ultima = linhas[linhas.length - 1];
        if (ultima && `${ultima} ${palavra}`.length <= Math.max(9, r.nome.length / 2 + 2)) linhas[linhas.length - 1] = `${ultima} ${palavra}`;
        else linhas.push(palavra);
        return linhas;
      }, []);
      const ilha = r.nome === "Madeira" || r.nome === "Açores";
      const linhas = ilha || cabe(r.nome) ? [r.nome] : meio;
      if (!ilha && (!linhas.every(cabe) || altura < linhas.length * 13 + 4)) return [];
      const caixa = ilha && MAPA.ilhas[r.nome === "Madeira" ? "madeira" : "acores"];
      const [x, y] = caixa ? [caixa[0] + caixa[2] / 2, caixa[1] + caixa[3] - letra * 0.8] : r.centro;
      const meiaLargura = Math.max(...linhas.map((l) => l.length)) * 3.1;
      const meiaAltura = linhas.length * 6.5;
      const lugar = [x * k - meiaLargura, y * k - meiaAltura, x * k + meiaLargura, y * k + meiaAltura];
      if (ocupado.some((o) => lugar[0] < o[2] && lugar[2] > o[0] && lugar[1] < o[3] && lugar[3] > o[1])) return [];
      ocupado.push(lugar);
      const texto = svg("text", { x, y: y - ((linhas.length - 1) * letra * 1.1) / 2 + (caixa ? 0 : letra * 0.35), "font-size": letra, "stroke-width": letra * 0.28 });
      linhas.forEach((l, i) => {
        const t = svg("tspan", { x, dy: i ? letra * 1.1 : 0 });
        t.textContent = l;
        texto.append(t);
      });
      return [texto];
    }));
  }

  /** O ponto mais próximo do rato, só com um concelho aberto (antes disso os pontos são densos demais para acertar). */
  function pontoEm(e) {
    if (!atual.zona.concelho) return null;
    const k = escala(vista);
    const m = desenho.getScreenCTM()?.inverse();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    let melhor = null;
    let menor = PERTO / k;
    for (const s of situados) {
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < menor) { menor = d; melhor = s; }
    }
    return melhor;
  }
  desenho.addEventListener("pointermove", (e) => {
    const s = pontoEm(e);
    desenho.classList.toggle("mapa__svg--ponto", Boolean(s));
    if (!s || e.pointerType === "touch") return;
    const juntos = situados.filter((o) => o.x === s.x && o.y === s.y).length - 1;
    const { cliente, unidade } = s.linha;
    mostrarDica(e.clientX, e.clientY - 6, cliente.nome, [[s.linha.lead ? "Lead" : "Cliente", unidade.tipo || cliente.tipologia || ""],
      ...(unidade.localizacao_aproximada || unidade.latitude == null ? [["Localização", "aproximada"]] : []),
      ...(juntos ? [["No mesmo local", `mais ${juntos}`]] : [])]);
  });
  desenho.addEventListener("pointerleave", esconderDica);
  desenho.addEventListener("click", (e) => {
    const s = pontoEm(e);
    if (!s) return;
    e.stopPropagation(); // o ponto ganha à região que está por baixo
    esconderDica();
    aoAbrir(s.linha);
  }, true);

  /** zona: a escolhida; contagens: Map nome → {leads, clientes, taxa} das regiões à vista; linhas: as que levam ponto. */
  function atualizar({ zona, contagens, linhas }) {
    const nivelAntes = `${atual.zona.distrito}|${atual.zona.concelho}`;
    atual = { zona, contagens, linhas };
    const distrito = MAPA.distritos.find((d) => d.nome === zona.distrito);
    const concelho = distrito?.concelhos.find((x) => x.nome === zona.concelho);
    formas = new Map();
    const guardar = (nome, el) => { formas.set(nome, el); return el; };
    fundo.replaceChildren(
      ...MAPA.distritos.filter((d) => d !== distrito).map((d) => {
        const ilha = d.nome === "Madeira" || d.nome === "Açores" ? " mapa__regiao--ilha" : "";
        const el = regiao(d, (distrito ? "mapa__regiao--longe" : "") + ilha, () => aoEscolher({ distrito: d.nome }), !distrito);
        return distrito ? el : guardar(d.nome, el);
      }),
      ...(distrito ? distrito.concelhos.map((x) =>
        guardar(x.nome, regiao(x, x === concelho ? "mapa__regiao--aberta" : "", x === concelho ? null : () => aoEscolher({ distrito: distrito.nome, concelho: x.nome }), true))) : []),
      ...(distrito ? [svg("path", { d: (concelho || distrito).d, class: "mapa__contorno" })] : []));

    situados = linhas.map((linha) => ({ linha, p: ponto(MAPA, linha.unidade) })).filter((s) => s.p).map(({ linha, p }) => ({ linha, x: p[0], y: p[1] }));
    const coords = (lead) => situados.filter((s) => s.linha.lead === lead).map((s) => [s.x, s.y]);
    pontosLead.setAttribute("d", tracado(coords(true)));
    const clientes = tracado(coords(false));
    pontosCliente.setAttribute("d", clientes);
    anelCliente.setAttribute("d", clientes);
    elemento.dataset.nivel = concelho ? "concelho" : distrito ? "distrito" : "portugal";
    desenho.setAttribute("aria-label", `Mapa de ${zona.concelho || zona.distrito || "Portugal"} com ${numero.format(situados.length)} pontos. A tabela ao lado tem as mesmas regiões.`);
    if (nivelAntes !== `${zona.distrito}|${zona.concelho}` || destino === PORTUGAL) {
      mover(concelho ? enquadrar(concelho.caixa) : distrito ? enquadrar(distrito.caixa) : PORTUGAL);
    }
    escreverNomes();
  }

  new ResizeObserver(() => { if (desenho.clientWidth) escreverNomes(); }).observe(desenho);
  return {
    elemento,
    atualizar,
    realcar(nome) {
      for (const [n, el] of formas) el.classList.toggle("mapa__regiao--realce", n === nome && n !== SEM_REGIAO);
    },
  };
}
