// Seção: a pintura nova na tela, logo depois de cada traço (bloco 3.1).
//
// Modelo que cabe inteiro na tela: a tela é remontada na hora, por cor (rápido, sem o
// simplificador). Modelo grande (tela com a malha leve) ou colorido: os triângulos pintados
// aparecem por cima dela, num "remendo", até a tela ser refeita por outro motivo.

import { prepararTela } from '../../base/pintura.js';
import { corDoFilamento, filamentoDaParte, todasAsPartes } from '../../base/projeto.js';
import { pedacosPintados } from '../nucleo/tinta.js';
import { contextoSelecao, mostrarDestaque, toleranciaVisivel } from './selecao.js';
import { estado, visualizador } from '../estado.js';
import { aparencia, mostrarModelo, telaParaMostrar } from './exportar.js';

export const MAXIMO_REMENDO = 80_000; // pedaços: acima disso vale a pena refazer a tela

/** Os triângulos das listas mudaram de pintura: mostra na tela. */
export function atualizarTelaPintada(...listas) {
  const m = estado.malha, t = estado.tela;
  if (!m) return;
  const leve = t && t.posicoes && t.posicoes !== m.posicoes;
  if (!m.corSuave && !leve) {
    const nova = prepararTela(null, m, estado.limiteDaTela || estado.perfil.limiteTela);
    if (nova !== undefined) {
      estado.tela = nova;
      estado.remendo = null;
      estado.versaoTela++;
      mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
      mostrarDestaque();
      return;
    }
  }
  if (!estado.remendo || estado.remendo.versao !== estado.versaoTela) estado.remendo = { versao: estado.versaoTela, tris: new Set(), pedacos: 0 };
  for (const l of listas) for (const x of l) estado.remendo.tris.add(x);
  desenharRemendo();
}

/** Desenha (de novo) o remendo: as cores ou o lugar das peças podem ter mudado. */
export function desenharRemendo() {
  const r = estado.remendo, m = estado.malha;
  if (!r) return;
  if (!m || r.versao !== estado.versaoTela) {
    estado.remendo = null;
    visualizador.limparRemendo();
    return;
  }
  if (!estado.mostrarPintura) { visualizador.limparRemendo(); return; }
  const partes = todasAsPartes(m);
  const definido = (n) => !!(m.filamentos && m.filamentos[n - 1] && m.filamentos[n - 1].definido);
  const daParte = partes.map(({ parte, objeto, indiceObjeto }) => {
    const F = filamentoDaParte(parte, objeto);
    return { cor: corDoFilamento(m, F), doModelo: !!m.corSuave && !definido(F), oculto: estado.ocultos.has(indiceObjeto) };
  });
  const d = pedacosPintados(m, r.tris, contextoSelecao().parteDe, daParte, (F) => corDoFilamento(m, F));
  r.pedacos = d.posicoes.length / 9;
  d.folga = 60 + 200 * toleranciaVisivel();
  visualizador.mostrarRemendo(d);
}
