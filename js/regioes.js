// Leads e clientes por região: juntar, filtrar, contar e situar no mapa. Sem DOM nem rede.
import { semAcentos } from "./logic.js";

export const UNIDADE_HOTELEIRA = "Unidade Hoteleira";
export const ASSOCIACAO_ACADEMICA = "Associação Académica";
export const NAO_HOTELEIRA = "Não Hoteleira";
const DE_ALOJAMENTO = ["alojamentos", "camas"];
const DE_ENTIDADE = ["tipo", "categoria", "exploradora", "proprietaria"];

/** As tipologias a escolher: as três da casa e as que já foram escritas à mão nos clientes. */
export const tipologias = (clientes) => {
  const casa = [UNIDADE_HOTELEIRA, ASSOCIACAO_ACADEMICA, NAO_HOTELEIRA];
  return [...casa, ...[...new Set(clientes.map((c) => c.tipologia).filter(Boolean))].filter((t) => !casa.includes(t)).sort(nomes.compare)];
};

/** Os campos do formulário da morada que não fazem sentido numa tipologia. Por definir: mostram-se todos. */
export function camposEscondidos(tipologia) {
  if (!tipologia || tipologia === UNIDADE_HOTELEIRA) return [];
  return tipologia === ASSOCIACAO_ACADEMICA ? DE_ALOJAMENTO : [...DE_ENTIDADE, ...DE_ALOJAMENTO];
}
export const SEM_REGIAO = "Sem localização";
export const DISTRITOS = ["Aveiro", "Beja", "Braga", "Bragança", "Castelo Branco", "Coimbra", "Évora", "Faro", "Guarda", "Leiria", "Lisboa", "Portalegre", "Porto", "Santarém", "Setúbal", "Viana do Castelo", "Vila Real", "Viseu", "Madeira", "Açores"];
export const NIVEIS = ["distrito", "concelho", "freguesia"];
const ehLead = (cliente) => cliente.estado === "potencial";
const nomes = new Intl.Collator("pt");

/** Uma linha por lead ou cliente, com o contacto principal e a unidade; os índices evitam procurar em listas de milhares. */
export function juntar({ clientes, contactos, unidades = [] }) {
  const unidadeDe = new Map(unidades.map((u) => [u.cliente_id, u]));
  const contactosDe = new Map();
  for (const k of contactos) {
    if (!contactosDe.has(k.cliente_id)) contactosDe.set(k.cliente_id, []);
    contactosDe.get(k.cliente_id).push(k);
  }
  return clientes.map((cliente) => {
    const seus = contactosDe.get(cliente.id) || [];
    return { cliente, lead: ehLead(cliente), unidade: unidadeDe.get(cliente.id) || null, contactos: seus, contacto: seus.find((k) => k.principal) || seus[0] || null };
  });
}

/** O nome da região de uma linha num nível; sem morada, "Sem localização". */
export const regiaoDe = (linha, nivel) => linha.unidade?.[nivel] || SEM_REGIAO;

/** zona: {distrito, concelho, freguesia}, do maior para o mais pequeno; o que falta não filtra. */
export const naZona = (linhas, zona) => linhas.filter((l) => NIVEIS.every((n) => !zona[n] || regiaoDe(l, n) === zona[n]));

/** ver: "todos", "leads" ou "clientes". */
export const doTipo = (linhas, ver) => (ver === "todos" ? linhas : linhas.filter((l) => l.lead === (ver === "leads")));

/** Procura sem distinguir acentos nem maiúsculas; todas as palavras têm de aparecer. */
export function procurar(linhas, texto) {
  const palavras = semAcentos(texto).split(/\s+/).filter(Boolean);
  if (!palavras.length) return linhas;
  return linhas.filter((l) => {
    const u = l.unidade || {};
    const alvo = semAcentos([l.cliente.nome, l.cliente.nif, l.cliente.origem, ...l.contactos.flatMap((k) => [k.nome, k.email, k.telefone]),
      u.rnet, u.tipo, u.exploradora, u.proprietaria, u.morada, u.codigo_postal, u.localidade, u.freguesia, u.concelho, u.distrito].join(" "));
    return palavras.every((p) => alvo.includes(p));
  });
}

/** Taxa de conversão: dos contactos que são ou foram leads, a parte que já é cliente (ativo ou inativo). null sem ninguém. */
export const taxa = (leads, clientes) => (leads + clientes ? clientes / (leads + clientes) : null);

export function taxaTexto(t) {
  if (t === null) return "–";
  if (t > 0 && t < 0.0005) return "<0,1%";
  return `${new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 }).format(t * 100)}%`;
}

export function totais(linhas) {
  const clientes = linhas.filter((l) => !l.lead).length;
  const leads = linhas.length - clientes;
  return { leads, clientes, taxa: taxa(leads, clientes) };
}

/** Contagem por região no nível abaixo da zona escolhida; as maiores primeiro e "Sem localização" no fim. */
export function porRegiao(linhas, nivel) {
  const grupos = new Map();
  for (const l of linhas) {
    const nome = regiaoDe(l, nivel);
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome).push(l);
  }
  return [...grupos].map(([nome, suas]) => ({ nome, ...totais(suas) }))
    .sort((a, b) => (a.nome === SEM_REGIAO) - (b.nome === SEM_REGIAO) || b.leads + b.clientes - a.leads - a.clientes || nomes.compare(a.nome, b.nome));
}

