// A página de análise: o que entrou, o que saiu e o que fica, num período à escolha.
import * as L from "./logic.js";
import { h, euros, botao, tabela } from "./ui.js";
import { cabecalho, numero } from "./views.js";
import { CATEGORIA } from "./custos.js";
import { colunas, linha, barras, mesLongo } from "./graficos.js";

/** Variação face ao período anterior, em texto. */
function variacao(agora, antes) {
  if (!antes) return "sem dados do período anterior";
  const pct = Math.round(((agora - antes) / Math.abs(antes)) * 100);
  return `${pct > 0 ? "+" : ""}${pct}% face aos 12 meses anteriores`;
}

/** Um painel com um gráfico; "Ver tabela" mostra os mesmos números. */
function bloco(c, chave, titulo, grafico, colunasTabela, linhas, nota) {
  const aberta = c.estado.tabelas?.[chave];
  return h("section", { class: "painel" },
    h("header", { class: "painel__topo" },
      h("h2", null, titulo),
      linhas ? botao(aberta ? "Ver gráfico" : "Ver tabela", () => { c.estado.tabelas = { ...c.estado.tabelas, [chave]: !aberta }; c.acoes.desenhar(); }, "btn--texto") : null),
    aberta ? tabela(colunasTabela, linhas.map((celulas) => ({ celulas })), "Sem valores neste período.") : grafico,
    nota ? h("p", { class: "painel__rodape nota" }, nota) : null);
}

const colunasDe = (...nomes) => [{ titulo: nomes[0] }, ...nomes.slice(1).map((titulo) => ({ titulo, num: true }))];

export function analise(c) {
  const anos = [...new Set([c.hoje.slice(0, 4), ...c.d.pagamentos.map((p) => p.recebido_em?.slice(0, 4)), ...c.d.custos.map((x) => x.data.slice(0, 4))])]
    .filter(Boolean).sort().reverse();
  const periodo = c.estado.periodo || "12m";
  const a = L.analise(c.d, periodo, c.hoje);
  const p = L.previsao(c.d, c.hoje);
  const t = a.totais;
  const porMes = (...series) => a.meses.map((m, i) => [mesLongo(m), ...series.map((s) => euros(s[i]))]);
  const diferencaMargem = t.margem !== null && a.anterior.margem !== null ? t.margem - a.anterior.margem : null;

  const escolha = h("select", { "aria-label": "Período", onchange: (e) => { c.estado.periodo = e.target.value; c.acoes.desenhar(); } },
    [["12m", "Últimos 12 meses"], ...anos.map((ano) => [ano, `Ano de ${ano}`])].map(([v, texto]) => h("option", { value: v, selected: v === periodo }, texto)));

  return [
    cabecalho("Análise", escolha),
    c.d.custosAtivos ? null : h("section", { class: "painel" }, h("p", { class: "vazio" }, "Os custos ainda não estão ativos (correr sql/custos.sql): por agora a análise só mostra receitas.")),
    h("section", { class: "painel", "aria-label": "Totais do período" },
      h("div", { class: "numeros numeros--topo" },
        numero("Receita", euros(t.receita), variacao(t.receita, a.anterior.receita)),
        numero("Custos", euros(t.custos), variacao(t.custos, a.anterior.custos)),
        numero("Lucro", euros(t.lucro), variacao(t.lucro, a.anterior.lucro), t.lucro < 0 ? "numero--alerta" : ""),
        numero("Margem", t.margem === null ? "sem receita" : `${t.margem}%`,
          diferencaMargem === null ? "lucro a dividir pela receita" : `${diferencaMargem > 0 ? "+" : ""}${diferencaMargem} pontos face ao anterior`))),

    bloco(c, "mensal", "Receita e custos por mês",
      colunas({ meses: a.meses, series: [{ nome: "Receita", valores: a.receita }, { nome: "Custos", valores: a.custos }] }),
      colunasDe("Mês", "Receita", "Custos", "Lucro"), porMes(a.receita, a.custos, a.lucro)),

    h("div", { class: "analise__par" },
      bloco(c, "acumulado", "Lucro acumulado",
        linha({ meses: a.meses, valores: a.acumulado, nome: "Acumulado" }),
        colunasDe("Mês", "Lucro do mês", "Acumulado"), porMes(a.lucro, a.acumulado)),
      bloco(c, "tipo", "Mensalidades e trabalhos pontuais",
        colunas({ meses: a.meses, empilhadas: true, series: [{ nome: "Mensalidades", valores: a.recorrente }, { nome: "Pontuais", valores: a.pontual }], semTexto: "Sem recebimentos neste período." }),
        colunasDe("Mês", "Mensalidades", "Pontuais"), porMes(a.recorrente, a.pontual))),

    h("div", { class: "analise__par" },
      bloco(c, "categoria", "Custos por categoria",
        barras(a.porCategoria.map((x) => ({ nome: CATEGORIA[x.categoria] || x.categoria, valor: x.valor })), "Sem custos neste período.")),
      bloco(c, "servico", "Receita por serviço", barras(a.porServico, "Sem receita neste período."),
        null, null, "Um projeto com vários serviços divide o valor por eles.")),

    h("section", { class: "painel" },
      h("header", { class: "painel__topo" }, h("h2", null, "Lucro por cliente")),
      tabela(colunasDe("Cliente", "Receita", "Custos", "Lucro", "Margem"),
        a.porCliente.map((x) => ({ celulas: [
          h("a", { href: `/clientes/${x.id}`, class: "forte" }, x.nome),
          euros(x.receita), euros(x.custos),
          h("span", { class: x.lucro < 0 ? "atraso" : "" }, euros(x.lucro)),
          x.receita > 0 ? `${Math.round((x.lucro / x.receita) * 100)}%` : "",
        ] })), "Sem receitas nem custos de clientes neste período."),
      h("p", { class: "painel__rodape nota" }, "Só contam os custos associados a um cliente ou projeto; os custos gerais ficam de fora.")),

    bloco(c, "previsao", "Próximos 6 meses",
      colunas({ meses: p.meses, series: [{ nome: "Agendado receber", valores: p.agendado }, { nome: "Custos previstos", valores: p.meses.map(() => p.mediaCustos) }], semTexto: "Nada agendado nem custos recentes." }),
      colunasDe("Mês", "Agendado receber", "Custos previstos"), p.meses.map((m, i) => [mesLongo(m), euros(p.agendado[i]), euros(p.mediaCustos)]),
      `Custos previstos: média dos 3 meses anteriores. Receber: pagamentos já criados, sem contar propostas em aberto.${p.emAtraso > 0 ? ` Há ${euros(p.emAtraso)} em atraso que não estão aqui.` : ""}`),
  ];
}
