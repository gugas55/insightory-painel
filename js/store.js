// De onde vêm os dados: Supabase, ou memória no modo de demonstração (?demo, só em localhost).
import { hojeISO, somaDias, somaMeses, planoPagamentos } from "./logic.js";

export const TABELAS = ["servicos", "clientes", "contactos", "projetos", "propostas", "pagamentos", "metas"];
export const DEMO = new URLSearchParams(location.search).has("demo") && ["localhost", "127.0.0.1"].includes(location.hostname);
const PAGINA = 1000;
const SEM_ACESSO = "Esta conta não tem acesso ao painel.";

function mensagem(erro) {
  const texto = erro?.message || "";
  if (/invalid login credentials/i.test(texto)) return "Email ou palavra-passe errados.";
  if (/failed to fetch|network/i.test(texto)) return "Sem ligação ao servidor. Verifique a internet e tente outra vez.";
  if (/painel_|schema cache|does not exist/i.test(texto)) return "A base de dados do painel ainda não está criada (correr sql/painel.sql).";
  return texto || "Não foi possível concluir a operação.";
}

function storeSupabase({ url, chave }) {
  const sb = window.supabase.createClient(url, chave);
  const t = (nome) => sb.from(`painel_${nome}`);
  const ok = ({ data, error }) => {
    if (error) throw new Error(mensagem(error));
    return data;
  };

  const confirmarAdmin = async () => {
    const admin = ok(await sb.rpc("painel_is_admin"));
    if (!admin) {
      await sb.auth.signOut();
      throw new Error(SEM_ACESSO);
    }
  };

  const tudo = async (nome) => {
    const linhas = [];
    for (let de = 0; ; de += PAGINA) {
      const parte = ok(await t(nome).select("*").order("id").range(de, de + PAGINA - 1));
      linhas.push(...parte);
      if (parte.length < PAGINA) return linhas;
    }
  };

  return {
    async sessao() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      await confirmarAdmin();
      return data.session.user.email;
    },
    async entrar(email, password) {
      ok(await sb.auth.signInWithPassword({ email, password }));
      await confirmarAdmin();
      return email;
    },
    async sair() {
      await sb.auth.signOut();
    },
    async carregar() {
      const listas = await Promise.all(TABELAS.map(tudo));
      const admins = ok(await t("admins").select("nome, criado_em"));
      return { ...Object.fromEntries(TABELAS.map((nome, i) => [nome, listas[i]])), admins };
    },
    inserir: async (nome, linha) => ok(await t(nome).insert(linha).select().single()),
    atualizar: async (nome, id, alteracao) => ok(await t(nome).update(alteracao).eq("id", id).select().single()),
    apagar: async (nome, id) => ok(await t(nome).delete().eq("id", id)),
    guardarMeta: async (meta) => ok(await t("metas").upsert(meta, { onConflict: "ano,mes" })),
    // parcelas repetidas são ignoradas, para dois admins ao mesmo tempo não duplicarem mensalidades
    inserirParcelas: async (linhas) =>
      linhas.length ? ok(await t("pagamentos").upsert(linhas, { onConflict: "proposta_id,tipo,parcela", ignoreDuplicates: true })) : null,
  };
}

