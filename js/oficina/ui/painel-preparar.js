// Painel "Preparar boneco" (bloco 2.13): a lista dos passos na ordem de fazer, com o que o app
// achou em cada um, a chave de fazer ou pular e o "Ajustar" (abre a ferramenta do passo).
// Mora no lugar do painel do Corte, como as faixas e o destacar detalhe.

import { icone } from '../../base/ui/icones.js';
import { passosDoPreparo } from '../nucleo/preparo-passos.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const FIXOS = {
  prop: { estado: 'pode', texto: 'Mudar o tamanho da cabeça, dos braços ou das pernas, ou a pose. Abra em Ajustar.' },
  placas: { estado: 'fazer', texto: 'Cada peça no lugar dela, sem uma em cima da outra.' },
};

/** O que se sabe do passo agora (null = ainda não procurou). */
export const planoDoPasso = (s, id) => FIXOS[id] || s.planos[id] || null;

/** O passo vai ser feito? O que a pessoa escolheu vale mais que o que veio do app. */
export function passoLigado(s, id) {
  const p = planoDoPasso(s, id);
  if (!p || p.estado === 'nada' || id === 'prop') return false;
  return id in s.escolhas ? !!s.escolhas[id] : p.estado !== 'pode';
}

const temPrevia = (p) => !!p.previa && (p.previa.planos.length > 0 || p.previa.linhas.length > 0 || p.previa.trocas.length > 0);

function htmlPasso(s, passo) {
  const { id, nome } = passo, p = planoDoPasso(s, id), feito = s.feitos.has(id);
  if (!p) return `<li class="preparo-passo espera" data-passo="${id}"><p class="preparo-nome">${esc(nome)}</p><p class="preparo-texto">${s.procurando ? 'Procurando…' : 'Não procurei.'}</p></li>`;
  const ligado = passoLigado(s, id), semChave = p.estado === 'nada' || id === 'prop';
  const cabeca = semChave
    ? `<p class="preparo-nome">${feito && p.estado === 'nada' ? icone('certo') : ''}${esc(nome)}</p>`
    : `<label class="interruptor preparo-nome"><input type="checkbox" data-preparo-ligar="${id}"${ligado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${esc(nome)}</span></label>`;
  return `<li class="preparo-passo ${ligado ? 'ligado' : semChave ? 'nada' : 'desligado'}${s.ver === id ? ' vendo' : ''}" data-passo="${id}">
      ${cabeca}
      <p class="preparo-texto">${feito ? '<strong>Feito.</strong> ' : ''}${esc(p.texto)}</p>
      ${(p.avisos || []).map((a) => `<p class="aviso-corte">${esc(a)}</p>`).join('')}
      <div class="preparo-botoes">
        ${temPrevia(p) ? `<button type="button" class="botao" data-preparo-ver="${id}" aria-pressed="${s.ver === id}" title="Mostrar só este passo na peça">Ver</button>` : ''}
        <button type="button" class="botao" data-preparo-ajustar="${id}" title="Abrir a ferramenta deste passo">Ajustar</button>
      </div>
    </li>`;
}

/** @param {{ preparo: object (estado.preparo), grande: boolean }} s */
export function htmlPreparar({ preparo: s, grande = false }) {
  if (s.mudou) return `
    <p class="dica" id="preparo-mudou">A peça mudou desde a última procura.</p>
    <div class="pe-painel">
      <button type="button" class="botao principal" data-preparo-abrir>${icone('preparar')}Procurar de novo</button>
      <button type="button" class="botao discreto" data-preparo-sair>Fechar</button>
    </div>`;
  const f = s.forma, passos = passosDoPreparo(!!(f && f.emPecas));
  return `
    <p class="dica" id="preparo-forma">${!f ? 'Olhando o modelo…' : f.emPecas ? `Boneco em <strong>${f.n} peças</strong>: elas ganham encaixe.` : 'Boneco <strong>inteiro</strong>: o app divide e põe os pinos.'} Nada muda na peça até você mandar.</p>
    ${grande ? '<p class="aviso-corte" id="preparo-grande">Modelo com mais de 1 milhão de triângulos: neste aparelho pode faltar memória. Use Consertar › Simplificar antes.</p>' : ''}
    <ol class="preparo-lista" id="lista-preparo">${passos.map((p) => htmlPasso(s, p)).join('')}</ol>
    <div class="pe-painel">
      <button type="button" class="botao discreto" data-preparo-sair>Fechar</button>
    </div>`;
}
