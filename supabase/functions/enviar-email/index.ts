// Entrada da função (Deno). A lógica está em handler.js; aqui só se liga o pedido, as variáveis de ambiente e o Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";
import { tratar, cabecalhosCors } from "./handler.js";
import { criarGraph } from "./graph.js";
import { criarBd } from "./bd.js";
import { LOGO_BASE64, LOGO_LARGURA, LOGO_ALTURA } from "./logo.js";

const env = (nome: string) => Deno.env.get(nome) ?? "";
const caixa = env("MS_MAILBOX");
const sem_sessao = { auth: { persistSession: false, autoRefreshToken: false } };

// criado uma vez: o token da Microsoft fica em memória entre pedidos
const graph = criarGraph({
  fetch: (url: string, opcoes?: RequestInit) => fetch(url, opcoes),
  tenant: env("MS_TENANT_ID"),
  cliente: env("MS_CLIENT_ID"),
  segredo: env("MS_CLIENT_SECRET"),
  caixa,
});

Deno.serve(async (req: Request) => {
  const origem = req.headers.get("origin") ?? "";
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const corpo = req.method === "POST" ? await req.json().catch(() => null) : null;

  // a sessão de quem pede lê os dados (as regras de acesso aplicam-se); a chave de serviço só escreve o registo
  const chavePublica = req.headers.get("apikey") || env("SUPABASE_ANON_KEY");
  const sbUtilizador = createClient(env("SUPABASE_URL"), chavePublica, { ...sem_sessao, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const sbServico = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), sem_sessao);

  const resposta = await tratar({ metodo: req.method, origem, jwt, corpo }, {
    caixa,
    logo: { base64: LOGO_BASE64, largura: LOGO_LARGURA, altura: LOGO_ALTURA },
    agora: () => Date.now(),
    graph,
    bd: criarBd({ sbUtilizador, sbServico }),
  });

  return new Response(resposta.json === null ? null : JSON.stringify(resposta.json), {
    status: resposta.estado,
    headers: { ...cabecalhosCors(origem), ...(resposta.json === null ? {} : { "content-type": "application/json; charset=utf-8" }) },
  });
});
