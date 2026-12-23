// Entrada, navegação e as ações que alteram dados.
import * as L from "./logic.js";
import { criarStore, DEMO } from "./store.js";
import { h, aviso, confirmar, botao } from "./ui.js";
import * as V from "./views.js";
import * as carteira from "./carteira.js";
import { custos } from "./custos.js";
import { analise } from "./analise.js";
import { emails, paginaEmail } from "./emails.js";
import { esconderDica } from "./graficos.js";

const ECRAS = { inicio: "Início", leads: "Leads", clientes: "Clientes", propostas: "Propostas", emails: "Emails", pagamentos: "Pagamentos", custos: "Custos", analise: "Análise", metas: "Metas", definicoes: "Definições" };
const VISTAS = { ...V, ...carteira, custos, analise, emails };
const caminho = (ecra) => (ecra === "inicio" ? "/" : `/${ecra}`);

/** Muda de página sem recarregar; o "?demo" acompanha. */
function ir(para) {
  if (para !== location.pathname) history.pushState(null, "", para + location.search);
  desenhar();
  window.scrollTo(0, 0);
}
const raiz = document.getElementById("app");
const store = criarStore();
const estado = {};
let dados = null;
let quem = null;

const contexto = () => ({ d: dados, hoje: L.hojeISO(), acoes, estado });

async function recarregar() {
  dados = await store.carregar();
  const novas = dados.propostas.flatMap((p) => L.parcelasEmFalta(p, dados.pagamentos));
  if (novas.length) {
    await store.inserirParcelas(novas);
    dados = await store.carregar();
  }
  desenhar();
}

/** Corre uma alteração e volta a ler tudo; os erros aparecem a quem chamou. */
async function alterar(fazer, texto = "Guardado") {
  await fazer();
  await recarregar();
  aviso(texto);
}

const comAviso = async (promessa) => {
  try {
    await promessa;
  } catch (erro) {
    aviso(erro.message, true);
    desenhar();
  }
};

const TIPOS_FATURA = ["application/pdf", "image/png", "image/jpeg"];
const MAX_FATURA = 10 * 1024 * 1024;

/** Por receber e sem fatura: o que se pode refazer ou apagar sem perder nada que já foi emitido. */
const porReceberDe = (propostaId) => dados.pagamentos.filter((p) => p.proposta_id === propostaId && !p.recebido_em && !p.fatura_ficheiro);

/** Caminhos das faturas que desaparecem junto com o que se apaga (pagamento, custo, projeto ou cliente). */
function faturasDe(tabela, id) {
  if (tabela === "custos") return dados.custos.filter((x) => x.id === id && x.fatura_ficheiro).map((x) => x.fatura_ficheiro);
  const projetos = tabela === "clientes" ? dados.projetos.filter((p) => p.cliente_id === id).map((p) => p.id) : tabela === "projetos" ? [id] : [];
  const pagamentos = tabela === "pagamentos" ? dados.pagamentos.filter((p) => p.id === id) : dados.pagamentos.filter((p) => projetos.includes(p.projeto_id));
  return pagamentos.map((p) => p.fatura_ficheiro).filter(Boolean);
}
const limparFaturas = (caminhos) => store.removerFicheiros(caminhos).catch(() => {}); // se ficar algum, é só um ficheiro privado esquecido

/** Ajusta os pagamentos a uma proposta que acabou de ser guardada. */
async function acertarPagamentos(antes, depois) {
  const mudou = !antes || ["estado", "projeto_id", "titulo", "valor_unico", "prestacoes", "valor_mensal", "meses", "iva", "inicio_em", "fim_mensalidade"]
    .some((k) => String(antes[k] ?? "") !== String(depois[k] ?? ""));
  if (!mudou) return;
  const aceite = depois.estado === "aceite";
  if (!aceite && antes?.estado !== "aceite") return;
  if (antes) for (const p of porReceberDe(antes.id)) await store.apagar("pagamentos", p.id);
  // o que já foi recebido, ou já tem fatura, fica como está: as mensalidades repetidas são ignoradas na inserção
  const recebidos = dados.pagamentos.filter((p) => p.proposta_id === depois.id && (p.recebido_em || p.fatura_ficheiro));
  if (aceite) await store.inserirParcelas(L.planoPagamentos(depois, L.hojeISO(), recebidos));
}

async function guardarProposta(valores, antes) {
  const hoje = L.hojeISO();
  const linha = { ...antes, ...valores };
  if (linha.estado === "aceite") {
    linha.decidida_em ||= hoje;
    linha.inicio_em ||= linha.decidida_em;
  }
  if (linha.estado === "recusada") linha.decidida_em ||= hoje;
  if (linha.estado === "enviada") linha.enviada_em ||= hoje;
  const { id, criado_em, ...campos } = linha;
  await alterar(async () => {
    const guardada = antes ? (await store.atualizar("propostas", antes.id, campos), { ...campos, id: antes.id }) : await store.inserir("propostas", campos);
    await acertarPagamentos(antes, guardada);
    const projeto = dados.projetos.find((p) => p.id === guardada.projeto_id);
    const cliente = dados.clientes.find((c) => c.id === projeto?.cliente_id);
    if (guardada.estado === "aceite" && cliente?.estado === "potencial") await store.atualizar("clientes", cliente.id, { estado: "ativo" });
  }, linha.estado === "aceite" && antes?.estado !== "aceite" ? "Proposta aceite: pagamentos criados" : "Guardado");
}

