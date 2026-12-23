import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/regioes.js";
import { MAPA } from "../js/mapa-dados.js";

const cliente = (id, estado, nome = id) => ({ id, nome, estado });
const dados = {
  clientes: [cliente("a", "potencial", "Hotel Évora"), cliente("b", "ativo"), cliente("c", "antigo"), cliente("d", "potencial"), cliente("e", "potencial")],
  contactos: [{ id: "k1", cliente_id: "a", nome: "Um", email: "um@x.pt" }, { id: "k2", cliente_id: "a", nome: "Dois", email: "dois@x.pt", principal: true }],
  unidades: [
    { cliente_id: "a", distrito: "Évora", concelho: "Évora", morada: "Praça do Giraldo" },
    { cliente_id: "b", distrito: "Évora", concelho: "Borba" },
    { cliente_id: "c", distrito: "Faro", concelho: "Lagoa" },
    { cliente_id: "d", distrito: "Évora", concelho: "Évora" },
  ],
};
const linhas = R.juntar(dados);

test("juntar: cada um com a sua unidade e o contacto principal", () => {
  assert.equal(linhas.length, 5);
  assert.equal(linhas[0].contacto.nome, "Dois");
  assert.equal(linhas[4].unidade, null);
  assert.deepEqual(linhas.map((l) => l.lead), [true, false, false, true, true]);
});

test("porRegiao: leads, clientes (ativos e inativos) e conversão; sem morada no fim; nada se perde", () => {
  const r = R.porRegiao(linhas, "distrito");
  assert.deepEqual(r.map((x) => [x.nome, x.leads, x.clientes]), [["Évora", 2, 1], ["Faro", 0, 1], [R.SEM_REGIAO, 1, 0]]);
  assert.equal(r[0].taxa, 1 / 3);
  assert.equal(r[1].taxa, 1);
  assert.equal(r.reduce((t, x) => t + x.leads + x.clientes, 0), linhas.length);
});

test("taxa: sem ninguém não é zero; valores pequenos não se arredondam para zero", () => {
  assert.equal(R.taxa(0, 0), null);
  assert.equal(R.taxaTexto(null), "–");
  assert.equal(R.taxaTexto(0), "0%");
  assert.equal(R.taxaTexto(1 / 5726), "<0,1%");
  assert.equal(R.taxaTexto(0.125), "12,5%");
  assert.equal(R.taxaTexto(1), "100%");
});

test("naZona, doTipo e subir de nível", () => {
  const evora = { distrito: "Évora", concelho: "Évora" };
  assert.deepEqual(R.naZona(linhas, evora).map((l) => l.cliente.id), ["a", "d"]);
  assert.deepEqual(R.naZona(linhas, { distrito: R.SEM_REGIAO }).map((l) => l.cliente.id), ["e"]);
  assert.deepEqual(R.doTipo(linhas, "clientes").map((l) => l.cliente.id), ["b", "c"]);
  assert.equal(R.doTipo(linhas, "todos").length, 5);
  assert.deepEqual(R.ate({ ...evora, freguesia: "X" }, "concelho"), evora);
  assert.equal(R.nivelSeguinte({}), "distrito");
  assert.equal(R.nivelSeguinte({ ...evora, freguesia: "X" }), null);
});

test("procurar: sem acentos, todas as palavras, em qualquer campo", () => {
  assert.deepEqual(R.procurar(linhas, "evora GIRALDO").map((l) => l.cliente.id), ["a"]);
  assert.deepEqual(R.procurar(linhas, "um@x.pt").map((l) => l.cliente.id), ["a"]);
  assert.equal(R.procurar(linhas, "  ").length, 5);
});

test("o mapa tem os 18 distritos, as duas regiões autónomas e os 308 concelhos", () => {
  assert.deepEqual([...MAPA.distritos.map((d) => d.nome)].sort(), [...R.DISTRITOS].sort());
  assert.equal(MAPA.distritos.flatMap((d) => d.concelhos).length, 308);
});

test("projetar: os lugares caem na caixa do seu concelho, no continente e nas ilhas", () => {
  const lugares = [["Lisboa", "Lisboa", 38.7139, -9.1394], ["Porto", "Porto", 41.1496, -8.611], ["Faro", "Faro", 37.0146, -7.9331], ["Bragança", "Bragança", 41.806, -6.7567],
    ["Madeira", "Funchal", 32.6496, -16.9086], ["Açores", "Ponta Delgada", 37.7412, -25.6756], ["Açores", "Corvo", 39.6985, -31.106]];
  for (const [distrito, concelho, lat, lon] of lugares) {
    const [x, y] = R.projetar(MAPA.projecao, lat, lon);
    const [cx, cy, l, a] = MAPA.distritos.find((d) => d.nome === distrito).concelhos.find((c) => c.nome === concelho).caixa;
    assert.ok(x >= cx && x <= cx + l && y >= cy && y <= cy + a, `${concelho}: ${x},${y} fora de ${cx},${cy},${l},${a}`);
  }
});