function dadosDemo() {
  const hoje = hojeISO();
  const servicos = ["Identidade & marca", "Websites & e-commerce", "Plataformas & dashboards", "Automação de processos", "Parceria contínua"]
    .map((nome, i) => ({ id: `s${i + 1}`, nome, ativo: true, ordem: i + 1 }));
  const clientes = [
    { id: "c1", nome: "Hotel Exemplo Mar", nif: "500000001", estado: "ativo", website: "https://exemplo.pt", origem: "Recomendação", objetivo: "Aumentar as reservas diretas.", notas: "Dados inventados para demonstração." },
    { id: "c2", nome: "Clínica Demonstração", nif: "500000002", estado: "ativo", website: null, origem: "Website", objetivo: "Deixar de marcar consultas por telefone.", notas: null },
    { id: "c3", nome: "Quinta Fictícia", nif: null, estado: "potencial", website: null, origem: "Instagram", objetivo: "Ter uma marca que se reconheça.", notas: null },
  ];
  const contactos = [
    { id: "k1", cliente_id: "c1", nome: "Rita Exemplo", cargo: "Direção", email: "rita@exemplo.pt", telefone: "910 000 001", principal: true },
    { id: "k2", cliente_id: "c2", nome: "Paulo Exemplo", cargo: "Gerente", email: "paulo@exemplo.pt", telefone: "910 000 002", principal: true },
    { id: "k3", cliente_id: "c3", nome: "Marta Exemplo", cargo: "Proprietária", email: "marta@exemplo.pt", telefone: "910 000 003", principal: true },
  ];
  const projetos = [
    { id: "p1", cliente_id: "c1", nome: "Website e reservas", objetivo: "Reservas sem comissões.", estado: "em_curso", inicio: somaMeses(hoje, -3), fim: null, servicos: ["s2", "s5"], notas: null },
    { id: "p2", cliente_id: "c2", nome: "Marcações online", objetivo: "Agenda preenchida sem chamadas.", estado: "em_curso", inicio: somaMeses(hoje, -1), fim: null, servicos: ["s3", "s4"], notas: null },
    { id: "p3", cliente_id: "c3", nome: "Identidade", objetivo: null, estado: "por_iniciar", inicio: null, fim: null, servicos: ["s1"], notas: null },
  ];
  const base = { prestacoes: 1, valor_unico: 0, valor_mensal: 0, meses: null, iva: 23, enviada_em: null, decidida_em: null, inicio_em: null, fim_mensalidade: null, proximo_passo: null, proximo_contacto: null, notas: null };
  const propostas = [
    { ...base, id: "q1", projeto_id: "p1", titulo: "Website novo", estado: "aceite", valor_unico: 3200, prestacoes: 2, inicio_em: somaMeses(hoje, -2), decidida_em: somaMeses(hoje, -2) },
    { ...base, id: "q2", projeto_id: "p1", titulo: "Parceria contínua", estado: "aceite", valor_mensal: 250, inicio_em: somaMeses(hoje, -2), decidida_em: somaMeses(hoje, -2) },
    { ...base, id: "q3", projeto_id: "p2", titulo: "Plataforma de marcações", estado: "negociacao", valor_unico: 4500, valor_mensal: 120, meses: 12, enviada_em: somaDias(hoje, -12), proximo_passo: "Rever o âmbito da fase 2", proximo_contacto: somaDias(hoje, 2) },
    { ...base, id: "q4", projeto_id: "p3", titulo: "Marca completa", estado: "enviada", valor_unico: 1800, enviada_em: somaDias(hoje, -9), proximo_passo: "Ligar a confirmar", proximo_contacto: somaDias(hoje, -1) },
  ];
  let n = 0;
  const pagamentos = propostas
    .filter((p) => p.estado === "aceite")
    .flatMap((p) => planoPagamentos(p, hoje))
    .map((pg) => ({ ...pg, id: `g${(n += 1)}`, recebido_em: pg.vence_em < somaDias(hoje, -35) ? pg.vence_em : null }));
  const [ano, mes] = hoje.split("-").map(Number);
  const metas = [{ id: "m0", ano, mes: 0, valor: 30000 }, { id: "m1", ano, mes, valor: 3500 }];
  return { servicos, clientes, contactos, projetos, propostas, pagamentos, metas, admins: [{ nome: "Demonstração", criado_em: hoje }] };
}

function storeMemoria() {
  const dados = dadosDemo();
  let contador = 0;
  const copia = (v) => JSON.parse(JSON.stringify(v));
  const inserir = async (nome, linha) => {
    const nova = { id: `${nome}-${(contador += 1)}`, ...linha };
    dados[nome].push(nova);
    return copia(nova);
  };
  const dependentes = { clientes: [["contactos", "cliente_id"], ["projetos", "cliente_id"]], projetos: [["propostas", "projeto_id"], ["pagamentos", "projeto_id"]] };
  const apagar = async (nome, id) => {
    for (const [filho, chave] of dependentes[nome] || []) {
      for (const l of dados[filho].filter((x) => x[chave] === id)) await apagar(filho, l.id);
    }
    dados[nome] = dados[nome].filter((l) => l.id !== id);
  };
  return {
    sessao: async () => "demonstracao@localhost",
    entrar: async () => "demonstracao@localhost",
    sair: async () => {},
    carregar: async () => copia(dados),
    inserir,
    apagar,
    async atualizar(nome, id, alteracao) {
      Object.assign(dados[nome].find((l) => l.id === id), alteracao);
    },
    async guardarMeta(meta) {
      const atual = dados.metas.find((m) => m.ano === meta.ano && m.mes === meta.mes);
      if (atual) atual.valor = meta.valor;
      else await inserir("metas", meta);
    },
    async inserirParcelas(linhas) {
      for (const l of linhas) {
        const existe = dados.pagamentos.some((p) => p.proposta_id === l.proposta_id && p.tipo === l.tipo && p.parcela === l.parcela);
        if (!existe) await inserir("pagamentos", l);
      }
    },
  };
}

/** Devolve null quando falta a chave pública em config.js. */
export function criarStore() {
  if (DEMO) return storeMemoria();
  return window.PAINEL_CONFIG?.chave ? storeSupabase(window.PAINEL_CONFIG) : null;
}