const acoes = {
  desenhar: () => desenhar(),
  avisar: (texto) => aviso(texto),
  ir,
  guardarRemetente: (valores) => alterar(() => store.guardarRemetente(valores)),
  previsualizarEmail: (pedido) => store.previsualizarEmail(pedido),
  enviarTeste: (pedido) => store.enviarTeste(pedido),
  /** Os erros chegam a quem chamou (aparecem no ecrã de envio). Bem ou mal sucedido, o registo do envio entra nos dados sem redesenhar. */
  async enviarEmail(pedido) {
    try {
      return await store.enviarEmail(pedido);
    } finally {
      dados = await store.carregar().catch(() => dados);
    }
  },
  // imagens dos modelos de email: o ecrã do modelo envia-as antes de guardar e apaga as que saíram depois
  lerImagens: (imagens) => store.lerImagens(imagens),
  guardarImagens: (imagens) => store.guardarImagens(imagens),
  removerImagens: (caminhos) => store.removerImagens(caminhos).catch((erro) => console.warn("Imagens por apagar no depósito:", erro)),
  /** `tipologia`: só quando mudou; fica no cliente, não na unidade. */
  guardarUnidade: (valores, tipologia) => alterar(async () => {
    await store.guardarUnidade(valores);
    if (tipologia !== undefined) await store.atualizar("clientes", valores.cliente_id, { tipologia });
  }),
  guardar: (tabela, valores, id) => alterar(() => (id ? store.atualizar(tabela, id, valores) : store.inserir(tabela, valores))),
  async novoCliente(valores, contacto) {
    let novo;
    await alterar(async () => {
      novo = await store.inserir("clientes", valores);
      if (contacto) await store.inserir("contactos", { ...contacto, cliente_id: novo.id });
    }, valores.estado === "potencial" ? "Lead criada" : "Cliente criado");
    ir(`/${novo.estado === "potencial" ? "leads" : "clientes"}/${novo.id}`);
  },
  /** linhas: [{cliente, contacto}] já com ids. */
  async importarLeads(linhas) {
    await alterar(() => store.importarLeads(linhas), linhas.length === 1 ? "1 lead importada" : `${linhas.length} leads importadas`);
    ir("/leads");
  },
  async converterEmCliente(cliente) {
    if (!(await confirmar(`Converter ${cliente.nome} em cliente? Passa para a lista de Clientes, como ativo.`, "Converter"))) return;
    await comAviso((async () => {
      await alterar(() => store.atualizar("clientes", cliente.id, { estado: "ativo" }), "Convertida em cliente");
      ir(`/clientes/${cliente.id}`);
    })());
  },
  async apagar(tabela, id, pergunta, depois) {
    if (!(await confirmar(pergunta))) return false;
    const faturas = faturasDe(tabela, id);
    await comAviso(alterar(async () => {
      if (depois) history.replaceState(null, "", depois + location.search);
      await store.apagar(tabela, id);
      await limparFaturas(faturas);
    }, "Apagado"));
    return true;
  },
  guardarProposta,
  async apagarProposta(proposta) {
    if (!(await confirmar(`Apagar a proposta "${proposta.titulo}"? Os pagamentos por receber e sem fatura também são apagados; os recebidos e os que já têm fatura ficam.`))) return false;
    await comAviso(alterar(async () => {
      for (const p of porReceberDe(proposta.id)) await store.apagar("pagamentos", p.id);
      await store.apagar("propostas", proposta.id);
    }, "Apagado"));
    return true;
  },
  async mudarEstado(proposta, novo) {
    if (proposta.estado === "aceite" && porReceberDe(proposta.id).length &&
        !(await confirmar("Ao tirar de \"Aceite\", os pagamentos por receber e sem fatura desta proposta são apagados.", "Continuar"))) return desenhar();
    await comAviso(guardarProposta({ estado: novo }, proposta));
  },
  receber: (pagamento, data) => comAviso(alterar(() => store.atualizar("pagamentos", pagamento.id, { recebido_em: data }), data ? "Marcado como recebido" : "Voltou a por receber")),
  guardarMeta: (meta) => comAviso(alterar(() => store.guardarMeta(meta))),
  anexarFatura: (tabela, item, ficheiro) => comAviso((async () => {
    if (!TIPOS_FATURA.includes(ficheiro.type)) throw new Error("A fatura tem de ser PDF, PNG ou JPG.");
    if (ficheiro.size > MAX_FATURA) throw new Error("A fatura passa dos 10 MB.");
    await alterar(() => store.anexarFatura(tabela, item, ficheiro), "Fatura guardada");
  })()),
  async removerFatura(tabela, item) {
    if (!(await confirmar(`Remover a fatura de "${item.descricao}"? O ficheiro é apagado.`, "Remover"))) return;
    await comAviso(alterar(() => store.removerFatura(tabela, item), "Fatura removida"));
  },
  /** A janela abre já, no clique, para o navegador não a bloquear; a ligação (privada, temporária) chega depois. */
  async abrirFatura(pagamento) {
    const janela = window.open("about:blank", "_blank");
    if (!janela) return aviso("O navegador bloqueou a janela. Permita pop-ups neste endereço.", true);
    janela.opener = null;
    try {
      janela.location.href = await store.urlFatura(pagamento.fatura_ficheiro);
    } catch (erro) {
      janela.close();
      aviso(erro.message, true);
    }
  },
};

