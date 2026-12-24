// Painel "Cabeças" (7.3): guardar a cabeça deste boneco e pôr uma guardada no lugar dela.
// Mora no lugar do painel do Corte, como o Texto e o Corte curvo.

import { icone } from '../../base/ui/icones.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mm = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 0 });

/** "120 % (45 mm de altura)". */
export const textoDoTamanho = (c, fator) => `${mm(fator * 100)} % (${mm(c.tamanho[2] * fator)} mm de altura)`;

/** @param {{ cabecas: object (estado.cabecas), objetos: string[] }} d */
export function htmlCabecas({ cabecas: s, objetos }) {
  const p = s.pescocos[s.qual], escolhida = s.lista.find((c) => c.id === s.escolhida);
  const itens = s.lista.map((c) => `<li class="cabeca${c.id === s.escolhida ? ' ativa' : ''}">
      <button type="button" class="cabeca-escolher" data-cabeca-escolher="${c.id}" aria-pressed="${c.id === s.escolhida}"${p ? '' : ' disabled'} title="${p ? 'Ver esta cabeça no boneco' : 'Divida um boneco com a Bola no pescoço para usar'}">
        ${c.miniatura ? `<img src="${c.miniatura}" alt="" width="56" height="56">` : icone('cabeca')}
        <span><strong>${esc(c.nome)}</strong><small>${mm(c.tamanho[2])} mm de altura</small></span></button>
      <button type="button" class="botao pequeno" data-cabeca-nome="${c.id}" aria-label="Mudar o nome de ${esc(c.nome)}">Nome</button>
      <button type="button" class="botao pequeno" data-cabeca-apagar="${c.id}" aria-label="Apagar ${esc(c.nome)}">Apagar</button>
    </li>`).join('');
  const deQual = s.pescocos.length > 1 ? `<label class="campo-linha"><span>Boneco</span><select data-cabeca-boneco class="seletor-filamento">${s.pescocos.map((x, i) => `<option value="${i}"${i === s.qual ? ' selected' : ''}>${esc(x.peca)}</option>`).join('')}</select></label>` : '';
  const ajustes = escolhida ? `<div class="boneco-ajustes cabeca-ajustes">
      <div class="boneco-linha"><span>Tamanho</span><output id="cabeca-medida">${textoDoTamanho(escolhida, s.fator)}</output></div>
      <input type="range" data-cabeca-tamanho min="25" max="400" step="5" value="${Math.round(s.fator * 100)}" aria-label="Tamanho da cabeça, em %">
      <div class="boneco-linha"><span>Girar no pescoço${s.giro ? ` (${s.giro}°)` : ''}</span><span class="faixa-mover">
        <button type="button" class="botao pequeno" data-cabeca-girar="-15" aria-label="Girar 15 graus para a esquerda">↺</button><button type="button" class="botao pequeno" data-cabeca-girar="15" aria-label="Girar 15 graus para a direita">↻</button></span></div>
      <label class="interruptor"><input type="checkbox" data-cabeca-manter${s.manter ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Deixar a cabeça antiga na mesa</span></label>
    </div>` : '';
  const guardar = p
    ? `<button type="button" class="botao${escolhida ? '' : ' principal'}" data-cabeca-guardar>${icone('salvas')}Guardar a cabeça deste boneco</button>`
    : `<p class="dica">Para trocar a cabeça, o boneco precisa estar dividido com a <strong>Bola</strong> no pescoço.</p>
      <button type="button" class="botao principal" data-cabeca-dividir>${icone('boneco')}Dividir com a Bola</button>
      <details class="mais-opcoes"><summary>A peça aberta já é só uma cabeça</summary>
      <p class="dica">A face que está na mesa vira o pescoço. Ela precisa ser plana.</p>
      ${objetos.length > 1 ? `<label class="campo-linha"><span>Peça</span><select data-cabeca-peca class="seletor-filamento">${objetos.map((n, i) => `<option value="${i}"${i === (s.peca || 0) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
      <button type="button" class="botao" data-cabeca-guardar>Guardar esta peça como cabeça</button></details>`;
  return `
    ${deQual}
    <h4>Cabeças guardadas${s.lista.length ? ` (${s.lista.length})` : ''}</h4>
    ${s.lista.length ? `<ul class="lista-cabecas">${itens}</ul>` : '<p class="dica">Nenhuma ainda. As que você guardar ficam neste aparelho e servem em qualquer boneco com a bola.</p>'}
    ${ajustes}
    <div class="pe-painel">
    ${escolhida ? `<button type="button" class="botao principal" data-cabeca-por>${icone('cabeca')}Pôr no boneco</button>` : ''}
    ${guardar}
    <button type="button" class="botao discreto" ${escolhida ? 'data-cabeca-largar>Voltar à cabeça de antes' : 'data-cabeca-sair>Fechar'}</button>
    </div>`;
}

/** Celular: a barrinha sobre a peça, com a folha fechada. */
export function htmlBarraCabecas(s) {
  const c = s.lista.find((x) => x.id === s.escolhida);
  if (!c) return `<span class="conta-sel vazia">escolha uma cabeça</span><button type="button" class="chip-sel" data-cabeca-opcoes>Lista</button><button type="button" class="chip-sel" data-cabeca-sair aria-label="Sair">✕</button>`;
  return `<span class="conta-sel">${mm(s.fator * 100)} %</span>
    <button type="button" class="chip-sel" data-cabeca-passo="-5" aria-label="Diminuir a cabeça 5 %">−</button>
    <button type="button" class="chip-sel" data-cabeca-passo="5" aria-label="Aumentar a cabeça 5 %">＋</button>
    <button type="button" class="chip-sel" data-cabeca-opcoes>Lista</button>
    <button type="button" class="chip-sel ativo" data-cabeca-por>Pôr</button>
    <button type="button" class="chip-sel" data-cabeca-largar aria-label="Voltar à cabeça de antes">✕</button>`;
}
