// Painel "Dividir boneco" (7.1a): as partes achadas, cada uma com a cor da prévia, o tamanho
// da emenda e o pino que cabe; a escolhida abre os ajustes. Mora no lugar do painel do Corte.

import { LARGURA_PINO, LARGURA_FIO, LARGURA_BOLA, LARGURA_BOLA_MEMBRO, LARGURA_DOBRADICA, dobraDoTipo } from '../nucleo/boneco-cortes.js';
import { PINO_PADRAO } from '../padroes.js';
import { icone } from '../../base/ui/icones.js';

/** O corpo fica cinza; as partes que saem, coloridas. */
export const COR_DO_CORPO = '#8a94a3';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, casas = 0) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const sinal = (x) => `${x > 0 ? '+' : '−'}${fmt(Math.abs(x))}`;

const NOMES_ENCAIXE = { auto: 'Automático', biscoito: 'Biscoito', pinos: '2 pinos', pino: '1 pino', fio: 'Pino de filamento', bola: 'Bola (gira e troca a cabeça)', ombro: 'Bola (gira)', dobradica: 'Dobradiça (dobra)', nenhum: 'Nenhum (só cola)' };

const DOBRAS = { frente: 'Frente', tras: 'Trás', dois: 'Os dois lados' };
/** Os encaixes que aparecem na lista de uma parte: a bola de trocar é só da cabeça. */
const serveNaParte = (v, c) => v === c.conector || (v === 'bola' ? c.tipo === 'cabeca' : v === 'ombro' ? c.tipo !== 'cabeca' : true);

/** Que pino cabe nesta emenda (a largura vem da grade: é aproximada). */
export function pinoQueCabe(largura) {
  const folga = LARGURA_PINO - 3;
  if (largura >= PINO_PADRAO.diametro + folga) return `cabe pino de ${fmt(PINO_PADRAO.diametro)} mm`;
  if (largura >= LARGURA_PINO) return `cabe pino de ${fmt(Math.floor(largura - folga))} mm`;
  if (largura >= LARGURA_FIO) return 'cabe pino de filamento';
  return null;
}

/**
 * Barra por cima da peça (tablet e celular, com a folha fechada): quantas partes, e os
 * ajustes da parte tocada, para ver o corte enquanto mexe.
 */
export function htmlBarraBoneco(s, corDaParte) {
  const c = s.cortes.find((x) => x.id === s.ver), lista = '<button type="button" class="chip-sel" data-boneco-lista aria-label="Ver a lista de partes">Lista</button>';
  const n = s.rep.partes.length;
  if (!c) return `<span class="conta-sel">${n} partes: toque numa delas</span>${lista}<button type="button" class="chip-sel ativo" data-boneco-dividir${n > 1 ? '' : ' disabled'} aria-label="Dividir boneco em ${n} partes">${icone('tesoura')}Dividir</button>`;
  const b = (oque, p, texto, titulo) => `<button type="button" class="chip-sel" data-boneco-ajuste="${oque}" data-id="${c.id}" data-passo="${p}" aria-label="${titulo}">${texto}</button>`;
  return `<span class="conta-sel"><span class="bolinha" style="background:${corDaParte(c.id)}"></span> ${esc(c.nome)}</span>
    ${b('mover', -1, '−', 'Mover o corte 1 mm para o lado do corpo')}${b('mover', 1, '＋', 'Mover o corte 1 mm para a ponta')}
    ${b('frente', -5, '↺', 'Inclinar 5 graus, visto de frente')}${b('frente', 5, '↻', 'Inclinar 5 graus para o outro lado, visto de frente')}${lista}`;
}

