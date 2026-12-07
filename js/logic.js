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

// CSV para o Excel em português (";"). Texto começado por = + - @ leva um apóstrofo para não virar fórmula.
function celula(valor) {
  if (valor === null || valor === undefined) return "";
  let texto = Array.isArray(valor) ? valor.join(", ") : String(valor);
  if (typeof valor === "string" && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export const csv = (linhas, colunas) => [colunas.join(";"), ...linhas.map((l) => colunas.map((c) => celula(l[c])).join(";"))].join("\r\n");
