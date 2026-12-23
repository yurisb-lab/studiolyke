// Pergunta com vários botões, para qualquer app (a página não precisa ter o diálogo pronto).

/**
 * Mostra a pergunta e devolve o id do botão escolhido, ou null (Cancelar, Esc).
 * opcoes: [{ id, rotulo }], a primeira é a recomendada (botão cheio).
 */
export function perguntar(texto, opcoes, { titulo = 'Confirmar', nao = 'Cancelar' } = {}) {
  const dialogo = document.createElement('dialog');
  dialogo.className = 'dialogo';
  dialogo.id = 'dialogo-pergunta';
  const h = document.createElement('h2');
  h.id = 'pergunta-titulo';
  h.textContent = titulo;
  dialogo.setAttribute('aria-labelledby', h.id);
  const p = document.createElement('p');
  p.textContent = texto;
  const botoes = document.createElement('div');
  botoes.className = 'dialogo-botoes';
  dialogo.append(h, p, botoes);
  document.body.append(dialogo);
  return new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); dialogo.remove(); resolver(v); };
    [...opcoes, { id: null, rotulo: nao }].forEach((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `botao${i === 0 ? ' principal' : ''}`;
      if (o.id != null) b.dataset.resposta = o.id;
      b.textContent = o.rotulo;
      b.addEventListener('click', () => responder(o.id));
      botoes.append(b);
    });
    dialogo.addEventListener('cancel', (e) => { e.preventDefault(); responder(null); });
    dialogo.showModal();
  });
}
