// Contas do painel: datas, valores, parcelas e resumo. Sem DOM nem rede.
// Datas são sempre texto "AAAA-MM-DD"; valores em euros, sem IVA.

export const ABERTAS = ["enviada", "negociacao"];
const HORIZONTE_MESES = 3;
const MENSALIDADE_INICIAL = 12;

const doisDigitos = (n) => String(n).padStart(2, "0");
export const hojeISO = (d = new Date()) => `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;

export function somaMeses(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(Math.min(d, ultimo))}`;
}

export function somaDias(iso, n) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "7/1/2027", "07-12-26" ou "07122026" → "AAAA-MM-DD"; null se a data não existir. */
export function textoParaISO(texto) {
  const partes = /^\s*(\d{1,2})([/.-])(\d{1,2})\2(\d{2}|\d{4})\s*$/.exec(texto) || /^\s*(\d{2})()(\d{2})(\d{4})\s*$/.exec(texto);
  if (!partes) return null;
  const [dia, mes] = [Number(partes[1]), Number(partes[3])];
  const ano = partes[4].length === 2 ? 2000 + Number(partes[4]) : Number(partes[4]);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  const existe = ano >= 1900 && ano <= 2100 && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
  return existe ? data.toISOString().slice(0, 10) : null;
}

export const isoParaTexto = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

/** As seis semanas (de segunda a domingo) que mostram um mês num calendário. */
export function semanasDoMes(ano, mes) {
  const primeiro = `${ano}-${doisDigitos(mes)}-01`;
  const recuo = (new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const iso = somaDias(primeiro, i - recuo);
    return { iso, dia: Number(iso.slice(8)), doMes: iso.slice(0, 7) === primeiro.slice(0, 7) };
  });
}

const centimos = (v) => Math.round(Number(v || 0) * 100);
export const soma = (valores) => valores.reduce((t, v) => t + centimos(v), 0) / 100;

export function reparte(valor, n) {
  const total = centimos(valor);
  const base = Math.floor(total / n);
  const resto = total - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < resto ? 1 : 0)) / 100);
}

export const comIva = (valor, iva) => Math.round(centimos(valor) * (1 + Number(iva || 0) / 100)) / 100;

export const valorProposta = (p) => soma([p.valor_unico, (centimos(p.valor_mensal) * (p.meses || MENSALIDADE_INICIAL)) / 100]);

const inicioDe = (p, hoje) => p.inicio_em || p.decidida_em || hoje;

const mensalidade = (p, parcela, vence_em) => ({
  proposta_id: p.id, projeto_id: p.projeto_id, tipo: "mensal", parcela,
  descricao: `${p.titulo}: mensalidade ${parcela}`, valor: Number(p.valor_mensal), iva: p.iva, vence_em, recebido_em: null,
});

/** Pagamentos a criar quando uma proposta é aceite. `recebidos`: os desta proposta que já foram pagos. */
export function planoPagamentos(p, hoje = hojeISO(), recebidos = []) {
  const inicio = inicioDe(p, hoje);
  const pagos = recebidos.filter((r) => r.tipo === "unico");
  const falta = (centimos(p.valor_unico) - centimos(soma(pagos.map((r) => r.valor)))) / 100;
  const total = p.prestacoes || 1;
  const ultima = Math.max(0, ...pagos.map((r) => r.parcela));
  // o que já foi recebido fica; o resto reparte-se pelas prestações que sobram (pelo menos uma)
  const unicos = falta > 0
    ? reparte(falta, Math.max(1, total - pagos.length)).map((valor, i) => {
        const parcela = ultima + i + 1;
        const de = Math.max(total, parcela);
        return {
          proposta_id: p.id, projeto_id: p.projeto_id, tipo: "unico", parcela,
          descricao: de > 1 ? `${p.titulo}: prestação ${parcela} de ${de}` : p.titulo,
          valor, iva: p.iva, vence_em: somaMeses(inicio, parcela - 1), recebido_em: null,
        };
      })
    : [];
  const mensais = Number(p.valor_mensal) > 0
    ? Array.from({ length: p.meses || MENSALIDADE_INICIAL }, (_, i) => mensalidade(p, i + 1, somaMeses(inicio, i)))
        .filter((m) => !p.fim_mensalidade || m.vence_em <= p.fim_mensalidade)
    : [];
  return [...unicos, ...mensais];
}

