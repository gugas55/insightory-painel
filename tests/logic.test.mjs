import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../js/logic.js";

const proposta = (p = {}) => ({
  id: "p1", projeto_id: "pr1", titulo: "Site", estado: "aceite", valor_unico: 0, prestacoes: 1,
  valor_mensal: 0, meses: null, iva: 23, inicio_em: "2026-01-31", decidida_em: null, fim_mensalidade: null, ...p,
});

test("somaMeses encosta ao fim do mês quando o dia não existe", () => {
  assert.equal(L.somaMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(L.somaMeses("2026-01-31", 2), "2026-03-31");
  assert.equal(L.somaMeses("2026-11-15", 3), "2027-02-15");
});

test("reparte não perde cêntimos", () => {
  assert.deepEqual(L.reparte(1000, 3), [333.34, 333.33, 333.33]);
  assert.equal(L.reparte(999.99, 6).reduce((a, b) => a + Math.round(b * 100), 0), 99999);
});

test("comIva e valorProposta", () => {
  assert.equal(L.comIva(100, 23), 123);
  assert.equal(L.valorProposta(proposta({ valor_unico: 500, valor_mensal: 100, meses: 6 })), 1100);
  assert.equal(L.valorProposta(proposta({ valor_mensal: 100 })), 1200);
});

test("planoPagamentos: prestações do valor único e mensalidades", () => {
  const plano = L.planoPagamentos(proposta({ valor_unico: 1000, prestacoes: 2, valor_mensal: 50, meses: 3 }));
  assert.deepEqual(plano.map((p) => [p.tipo, p.parcela, p.valor, p.vence_em]), [
    ["unico", 1, 500, "2026-01-31"], ["unico", 2, 500, "2026-02-28"],
    ["mensal", 1, 50, "2026-01-31"], ["mensal", 2, 50, "2026-02-28"], ["mensal", 3, 50, "2026-03-31"],
  ]);
  assert.equal(plano[0].proposta_id, "p1");
  assert.equal(plano[0].projeto_id, "pr1");
});

test("planoPagamentos: mensalidade sem fim gera 12", () => {
  assert.equal(L.planoPagamentos(proposta({ valor_mensal: 50 })).length, 12);
});

test("parcelasEmFalta: só acrescenta depois da última, até 3 meses à frente", () => {
  const p = proposta({ valor_mensal: 50, inicio_em: "2026-01-10" });
  const existentes = [{ proposta_id: "p1", tipo: "mensal", parcela: 12, vence_em: "2026-12-10" }];
  const novas = L.parcelasEmFalta(p, existentes, "2026-12-07");
  assert.deepEqual(novas.map((n) => [n.parcela, n.vence_em]), [[13, "2027-01-10"], [14, "2027-02-10"]]);
});

test("parcelasEmFalta: respeita o fim da mensalidade e ignora propostas com meses fixos", () => {
  const existentes = [{ proposta_id: "p1", tipo: "mensal", parcela: 1, vence_em: "2026-01-10" }];
  assert.equal(L.parcelasEmFalta(proposta({ valor_mensal: 50, inicio_em: "2026-01-10", fim_mensalidade: "2026-02-15" }), existentes, "2026-12-07").length, 1);
  assert.equal(L.parcelasEmFalta(proposta({ valor_mensal: 50, meses: 6 }), existentes, "2026-12-07").length, 0);
  assert.equal(L.parcelasEmFalta(proposta({ valor_mensal: 50, estado: "enviada" }), existentes, "2026-12-07").length, 0);
});

test("estadoPagamento", () => {
  assert.equal(L.estadoPagamento({ vence_em: "2026-12-01", recebido_em: "2026-12-02" }, "2026-12-07"), "recebido");
  assert.equal(L.estadoPagamento({ vence_em: "2026-12-06", recebido_em: null }, "2026-12-07"), "atraso");
  assert.equal(L.estadoPagamento({ vence_em: "2026-12-07", recebido_em: null }, "2026-12-07"), "por_receber");
});

test("resumo do mês", () => {
  const dados = {
    pagamentos: [
      { valor: 100, vence_em: "2026-12-01", recebido_em: "2026-12-03" },
      { valor: 200, vence_em: "2026-03-01", recebido_em: "2026-03-02" },
      { valor: 40, vence_em: "2026-11-01", recebido_em: null },
      { valor: 70, vence_em: "2026-12-20", recebido_em: null },
      { valor: 999, vence_em: "2027-06-01", recebido_em: null },
    ],
    propostas: [
      proposta({ id: "a", estado: "enviada", valor_unico: 800 }),
      proposta({ id: "b", estado: "recusada", valor_unico: 5000 }),
      proposta({ id: "c", valor_mensal: 90, inicio_em: "2026-01-01" }),
      proposta({ id: "d", valor_mensal: 500, meses: 2, inicio_em: "2026-01-01" }),
    ],
    metas: [{ ano: 2026, mes: 12, valor: 400 }, { ano: 2026, mes: 0, valor: 3000 }],
  };
  assert.deepEqual(L.resumo(dados, "2026-12-07"), {
    recebidoMes: 100, recebidoAno: 300, emAtraso: 40, aReceber30: 70,
    valorAberto: 800, nAbertas: 1, mensal: 90, metaMes: 400, metaAno: 3000,
  });
});

test("csv protege fórmulas, aspas e separadores", () => {
  const out = L.csv([{ nome: '=1+1', nota: 'diz "olá"; adeus' }], ["nome", "nota"]);
  assert.equal(out, 'nome;nota\r\n\'=1+1;"diz ""olá""; adeus"');
});

test("planoPagamentos: com prestações já recebidas, reparte só o que falta", () => {
  const recebidos = [{ tipo: "unico", parcela: 1, valor: 1600 }];
  const plano = L.planoPagamentos(proposta({ valor_unico: 3200, prestacoes: 3 }), "2026-12-07", recebidos);
  assert.deepEqual(plano.map((p) => [p.parcela, p.valor]), [[2, 800], [3, 800]]);
  assert.deepEqual(L.planoPagamentos(proposta({ valor_unico: 1600 }), "2026-12-07", recebidos), []);
  assert.deepEqual(L.planoPagamentos(proposta({ valor_unico: 2000 }), "2026-12-07", recebidos).map((p) => [p.parcela, p.valor]), [[2, 400]]);
});