function desenhar() {
  if (!dados) return;
  const [ecra, id, sub] = location.pathname.split("/").filter(Boolean);
  const nome = ECRAS[ecra] ? ecra : "inicio";
  const c = contexto();
  esconderDica();
  // uma lead abre na mesma ficha de um cliente; /leads/importar é o ecrã de importação
  const conteudo = nome === "leads" && id === "importar" ? V.importarLeads(c)
    : (nome === "clientes" || nome === "leads") && id ? V.cliente(c, id)
      : nome === "emails" && id ? paginaEmail(c, id, sub) : VISTAS[nome](c);
  const principal = h("main", { class: "conteudo", id: "conteudo" }, conteudo);
  raiz.replaceChildren(
    h("header", { class: "barra-topo" },
      h("a", { href: "/", class: "marca" }, h("img", { src: "/logo-white.png", alt: "Insightory.Lab" })),
      h("nav", { "aria-label": "Secções" }, Object.entries(ECRAS).map(([k, t]) =>
        h("a", { href: caminho(k), "aria-current": k === nome ? "page" : null }, t))),
      h("div", { class: "sessao" }, h("span", null, DEMO ? "Demonstração" : quem), botao("Sair", sair, "btn--texto"))),
    ...(DEMO ? [h("p", { class: "faixa" }, "Modo de demonstração: dados inventados, nada é guardado.")] : []),
    principal);
  // no telemóvel o menu desliza: a página atual fica à vista
  const menu = raiz.querySelector("nav");
  const atual = menu.querySelector("[aria-current]");
  menu.scrollLeft = atual.offsetLeft - menu.offsetLeft - (menu.clientWidth - atual.offsetWidth) / 2;
  document.title = `${ECRAS[nome]} · Painel`;
}

async function sair() {
  await store.sair();
  dados = null;
  ecraEntrada();
}

function ecraEntrada(erroInicial = "") {
  const erro = h("p", { class: "erro", role: "alert" }, erroInicial);
  const email = h("input", { type: "email", autocomplete: "username", placeholder: "Email", "aria-label": "Email", required: true, disabled: !store });
  const password = h("input", { type: "password", autocomplete: "current-password", placeholder: "Palavra-passe", "aria-label": "Palavra-passe", required: true, disabled: !store });
  const entrar = h("button", { type: "submit", class: "btn btn--cheio", disabled: !store }, "Entrar");
  if (!store) erro.textContent = "Falta a chave pública do Supabase em js/config.js.";
  raiz.replaceChildren(h("main", { class: "entrada" },
    h("form", {
      class: "entrada__form",
      onsubmit: async (e) => {
        e.preventDefault();
        entrar.disabled = true;
        erro.textContent = "";
        try {
          quem = await store.entrar(email.value.trim(), password.value);
          await recarregar();
        } catch (falha) {
          erro.textContent = falha.message;
          entrar.disabled = false;
        }
      },
    }, h("img", { src: "/logo.svg", alt: "Insightory.Lab", class: "entrada__logo", width: 220, height: 19 }), email, password, entrar, erro)));
  document.title = "Painel";
}

// as ligações internas mudam de página sem recarregar; as outras (ficheiros, email, telefone) seguem o normal
document.addEventListener("click", (e) => {
  const ligacao = e.target.closest?.("a[href^='/']");
  if (!ligacao || ligacao.target || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  ir(ligacao.getAttribute("href"));
});
window.addEventListener("popstate", () => {
  desenhar();
  window.scrollTo(0, 0);
});
// endereços antigos, com "#/", passam para os novos
if (location.hash.startsWith("#/")) {
  const antigo = location.hash.slice(1);
  history.replaceState(null, "", (antigo === "/inicio" ? "/" : antigo) + location.search);
}

(async () => {
  if (!store) return ecraEntrada();
  try {
    quem = await store.sessao();
    if (!quem) return ecraEntrada();
    await recarregar();
  } catch (falha) {
    ecraEntrada(falha.message);
  }
})();