test("ponto: sem coordenadas usa o centro do concelho; sem concelho não há ponto", () => {
  assert.deepEqual(R.ponto(MAPA, { distrito: "Faro", concelho: "Lagoa" }), MAPA.distritos.find((d) => d.nome === "Faro").concelhos.find((c) => c.nome === "Lagoa").centro);
  assert.equal(R.ponto(MAPA, { distrito: "Faro" }), null);
  assert.equal(R.ponto(MAPA, null), null);
});

const { FREGUESIAS } = await import("../js/freguesias.js");

test("freguesias.js tem os mesmos distritos e concelhos do mapa, todos com freguesias", () => {
  const doMapa = MAPA.distritos.flatMap((d) => d.concelhos.map((c) => `${d.nome}/${c.nome}`)).sort();
  const daLista = Object.entries(FREGUESIAS).flatMap(([d, cs]) => Object.keys(cs).map((c) => `${d}/${c}`)).sort();
  assert.deepEqual(daLista, doMapa);
  assert.ok(Object.values(FREGUESIAS).every((cs) => Object.values(cs).every((f) => f.length)));
});

test("opcoesMorada: o distrito limita os concelhos e o concelho limita as freguesias e localidades", () => {
  const unidades = [{ distrito: "Lisboa", concelho: "Sintra", freguesia: "Colares", localidade: "Praia Grande" }, { distrito: "Lisboa", concelho: "Lisboa", freguesia: "Arroios", localidade: "Lisboa" }];
  const op = (z) => R.opcoesMorada(FREGUESIAS, unidades, z);
  assert.equal(op({}).concelhos.length, 306); // 308, com Calheta e Lagoa repetidos
  assert.deepEqual(op({}).freguesias, []);
  assert.equal(op({ distrito: "Lisboa" }).concelhos.length, 16);
  assert.ok(!op({ distrito: "Lisboa" }).concelhos.includes("Porto"));
  const sintra = op({ distrito: "Lisboa", concelho: "sintra" });
  assert.ok(sintra.freguesias.includes("Colares") && !sintra.freguesias.includes("Arroios"));
  assert.equal(sintra.freguesias.filter((f) => f === "Colares").length, 1);
  assert.deepEqual(sintra.localidades, ["Praia Grande"]);
});

test("acertarMorada: apaga o que deixou de bater certo e preenche o que só tem uma resposta", () => {
  const ac = (distrito, concelho, freguesia, mudou) => Object.values(R.acertarMorada(FREGUESIAS, { distrito, concelho, freguesia }, mudou));
  assert.deepEqual(ac("Porto", "Sintra", "Colares", "distrito"), ["Porto", "", ""]);
  assert.deepEqual(ac("Lisboa", "Sintra", "Colares", "distrito"), ["Lisboa", "Sintra", "Colares"]);
  assert.deepEqual(ac("", "evora", "", "concelho"), ["Évora", "Évora", ""]);
  assert.deepEqual(ac("", "Lagoa", "", "concelho"), ["", "Lagoa", ""]); // Faro ou Açores: não adivinha
  assert.deepEqual(ac("Lisboa", "Cascais", "Colares", "concelho"), ["Lisboa", "Cascais", ""]);
  assert.deepEqual(ac("Lisboa", "Cascais", "Nome Antigo", "concelho"), ["Lisboa", "Cascais", "Nome Antigo"]);
  assert.deepEqual(ac("Lisboa", "", "Colares", "freguesia"), ["Lisboa", "Sintra", "Colares"]);
});

test("tipologias e campos: a associação académica não tem alojamento; as escritas à mão mantêm-se", () => {
  assert.deepEqual(R.tipologias([{ tipologia: "Restaurante" }, { tipologia: "Unidade Hoteleira" }, {}]), ["Unidade Hoteleira", "Associação Académica", "Não Hoteleira", "Restaurante"]);
  assert.deepEqual(R.camposEscondidos("Unidade Hoteleira"), []);
  assert.deepEqual(R.camposEscondidos(""), []);
  assert.deepEqual(R.camposEscondidos("Associação Académica"), ["alojamentos", "camas"]);
  assert.equal(R.camposEscondidos("Não Hoteleira").length, 6);
});
