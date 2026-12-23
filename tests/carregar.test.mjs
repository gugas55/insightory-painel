import test from "node:test";
import assert from "node:assert/strict";

// Supabase a fingir: guarda por que coluna se ordena cada tabela e recusa colunas que não existem, como a API.
const ordens = {};
const pedido = (tabela) => {
  const chave = tabela === "painel_unidades" ? "cliente_id" : "id";
  let resposta = { data: [], count: 0, error: null };
  const q = {
    select: () => q,
    range: () => q,
    maybeSingle: () => { resposta = { data: null, error: null }; return q; },
    order: (coluna) => {
      ordens[tabela] = coluna;
      if (coluna !== chave) resposta = { data: null, error: { code: "42703", message: `column ${tabela}.${coluna} does not exist` } };
      return q;
    },
    then: (ok, falha) => Promise.resolve(resposta).then(ok, falha),
  };
  return q;
};
globalThis.location = { search: "", hostname: "teste" };
globalThis.window = { PAINEL_CONFIG: { url: "https://exemplo.test", chave: "chave" }, supabase: { createClient: () => ({ from: pedido }) } };
const { criarStore, TABELAS } = await import("../js/store.js");

test("carregar: cada tabela é lida pela sua chave", async () => {
  const dados = await criarStore().carregar();
  for (const nome of TABELAS) {
    assert.equal(ordens[`painel_${nome}`], "id", nome);
    assert.deepEqual(dados[nome], []);
  }
  assert.equal(ordens.painel_unidades, "cliente_id");
  assert.ok(dados.custosAtivos && dados.emailsAtivos && dados.unidadesAtivas);
});
