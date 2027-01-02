// Seção: mapa de montagem, números sobre as partes e "Ver montada" (etapa 2.4b).
// Depois do "Caber na A1", cada parte guarda (em objeto.montada) o número, as emendas
// da peça e quatro pontos dela no lugar da montagem. Com eles a tela mostra o número
// por cima de cada parte e, em "Ver montada", as partes de volta no lugar (só na tela:
// a malha e as placas não mudam).

import { mostrarPreviaDeJuntar } from './criar.js';
import { estado, visualizador } from '../estado.js';
import { corDaParte } from '../nucleo/divisao.js';
import { mostrarEncontros, fecharEncontros } from './encontros.js';
import { mostrarNoBoneco } from './cabecas.js';
import { mostrarPorDentro } from './oco.js';
import { mostrarNaBase } from './base-pes.js';
import { mostrarFacetas } from './low-poly.js';
import { fecharDetalhes } from './detalhes.js';
import { fecharMarchetaria } from './marchetaria.js';
import { fecharBoneco } from './boneco.js';
import { faixasNaTela, divisaoAtiva } from './dividir.js';
import { gruposDeMontagem, voltaParaMontagem } from '../nucleo/montagem.js';

export { gruposDeMontagem };

/** Caixa dos triângulos do objeto (na malha completa, onde está agora). */
function caixaDoObjeto(m, o) {
  const p = m.posicoes, idx = m.indices;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = o.primeiroTriangulo * 3; k < (o.primeiroTriangulo + o.numTriangulos) * 3; k++) {
    const v = idx[k] * 3;
    for (let e = 0; e < 3; e++) { const x = p[v + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; }
  }
  return { min: lo, max: hi };
}

/** Tamanho do número na tela, pela peça. */
function tamanhoDoNumero(caixas) {
  let d = 0;
  for (const c of caixas) d = Math.max(d, Math.hypot(c.max[0] - c.min[0], c.max[1] - c.min[1], c.max[2] - c.min[2]));
  return Math.max(14, Math.min(34, d * 0.06));
}

/** A peça montada (só na tela): as partes de volta no lugar, cada uma da cor dela. sem: um objeto que não aparece (a cabeça que vai ser trocada). */
export function dadosDaMontada(m, sem = -1) {
  const t = estado.tela;
  const tela = t ? { posicoes: t.posicoes || m.posicoes, indices: t.indices } : m;
  const solidos = [], rotulos = [], caixas = [];
  let semVolta = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const g of gruposDeMontagem(m)) {
    for (const { io, numero } of g.partes) {
      if (io === sem) continue;
      const o = m.objetos[io];
      const T = voltaParaMontagem(m, o);
      if (!T) { semVolta++; continue; }
      const { R, t: d } = T;
      const faixas = faixasNaTela(io);
      let n = 0;
      for (const f of faixas) n += f.t1 - f.t0;
      const pos = new Float32Array(n * 9);
      const P = tela.posicoes, I = tela.indices;
      const clo = [Infinity, Infinity, Infinity], chi = [-Infinity, -Infinity, -Infinity];
      let k = 0;
      for (const f of faixas) {
        for (let i = f.t0 * 3; i < f.t1 * 3; i++) {
          const v = I[i] * 3, x = P[v], y = P[v + 1], z = P[v + 2];
          for (let e = 0; e < 3; e++) {
            const q = R[e][0] * x + R[e][1] * y + R[e][2] * z + d[e];
            pos[k++] = q;
            if (q < clo[e]) clo[e] = q;
            if (q > chi[e]) chi[e] = q;
          }
        }
      }
      if (!n) continue;
      solidos.push({ pos, cor: corDaParte(numero) });
      caixas.push({ min: clo, max: chi });
      for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], clo[e]); hi[e] = Math.max(hi[e], chi[e]); }
      rotulos.push({ pos: clo.map((x, e) => (x + chi[e]) / 2), numero });
    }
  }
  return { solidos, rotulos, caixas, caixa: solidos.length ? { min: lo, max: hi } : null, semVolta };
}