/** Mensalidades sem fim: o que falta criar até 3 meses à frente, só depois da última existente. */
export function parcelasEmFalta(p, existentes, hoje = hojeISO()) {
  if (p.estado !== "aceite" || p.meses || !(Number(p.valor_mensal) > 0)) return [];
  const minhas = existentes.filter((e) => e.proposta_id === p.id && e.tipo === "mensal");
  if (!minhas.length) return [];
  const limite = somaMeses(hoje, HORIZONTE_MESES);
  const novas = [];
  for (let n = Math.max(...minhas.map((e) => e.parcela)) + 1; ; n += 1) {
    const vence = somaMeses(inicioDe(p, hoje), n - 1);
    if (vence > limite || (p.fim_mensalidade && vence > p.fim_mensalidade)) return novas;
    novas.push(mensalidade(p, n, vence));
  }
}

export function estadoPagamento(pg, hoje = hojeISO()) {
  if (pg.recebido_em) return "recebido";
  return pg.vence_em < hoje ? "atraso" : "por_receber";
}

export function mensalidadeAtiva(p, hoje = hojeISO()) {
  if (p.estado !== "aceite" || !(Number(p.valor_mensal) > 0)) return false;
  const inicio = inicioDe(p, hoje);
  if (inicio > hoje) return false;
  if (p.fim_mensalidade && p.fim_mensalidade < hoje) return false;
  return !p.meses || hoje < somaMeses(inicio, p.meses);
}

export function recebidoEm(pagamentos, prefixo) {
  return soma(pagamentos.filter((p) => p.recebido_em?.startsWith(prefixo)).map((p) => p.valor));
}

export function metaDe(metas, ano, mes) {
  return Number(metas.find((m) => m.ano === ano && m.mes === mes)?.valor || 0);
}

export function resumo({ pagamentos, propostas, metas }, hoje = hojeISO()) {
  const ate = somaDias(hoje, 30);
  const porReceber = pagamentos.filter((p) => !p.recebido_em);
  const abertas = propostas.filter((p) => ABERTAS.includes(p.estado));
  const [ano, mes] = hoje.split("-").map(Number);
  return {
    recebidoMes: recebidoEm(pagamentos, hoje.slice(0, 7)),
    recebidoAno: recebidoEm(pagamentos, hoje.slice(0, 4)),
    emAtraso: soma(porReceber.filter((p) => p.vence_em < hoje).map((p) => p.valor)),
    aReceber30: soma(porReceber.filter((p) => p.vence_em >= hoje && p.vence_em <= ate).map((p) => p.valor)),
    valorAberto: soma(abertas.map(valorProposta)),
    nAbertas: abertas.length,
    mensal: soma(propostas.filter((p) => mensalidadeAtiva(p, hoje)).map((p) => p.valor_mensal)),
    metaMes: metaDe(metas, ano, mes),
    metaAno: metaDe(metas, ano, 0),
  };
}

/* ---------- análise de receitas e custos ---------- */

const dozeMesesAte = (fim) => Array.from({ length: 12 }, (_, i) => somaMeses(`${fim}-01`, i - 11).slice(0, 7));

/** periodo: "12m" (últimos 12 meses) ou um ano, como "2026". */
export function mesesDoPeriodo(periodo, hoje = hojeISO()) {
  const fim = periodo === "12m" ? hoje.slice(0, 7) : `${periodo}-12`;
  return { meses: dozeMesesAte(fim), anteriores: dozeMesesAte(somaMeses(`${fim}-01`, -12).slice(0, 7)) };
}

const nosMeses = (lista, campo, meses) => {
  const quais = new Set(meses);
  return lista.filter((l) => l[campo] && quais.has(l[campo].slice(0, 7)));
};
const somaDoMes = (lista, campo, mes) => soma(lista.filter((l) => l[campo].startsWith(mes)).map((l) => l.valor));
const diferenca = (a, b) => (centimos(a) - centimos(b)) / 100;

