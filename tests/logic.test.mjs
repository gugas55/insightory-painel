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

test("textoParaISO lê datas escritas à portuguesa e recusa as que não existem", () => {
  assert.equal(L.textoParaISO("07/12/2026"), "2026-12-07");
  assert.equal(L.textoParaISO("7/1/2027"), "2027-01-07");
  assert.equal(L.textoParaISO("07-12-26"), "2026-12-07");
  assert.equal(L.textoParaISO("07.12.2026"), "2026-12-07");
  assert.equal(L.textoParaISO("07122026"), "2026-12-07");
  assert.equal(L.textoParaISO("29/02/2028"), "2028-02-29");
  for (const mau of ["", "31/02/2026", "29/02/2027", "32/01/2026", "00/10/2026", "10/13/2026", "7/12", "ontem", "07/12/1800"]) {
    assert.equal(L.textoParaISO(mau), null, mau);
  }
});

test("isoParaTexto", () => {
  assert.equal(L.isoParaTexto("2026-12-07"), "07/12/2026");
  assert.equal(L.isoParaTexto(""), "");
  assert.equal(L.isoParaTexto(null), "");
});

test("semanasDoMes: seis semanas, de segunda a domingo", () => {
  const dez = L.semanasDoMes(2026, 12); // 1 de dezembro de 2026 é terça
  assert.equal(dez.length, 42);
  assert.equal(dez[0].iso, "2026-11-30");
  assert.equal(dez[0].doMes, false);
  assert.equal(dez[1].iso, "2026-12-01");
  assert.equal(dez.filter((d) => d.doMes).length, 31);
  assert.equal(dez[41].iso, "2027-01-10");
  const fev = L.semanasDoMes(2027, 2); // começa a uma segunda
  assert.equal(fev[0].iso, "2027-02-01");
  assert.equal(fev[0].doMes, true);
  assert.equal(fev.filter((d) => d.doMes).length, 28);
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

const dadosAnalise = () => ({
  clientes: [{ id: "c1", nome: "Alfa" }, { id: "c2", nome: "Beta" }],
  servicos: [{ id: "s1", nome: "Marca" }, { id: "s2", nome: "Websites" }],
  projetos: [{ id: "p1", cliente_id: "c1", servicos: ["s1", "s2"] }, { id: "p2", cliente_id: "c2", servicos: [] }],
  pagamentos: [
    { projeto_id: "p1", tipo: "unico", valor: 100.01, vence_em: "2026-11-01", recebido_em: "2026-11-03" },
    { projeto_id: "p1", tipo: "mensal", valor: 50, vence_em: "2026-12-01", recebido_em: "2026-12-02" },
    { projeto_id: "p2", tipo: "unico", valor: 200, vence_em: "2025-12-01", recebido_em: "2025-12-05" },
    { projeto_id: "p2", tipo: "unico", valor: 70, vence_em: "2026-12-20", recebido_em: null },
    { projeto_id: "p2", tipo: "unico", valor: 40, vence_em: "2026-10-01", recebido_em: null },
    { projeto_id: "p1", tipo: "mensal", valor: 50, vence_em: "2027-01-01", recebido_em: null },
  ],
  custos: [
    { data: "2026-11-10", valor: 30, categoria: "software", cliente_id: "c1", projeto_id: null },
    { data: "2026-10-02", valor: 60, categoria: "marketing", cliente_id: null, projeto_id: null },
    { data: "2026-09-02", valor: 90, categoria: "software", cliente_id: null, projeto_id: "p2" },
    { data: "2025-03-02", valor: 10, categoria: "outros", cliente_id: null, projeto_id: null },
  ],
});

test("mesesDoPeriodo: últimos 12 meses ou um ano, com o período anterior", () => {
  const ultimos = L.mesesDoPeriodo("12m", "2026-12-08");
  assert.deepEqual([ultimos.meses[0], ultimos.meses[11], ultimos.anteriores[0], ultimos.anteriores[11]], ["2026-01", "2026-12", "2025-01", "2025-12"]);
  const ano = L.mesesDoPeriodo("2025", "2026-12-08");
  assert.deepEqual([ano.meses[0], ano.meses[11], ano.anteriores[0]], ["2025-01", "2025-12", "2024-01"]);
});

test("analise: totais, séries por mês e período anterior", () => {
  const a = L.analise(dadosAnalise(), "12m", "2026-12-08");
  assert.deepEqual(a.totais, { receita: 150.01, custos: 180, lucro: -29.99, margem: -20 });
  assert.deepEqual(a.anterior, { receita: 200, custos: 10, lucro: 190, margem: 95 });
  assert.equal(a.receita[10], 100.01);
  assert.equal(a.custos[10], 30);
  assert.equal(a.lucro[10], 70.01);
  assert.equal(a.acumulado[8], -90);
  assert.equal(a.acumulado[11], -29.99);
  assert.deepEqual([a.recorrente[11], a.pontual[10]], [50, 100.01]);
});

test("analise: categorias, clientes e serviços sem perder cêntimos", () => {
  const a = L.analise(dadosAnalise(), "12m", "2026-12-08");
  assert.deepEqual(a.porCategoria, [{ categoria: "software", valor: 120 }, { categoria: "marketing", valor: 60 }]);
  assert.deepEqual(a.porCliente, [
    { id: "c1", nome: "Alfa", receita: 150.01, custos: 30, lucro: 120.01 },
    { id: "c2", nome: "Beta", receita: 0, custos: 90, lucro: -90 },
  ]);
  // 150,01 € divididos pelos dois serviços do projeto
  assert.deepEqual(a.porServico, [{ nome: "Marca", valor: 75.01 }, { nome: "Websites", valor: 75 }]);
});

test("analise sem receita não inventa margem", () => {
  assert.equal(L.analise({ ...dadosAnalise(), pagamentos: [] }, "12m", "2026-12-08").totais.margem, null);
});

test("previsao: agendado por mês, média dos custos dos 3 meses anteriores e atraso à parte", () => {
  const p = L.previsao(dadosAnalise(), "2026-12-08");
  assert.deepEqual(p.meses.slice(0, 3), ["2026-12", "2027-01", "2027-02"]);
  assert.equal(p.meses.length, 6);
  assert.deepEqual(p.agendado.slice(0, 3), [70, 50, 0]);
  assert.equal(p.mediaCustos, 60);
  assert.equal(p.emAtraso, 40);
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

test("o 404.html é igual ao index.html, para os endereços sem # abrirem no GitHub Pages", async () => {
  const { readFile } = await import("node:fs/promises");
  const ler = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");
  assert.equal(await ler("404.html"), await ler("index.html"));
});

const sem = (texto) => texto.replace(/\s/g, " "); // o formato português usa espaços de não quebra

test("preencherVariaveis troca o que sabe e deixa visível o que não sabe", () => {
  const v = { contacto: "Rita Exemplo", cliente: "Hotel Exemplo Mar", proposta: "Website novo", valor: "", proximo_passo: undefined };
  assert.equal(
    L.preencherVariaveis("Olá {{contacto}}, sobre {{ proposta }} do {{cliente}}: {{valor}} {{proximo_passo}} {{desconhecida}}", v),
    "Olá Rita Exemplo, sobre Website novo do Hotel Exemplo Mar: {{valor}} {{proximo_passo}} {{desconhecida}}");
  assert.equal(L.preencherVariaveis(null, v), "");
});

test("variaveisEmFalta lista cada campo uma só vez", () => {
  assert.deepEqual(L.variaveisEmFalta("Olá {{contacto}}", "{{valor}} e {{valor}}", null, "{{ Mal }}"), ["{{contacto}}", "{{valor}}", "{{ Mal }}"]);
  assert.deepEqual(L.variaveisEmFalta("Tudo preenchido", ""), []);
});

test("valorParaEmail: valor único, mensalidade ou os dois, sempre sem IVA", () => {
  assert.equal(sem(L.valorParaEmail(proposta({ valor_unico: 1200, valor_mensal: 150 }))), "1 200,00 € + 150,00 €/mês + IVA");
  assert.equal(sem(L.valorParaEmail(proposta({ valor_unico: 1800 }))), "1 800,00 € + IVA");
  assert.equal(sem(L.valorParaEmail(proposta({ valor_mensal: 250 }))), "250,00 €/mês + IVA");
  assert.equal(L.valorParaEmail(proposta()), "");
});

test("paraModelo devolve os nomes a campos, só quando são palavras inteiras", () => {
  const v = { contacto: "Rita Exemplo", cliente: "Mar", proposta: "Website novo" };
  assert.equal(
    L.paraModelo("Olá Rita Exemplo, a proposta Website novo para o Mar. Marketing não muda.", v),
    "Olá {{contacto}}, a proposta {{proposta}} para o {{cliente}}. Marketing não muda.");
  assert.equal(L.paraModelo("Sem nada", {}), "Sem nada");
  assert.equal(L.paraModelo(null, v), "");
});

test("estadoEmail: um pendente com mais de 2 minutos fica por confirmar", () => {
  const agora = Date.parse("2026-12-08T12:00:00Z");
  assert.equal(L.estadoEmail({ estado: "enviado", criado_em: "2026-12-08T11:00:00Z" }, agora), "enviado");
  assert.equal(L.estadoEmail({ estado: "falhou", criado_em: "2026-12-08T11:00:00Z" }, agora), "falhou");
  assert.equal(L.estadoEmail({ estado: "pendente", criado_em: "2026-12-08T11:59:00Z" }, agora), "a_enviar");
  assert.equal(L.estadoEmail({ estado: "pendente", criado_em: "2026-12-08T11:57:00Z" }, agora), "por_confirmar");
});

test("valoresEmail: dados do contacto, do cliente, da proposta e da data", () => {
  const v = L.valoresEmail({ contacto: { nome: "Rita Exemplo", cargo: "" }, cliente: { nome: "Hotel Mar", nif: "500000000" }, proposta: { titulo: "Site", valor_unico: 1200 }, hoje: "2026-01-05" });
  assert.equal(v.primeiro_nome, "Rita");
  assert.equal(v.cargo, undefined);
  assert.deepEqual([v.cliente, v.nif, v.proposta, v.mes, v.mes_anterior, v.ano, v.data], ["Hotel Mar", "500000000", "Site", "janeiro", "dezembro", "2026", "5 de janeiro de 2026"]);
  assert.ok(v.valor.endsWith("+ IVA"));
  assert.deepEqual(L.VARIAVEIS_EMAIL, L.CAMPOS_EMAIL.map(([n]) => n));
  assert.equal(L.preencherVariaveis("Fatura de {{mes_anterior}} para {{cliente}}", v), "Fatura de dezembro para Hotel Mar");
});

test("lerLeads: um por linha, \"Nome <email>\", vários numa linha e tabela com cabeçalho", () => {
  const soltos = L.lerLeads("rita@exemplo.pt\nPaulo Exemplo <Paulo@Exemplo.pt>\na@x.pt, b@x.pt\n\nisto não é email");
  assert.deepEqual(soltos.map((l) => [l.nome, l.email, l.situacao]), [
    ["", "rita@exemplo.pt", "nova"],
    ["Paulo Exemplo", "paulo@exemplo.pt", "nova"],
    ["", "a@x.pt", "nova"],
    ["", "b@x.pt", "nova"],
    ["", "isto não é email", "invalida"],
  ]);
  const tabela = L.lerLeads("Nome;Email;Empresa;Telefone\nRita;rita@hotel.pt;Hotel Mar;910000001\n\"Ana\";\"ana@quinta.pt\";Quinta;");
  assert.deepEqual(tabela.map(({ nome, email, empresa, telefone, linha }) => ({ nome, email, empresa, telefone, linha })), [
    { nome: "Rita", email: "rita@hotel.pt", empresa: "Hotel Mar", telefone: "910000001", linha: 2 },
    { nome: "Ana", email: "ana@quinta.pt", empresa: "Quinta", telefone: "", linha: 3 },
  ]);
  const virgulas = L.lerLeads("email,nome\njoao@x.pt,João");
  assert.equal(virgulas[0].nome, "João");
});

test("lerLeads: repetidos (já existentes ou mais acima) e emails mal escritos", () => {
  const r = L.lerLeads("rita@exemplo.pt\nRITA@exemplo.pt\nnovo@exemplo.pt\nsem-arroba.pt\nx@y", ["Rita@Exemplo.pt"]);
  assert.deepEqual(r.map((l) => l.situacao), ["repetida", "repetida", "nova", "invalida", "invalida"]);
});
