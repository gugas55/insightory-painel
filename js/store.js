// De onde vêm os dados: Supabase, ou memória no modo de demonstração (?demo, só em localhost).
import { hojeISO, somaDias, somaMeses, planoPagamentos } from "./logic.js";

export const TABELAS = ["servicos", "clientes", "contactos", "projetos", "propostas", "pagamentos", "metas"];
export const DEMO = new URLSearchParams(location.search).has("demo") && ["localhost", "127.0.0.1"].includes(location.hostname);
const PAGINA = 1000;
const SEM_ACESSO = "Esta conta não tem acesso ao painel.";
const DEPOSITO = "painel-faturas";
const SEM_CUSTOS = "Os custos ainda não estão ativos na base de dados (correr sql/custos.sql).";
const SEM_UNIDADES = "O mapa ainda não está ativo na base de dados (correr sql/unidades.sql).";
const SEM_EMAILS = "Os emails ainda não estão ativos na base de dados (correr sql/emails.sql).";
const pasta = (tabela, id) => (tabela === "custos" ? `custos/${id}` : id);
const DEPOSITO_IMAGENS = "painel-imagens";
const SEM_IMAGENS = "As imagens dos emails ainda não estão ativas na base de dados (correr sql/emails-imagens.sql).";

/* As imagens dos modelos andam em base64 no painel (é assim que seguem para a função) e em ficheiro no depósito. */
const paraBlob = (base64, tipo) => new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: tipo });
const paraBase64 = (blob) => new Promise((ok, falha) => {
  const leitor = new FileReader();
  leitor.onload = () => ok(String(leitor.result).split(",")[1] || "");
  leitor.onerror = () => falha(new Error("Não foi possível ler uma imagem do modelo."));
  leitor.readAsDataURL(blob);
});
const tipoImagem = (nome) => ({ png: "image/png", gif: "image/gif" })[nome.split(".").pop().toLowerCase()] || "image/jpeg";
/** O que fica guardado no modelo: sem o conteúdo do ficheiro. */
const semDados = ({ nome, caminho, tamanho, largura }) => ({ nome, caminho, tamanho, largura });

/** Nome do ficheiro sem acentos nem símbolos, para servir de caminho no depósito. */
const nomeSeguro = (nome) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "fatura";

