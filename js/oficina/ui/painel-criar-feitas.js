// Painel da aba Criar, segunda parte: o acabamento das formas (C4b e C6), desenhar e SVG (C4),
// escrever (C5a) e os vazados (C5b). Só desenha; quem faz é js/oficina/secoes/criar.js.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { FONTES, NOMES_ESTILO } from '../../base/fontes.js';
import { temAcabamento, ACABAMENTO, JEITOS_DO_CANTO } from '../../base/formas3d/tabela.js';
import { PADROES_DE_VAZADO } from '../../base/vazados.js';
import { icone } from '../../base/ui/icones.js';
import { campo, esc, mm, segmentos, avisos } from './pecas-do-painel.js';

const caixinha = (atributo, nome, marcado, dica = '') => `<label class="interruptor"${dica ? ` title="${esc(dica)}"` : ''}><input type="checkbox" ${atributo}${marcado ? ' checked' : ''}><span class="chave" aria-hidden="true"></span><span>${nome}</span></label>`;
const comContas = (contas) => (id, nome, v, un) => campo(`data-criar-medida="${id}"`, nome, v, un, contas[id]);
const bloco = (id, nome, aberto, dentro) => `<details class="criar-bloco" data-criar-bloco="${id}"${aberto ? ' open' : ''}><summary>${nome}</summary><div class="criar-medidas">${dentro}</div></details>`;
const textoDosVaos = (v) => (Array.isArray(v) ? v.map(mm).join('; ') : String(v || 1));
const vaos = (id, nome, v) => `<label class="campo-linha criar-campo"><span>${nome}</span><span class="campo-mm"><input type="text" autocomplete="off" data-criar-vaos="${id}" value="${textoDosVaos(v)}" aria-label="${nome}"></span></label>`;

/** Recipiente, divisórias, bordas e parede inclinada. */
export function htmlAcabamento(forma, m, abertos, contas = {}) {
  if (!temAcabamento(forma)) return '';
  const medida = comContas(contas);
  const oca = m.parede > 0;
  const recipiente = caixinha('data-criar-oca', 'Oca, aberta em cima', oca)
    + (oca ? `${medida('parede', 'Parede', m.parede)}${medida('piso', 'Fundo', m.piso)}${vaos('colunas', 'Vãos para o lado', m.colunas)}${vaos('linhas', 'Vãos para trás', m.linhas)}
      ${Array.isArray(m.colunas) || Array.isArray(m.linhas) || m.colunas > 1 || m.linhas > 1 ? medida('divisoria', 'Divisória', m.divisoria) : ''}
      <p class="dica">Vãos: 3 faz três iguais. 30; 45 dá a medida de cada um.</p>${m.piso > 0 ? '' : '<p class="dica">Fundo 0: aberta dos dois lados.</p>'}` : '');
  const borda = (id, jeito, nome) => medida(id, nome, m[id] || 0) + (m[id] > 0 ? segmentos(jeito, JEITOS_DO_CANTO.map((j) => [j.id, j.nome]), m[jeito === 'jeito-cima' ? 'jeitoCima' : 'jeitoBaixo'], `Jeito da borda ${id === 'cima' ? 'de cima' : 'de baixo'}`) : '');
  const parede = `${borda('cima', 'jeito-cima', 'Borda de cima')}${borda('baixo', 'jeito-baixo', 'Borda de baixo')}
    <button type="button" class="botao" data-criar-pe title="A primeira camada espalha um pouco. O chanfro de ${mm(ACABAMENTO.pe)} mm embaixo compensa.">Chanfro contra pé de elefante</button>
    ${medida('inclinacao', 'Inclinar a parede', m.inclinacao || 0, 'graus')}<p class="dica">Positivo fecha para cima; negativo abre, como um vaso.</p>`;
  return bloco('recipiente', 'Recipiente e divisórias', abertos.has('recipiente') || oca, recipiente) + bloco('borda', 'Bordas e parede inclinada', abertos.has('borda') || !!(m.cima || m.baixo || m.inclinacao), parede);
}