/** @param {{ boneco, corDaParte: (n) => string, nome: string, temMarca: boolean }} s */
export function htmlBoneco({ boneco: s, corDaParte, nome, temMarca }) {
  const fechar = '<button type="button" class="botao discreto" data-boneco-sair>Fechar</button>';
  if (s.emPecas) {
    return `<p class="aviso-corte">Este boneco já vem em ${s.emPecas} peças. Para montar e colar, use o Encaixar peças.</p>
    <button type="button" class="botao principal" data-encontros-abrir>⧉ Encaixar peças</button>
    <button type="button" class="botao" data-boneco-forcar>Dividir só "${esc(nome)}"</button>
    <p class="dica">Para dividir tudo de outro jeito, junte as peças antes: Mesa › Juntar, com todas escolhidas.</p>
    <div class="pe-painel">${fechar}</div>`;
  }
  if (s.marcando != null) {
    const c = s.cortes.find((x) => x.id === s.marcando);
    return `<h3>Marcar à mão</h3>
    <p class="dica">Pinte ${c ? `"${esc(c.nome)}"` : 'a parte que quer soltar'} com o pincel, até onde deve ser o corte. O app acha o corte reto que solta o que você pintou.</p>
    <div class="pe-painel">
    <button type="button" class="botao principal" data-boneco-usar${temMarca ? '' : ' disabled'}>Usar o que pintei</button>
    <button type="button" class="botao discreto" data-boneco-parar>Cancelar</button>
    </div>`;
  }
  const an = s.analise, info = s.rep.cortes, ligados = s.rep.partes.length;
  const passo = (c, oque, p, texto, titulo) => `<button type="button" class="botao pequeno" data-boneco-ajuste="${oque}" data-id="${c.id}" data-passo="${p}" aria-label="${titulo}" title="${titulo}">${texto}</button>`;
  const itens = s.cortes.map((c) => {
    const i = info.get(c.id), aberto = s.ver === c.id, pino = pinoQueCabe(i.largura), a = c.ajuste;
    const avisos = [];
    if (c.ligado && !i.solta) avisos.push('um corte reto aqui não solta esta parte: ela fica junto do corpo');
    else if (c.ligado && !pino && c.conector !== 'nenhum') avisos.push('emenda pequena demais para pino: só cola');
    if (c.ligado && c.conector === 'bola' && i.largura < LARGURA_BOLA) avisos.push(`pescoço fino para a bola (precisa de uns ${fmt(LARGURA_BOLA)} mm): vai um pino no lugar`);
    if (c.conector === 'ombro' && i.largura < LARGURA_BOLA_MEMBRO) avisos.push(`fino para a bola (precisa de uns ${fmt(LARGURA_BOLA_MEMBRO, 1)} mm): vai um pino, e não mexe`);
    if (c.conector === 'dobradica' && i.largura < LARGURA_DOBRADICA) avisos.push(`fino para a dobradiça (precisa de uns ${fmt(LARGURA_DOBRADICA)} mm): ${c.ligado ? 'vai um pino, e não dobra' : 'fica inteiro'}`);
    if (c.ligado && i.solta && c.pintura) avisos.push('o corte passa por mais de uma cor pintada');
    const mudou = a.mover || a.frente || a.lado || c.manual === true;
    const ajustes = aberto ? `<div class="boneco-ajustes">
        <label class="campo-linha"><span>Nome</span><input type="text" data-boneco-nome="${c.id}" value="${esc(c.nome)}" maxlength="30" autocomplete="off"></label>
        <div class="boneco-linha"><span>Mover${a.mover ? ` (${sinal(a.mover)} mm)` : ''}</span><span class="faixa-mover">${passo(c, 'mover', -1, '−', 'Mover 1 mm para o lado do corpo')}${passo(c, 'mover', 1, '＋', 'Mover 1 mm para a ponta')}</span></div>
        <div class="boneco-linha"><span>Inclinar de frente${a.frente ? ` (${sinal(a.frente)}°)` : ''}</span><span class="faixa-mover">${passo(c, 'frente', -5, '↺', 'Inclinar 5 graus para um lado, visto de frente')}${passo(c, 'frente', 5, '↻', 'Inclinar 5 graus para o outro lado, visto de frente')}</span></div>
        <div class="boneco-linha"><span>Inclinar de lado${a.lado ? ` (${sinal(a.lado)}°)` : ''}</span><span class="faixa-mover">${passo(c, 'lado', -5, '↺', 'Inclinar 5 graus para um lado, visto de lado')}${passo(c, 'lado', 5, '↻', 'Inclinar 5 graus para o outro lado, visto de lado')}</span></div>
        <label class="campo-linha" title="Automático: biscoito na junta grossa, 2 pinos na média, 1 pino na fina, um pedaço de filamento na bem fina"><span>Encaixe</span><select data-boneco-encaixe="${c.id}" class="seletor-filamento">${Object.entries(NOMES_ENCAIXE).filter(([v]) => serveNaParte(v, c)).map(([v, t]) => `<option value="${v}"${v === (c.conector || 'auto') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        ${c.conector === 'dobradica' ? `<label class="campo-linha"><span>Dobra para</span><select data-boneco-dobra="${c.id}" class="seletor-filamento">${Object.entries(DOBRAS).map(([v, t]) => `<option value="${v}"${v === (c.dobra || dobraDoTipo(c.tipo)) ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
        <button type="button" class="botao" data-boneco-marcar="${c.id}">Marcar à mão</button>
        ${mudou ? `<button type="button" class="botao discreto" data-boneco-voltar="${c.id}">Voltar ao que o app achou</button>` : ''}
      </div>` : '';
    return `<div class="auto-item faixa-item${aberto ? ' vendo' : ''}" data-boneco-item="${c.id}">
      <label class="faixa-marca"><input type="checkbox" data-boneco-ligar="${c.id}"${c.ligado ? ' checked' : ''} aria-label="Separar ${esc(c.nome)}">
        <span class="bolinha" style="background:${corDaParte(c.id)}"></span><span class="auto-nome">${esc(c.nome)}</span></label>
      <button type="button" class="botao pequeno boneco-ver" data-boneco-ver="${c.id}" aria-expanded="${aberto}">${aberto ? 'Pronto' : 'Ajustar'}</button>
      <span class="auto-info">emenda de ~${fmt(i.area)} mm², ~${fmt(i.largura)} mm no mais estreito${c.conector && c.conector !== 'auto' ? ` · encaixe: ${NOMES_ENCAIXE[c.conector].toLowerCase()}` : pino ? ` · ${pino}` : ''}${avisos.map((x) => `<span class="encontro-aviso">${icone('aviso')} ${esc(x)}</span>`).join('')}</span>
      ${ajustes}
    </div>`;
  }).join('');
  const lados = s.cortes.some((c) => c.lado), da = (an.dobras || []).length || s.cortes.some((c) => c.tipo === 'braco' || c.tipo === 'perna');
  const articular = da ? `<label class="interruptor" title="Bola no pescoço e nos ombros; dobradiça nos cotovelos, nos joelhos e no quadril"><input type="checkbox" data-boneco-articulado${s.articulado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Deixar articulado (as juntas mexem)</span></label>
    ${s.articulado ? '<p class="dica">Ombro e pescoço giram na bola; cotovelo, joelho e quadril dobram numa dobradiça com eixo de filamento. O app olha o boneco de frente (lado −Y da mesa); se ele está de costas, use "Trocar esquerda e direita". As medidas ainda esperam o teste impresso: antes, imprima as dobradiças de teste.</p>' : ''}` : '';
  return `<p class="dica">Peça: <strong>${esc(nome)}</strong>. Cada cor é uma parte; o que estiver desmarcado fica junto da vizinha.</p>
    ${articular}
    <h4>Partes (${ligados})</h4>
    <div class="auto-lista">
      <div class="auto-item faixa-item"><span class="faixa-marca"><span class="bolinha" style="background:${COR_DO_CORPO}"></span><span class="auto-nome">${esc(an.corpo)}</span></span>
        ${an.corpo === 'Corpo' ? '<span class="auto-info">não achei um pescoço: cabeça e corpo são uma parte só</span>' : ''}</div>
      ${itens}
    </div>
    ${an.avisos.map((x) => `<p class="aviso-corte">${esc(x.texto)}</p>`).join('')}
    <button type="button" class="botao" data-boneco-marcar="nova">＋ Marcar outra parte à mão</button>
    ${lados ? '<button type="button" class="botao" data-boneco-lados title="Se o boneco está de costas para a vista de frente">⇄ Trocar esquerda e direita</button>' : ''}
    <h4>Encaixes</h4>
    <div class="boneco-linha"><span>Pinos de reserva</span><div class="segmentos pequenos" role="group" aria-label="Pinos de reserva de cada tamanho">
      ${[0, 1, 2].map((n) => `<button type="button" class="segmento${s.reserva === n ? ' ativo' : ''}" data-boneco-reserva="${n}" aria-pressed="${s.reserva === n}">${n}</button>`).join('')}
    </div></div>
    <label class="interruptor" title="Grava o par de números nas duas faces de cada emenda, onde couber, e a letra do lado: E de esquerdo, d de direito"><input type="checkbox" data-boneco-numeros${s.numeros ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>Gravar o número e o lado (E ou d) nas emendas</span></label>
    <p class="dica">Corta tudo de uma vez, com o encaixe que cabe em cada junta e a folga do seu filamento. ${s.articulado ? '' : 'Os pinos têm um lado chato: a parte não gira e não troca de lado. '}Ctrl+Z desfaz.</p>
    <div class="pe-painel">
    <button type="button" class="botao principal botao-cortar" data-boneco-dividir${ligados > 1 ? '' : ' disabled'}>${icone('tesoura')}Dividir boneco${ligados > 1 ? ` (${ligados} partes)` : ''}</button>
    ${fechar}
    </div>`;
}