function totaisDe(recebidos, custos) {
  const receita = soma(recebidos.map((p) => p.valor));
  const gasto = soma(custos.map((c) => c.valor));
  const lucro = diferenca(receita, gasto);
  return { receita, custos: gasto, lucro, margem: receita > 0 ? Math.round((lucro / receita) * 100) : null };
}

/** Junta valores por chave, em cêntimos. */
function agrupar(entradas) {
  const total = new Map();
  for (const [chave, valor] of entradas) total.set(chave, (total.get(chave) || 0) + centimos(valor));
  return [...total].map(([chave, c]) => [chave, c / 100]);
}

/** Receita conta pela data de recebimento e custos pela data do custo, sempre sem IVA. */
export function analise({ pagamentos, custos, projetos, clientes, servicos }, periodo, hoje = hojeISO()) {
  const { meses, anteriores } = mesesDoPeriodo(periodo, hoje);
  const recebidos = nosMeses(pagamentos, "recebido_em", meses);
  const gastos = nosMeses(custos, "data", meses);

  const receita = meses.map((m) => somaDoMes(recebidos, "recebido_em", m));
  const custo = meses.map((m) => somaDoMes(gastos, "data", m));
  const lucro = meses.map((_, i) => diferenca(receita[i], custo[i]));
  const acumulado = lucro.map((_, i) => soma(lucro.slice(0, i + 1)));
  const recorrente = meses.map((m) => somaDoMes(recebidos.filter((p) => p.tipo === "mensal"), "recebido_em", m));
  const pontual = meses.map((_, i) => diferenca(receita[i], recorrente[i]));

  const projeto = new Map(projetos.map((p) => [p.id, p]));
  const porValor = (a, b) => b.valor - a.valor;
  const porCategoria = agrupar(gastos.map((g) => [g.categoria, g.valor])).map(([categoria, valor]) => ({ categoria, valor })).sort(porValor);

  const entra = new Map(agrupar(recebidos.map((p) => [projeto.get(p.projeto_id)?.cliente_id, p.valor])));
  const sai = new Map(agrupar(gastos.map((g) => [g.cliente_id || projeto.get(g.projeto_id)?.cliente_id, g.valor])));
  const porCliente = clientes
    .filter((c) => entra.has(c.id) || sai.has(c.id))
    .map((c) => ({ id: c.id, nome: c.nome, receita: entra.get(c.id) || 0, custos: sai.get(c.id) || 0, lucro: diferenca(entra.get(c.id) || 0, sai.get(c.id) || 0) }))
    .sort((a, b) => b.lucro - a.lucro);

  // um pagamento de um projeto com vários serviços divide-se por eles
  const nomeServico = new Map(servicos.map((s) => [s.id, s.nome]));
  const porServico = agrupar(recebidos.flatMap((p) => {
    const nomes = (projeto.get(p.projeto_id)?.servicos || []).map((id) => nomeServico.get(id)).filter(Boolean);
    const quais = nomes.length ? nomes : ["Sem serviço"];
    return reparte(p.valor, quais.length).map((parte, i) => [quais[i], parte]);
  })).map(([nome, valor]) => ({ nome, valor })).sort(porValor);

  return {
    meses, receita, custos: custo, lucro, acumulado, recorrente, pontual, porCategoria, porCliente, porServico,
    totais: totaisDe(recebidos, gastos),
    anterior: totaisDe(nosMeses(pagamentos, "recebido_em", anteriores), nosMeses(custos, "data", anteriores)),
  };
}

/** Próximos 6 meses: o que está agendado receber, contra a média dos custos dos 3 meses completos anteriores. */
export function previsao({ pagamentos, custos }, hoje = hojeISO()) {
  const primeiro = `${hoje.slice(0, 7)}-01`;
  const meses = Array.from({ length: 6 }, (_, i) => somaMeses(primeiro, i).slice(0, 7));
  const porReceber = pagamentos.filter((p) => !p.recebido_em);
  const anteriores = [1, 2, 3].map((n) => somaMeses(primeiro, -n).slice(0, 7));
  return {
    meses,
    agendado: meses.map((m) => soma(porReceber.filter((p) => p.vence_em >= hoje && p.vence_em.startsWith(m)).map((p) => p.valor))),
    mediaCustos: Math.round(centimos(soma(nosMeses(custos, "data", anteriores).map((c) => c.valor))) / 3) / 100,
    emAtraso: soma(porReceber.filter((p) => p.vence_em < hoje).map((p) => p.valor)),
  };
}