export function mensagem(erro) {
  const texto = erro?.message || "";
  if (/invalid login credentials/i.test(texto)) return "Email ou palavra-passe errados.";
  if (/failed to fetch|network/i.test(texto)) return "Sem ligação ao servidor. Verifique a internet e tente outra vez.";
  // a API responde assim enquanto a base de dados arranca ou está sobrecarregada: as tabelas existem, é só esperar
  if (/could not query the database for the schema cache/i.test(texto) || ["PGRST000", "PGRST001", "PGRST002", "PGRST003"].includes(erro?.code)) {
    return "A base de dados não está a responder neste momento. Espera um minuto e tenta outra vez.";
  }
  if (/permission denied/i.test(texto)) return `A base de dados recusou o acesso. Detalhe: ${texto}`;
  if (/painel_custos/i.test(texto) && /schema cache|does not exist/i.test(texto)) return SEM_CUSTOS;
  if (/painel_unidades|tipologia/i.test(texto) && /schema cache|does not exist/i.test(texto)) return SEM_UNIDADES;
  if (/painel-imagens|'imagens' column|column [^ ]*imagens/i.test(texto)) return SEM_IMAGENS;
  if (/painel_(modelos|emails|remetente)/i.test(texto) && /schema cache|does not exist/i.test(texto)) return SEM_EMAILS;
  if (/fatura_|bucket not found|painel-faturas/i.test(texto)) return "As faturas ainda não estão ativas na base de dados (correr sql/faturas.sql).";
  if (/exceeded the maximum allowed size|payload too large/i.test(texto)) return "A fatura passa dos 10 MB.";
  if (/mime type/i.test(texto)) return "A fatura tem de ser PDF, PNG ou JPG.";
  if (/could not find|does not exist/i.test(texto)) return `Falta uma parte da base de dados do painel (ver a pasta sql). Detalhe: ${texto}`;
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

  /** Todas as linhas de uma tabela. A primeira página traz o total; as outras pedem-se ao mesmo tempo. */
  const tudo = async (nome, chaveDaTabela = "id") => {
    const pagina = (de, opcoes) => t(nome).select("*", opcoes).order(chaveDaTabela).range(de, de + PAGINA - 1);
    const primeira = await pagina(0, { count: "exact" });
    const linhas = ok(primeira);
    const resto = Array.from({ length: Math.max(0, Math.ceil(primeira.count / PAGINA) - 1) }, (_, i) => pagina((i + 1) * PAGINA));
    for (const parte of await Promise.all(resto)) linhas.push(...ok(parte));
    return linhas;
  };
  // as unidades são milhares e quase não mudam: leem-se uma vez por sessão e atualizam-se aqui quando se guardam no painel
  let unidadesLidas = null;

  /** Chama a função enviar-email. Os erros dela vêm em português no corpo; os do gateway são traduzidos aqui. */
  const chamarEmail = async (corpo) => {
    const { data, error } = await sb.functions.invoke("enviar-email", { body: corpo });
    if (!error) return data;
    const detalhe = await error.context?.json?.().catch(() => null);
    if (detalhe?.erro) throw new Error(detalhe.erro);
    if (detalhe?.code === "NOT_FOUND" || /not found/i.test(detalhe?.message || "")) {
      throw new Error("A função de envio ainda não está instalada no Supabase (ver o README).");
    }
    throw new Error(mensagem(error));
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
      const listas = await Promise.all(TABELAS.map((nome) => tudo(nome)));
      const admins = ok(await t("admins").select("nome, criado_em"));
      // os custos são um acrescento: sem sql/custos.sql o resto do painel continua a funcionar
      let custos = [];
      let custosAtivos = true;
      try {
        custos = await tudo("custos");
      } catch (erro) {
        if (erro.message !== SEM_CUSTOS) throw erro;
        custosAtivos = false;
      }
      // os emails também são um acrescento: sem sql/emails.sql o resto do painel continua a funcionar
      let modelos = [];
      let emails = [];
      let remetente = null;
      let emailsAtivos = true;
      try {
        [modelos, emails] = await Promise.all([tudo("modelos"), tudo("emails")]);
        remetente = ok(await t("remetente").select("*").maybeSingle());
      } catch (erro) {
        if (erro.message !== SEM_EMAILS) throw erro;
        emailsAtivos = false;
      }
      // e o mapa: sem sql/unidades.sql, as páginas Leads e Clientes funcionam só com a lista
      let unidadesAtivas = true;
      try {
        unidadesLidas ||= await tudo("unidades", "cliente_id");
      } catch (erro) {
        if (erro.message !== SEM_UNIDADES) throw erro;
        unidadesAtivas = false;
      }
      return { ...Object.fromEntries(TABELAS.map((nome, i) => [nome, listas[i]])), admins, custos, custosAtivos, modelos, emails, remetente, emailsAtivos, unidades: unidadesLidas || [], unidadesAtivas };
    },
    inserir: async (nome, linha) => ok(await t(nome).insert(linha).select().single()),
    atualizar: async (nome, id, alteracao) => ok(await t(nome).update(alteracao).eq("id", id).select().single()),
    apagar: async (nome, id) => ok(await t(nome).delete().eq("id", id)),
    guardarMeta: async (meta) => ok(await t("metas").upsert(meta, { onConflict: "ano,mes" })),
    // parcelas repetidas são ignoradas, para dois admins ao mesmo tempo não duplicarem mensalidades
    inserirParcelas: async (linhas) =>
      linhas.length ? ok(await t("pagamentos").upsert(linhas, { onConflict: "proposta_id,tipo,parcela", ignoreDuplicates: true })) : null,

    /** Morada e características de um cliente: uma linha por cliente, criada ou atualizada. */
    async guardarUnidade(valores) {
      const linha = ok(await t("unidades").upsert(valores, { onConflict: "cliente_id" }).select().single());
      unidadesLidas = [...(unidadesLidas || []).filter((u) => u.cliente_id !== linha.cliente_id), linha];
    },

    // a linha do remetente é única (id = true); o upsert cria-a se alguém a tiver apagado à mão
    guardarRemetente: async (valores) => ok(await t("remetente").upsert({ id: true, ...valores, atualizado_em: new Date().toISOString() }).select().single()),
    previsualizarEmail: (pedido) => chamarEmail({ acao: "pre-visualizar", ...pedido }),
    enviarTeste: (pedido) => chamarEmail({ acao: "teste", ...pedido }),
    enviarEmail: (pedido) => chamarEmail({ acao: "enviar", ...pedido }),

    /** Cria de uma vez as leads importadas: [{cliente, contacto}]. Os ids vêm do painel, para ligar cada contacto ao seu cliente;
     *  se os contactos falharem, os clientes criados nesta chamada apagam-se. */
    async importarLeads(linhas) {
      const LOTE = 500;
      const clientes = linhas.map((l) => l.cliente);
      const contactos = linhas.map((l) => l.contacto);
      for (let i = 0; i < clientes.length; i += LOTE) ok(await t("clientes").insert(clientes.slice(i, i + LOTE)));
      try {
        for (let i = 0; i < contactos.length; i += LOTE) ok(await t("contactos").insert(contactos.slice(i, i + LOTE)));
      } catch (erro) {
        for (let i = 0; i < clientes.length; i += LOTE) await t("clientes").delete().in("id", clientes.slice(i, i + LOTE).map((c) => c.id));
        throw erro;
      }
    },

    /** Envia para o depósito as imagens novas (as que ainda não têm caminho). Devolve a lista para guardar no modelo. */
    async guardarImagens(imagens) {
      const guardadas = [];
      const novas = []; // se uma falhar, as que já subiram nesta chamada apagam-se
      for (const i of imagens) {
        if (i.caminho) { guardadas.push(semDados(i)); continue; }
        const caminho = `modelos/${crypto.randomUUID()}/${nomeSeguro(i.nome)}`;
        const envio = await sb.storage.from(DEPOSITO_IMAGENS).upload(caminho, paraBlob(i.base64, tipoImagem(i.nome)), { contentType: tipoImagem(i.nome) });
        if (envio.error) {
          await this.removerImagens(novas);
          throw new Error(/bucket not found/i.test(envio.error.message) ? SEM_IMAGENS : mensagem(envio.error));
        }
        novas.push(caminho);
        guardadas.push(semDados({ ...i, caminho }));
      }
      return guardadas;
    },
    /** Traz do depósito o conteúdo das imagens de um modelo. */
    async lerImagens(imagens) {
      return Promise.all((imagens || []).map(async (i) => {
        const { data, error } = await sb.storage.from(DEPOSITO_IMAGENS).download(i.caminho);
        if (error) throw new Error(/bucket not found/i.test(error.message) ? SEM_IMAGENS : `A imagem "${i.nome}" do modelo não se conseguiu abrir.`);
        return { ...semDados(i), base64: await paraBase64(data) };
      }));
    },
    async removerImagens(caminhos) {
      if (caminhos.length) await sb.storage.from(DEPOSITO_IMAGENS).remove(caminhos);
    },

    /** Envia o ficheiro e só depois o liga ao pagamento; a fatura anterior, se houver, apaga-se no fim. */
    async anexarFatura(tabela, item, ficheiro) {
      const caminho = `${pasta(tabela, item.id)}/${Date.now()}-${nomeSeguro(ficheiro.name)}`;
      const envio = await sb.storage.from(DEPOSITO).upload(caminho, ficheiro, { contentType: ficheiro.type });
      if (envio.error) throw new Error(mensagem(envio.error));
      try {
        ok(await t(tabela).update({ fatura_ficheiro: caminho, fatura_nome: ficheiro.name }).eq("id", item.id).select().single());
      } catch (erro) {
        await sb.storage.from(DEPOSITO).remove([caminho]);
        throw erro;
      }
      if (item.fatura_ficheiro) await sb.storage.from(DEPOSITO).remove([item.fatura_ficheiro]);
    },
    async removerFatura(tabela, item) {
      ok(await t(tabela).update({ fatura_ficheiro: null, fatura_nome: null }).eq("id", item.id).select().single());
      if (item.fatura_ficheiro) await sb.storage.from(DEPOSITO).remove([item.fatura_ficheiro]);
    },
    // ao apagar pagamentos, projetos ou clientes as linhas vão-se sozinhas; os ficheiros têm de ser apagados à parte
    async removerFicheiros(caminhos) {
      if (caminhos.length) await sb.storage.from(DEPOSITO).remove(caminhos);
    },
    /** Ligação temporária (2 minutos): o depósito é privado. */
    async urlFatura(caminho) {
      const { data, error } = await sb.storage.from(DEPOSITO).createSignedUrl(caminho, 120);
      if (error) throw new Error(mensagem(error));
      return data.signedUrl;
    },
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
  // acrescentos dos emails: o tipo de cada cliente e um contacto que não quer receber emails
  Object.assign(clientes[0], { entidade: "empresa" });
  Object.assign(clientes[1], { entidade: "empresa" });
  Object.assign(clientes[2], { entidade: "individual" });
  contactos.forEach((k) => { k.nao_contactar = k.id === "k2"; });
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
  // histórico inventado de um ano, para a análise ter o que mostrar
  const dia = (meses, d) => `${somaMeses(`${hoje.slice(0, 7)}-01`, -meses).slice(0, 7)}-${String(d).padStart(2, "0")}`;
  [[11, 900, "p1"], [10, 1400, "p2"], [9, 650, "p3"], [8, 2100, "p1"], [7, 800, "p2"], [6, 1750, "p3"], [5, 2400, "p1"], [4, 1200, "p2"], [3, 1900, "p3"], [2, 700, "p2"], [1, 1600, "p2"]]
    .forEach(([meses, valor, projeto_id]) => pagamentos.push({ id: `g${(n += 1)}`, projeto_id, proposta_id: null, tipo: "unico", parcela: 1, descricao: "Trabalho pontual", valor, iva: 23, vence_em: dia(meses, 8), recebido_em: dia(meses, 12) }));
  const custos = [];
  const custo = (meses, descricao, categoria, valor, fornecedor, projeto_id = null) => custos.push({
    id: `x${custos.length + 1}`, descricao, categoria, fornecedor, valor, iva: 23, data: dia(meses, 3), projeto_id,
    cliente_id: projetos.find((p) => p.id === projeto_id)?.cliente_id || null, notas: null, fatura_ficheiro: null, fatura_nome: null,
  });
  for (let meses = 11; meses >= 0; meses -= 1) {
    custo(meses, "Subscrições de software", "software", 118 + (meses % 3) * 12, "Fornecedor Exemplo");
    custo(meses, "Contabilidade", "contabilidade", 150, "Gabinete Demonstração");
    if (meses % 2 === 0) custo(meses, "Anúncios", "marketing", 90 + (meses % 4) * 40, "Rede Exemplo");
    if (meses % 3 === 1) custo(meses, "Apoio de programação", "subcontratacao", 420 + meses * 15, "Parceiro Fictício", meses % 2 ? "p2" : "p1");
  }
  custo(5, "Portátil", "equipamento", 1350, "Loja Exemplo");
  custo(2, "Visita ao cliente", "deslocacoes", 74, null, "p1");
  const modelos = [{
    id: "t1", nome: "Seguimento de proposta (exemplo)", assunto: "{{proposta}}: alguma dúvida?",
    corpo: "Olá {{contacto}},\n\nQueria saber se teve oportunidade de ver a proposta {{proposta}} ({{valor}}).\n\n{{proximo_passo}}",
    botao_texto: null, botao_url: null, marca: "insightory", criado_em: `${somaDias(hoje, -30)}T09:00:00.000Z`,
  }];
  const emails = [{
    id: "m1", chave: "demo-1", cliente_id: "c1", contacto_id: "k1", proposta_id: "q1", para: "rita@exemplo.pt", para_nome: "Rita Exemplo",
    assunto: "Proposta do website novo", corpo: "Olá Rita Exemplo,\n\nSegue a proposta do website novo.\n\nQualquer dúvida, diga.",
    botao_texto: null, botao_url: null, estado: "enviado", erro: null, criado_em: `${somaDias(hoje, -20)}T10:30:00.000Z`, enviado_em: `${somaDias(hoje, -20)}T10:30:02.000Z`,
  }];
  const remetente = { id: true, designacao: "Empresa de Demonstração, Lda.", nif: "500000000", morada: null, assina_nome: "Nome Exemplo", assina_cargo: "Fundador", telefone: "910 000 000", website: "exemplo.pt", texto_remocao: null };
  return { servicos, clientes, contactos, projetos, propostas, pagamentos, metas, custos, custosAtivos: true, modelos, emails, remetente, emailsAtivos: true, unidades: [], unidadesAtivas: true, admins: [{ nome: "Demonstração", criado_em: hoje }] };
}

