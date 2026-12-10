// Acesso à base de dados para a função. As leituras fazem-se com a sessão de quem pediu (as regras de acesso
// aplicam-se); só o registo dos envios usa a chave de serviço. Fino de propósito: o primeiro uso real é o deploy.
export function criarBd({ sbUtilizador, sbServico }) {
  const ok = ({ data, error }) => {
    if (error) throw new Error(error.message);
    return data;
  };

  return {
    async utilizador(jwt) {
      const { data, error } = await sbUtilizador.auth.getUser(jwt);
      return error || !data?.user ? null : { id: data.user.id, email: data.user.email || null };
    },
    async ehAdmin() {
      return ok(await sbUtilizador.rpc("painel_is_admin")) === true;
    },
    async contacto(id) {
      return ok(await sbUtilizador.from("painel_contactos").select("id, cliente_id, nome, email, nao_contactar").eq("id", id).maybeSingle());
    },
    async proposta(id) {
      const p = ok(await sbUtilizador.from("painel_propostas").select("id, painel_projetos(cliente_id)").eq("id", id).maybeSingle());
      return p && { id: p.id, cliente_id: p.painel_projetos?.cliente_id ?? null };
    },
    async remetente() {
      return ok(await sbUtilizador.from("painel_remetente").select("*").maybeSingle());
    },
    async emailPorChave(chave) {
      return ok(await sbServico.from("painel_emails").select("id, estado, erro").eq("chave", chave).maybeSingle());
    },
    async contarEnvios(desde) {
      const { count, error } = await sbServico.from("painel_emails").select("id", { count: "exact", head: true })
        .in("estado", ["pendente", "enviado"]).gte("criado_em", desde);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async inserirEmail(linha) {
      const { data, error } = await sbServico.from("painel_emails").insert(linha).select("id, estado, erro").single();
      if (!error) return { linha: data, repetida: false };
      if (error.code === "23505") { // a chave já existe: foi um duplo clique
        const existente = await this.emailPorChave(linha.chave);
        if (existente) return { linha: existente, repetida: true };
      }
      throw new Error(error.message);
    },
    async atualizarEmail(id, campos) {
      ok(await sbServico.from("painel_emails").update(campos).eq("id", id));
    },
  };
}
