// A página dos custos: registar mês a mês, com a fatura anexada e, se fizer sentido, o cliente.
import * as L from "./logic.js";
import { h, euros, dataPT, MESES, botao, tabela, formulario } from "./ui.js";
import { cabecalho, numero, celulaFatura } from "./views.js";

export const CATEGORIA = {
  software: "Software e subscrições",
  equipamento: "Equipamento",
  marketing: "Marketing",
  subcontratacao: "Subcontratação",
  contabilidade: "Contabilidade e impostos",
  deslocacoes: "Deslocações",
  instalacoes: "Instalações",
  outros: "Outros",
};

const achar = (lista, id) => lista.find((x) => x.id === id);

/** "Cliente ou projeto" num só campo: "" geral, "c:<id>" cliente, "p:<id>" projeto. */
const opcoesLigacao = (d, atual) => [
  ["", "Custo geral da empresa"],
  // as leads só entram com projetos (ou se o custo já lhes estiver ligado): são milhares
  ...d.clientes.filter((cl) => cl.estado !== "potencial" || cl.id === atual || d.projetos.some((p) => p.cliente_id === cl.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt")).flatMap((cl) => [
    [`c:${cl.id}`, cl.nome],
    ...d.projetos.filter((p) => p.cliente_id === cl.id).map((p) => [`p:${p.id}`, `${cl.nome} · ${p.nome}`]),
  ]),
];
const ligacaoDe = (custo) => (custo?.projeto_id ? `p:${custo.projeto_id}` : custo?.cliente_id ? `c:${custo.cliente_id}` : "");

function ligar(d, ligacao) {
  const [tipo, id] = (ligacao || "").split(":");
  if (tipo === "p") return { projeto_id: id, cliente_id: achar(d.projetos, id)?.cliente_id || null };
  return { projeto_id: null, cliente_id: tipo === "c" ? id : null };
}

function formCusto(c, custo, mes) {
  const dia = mes && !c.hoje.startsWith(mes) ? `${mes}-01` : c.hoje;
  formulario({
    titulo: custo ? "Editar custo" : "Novo custo",
    valores: custo ? { ...custo, ligacao: ligacaoDe(custo) } : { data: dia, iva: 23, categoria: "software" },
    campos: [
      { nome: "descricao", rotulo: "Descrição", obrigatorio: true, largo: true },
      { nome: "categoria", rotulo: "Categoria", tipo: "select", opcoes: Object.entries(CATEGORIA) },
      { nome: "fornecedor", rotulo: "Fornecedor" },
      { nome: "valor", rotulo: "Valor, sem IVA (€)", tipo: "number", obrigatorio: true },
      { nome: "iva", rotulo: "IVA (%)", tipo: "number" },
      { nome: "data", rotulo: "Data", tipo: "date", obrigatorio: true },
      { nome: "ligacao", rotulo: "Cliente ou projeto", tipo: "select", opcoes: opcoesLigacao(c.d, custo?.cliente_id) },
      { nome: "notas", rotulo: "Notas", tipo: "textarea" },
    ],
    guardar: ({ ligacao, ...dados }) => c.acoes.guardar("custos", { ...dados, ...ligar(c.d, ligacao) }, custo?.id),
    apagar: custo && (() => c.acoes.apagar("custos", custo.id, `Apagar o custo "${custo.descricao}"${custo.fatura_ficheiro ? " e a sua fatura" : ""}?`)),
  });
}

export function custos(c) {
  if (!c.d.custosAtivos) {
    return [cabecalho("Custos"), h("section", { class: "painel" },
      h("p", { class: "vazio" }, "Os custos ainda não estão ativos na base de dados. Cole o ficheiro sql/custos.sql no SQL Editor do Supabase, carregue em Run e recarregue esta página."))];
  }
  const mes = c.estado.mesCustos || c.hoje.slice(0, 7);
  const lista = c.d.custos.filter((x) => x.data.startsWith(mes)).sort((a, b) => a.data.localeCompare(b.data));
  const ano = c.d.custos.filter((x) => x.data.startsWith(mes.slice(0, 4)));
  const semFatura = lista.filter((x) => !x.fatura_ficheiro).length;
  const mudar = (n) => { c.estado.mesCustos = L.somaMeses(`${mes}-01`, n).slice(0, 7); c.acoes.desenhar(); };
  const dono = (x) => achar(c.d.clientes, x.cliente_id);

  return [
    cabecalho("Custos", botao("Novo custo", () => formCusto(c, null, mes), "btn--cheio")),
    h("section", { class: "painel" },
      h("div", { class: "painel__barra" },
        h("div", { class: "mes" },
          botao("←", () => mudar(-1), "btn--linha"),
          h("strong", null, `${MESES[Number(mes.slice(5)) - 1]} ${mes.slice(0, 4)}`),
          botao("→", () => mudar(1), "btn--linha"))),
      h("div", { class: "numeros numeros--3" },
        numero("Custos do mês", euros(L.soma(lista.map((x) => x.valor))), `${euros(L.soma(lista.map((x) => L.comIva(x.valor, x.iva))))} com IVA`),
        numero(`Custos em ${mes.slice(0, 4)}`, euros(L.soma(ano.map((x) => x.valor))), "sem IVA"),
        numero("Sem fatura", String(semFatura), semFatura === 1 ? "custo deste mês" : "custos deste mês")),
      tabela(
        [{ titulo: "Descrição" }, { titulo: "Categoria" }, { titulo: "Cliente" }, { titulo: "Data" }, { titulo: "Sem IVA", num: true }, { titulo: "Com IVA", num: true }, { titulo: "Fatura" }],
        lista.map((x) => ({ celulas: [
          h("span", null, botao(x.descricao, () => formCusto(c, x), "btn--texto btn--item"), x.fornecedor ? h("small", null, ` ${x.fornecedor}`) : null),
          CATEGORIA[x.categoria] || x.categoria,
          dono(x) ? h("a", { href: `/clientes/${x.cliente_id}` }, dono(x).nome) : "Geral",
          dataPT(x.data),
          euros(x.valor),
          euros(L.comIva(x.valor, x.iva)),
          celulaFatura(c, x, "custos"),
        ] })),
        "Sem custos neste mês.")),
  ];
}
