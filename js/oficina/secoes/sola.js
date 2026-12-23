// Seção: o desenho da sola no Pôr de pé (etapa 3.3c): o que o corte apagaria, para virar cor.

import { LADO_DA_TELA, lerSola, analisarSola, desenhoDaSola } from '../nucleo/sola.js';
import { filamentoDaParte, numFilamentos, corDoFilamento, rotuloFilamento } from '../../base/projeto.js';
import { estado } from '../estado.js';
import { renderizarPainelCorte } from './corte.js';
import { corDoModeloSemFilamentos } from './exportar.js';

/**
 * O desenho que o corte embaixo apagaria (3.3c): as cores da sola (se houver, já vêm
 * escolhidas) ou o relevo dela. O que foi escolhido à mão continua ao mudar o corte.
 */
export function analisarDesenhoDaSola() {
  const c = estado.corte, m = estado.malha, a = c.apoio, antes = c.sola && c.sola.objeto === c.objeto ? c.sola : null;
  c.sola = null;
  if (!a || !(a.corte > 0.005)) return;
  const o = m.objetos[c.objeto];
  const parte = o.partes.find((p) => !p.subtipo || p.subtipo === 'normal_part');
  const base = parte ? filamentoDaParte(parte, o) : 1;
  const leitura = lerSola(m, c.objeto, { normal: a.normal, nivel: a.s - a.corte, lado: LADO_DA_TELA });
  if (!leitura) return;
  const achado = analisarSola(leitura, base);
  const tem = { lisa: true, cores: achado.temCores, relevo: !!achado.relevo.parte };
  const tipo = antes && antes.escolhido && tem[antes.tipo] ? antes.tipo : achado.temCores ? 'cores' : 'lisa';
  c.sola = {
    objeto: c.objeto, leitura, achado, base, tem, tipo,
    escolhido: !!(antes && antes.escolhido),
    parte: antes && antes.parte && achado.relevo[antes.parte] ? antes.parte : achado.relevo.parte,
    filamento: antes ? antes.filamento : base === 1 ? 2 : 1,
  };
}

/** O que o painel mostra da sola. */
export function dadosDaSola() {
  const c = estado.corte, m = estado.malha, s = c.sola;
  if (!m || !c.ativo || c.modo !== 'pe' || !c.apoio || !(c.apoio.corte > 0.005)) return null;
  const semFilamentos = corDoModeloSemFilamentos(m);
  if (!s || !(s.tem.cores || s.tem.relevo)) return { nada: true, semFilamentos };
  return {
    semFilamentos, tipo: s.tipo, tem: s.tem, relevo: s.achado.relevo, parte: s.parte, filamento: s.filamento,
    filamentos: Array.from({ length: Math.min(18, numFilamentos(m)) }, (_, i) => ({ n: i + 1, cor: corDoFilamento(m, i + 1), rotulo: rotuloFilamento(m, i + 1) })).filter((f) => f.n !== s.base), // (com o filamento da própria peça nada apareceria)
  };
}

/** A receita do desenho escolhido (null = face lisa). */
export function receitaDaSola(s = estado.corte.sola) {
  if (!s || s.tipo === 'lisa') return null;
  return s.tipo === 'cores' ? { tipo: 'cores' } : { tipo: 'relevo', parte: s.parte, filamento: s.filamento };
}

export function mudarSola(novas) {
  const s = estado.corte.sola;
  if (!s) return;
  Object.assign(s, novas);
  renderizarPainelCorte();
}

/** A miniatura da face lisa, vista de baixo, com o desenho escolhido. */
export function desenharSola() {
  const tela = document.getElementById('sola-desenho'), s = estado.corte.sola, m = estado.malha;
  if (!tela || !s || !m) return;
  const { w, h, fundura } = s.leitura, receita = receitaDaSola(s);
  const desenho = receita ? desenhoDaSola(s.leitura, receita, s.achado.mascaras) : null;
  const rgb = (n) => { const x = parseInt(corDoFilamento(m, n).slice(1), 16); return [x >> 16, (x >> 8) & 255, x & 255]; };
  const cores = new Map();
  const corDe = (n) => { if (!cores.has(n)) cores.set(n, rgb(n)); return cores.get(n); };
  // sola comprida fica deitada (girada, nunca espelhada) para caber no painel
  const deitar = h > w;
  tela.width = deitar ? h : w; tela.height = deitar ? w : h;
  const ctx = tela.getContext('2d'), img = ctx.createImageData(tela.width, tela.height);
  for (let k = 0; k < fundura.length; k++) {
    if (!(fundura[k] > 0)) continue;
    const i = k % w, j = (k - i) / w, q = (deitar ? i * h + j : (h - 1 - j) * w + i) * 4;
    const c = corDe((desenho && desenho[k]) || s.base);
    img.data[q] = c[0]; img.data[q + 1] = c[1]; img.data[q + 2] = c[2]; img.data[q + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