// CSV para o Excel em português (";"). Texto começado por = + - @ leva um apóstrofo para não virar fórmula.
function celula(valor) {
  if (valor === null || valor === undefined) return "";
  let texto = Array.isArray(valor) ? valor.join(", ") : String(valor);
  if (typeof valor === "string" && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export const csv = (linhas, colunas) => [colunas.join(";"), ...linhas.map((l) => colunas.map((c) => celula(l[c])).join(";"))].join("\r\n");

/* ---------- emails ---------- */

/** Os campos que se inserem no email com um clique: [nome, rótulo]. Vêm da ficha do cliente, do contacto, da proposta e da data. */
export const CAMPOS_EMAIL = [
  ["primeiro_nome", "Primeiro nome"], ["contacto", "Nome do contacto"], ["cargo", "Cargo do contacto"],
  ["cliente", "Empresa / hotel"], ["nif", "NIF do cliente"], ["website", "Website do cliente"],
  ["proposta", "Proposta"], ["valor", "Valor da proposta"], ["proximo_passo", "Próximo passo"],
  ["mes", "Mês atual"], ["mes_anterior", "Mês anterior"], ["ano", "Ano"], ["data", "Data de hoje"],
];
export const VARIAVEIS_EMAIL = CAMPOS_EMAIL.map(([nome]) => nome);

/** Os valores dos campos para um email. `hoje` em ISO (AAAA-MM-DD); o que não se sabe fica undefined. */
export function valoresEmail({ contacto, cliente, proposta, hoje }) {
  const [a, m, d] = hoje.split("-").map(Number);
  const data = new Date(a, m - 1, d);
  const mes = (dt) => dt.toLocaleDateString("pt-PT", { month: "long" });
  return {
    primeiro_nome: contacto?.nome?.trim().split(/\s+/)[0],
    contacto: contacto?.nome, cargo: contacto?.cargo || undefined,
    cliente: cliente?.nome, nif: cliente?.nif || undefined, website: cliente?.website || undefined,
    proposta: proposta?.titulo, valor: (proposta && valorParaEmail(proposta)) || undefined, proximo_passo: proposta?.proximo_passo || undefined,
    mes: mes(data), mes_anterior: mes(new Date(a, m - 2, 1)), ano: String(a),
    data: data.toLocaleDateString("pt-PT", { day: "numeric", month: "long", year: "numeric" }),
  };
}
const CAMPO = /\{\{\s*([a-z_]+)\s*\}\}/g;
const QUALQUER_CAMPO = /\{\{[^{}]*\}\}/g;

/** Troca {{contacto}}, {{cliente}}… pelo valor real. O que não tiver valor fica visível, para não sair um campo vazio. */
export const preencherVariaveis = (texto, valores) =>
  String(texto ?? "").replace(CAMPO, (inteiro, nome) => (valores[nome] ? String(valores[nome]) : inteiro));

/** Os {{campos}} que ainda estão por preencher nos textos, cada um uma só vez. */
export const variaveisEmFalta = (...textos) =>
  [...new Set(textos.flatMap((t) => String(t ?? "").match(QUALQUER_CAMPO) || []))];

// o mesmo formato de euros do resto do painel (ui.js)
const eurosPT = new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR", useGrouping: "always" });

/** "1 200,00 € + 150,00 €/mês + IVA": os valores de uma proposta, sempre sem IVA. Vazio se não tiver valores. */
export function valorParaEmail(p) {
  const partes = [
    Number(p.valor_unico) > 0 && eurosPT.format(Number(p.valor_unico)),
    Number(p.valor_mensal) > 0 && `${eurosPT.format(Number(p.valor_mensal))}/mês`,
  ].filter(Boolean);
  return partes.length ? `${partes.join(" + ")} + IVA` : "";
}

const escaparRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** O contrário de preencherVariaveis: o que no texto é o nome do contacto, do cliente… volta a ser {{contacto}}, {{cliente}}… */
export function paraModelo(texto, valores) {
  return Object.entries(valores)
    .filter(([, valor]) => valor)
    .sort((a, b) => String(b[1]).length - String(a[1]).length)
    .reduce((t, [nome, valor]) =>
      t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaparRegex(String(valor))}(?![\\p{L}\\p{N}])`, "gu"), `{{${nome}}}`), String(texto ?? ""));
}

/** O estado a mostrar: um envio "pendente" há mais de 2 minutos ficou sem confirmação. */
export function estadoEmail(email, agora = Date.now()) {
  if (email.estado !== "pendente") return email.estado;
  return agora - Date.parse(email.criado_em) > 2 * 60 * 1000 ? "por_confirmar" : "a_enviar";
}

/** Para procurar sem distinguir acentos nem maiúsculas. */
export const semAcentos = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/* ---------- importar leads ---------- */

const EMAIL_SOLTO = /[^\s<>,;"'()]+@[^\s<>,;"'()]+\.[^\s<>,;"'()]+/g;
const EMAIL_VALIDO = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;
const COLUNAS_LEAD = { email: /e-?mail/, nome: /^(nome|name|contacto|pessoa)/, empresa: /(empresa|company|hotel|organiza|cliente)/, telefone: /(telefone|telem|phone|tel)/ };
const separadorDe = (linha) => ["\t", ";", ","].find((s) => linha.includes(s)) || ";";
const celulas = (linha, sep) => linha.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, "$1").trim());

/** Lê o que se colou (ou um CSV) e devolve uma linha por email.
 *  Aceita: um email por linha, "Nome <email>", vários emails numa linha, ou uma tabela com cabeçalho
 *  (nome, email, empresa, telefone; separada por ponto e vírgula, vírgula ou tabulação).
 *  `situacao`: "nova", "repetida" (já existe num contacto ou mais acima na lista) ou "invalida". */
export function lerLeads(texto, emailsExistentes = []) {
  const linhas = String(texto ?? "").replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const lidas = [];
  const cabecalho = linhas[0] ? celulas(linhas[0].toLowerCase(), separadorDe(linhas[0])) : [];
  const indice = Object.fromEntries(Object.entries(COLUNAS_LEAD).map(([campo, re]) => [campo, cabecalho.findIndex((c) => re.test(c))]));

  if (indice.email >= 0 && !linhas[0].includes("@")) { // a primeira linha é um cabeçalho, não um contacto
    const sep = separadorDe(linhas[0]);
    linhas.slice(1).forEach((l, n) => {
      const c = celulas(l, sep);
      const valor = (campo) => (indice[campo] >= 0 ? c[indice[campo]] || "" : "");
      lidas.push({ nome: valor("nome"), email: valor("email"), empresa: valor("empresa"), telefone: valor("telefone"), linha: n + 2 });
    });
  } else {
    linhas.forEach((l, n) => {
      const emails = l.match(EMAIL_SOLTO) || [];
      if (emails.length !== 1) {
        if (!emails.length) lidas.push({ nome: "", email: l.trim(), empresa: "", telefone: "", linha: n + 1 });
        emails.forEach((email) => lidas.push({ nome: "", email, empresa: "", telefone: "", linha: n + 1 }));
        return;
      }
      // "Nome <email>" ou "Nome; email; Empresa": o que não é o email é o nome e, a seguir, a empresa
      const resto = l.replace(emails[0], " ").replace(/[<>"]/g, " ");
      const [nome = "", empresa = ""] = resto.split(/[;,\t]/).map((t) => t.trim()).filter(Boolean);
      lidas.push({ nome, email: emails[0], empresa, telefone: "", linha: n + 1 });
    });
  }

  const vistos = new Set(emailsExistentes.filter(Boolean).map((e) => e.toLowerCase()));
  return lidas.map((l) => {
    const email = l.email.trim().replace(/^mailto:/i, "").toLowerCase();
    if (!EMAIL_VALIDO.test(email)) return { ...l, email: l.email.trim(), situacao: "invalida" };
    const situacao = vistos.has(email) ? "repetida" : "nova";
    vistos.add(email);
    return { ...l, email, situacao };
  });
}
