// A morada e as características de uma lead ou cliente: ficha (página do cliente e lista) e formulário.
import { h, dataPT, formulario } from "./ui.js";
import { semAcentos } from "./logic.js";
import { DISTRITOS, acertarMorada, camposEscondidos, opcoesMorada, tipologias } from "./regioes.js";

const simNao = (v) => (v == null ? null : v ? "Sim" : "Não");
const ligacao = (endereco, texto) => h("a", { href: endereco, target: "_blank", rel: "noopener noreferrer" }, texto);

/** Os dados por grupos: [título, [[nome, valor]…]]; o que está vazio ou a zero não aparece. */
function grupos(u) {
  const coordenadas = u.latitude != null && u.longitude != null;
  return [
    ["Unidade", [["Tipo", u.tipo], ["Categoria", u.categoria], ["Entidade exploradora", u.exploradora], ["Entidade proprietária", u.proprietaria],
      ["Nº RNET", u.rnet], ["Abertura", dataPT(u.abertura)], ["Classificado pelo Turismo de Portugal", u.classificacao], ["Imóvel classificado", u.imovel_classificado], ["Conjunto turístico", u.conjunto_turistico]]],
    ["Morada", [["Morada", u.morada], ["Código postal", [u.codigo_postal, u.localidade].filter(Boolean).join(" ")], ["Freguesia", u.freguesia], ["Concelho", u.concelho], ["Distrito", u.distrito],
      ["Entidade regional de turismo", u.regiao_turismo],
      ["Localização", coordenadas ? [ligacao(`https://www.google.com/maps?q=${u.latitude},${u.longitude}`, "Abrir no Google Maps"), u.localizacao_aproximada ? " (aproximada)" : ""] : null]]],
    ["Capacidade", [["Unidades de alojamento", u.alojamentos], ["Camas", u.camas], ["Quartos", u.quartos], ["Suites", u.suites], ["Apartamentos", u.apartamentos], ["Moradias", u.moradias], ["Campistas", u.campistas]]],
    ["Serviços", [["SPA", simNao(u.spa)], ["Campo de golfe", simNao(u.golfe)], ["Salas de reuniões", simNao(u.salas_reuniao)], ["Capacidade das salas", u.salas_capacidade], ["Outros equipamentos", u.outros_equipamentos], ["Selo Clean & Safe", simNao(u.clean_safe)]]],
  ].map(([titulo, campos]) => [titulo, campos.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== 0)]).filter(([, campos]) => campos.length);
}

/** `extra`: mais grupos no mesmo formato, à frente (na lista, os contactos). */
export const fichaUnidade = (u, extra = []) => h("div", { class: "unidade" }, [...extra, ...(u ? grupos(u) : [])].map(([titulo, campos]) =>
  h("section", null, h("h4", null, titulo), h("dl", null, campos.map(([nome, valor]) => h("div", null, h("dt", null, nome), h("dd", null, valor)))))));