/** Tira a zona a partir de um nível: subir de um concelho para o distrito, por exemplo. */
export const ate = (zona, nivel) => Object.fromEntries(NIVEIS.slice(0, NIVEIS.indexOf(nivel) + 1).filter((n) => zona[n]).map((n) => [n, zona[n]]));
export const nivelSeguinte = (zona) => NIVEIS.find((n) => !zona[n]) || null;

/* ---------- formulário da morada: cada escolha limita as seguintes ---------- */

const simples = (t) => semAcentos(t || "").replace(/^(uniao das )?freguesias? (de|do|da|dos|das) /, "").replace(/[^a-z0-9]+/g, " ").trim();
/** Sem repetidos (nem os que só mudam num acento ou em "União das freguesias de"); fica o primeiro que aparece. */
const unicos = (lista) => [...new Map(lista.filter(Boolean).reverse().map((t) => [simples(t), t])).values()].sort(nomes.compare);

/** Os concelhos de um distrito, ou todos: [{distrito, concelho, freguesias}]. `divisoes` é o FREGUESIAS de freguesias.js. */
const concelhosDe = (divisoes, distrito) => Object.entries(divisoes).filter(([d]) => !distrito || d === distrito)
  .flatMap(([d, cs]) => Object.entries(cs).map(([concelho, freguesias]) => ({ distrito: d, concelho, freguesias })));

/** O que sugerir em cada campo com o que já está escolhido. As freguesias e localidades só aparecem depois de haver distrito. */
export function opcoesMorada(divisoes, unidades, { distrito, concelho, freguesia }) {
  const doDistrito = concelhosDe(divisoes, distrito);
  const escolhidos = concelho ? doDistrito.filter((x) => simples(x.concelho) === simples(concelho)) : doDistrito;
  const certo = concelho && escolhidos.length === 1 ? escolhidos[0].concelho : concelho;
  const aqui = distrito || concelho ? unidades.filter((u) => (!distrito || u.distrito === distrito) && (!concelho || u.concelho === certo)) : [];
  const daFreguesia = freguesia ? aqui.filter((u) => simples(u.freguesia) === simples(freguesia)) : [];
  return {
    concelhos: unicos(doDistrito.map((x) => x.concelho)),
    // primeiro como já está escrito nas outras fichas, para a contagem por freguesia não se dividir
    freguesias: distrito || concelho ? unicos([...aqui.map((u) => u.freguesia), ...escolhidos.flatMap((x) => x.freguesias)]) : [],
    localidades: unicos((daFreguesia.length ? daFreguesia : aqui).map((u) => u.localidade)),
  };
}

/** Depois de mudar um campo: apaga o que deixou de bater certo e preenche o que só tem uma resposta. */
export function acertarMorada(divisoes, zona, mudou) {
  let { distrito, concelho, freguesia } = zona;
  const chamado = (x) => simples(x.concelho) === simples(concelho);
  const tem = (x) => x.freguesias.some((f) => simples(f) === simples(freguesia));
  if (mudou === "distrito" && distrito && concelho && !concelhosDe(divisoes, distrito).some(chamado)) concelho = "";
  if (mudou === "freguesia" && freguesia && distrito && !concelho) {
    const possiveis = concelhosDe(divisoes, distrito).filter(tem);
    if (possiveis.length === 1) ({ concelho } = possiveis[0]);
  }
  if (concelho) {
    const possiveis = concelhosDe(divisoes, distrito).filter(chamado);
    if (possiveis.length === 1) ({ distrito, concelho } = possiveis[0]);
  }
  // a freguesia só se apaga quando é de outro sítio; um nome que a lista oficial não conhece fica como está
  if (mudou !== "freguesia" && freguesia && distrito && concelhosDe(divisoes).some(tem)
    && !concelhosDe(divisoes, distrito).filter((x) => !concelho || chamado(x)).some(tem)) freguesia = "";
  return { distrito, concelho, freguesia };
}

/** Latitude e longitude para coordenadas do mapa (as constantes vêm em mapa-dados.js, com os contornos). */
export function projetar(projecao, latitude, longitude) {
  const p = longitude < -20 ? projecao.acores : longitude < -12 ? projecao.madeira : projecao.continente;
  return [Math.round(p.x + (longitude - p.lon0) * p.kx), Math.round(p.y + (p.lat0 - latitude) * p.ky)];
}

/** Onde pôr o ponto: as coordenadas; sem elas, o centro do concelho; sem concelho, em lado nenhum. */
export function ponto(mapa, unidade) {
  if (!unidade) return null;
  if (unidade.latitude != null && unidade.longitude != null) return projetar(mapa.projecao, unidade.latitude, unidade.longitude);
  return mapa.distritos.find((d) => d.nome === unidade.distrito)?.concelhos.find((c) => c.nome === unidade.concelho)?.centro || null;
}