/** Números por cima de cada parte, onde ela está agora (nas placas). */
function dadosDosNumeros(m) {
  const rotulos = [], caixas = [];
  for (const g of gruposDeMontagem(m)) {
    for (const { io, numero } of g.partes) {
      const c = caixaDoObjeto(m, m.objetos[io]);
      if (!Number.isFinite(c.min[0])) continue;
      caixas.push(c);
      rotulos.push({ pos: [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.max[2] + 3], numero });
    }
  }
  return { rotulos, caixas };
}

const rotuloDaParte = (r, tamanho) => ({ pos: r.pos, texto: r.numero, fundo: corDaParte(r.numero), borda: '#ffffff', cor: '#ffffff', tamanho });

/**
 * Mostra o que vale agora: a peça montada (se "Ver montada" estiver ligado), ou os
 * números por cima das partes (no corte, sem a prévia da divisão), ou nada.
 */
export function atualizarMontagem() {
  const m = estado.malha, c = estado.corte;
  if (estado.encontros.ativo) { mostrarEncontros(); return null; } // a vista dos encontros (2.10a)
  if (estado.cabecas.ativo && mostrarNoBoneco()) return null; // a cabeça guardada no boneco (7.3)
  if (estado.oco.ativo && mostrarPorDentro()) return null; // o vão de dentro (7.6)
  if (estado.lowpoly.ativo && mostrarFacetas()) return null; // low poly: como fica
  if (estado.base.ativo && mostrarNaBase()) return null; // a peça em pé na base (3.6)
  if (m && estado.criar.previa && mostrarPreviaDeJuntar()) return null; // juntar formas: como fica (C2)
  const grupos = m ? gruposDeMontagem(m) : [];
  if (!grupos.length) {
    estado.montagem.ver = false;
    visualizador.limparMontagem();
    return null;
  }
  if (estado.montagem.ver) {
    const d = dadosDaMontada(m);
    if (!d.solidos.length) {
      estado.montagem.ver = false;
      visualizador.limparMontagem();
      return { semVolta: d.semVolta };
    }
    const tamanho = tamanhoDoNumero(d.caixas);
    visualizador.mostrarMontagem({ solidos: d.solidos, rotulos: d.rotulos.map((r) => rotuloDaParte(r, tamanho)) });
    return d;
  }
  if (c.ativo && c.modo === 'plano' && !divisaoAtiva()) {
    const d = dadosDosNumeros(m);
    const tamanho = tamanhoDoNumero(d.caixas);
    visualizador.mostrarMontagem({ rotulos: d.rotulos.map((r) => rotuloDaParte(r, tamanho)) });
    return d;
  }
  visualizador.limparMontagem();
  return null;
}

/** Liga ou desliga o "Ver montada" (enquadra a peça montada; ao voltar, as placas). */
export function verMontada(sim = !estado.montagem.ver) {
  if (estado.encontros.ativo) fecharEncontros({ redesenhar: false });
  if (estado.boneco.ativo) fecharBoneco();
  if (estado.detalhes.ativo) fecharDetalhes();
  if (estado.marchetaria.ativo) fecharMarchetaria();
  estado.montagem.ver = !!sim;
  const d = atualizarMontagem();
  if (sim && d && d.caixa) visualizador.enquadrarCaixa(d.caixa.min, d.caixa.max, { animar: true });
  else if (!sim) visualizador.enquadrar(undefined, { animar: true });
  return { ligado: estado.montagem.ver, semVolta: d ? d.semVolta || 0 : 0, partes: d && d.solidos ? d.solidos.length : 0 };
}

/** O modelo mudou (corte, desfazer, abrir): volta às placas. */
export function montagemDepoisDeMudarModelo() {
  if (estado.encontros.ativo && !estado.encontros.aplicando) fecharEncontros({ redesenhar: false });
  if (estado.detalhes.ativo && !estado.detalhes.aplicando) fecharDetalhes({ redesenhar: false });
  if (estado.marchetaria.ativo && !estado.marchetaria.aplicando) fecharMarchetaria({ redesenhar: false });
  if (estado.boneco.ativo) fecharBoneco({ redesenhar: false });
  estado.criar.previa = null;
  estado.montagem.ver = false;
  estado.montagem.fatia = null;
  visualizador.limparMontagem();
}