/** Unidades inventadas em todos os concelhos do continente, para o mapa da demonstração ter o que mostrar. */
async function unidadesDemo(dados) {
  const { MAPA } = await import("./mapa-dados.js");
  const p = MAPA.projecao.continente;
  let semente = 7;
  const acaso = () => (semente = (semente * 16807) % 2147483647) / 2147483647; // sempre os mesmos pontos
  const tipos = ["Hotel", "Casa de Campo", "Agroturismo", "Hotel Rural"];
  const unidade = (cliente_id, distrito, concelho, n) => ({
    cliente_id, rnet: null, tipo: tipos[n % 4], categoria: n % 4 ? "Sem categoria" : `${2 + (n % 3)} estrelas`, exploradora: "Empresa de Demonstração, Lda.", proprietaria: null,
    morada: `Rua Inventada, ${n + 1}`, codigo_postal: "0000-000", localidade: concelho.nome, freguesia: "Freguesia Exemplo", concelho: concelho.nome, distrito: distrito.nome,
    alojamentos: 4 + (n % 40), camas: 8 + (n % 40) * 2, quartos: 4 + (n % 40), spa: n % 5 === 0, golfe: false, salas_reuniao: n % 3 === 0, abertura: `${2000 + (n % 26)}-05-01`,
    latitude: p.lat0 - (concelho.centro[1] - p.y + (acaso() - 0.5) * 160) / p.ky, longitude: p.lon0 + (concelho.centro[0] - p.x + (acaso() - 0.5) * 160) / p.kx, localizacao_aproximada: false,
  });
  let n = 0;
  for (const distrito of MAPA.distritos.filter((d) => !["Madeira", "Açores"].includes(d.nome))) {
    for (const concelho of distrito.concelhos) {
      for (let i = 0; i < 2; i += 1, n += 1) {
        const id = `u${n}`;
        dados.clientes.push({ id, nome: `Unidade Inventada ${n + 1}`, nif: null, estado: acaso() < 0.12 ? "ativo" : "potencial", website: null, origem: "Demonstração", objetivo: null, notas: null, entidade: "empresa", tipologia: "Unidade Hoteleira" });
        dados.contactos.push({ id: `ku${n}`, cliente_id: id, nome: "Empresa de Demonstração, Lda.", cargo: "Entidade exploradora", email: `unidade${n + 1}@exemplo.pt`, telefone: null, principal: true, nao_contactar: false });
        dados.unidades.push(unidade(id, distrito, concelho, n));
      }
    }
  }
  const lisboa = MAPA.distritos.find((d) => d.nome === "Lisboa");
  dados.unidades.push({ ...unidade("c1", lisboa, lisboa.concelhos.find((x) => x.nome === "Cascais"), 0) });
  dados.clientes[0].tipologia = "Unidade Hoteleira";
}

