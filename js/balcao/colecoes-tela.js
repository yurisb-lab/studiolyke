// A tela das coleções por tema: os temas, os botões do tema aberto e, na lembrancinha, de quem é
// a festa e o dia (que vão para o "Gravado no verso").

import { COLECOES, daColecao, iconeDaColecao, versoDaFesta } from './colecoes.js';

/** caixa: onde montar. campoVerso: o campo "Gravado no verso". abrirLista: passa para a lista de nomes. */
export function criarColecoes(caixa, { campoVerso, abrirLista }) {
  let aberta = '', podeDesenhar = false;
  caixa.innerHTML = `
    <h3 class="subtitulo">Coleções por tema</h3>
    <div class="temas" role="group" aria-label="Temas">${COLECOES.map((c) => `<button type="button" class="tema" data-tema="${c.id}" aria-expanded="false">${c.nome}</button>`).join('')}</div>
    <div class="modelos" id="modelos-do-tema" hidden></div>
    <div class="festa" hidden>
      <label for="festa-quem">De quem é a festa</label>
      <input type="text" id="festa-quem" class="campo-nome campo-linha2" maxlength="40" placeholder="Ex.: 5 anos da Maria" spellcheck="false" enterkeyhint="done">
      <label for="festa-dia">Dia da festa</label>
      <input type="text" id="festa-dia" class="campo-nome campo-linha2" maxlength="20" placeholder="Ex.: 20/12/2026" enterkeyhint="done">
      <p class="dica">Vai gravado atrás de todos, sem gastar outra cor.</p>
      <button type="button" class="botao" id="festa-lista">Colar a lista de convidados</button>
    </div>`;
  const grade = caixa.querySelector('#modelos-do-tema'), festa = caixa.querySelector('.festa'), quem = caixa.querySelector('#festa-quem'), dia = caixa.querySelector('#festa-dia');

  function abrir(id) {
    aberta = id;
    const c = COLECOES.find((x) => x.id === id);
    caixa.querySelectorAll('.tema').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.tema === id)));
    grade.hidden = !c;
    grade.innerHTML = !c ? '' : c.modelos.map((m) => {
      const ic = podeDesenhar ? iconeDaColecao(m) : {};
      return `<button type="button" class="modelo-tema" data-acao="modelo" data-modelo="${m.id}" aria-pressed="false" title="${m.dica.replace(/"/g, '&quot;')}"><svg viewBox="-32 -11 64 22" aria-hidden="true">${['corpo', 'miolo', 'nome'].map((k) => (ic[k] ? `<path class="${k}" fill-rule="evenodd" d="${ic[k]}"/>` : '')).join('')}</svg><span>${m.nome}</span></button>`;
    }).join('');
  }
  let escolhido = null;
  function mostrar(id) {
    const m = daColecao(id);
    if (m && m.colecao !== aberta && id !== escolhido) abrir(m.colecao);
    escolhido = id;
    grade.querySelectorAll('.modelo-tema').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modelo === id)));
    festa.hidden = !m || !m.festa;
  }
  caixa.querySelectorAll('.tema').forEach((b) => b.addEventListener('click', () => { abrir(b.dataset.tema === aberta ? '' : b.dataset.tema); mostrar(escolhido); }));
  // (antes do "input" do formulário, que já lê o verso novo)
  for (const campo of [quem, dia]) campo.addEventListener('input', () => { campoVerso.value = versoDaFesta(quem.value, dia.value); });
  caixa.querySelector('#festa-lista').addEventListener('click', abrirLista);
  return { mostrar, /** Depois que o Clipper2 chegou. */ desenhar() { podeDesenhar = true; if (aberta) { abrir(aberta); mostrar(escolhido); } } };
}
