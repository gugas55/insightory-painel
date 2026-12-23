import test from "node:test";
import assert from "node:assert/strict";

globalThis.location ??= { search: "", hostname: "teste" };
const { mensagem } = await import("../js/store.js");

test("mensagem: base de dados indisponível não se confunde com tabelas por criar", () => {
  assert.match(mensagem({ code: "PGRST002", message: "Could not query the database for the schema cache. Retrying." }), /não está a responder/);
  assert.match(mensagem({ code: "PGRST205", message: "Could not find the table 'public.painel_clientes' in the schema cache" }), /Falta uma parte.*painel_clientes/);
  assert.match(mensagem({ code: "42501", message: "permission denied for table painel_unidades" }), /recusou o acesso.*painel_unidades/);
});

test("mensagem: os acrescentos por instalar continuam a ser reconhecidos", () => {
  const falta = (t) => mensagem({ code: "PGRST205", message: `Could not find the table 'public.painel_${t}' in the schema cache` });
  assert.match(falta("custos"), /custos\.sql/);
  assert.match(falta("emails"), /emails\.sql/);
  assert.match(falta("unidades"), /unidades\.sql/);
});