/** O que cada forma "feita" tem além das medidas comuns: { antes, depois }. */
export function htmlDaFeita(forma, m, { livre = false, aviso = '', contas = {} } = {}) {
  const medida = comContas(contas || {});
  const botao = '<button type="button" class="botao" data-criar-mudar-desenho>Mudar o desenho</button>';
  if (forma === 'torno') return { antes: '', depois: botao };
  if (forma === 'desenho') return { antes: '', depois: `${m.tracado.contornos.some((c) => !c.fechado) ? `<div class="criar-medidas">${medida('traco', 'Grossura da linha', m.traco)}</div>` : ''}${caixinha('data-criar-livre', 'Manter a proporção', !livre)}${botao}` };
  if (forma === 'vazado') return { antes: segmentos('padrao', PADROES_DE_VAZADO.map((p) => [p.id, p.nome]), m.padrao, 'Desenho dos furos'), depois: '' };
  if (forma !== 'texto') return { antes: '', depois: '' };
  return {
    antes: `<textarea class="campo-escrever criar-texto" rows="2" maxlength="80" data-criar-texto aria-label="Texto" placeholder="Escreva aqui">${esc(m.texto)}</textarea>
      <label class="campo-linha"><span>Letra</span><select class="seletor-filamento" data-criar-fonte>${Object.entries(NOMES_ESTILO).map(([e, nome]) => `<optgroup label="${esc(nome)}">${FONTES.filter((f) => f.estilo === e).map((f) => `<option value="${f.id}"${f.id === m.fonte ? ' selected' : ''}>${esc(f.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>`,
    depois: `<div class="criar-medidas">${medida('espaco', 'Espaço entre letras', m.espaco)}${medida('arco', 'Arco', m.arco, 'graus')}</div>${m.arco ? '' : '<p class="dica">Arco: 90 curva para cima, −90 para baixo.</p>'}${avisos(aviso ? [aviso] : [])}`,
  };
}

const cartao = (atributo, ic, nome, dica) => `<button type="button" class="criar-cartao" ${atributo}>${ic}<span><strong>${nome}</strong><small>${dica}</small></span></button>`;
const traco = (p) => `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function htmlDesenhar(d) {
  if (d.svg) return '';
  if (d.tocar === 'folha') return `<p class="dica">Toque na face plana onde quer desenhar.</p><button type="button" class="botao" data-criar-soltar>Cancelar</button>`;
  return `<h3>${d.formas.armada || d.formas.escolhida ? 'Outro desenho' : 'Desenhar'}</h3><div class="criar-cartoes">
    ${cartao('data-criar-folha="desenho,mesa"', icone('desenhar'), 'Contorno', 'Desenhe de cima e dê altura')}
    ${d.temPeca ? cartao('data-criar-folha="desenho,face"', traco('M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8M14.5 14.5l3-1.5'), 'Numa face da peça', 'Toque na face e desenhe nela') : ''}
    ${cartao('data-criar-folha="torno,mesa"', traco('M12 3v18M8 4h8M8 4c0 4-3 5-3 9s2 5 3 7h8c1-2 3-3 3-7s-3-5-3-9'), 'Vaso, copo ou puxador', 'Desenhe meio perfil e ele gira')}
    ${cartao('data-criar-abrir-svg', traco('M4 6h6l2 2h8v10H4z'), 'Abrir um SVG', 'Cada cor do desenho vira um filamento')}</div>`;
}

const caminhoDe = (forma) => forma.map((c) => `M${c.map((q) => `${(q.x / 1000).toFixed(2)} ${(-q.y / 1000).toFixed(2)}`).join('L')}Z`).join('');

export function htmlSvg(d) {
  const v = d.svg;
  if (!v) return '';
  const k = v.tamanho / v.largura, l = v.largura * k, a = v.altura * k, f = Math.max(l, a) * 0.04, campoSvg = (id, nome, x) => campo(`data-svg="${id}"`, nome, x);
  const maximo = Math.max(d.filamentos.length, ...Object.values(v.filamentos), 4), opcoes = Array.from({ length: maximo }, (_, i) => [i + 1, `Filamento ${i + 1}`]);
  const lista1 = [...v.avisos];
  if (v.soltas > 1 && !v.base.usar) lista1.push(`O desenho tem ${v.soltas} partes soltas. A placa atrás junta todas.`);
  if (v.finas > 0.2 && !v.engrossar) lista1.push('Há traço mais fino que 0,42 mm, que o bico não faz direito. Aumente o desenho ou marque Engrossar.');
  return `<section class="criar-nova"><h3>${esc(v.nome)}</h3>
    <svg class="criar-previa" viewBox="${-l / 2 - f} ${-a / 2 - f} ${l + 2 * f} ${a + 2 * f}" role="img" aria-label="Prévia do desenho">${v.prontas.map((c) => `<path d="${caminhoDe(c.forma)}" fill="${c.cor}" fill-rule="evenodd"/>`).join('')}</svg>
    <div class="criar-medidas">${campoSvg('tamanho', 'Largura', v.tamanho)}<p class="dica">Altura: ${mm(a)} mm</p>${campoSvg('espessura', 'Espessura', v.espessura)}</div>
    <ul class="criar-lista">${v.cores.map((cor, i) => `<li><label class="criar-cor"><input type="checkbox" data-svg="usar:${cor}"${v.fora.has(cor) ? '' : ' checked'} aria-label="Usar a cor ${i + 1}"><span class="bolinha" style="background:${cor}"></span><span>Cor ${i + 1}</span></label><select class="seletor-filamento" data-svg="fil:${cor}" aria-label="Filamento da cor ${i + 1}"${v.fora.has(cor) ? ' disabled' : ''}>${opcoes.map(([n, t]) => `<option value="${n}"${n === v.filamentos[cor] ? ' selected' : ''}>${t}</option>`).join('')}</select></li>`).join('')}</ul>
    ${v.finas > 0.2 || v.engrossar ? caixinha('data-svg="engrossar"', 'Engrossar traço fino', v.engrossar) : ''}
    ${caixinha('data-svg="base"', 'Placa atrás', v.base.usar, 'Junta as partes soltas do desenho')}
    ${v.base.usar ? `<div class="criar-medidas">${campoSvg('margem', 'Margem da placa', v.base.margem)}${campoSvg('baseAltura', 'Espessura da placa', v.base.altura)}</div>` : ''}
    ${avisos(lista1)}
    <div class="ajustes-selecao"><button type="button" class="botao principal" data-svg-por>${icone('mais')}Pôr na mesa</button><button type="button" class="botao" data-svg-fechar>Cancelar</button></div></section>`;
}

export function htmlEscrever(d) {
  if (d.formas.armada || d.formas.editando) return '';
  return `<button type="button" class="botao" data-criar-novo-texto>${icone('escrever')}Novo texto</button>`;
}

export function htmlVazar(d) {
  const v = d.vazar;
  const previa = v.tem ? `<svg class="criar-previa" viewBox="${-v.largura / 2 - 1} ${-v.alturaFace / 2 - 1} ${v.largura + 2} ${v.alturaFace + 2}" role="img" aria-label="Prévia dos furos"><path d="${v.contorno}" class="previa-face" fill-rule="evenodd"/><path d="${v.caminho}" class="previa-furos"/></svg>
    <p class="dica">${v.quantos === 1 ? '1 furo' : `${v.quantos} furos`}, com ${mm(v.fundo)} mm de fundura.</p>` : '<p class="dica">Toque na face plana que vai ser vazada.</p>';
  return `${previa}
    ${segmentos('', PADROES_DE_VAZADO.map((p) => [p.id, p.nome]), v.padrao, 'Desenho dos furos', 'data-vazar-padrao')}
    <div class="criar-medidas">${campo('data-vazar="vao"', v.padrao === 'listras' ? 'Largura da listra' : 'Tamanho do furo', v.vao)}${campo('data-vazar="parede"', 'Parede entre furos', v.parede)}${campo('data-vazar="margem"', 'Margem na borda', v.margem)}</div>
    ${segmentos('', [['parede', 'Só esta parede'], ['tudo', 'A peça inteira']], v.atravessa ? 'tudo' : 'parede', 'Até onde fura', 'data-vazar-fundo')}
    ${avisos(v.avisos)}
    <div class="pe-painel"><button type="button" class="botao principal" data-vazar-fazer${v.tem && v.quantos ? '' : ' disabled'}>${icone('vazar')}Fazer os furos</button></div>
    <p class="dica">Para voltar atrás depois, escolha a peça e use Separar formas.</p>`;
}