// PDF mínimo, só para o modo de demonstração ter uma fatura que se possa abrir.
const PDF_DEMO = "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
  + "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 320 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n"
  + "4 0 obj<</Length 55>>stream\nBT /F1 14 Tf 24 60 Td (Fatura de demonstracao) Tj ET\nendstream endobj\n"
  + "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n";

function storeMemoria() {
  const dados = dadosDemo();
  const ficheiros = new Map();
  const imagensDemo = new Map();
  const comFatura = dados.pagamentos.find((p) => p.recebido_em);
  for (const p of dados.pagamentos) Object.assign(p, { fatura_ficheiro: null, fatura_nome: null });
  if (comFatura) {
    Object.assign(comFatura, { fatura_ficheiro: `demo/${comFatura.id}/FT-2026-014.pdf`, fatura_nome: "FT-2026-014.pdf" });
    ficheiros.set(comFatura.fatura_ficheiro, new File([PDF_DEMO], "FT-2026-014.pdf", { type: "application/pdf" }));
  }
  let contador = 0;
  let prontas = null;
  const copia = (v) => JSON.parse(JSON.stringify(v));
  /** As mesmas regras da função: conteúdo válido, contacto com email e que se pode contactar, remetente preenchido para enviar. */
  const emailDemo = async (pedido, soPrevia) => {
    const R = await import("../supabase/functions/enviar-email/render.js");
    const L = await import("../supabase/functions/enviar-email/logo.js");
    const conteudo = R.validarConteudo(pedido, { permitirCampos: soPrevia });
    const anexos = R.validarAnexos(pedido.anexos);
    const imagens = R.validarImagens(pedido.imagens, { semDados: soPrevia });
    R.confirmarTamanhoTotal(anexos, imagens);
    conteudo.imagens = imagens.map((i, n) => ({ src: `cid:imagem${n + 1}`, largura: i.largura, nome: i.nome }));
    const contacto = dados.contactos.find((k) => k.id === pedido.contacto_id);
    if (!contacto) throw new Error("O contacto não existe.");
    if (!contacto.email) throw new Error("Este contacto não tem email.");
    if (contacto.nao_contactar) throw new Error('Este contacto está marcado como "não contactar".');
    if (!soPrevia) R.validarRemetente(dados.remetente);
    const logo = { ...L.MARCAS[conteudo.marca], src: `data:image/png;base64,${L.MARCAS[conteudo.marca].base64}` };
    return { contacto, conteudo, anexos, imagens, previa: { html: R.montarHtml(conteudo, dados.remetente, logo), de: "geral@insightorylab.com" } };
  };
  const inserir = async (nome, linha) => {
    const nova = { id: `${nome}-${(contador += 1)}`, ...linha };
    dados[nome].push(nova);
    return copia(nova);
  };
  const dependentes = { clientes: [["contactos", "cliente_id"], ["projetos", "cliente_id"]], projetos: [["propostas", "projeto_id"], ["pagamentos", "projeto_id"]] };
  const apagar = async (nome, id) => {
    // como na base de dados: um custo não desaparece com o cliente ou o projeto, só perde a ligação
    for (const x of dados.custos) {
      if (nome === "clientes" && x.cliente_id === id) x.cliente_id = null;
      if (nome === "projetos" && x.projeto_id === id) x.projeto_id = null;
    }
    for (const [filho, chave] of dependentes[nome] || []) {
      for (const l of dados[filho].filter((x) => x[chave] === id)) await apagar(filho, l.id);
    }
    if (nome === "clientes") dados.unidades = dados.unidades.filter((u) => u.cliente_id !== id);
    dados[nome] = dados[nome].filter((l) => l.id !== id);
  };
  return {
    sessao: async () => "demonstracao@localhost",
    entrar: async () => "demonstracao@localhost",
    sair: async () => {},
    async carregar() {
      await (prontas ||= unidadesDemo(dados));
      return copia(dados);
    },
    async guardarUnidade(valores) {
      const atual = dados.unidades.find((u) => u.cliente_id === valores.cliente_id);
      if (atual) Object.assign(atual, valores);
      else dados.unidades.push({ localizacao_aproximada: false, ...valores });
    },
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
        if (!existe) await inserir("pagamentos", { fatura_ficheiro: null, fatura_nome: null, ...l });
      }
    },
    async anexarFatura(tabela, item, ficheiro) {
      const p = dados[tabela].find((x) => x.id === item.id);
      ficheiros.delete(p.fatura_ficheiro);
      const caminho = `demo/${pasta(tabela, p.id)}/${nomeSeguro(ficheiro.name)}`;
      ficheiros.set(caminho, ficheiro);
      Object.assign(p, { fatura_ficheiro: caminho, fatura_nome: ficheiro.name });
    },
    async removerFatura(tabela, item) {
      const p = dados[tabela].find((x) => x.id === item.id);
      ficheiros.delete(p.fatura_ficheiro);
      Object.assign(p, { fatura_ficheiro: null, fatura_nome: null });
    },
    removerFicheiros: async (caminhos) => caminhos.forEach((c) => ficheiros.delete(c)),
    urlFatura: async (caminho) => URL.createObjectURL(ficheiros.get(caminho)),
    guardarRemetente: async (valores) => { Object.assign(dados.remetente, valores); },
    async importarLeads(linhas) {
      for (const { cliente, contacto } of linhas) {
        dados.clientes.push({ ...cliente });
        dados.contactos.push({ ...contacto });
      }
    },
    // as imagens dos modelos ficam em memória, em base64, como se o depósito fosse um Map
    async guardarImagens(imagens) {
      return imagens.map((i) => {
        const caminho = i.caminho || `demo/modelos/${(contador += 1)}/${nomeSeguro(i.nome)}`;
        if (!i.caminho) imagensDemo.set(caminho, i.base64);
        return semDados({ ...i, caminho });
      });
    },
    lerImagens: async (imagens) => (imagens || []).map((i) => ({ ...semDados(i), base64: imagensDemo.get(i.caminho) || "" })),
    removerImagens: async (caminhos) => caminhos.forEach((c) => imagensDemo.delete(c)),
    // na demonstração não há servidor: usa-se o mesmo gerador de HTML da função, carregado só aqui
    previsualizarEmail: async (pedido) => (await emailDemo(pedido, true)).previa,
    enviarTeste: async (pedido) => {
      await emailDemo(pedido, false);
      return { estado: "enviado", para: "demonstracao@localhost" };
    },
    async enviarEmail(pedido) {
      const { contacto, conteudo, anexos, imagens } = await emailDemo(pedido, false);
      const registo = [...anexos.map(({ nome, tamanho }) => ({ nome, tamanho })), ...imagens.map(({ nome, tamanho }) => ({ nome, tamanho, imagem: true }))];
      dados.emails.push({
        id: `m${dados.emails.length + 1}`, chave: pedido.chave, cliente_id: contacto.cliente_id, contacto_id: contacto.id, proposta_id: pedido.proposta_id || null,
        para: contacto.email, para_nome: contacto.nome, assunto: conteudo.assunto, corpo: conteudo.corpo,
        botao_texto: conteudo.botao?.texto ?? null, botao_url: conteudo.botao?.url ?? null,
        anexos: registo.length ? registo : null,
        estado: "enviado", erro: null, criado_em: new Date().toISOString(), enviado_em: new Date().toISOString(),
      });
      return { estado: "enviado" };
    },
  };
}

/** Devolve null quando falta a chave pública em config.js. */
export function criarStore() {
  if (DEMO) return storeMemoria();
  return window.PAINEL_CONFIG?.chave ? storeSupabase(window.PAINEL_CONFIG) : null;
}
