// Mostra o HTML do email que o painel lhe envia. Corre numa moldura isolada (sandbox, sem acesso ao painel):
// o que o email faz fica dentro desta página.
window.addEventListener("message", (e) => {
  if (e.source !== window.parent || typeof e.data?.html !== "string") return;
  const doc = new DOMParser().parseFromString(e.data.html, "text/html");
  document.body.replaceChildren(...doc.body.childNodes);
  document.body.style.cssText = doc.body.style.cssText;
});

// a pré-visualização não navega: o botão do email só se vê, não se clica
document.addEventListener("click", (e) => {
  if (e.target.closest("a")) e.preventDefault();
});