const simples = (t) => semAcentos(t).trim();
const CAMPOS_DA_TIPOLOGIA = ["tipo", "categoria", "exploradora", "proprietaria", "alojamentos", "camas"];
const distintos = (lista) => [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt"));

export async function formUnidade(c, cliente, unidade) {
  const [{ MAPA }, { FREGUESIAS }] = await Promise.all([import("./mapa-dados.js"), import("./freguesias.js")]);
  const tipologiaDe = new Map(c.d.clientes.map((x) => [x.id, x.tipologia]));
  const texto = (nome, rotulo, mais = {}) => ({ nome, rotulo, ...mais });
  const numero = (nome, rotulo) => ({ nome, rotulo, tipo: "number", passo: "1", vazio: null });
  const grau = (nome, rotulo, limite, ajuda) => ({ nome, rotulo, tipo: "number", passo: "any", minimo: -limite, maximo: limite, vazio: null, ajuda });
  formulario({
    titulo: `Morada e características de ${cliente.nome}`,
    valores: { ...unidade, tipologia: cliente.tipologia || "" },
    campos: [
      { nome: "tipologia", rotulo: "Tipologia", tipo: "select", largo: true, opcoes: [["", "Por definir"], ...tipologias(c.d.clientes).map((t) => [t, t])] },
      texto("morada", "Morada", { largo: true }), texto("codigo_postal", "Código postal"),
      { nome: "distrito", rotulo: "Distrito ou região", tipo: "select", opcoes: [["", "Por definir"], ...DISTRITOS.map((d) => [d, d])] },
      texto("concelho", "Concelho", { sugestoes: [] }), texto("freguesia", "Freguesia", { sugestoes: [] }), texto("localidade", "Localidade", { sugestoes: [] }),
      texto("tipo", "Tipo", { sugestoes: [] }), texto("categoria", "Categoria", { sugestoes: [] }),
      texto("exploradora", "Entidade exploradora"), texto("proprietaria", "Entidade proprietária"),
      numero("alojamentos", "Unidades de alojamento"), numero("camas", "Camas"),
      grau("latitude", "Latitude", 90, "Opcional: sem coordenadas, o ponto fica no centro do concelho."), grau("longitude", "Longitude", 180),
    ],
    aoMudar: (nome, f) => {
      const lugar = () => ({ distrito: f.valor("distrito"), concelho: f.valor("concelho"), freguesia: f.valor("freguesia") });
      if (["distrito", "concelho", "freguesia"].includes(nome)) Object.entries(acertarMorada(FREGUESIAS, lugar(), nome)).forEach(([campo, valor]) => f.por(campo, valor));
      const opcoes = opcoesMorada(FREGUESIAS, c.d.unidades, lugar());
      f.sugerir("concelho", opcoes.concelhos);
      f.sugerir("freguesia", opcoes.freguesias);
      f.sugerir("localidade", opcoes.localidades);
      // tipos e categorias já usados na mesma tipologia: um hotel não sugere nada a uma associação
      const [tipologia, tipo] = [f.valor("tipologia"), f.valor("tipo")];
      const iguais = c.d.unidades.filter((u) => !tipologia || tipologiaDe.get(u.cliente_id) === tipologia);
      f.sugerir("tipo", distintos(iguais.map((u) => u.tipo)));
      f.sugerir("categoria", distintos(iguais.filter((u) => !tipo || u.tipo === tipo).map((u) => u.categoria)));
      const escondidos = camposEscondidos(tipologia);
      for (const campo of CAMPOS_DA_TIPOLOGIA) f.mostrar(campo, !escondidos.includes(campo));
    },
    guardar: ({ tipologia, ...dados }) => {
      const mesma = (campo) => (dados[campo] ?? null) === (unidade?.[campo] ?? null);
      if ((dados.latitude == null) !== (dados.longitude == null)) throw new Error("Preenche a latitude e a longitude, ou deixa as duas vazias.");
      if (dados.concelho) {
        // o nome oficial, para a contagem por região não se dividir por causa de um acento
        const possiveis = MAPA.distritos.flatMap((d) => d.concelhos.map((x) => ({ distrito: d.nome, nome: x.nome }))).filter((x) => simples(x.nome) === simples(dados.concelho));
        const certo = possiveis.find((x) => x.distrito === dados.distrito) || (!dados.distrito && possiveis.length === 1 ? possiveis[0] : null);
        if (!possiveis.length) throw new Error(`Não há nenhum concelho chamado "${dados.concelho}".`);
        if (!certo) throw new Error(dados.distrito ? `${possiveis[0].nome} não é do distrito indicado (${possiveis.map((x) => x.distrito).join(" ou ")}).` : "Há mais do que um concelho com esse nome: escolhe o distrito.");
        Object.assign(dados, { concelho: certo.nome, distrito: certo.distrito });
      }
      const moveu = !mesma("latitude") || !mesma("longitude");
      return c.acoes.guardarUnidade({ ...dados, cliente_id: cliente.id, localizacao_aproximada: moveu ? false : unidade?.localizacao_aproximada ?? false }, tipologia === (cliente.tipologia ?? null) ? undefined : tipologia);
    },
  });
}
