// Seção: encaixar peças separadas (2.10a: a lista de encontros; 2.10b: o encaixe). A medida
// e o encaixe rodam no worker; aqui ficam o painel e a vista: tocar num encontro mostra só
// as duas peças, afastadas na direção de montar. Só o botão Encaixar muda o modelo.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { todasAsPartes } from '../../base/projeto.js';
import { corDaParte } from '../nucleo/divisao.js';
import { htmlEncontros, papeis, escolhaDe, COR_ENTRA, COR_RECEBE } from '../ui/painel-encontros.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { analisarNoWorker, renderizarPainelCorte, sairDoCorte } from './corte.js';
import { segundos, executarPesada } from './recortar.js';
import { perfilDosObjetos } from './folga.js';
import { irParaBloco } from './consertar.js';
import { fecharAutomatico } from './automatico.js';
import { fecharFaixas, ultimoPassoDoModelo } from './faixas.js';

/** A lista na tela ainda vale? (o modelo não mudou desde ela) */
export function encontrosValidos() {
  const s = estado.encontros;
  if (!s.ativo) return false;
  if (s.aplicando) return true;
  const m = estado.malha;
  if (!m || m.indices.length / 3 !== s.nTri || ultimoPassoDoModelo() !== s.ultimo) {
    fecharEncontros({ redesenhar: false });
    return false;
  }
  return true;
}

export function renderizarEncontros(el) {
  const m = estado.malha;
  el.innerHTML = htmlEncontros({
    encontros: estado.encontros, perfil: perfilDoEncaixe(),
    grande: !!estado.perfil.modoLeve && !!m && m.indices.length / 3 > GRANDE,
  });
}

const GRANDE = 1_000_000; // triângulos: no modo leve, pede para simplificar antes

/** O perfil de folga das peças que recebem. */
function perfilDoEncaixe() {
  const s = estado.encontros;
  return perfilDosObjetos([...new Set(s.analise.encontros.map((e) => s.analise.pecas[papeis(e, s.trocados).recebe].objeto))]).perfil;
}

/** "Encaixar": faz todos os encontros escolhidos (um passo só no Ctrl+Z). */
export async function encaixar() {
  const s = estado.encontros;
  if (!encontrosValidos() || s.resultado || estado.ocupado) return null;
  const an = s.analise, de = (i) => [an.pecas[i].objeto, an.pecas[i].parte];
  const quais = [], pares = [];
  an.encontros.forEach((e, k) => {
    const c = escolhaDe(s, e);
    if (c.modo === 'nenhum') return;
    const p = papeis(e, s.trocados);
    quais.push(k);
    pares.push({ entra: de(p.entra), recebe: de(p.recebe), modo: c.modo, direcao: e.medidas[p.entra].direcao, profundidade: c.modo === 'formato' ? c.profundidade : null });
  });
  if (!pares.length) { avisar('Escolha pelo menos um encontro para encaixar.', 'aviso', 5000); return null; }
  const perfil = perfilDoEncaixe();
  const p0 = papeis(an.encontros[quais[0]], s.trocados);
  s.aplicando = true;
  let r;
  try {
    r = await executarPesada('encaixar-pecas', {
      pares, folga: perfil.folga, perfil: perfil.id, chanfro: s.chanfro, montagem: !!an.montagem,
      nome: `${an.pecas[p0.entra].nome} em ${an.pecas[p0.recebe].nome}`,
    }, pares.length === 1 ? 'Encaixando a peça…' : `Fazendo ${pares.length} encaixes…`);
  } finally {
    s.aplicando = false;
  }
  if (!r) return null;
  if (r.erro) {
    avisar(r.erro, 'erro', 0);
    renderizarPainelCorte();
    mostrarEncontros();
    return r;
  }
  // a lista continua aberta, agora mostrando as peças encaixadas
  Object.assign(s, { nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo(), resultado: new Map(quais.map((k, i) => [k, r.info.encontros[i]])) });
  if (s.ver == null) s.ver = quais[r.info.encontros.findIndex((e) => e.feito)];
  renderizarPainelCorte();
  enquadrar(mostrarEncontros());
  avisar(`${r.info.frase} Pronto em ${segundos(r.segundos)} s. Ctrl+Z desfaz.`, 'ok', 9000);
  for (const a of r.info.avisos) avisar(a, 'aviso', 10000);
  return r;
}

/** Muda o tipo ou quanto entra num encontro. */
export function escolherEncontro(k, muda) {
  const s = estado.encontros, e = s.ativo && s.analise.encontros[k];
  if (!e || s.resultado) return;
  s.escolhas.set(`${e.a}-${e.b}`, { ...s.escolhas.get(`${e.a}-${e.b}`), ...muda });
  renderizarPainelCorte();
}

/** "Encaixar peças": mede os encontros (no worker) e mostra a lista. Devolve a análise ou null. */
export async function abrirEncontros() {
  const m = estado.malha;
  if (!m || estado.ocupado) return null;
  if (estado.corte.ativo) sairDoCorte();
  if (estado.auto.ativo) fecharAutomatico({ redesenhar: false });
  if (estado.faixas.ativo) fecharFaixas({ redesenhar: false });
  if (estado.montagem.ver) estado.montagem.ver = false;
  const t0 = performance.now();
  const r = await analisarNoWorker({ tipo: 'encontros' }, 'Procurando onde as peças se encontram…', 'Não consegui medir os encontros');
  if (!r) return null;
  Object.assign(estado.encontros, {
    ativo: true, analise: r, ver: null, trocados: new Set(), escolhas: new Map(), resultado: null,
    nTri: estado.malha.indices.length / 3, ultimo: ultimoPassoDoModelo(),
  });
  if (modoGaveta() && !$('painel-ferramentas').classList.contains('aberto')) paineis.abrir('painel-ferramentas');
  const sec = $('sec-corte');
  if (sec) sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
  renderizarPainelCorte();
  enquadrar(mostrarEncontros());
  const n = r.encontros.length;
  if (n) avisar(`Medido em ${segundos((performance.now() - t0) / 1000)} s: ${n} encontro${n === 1 ? '' : 's'} entre ${r.pecas.length} peças.`, 'ok', 7000);
  return r;
}

export function fecharEncontros({ redesenhar = true } = {}) {
  const s = estado.encontros;
  if (!s.ativo) return;
  const mostrava = s.ver != null || (s.analise && s.analise.montagem);
  Object.assign(s, { ativo: false, analise: null, ver: null, trocados: new Set(), escolhas: new Map(), resultado: null, ultimo: null });
  visualizador.limparMontagem();
  if (!redesenhar) return;
  if (mostrava && estado.malha) visualizador.enquadrar(undefined, { animar: true });
  renderizarPainelCorte();
}

/** Mostra só as duas peças de um encontro (de novo no mesmo: volta a ver todas). */
export function verEncontro(k) {
  const s = estado.encontros;
  if (!s.ativo || !s.analise.encontros[k]) return;
  s.ver = s.ver === k ? null : k;
  renderizarPainelCorte();
  const caixa = mostrarEncontros();
  // no celular a folha cobre a peça: fecha para mostrar (a lista continua lá)
  if (caixa && modoGaveta()) {
    paineis.fechar();
    const e = s.analise.encontros[k], p = papeis(e, s.trocados), nome = (i) => s.analise.pecas[i].nome;
    avisar(`"${nome(p.entra)}" (laranja) entra em "${nome(p.recebe)}" (azul). Para voltar à lista, toque em Ferram.`, 'info', 6000);
  }
  if (caixa) enquadrar(caixa);
  else visualizador.enquadrar(undefined, { animar: true });
}

/** Troca quem entra em quem num encontro. */
export function trocarEncontro(k) {
  const s = estado.encontros, e = s.ativo && s.analise.encontros[k];
  if (!e || s.resultado || !e.medidas[e.a] || !e.medidas[e.b]) return;
  const chave = `${e.a}-${e.b}`;
  if (!s.trocados.delete(chave)) s.trocados.add(chave);
  s.escolhas.delete(chave); // o tipo volta ao aconselhado para o novo lado
  s.ver = k;
  renderizarPainelCorte();
  enquadrar(mostrarEncontros());
}

const enquadrar = (c) => { if (c) visualizador.enquadrarCaixa(c.min, c.max, { animar: true }); };

/** Triângulos da tela de uma peça, no lugar da montagem e afastados de "anda" (mm). */
function solido(peca, volta, anda, caixa) {
  const m = estado.malha, t = estado.tela;
  const P = (t && t.posicoes) || m.posicoes, I = t ? t.indices : m.indices;
  const partes = todasAsPartes(m);
  const alvo = partes.findIndex((x) => x.indiceObjeto === peca.objeto && x.objeto.partes[peca.parte] === x.parte);
  const faixas = t && t.faixas
    ? t.faixas.filter((f, k) => (f.parte ?? k) === alvo)
    : [partes[alvo].parte];
  const T = volta ? volta[peca.objeto] : null;
  let n = 0;
  for (const f of faixas) n += f.numTriangulos;
  const pos = new Float32Array(n * 9);
  let k = 0;
  for (const f of faixas) {
    for (let i = f.primeiroTriangulo * 3; i < (f.primeiroTriangulo + f.numTriangulos) * 3; i++) {
      const v = I[i] * 3;
      for (let e = 0; e < 3; e++) {
        const q = (T ? T.R[e][0] * P[v] + T.R[e][1] * P[v + 1] + T.R[e][2] * P[v + 2] + T.t[e] : P[v + e]) + anda[e];
        pos[k++] = q;
        if (q < caixa.min[e]) caixa.min[e] = q;
        if (q > caixa.max[e]) caixa.max[e] = q;
      }
    }
  }
  return pos;
}

/**
 * Desenha o que vale agora: as duas peças do encontro escolhido, ou o modelo montado
 * (quando ele está espalhado nas placas), ou nada. Devolve a caixa do que mostrou, ou null.
 */
export function mostrarEncontros() {
  const s = estado.encontros;
  if (!s.ativo || !estado.malha) return null;
  const an = s.analise, caixa = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const solidos = [], rotulos = [];
  if (s.ver != null) {
    const e = an.encontros[s.ver], { entra, recebe } = papeis(e, s.trocados), md = e.medidas[entra];
    solidos.push({ pos: solido(an.pecas[recebe], an.volta, [0, 0, 0], caixa), cor: COR_RECEBE });
    const afasta = md.fundo + 3 + 0.08 * Math.hypot(...[0, 1, 2].map((i) => caixa.max[i] - caixa.min[i]));
    solidos.push({ pos: solido(an.pecas[entra], an.volta, md.direcao.map((x) => x * afasta), caixa), cor: COR_ENTRA });
    if (!s.resultado && md.pontoFino && md.areaFina >= 5) rotulos.push({ pos: md.pontoFino, texto: 'fina', fundo: '#C62828', borda: '#ffffff', cor: '#ffffff', tamanho: Math.max(2, 0.08 * Math.hypot(...[0, 1, 2].map((i) => caixa.max[i] - caixa.min[i]))) });
  } else if (an.montagem) {
    an.pecas.forEach((p, i) => solidos.push({ pos: solido(p, an.volta, [0, 0, 0], caixa), cor: corDaParte(i + 1) }));
  } else {
    visualizador.limparMontagem();
    return null;
  }
  visualizador.mostrarMontagem({ solidos, rotulos });
  return caixa;
}

/** Fecha a lista e leva à seção Consertar, no "Tampar as aberturas" (2.9c). */
function irParaTampar() {
  fecharEncontros();
  irParaBloco('aberturas');
}

// --- ligar ------------------------------------------------------------------------

export function ligarEncontros() {
  $('conteudo-corte').addEventListener('click', (e) => {
    const b = e.target.closest('[data-encontros-abrir], [data-encontros-sair], [data-encontros-tampar], [data-encontro-ver], [data-encontro-trocar], [data-encontros-encaixar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.encontrosAbrir !== undefined) abrirEncontros();
    else if (d.encontrosSair !== undefined) fecharEncontros();
    else if (d.encontrosEncaixar !== undefined) encaixar();
    else if (d.encontrosTampar !== undefined) irParaTampar();
    else if (d.encontroVer !== undefined) verEncontro(Number(d.encontroVer));
    else if (d.encontroTrocar !== undefined) trocarEncontro(Number(d.encontroTrocar));
  });
  $('conteudo-corte').addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.encontroModo !== undefined) escolherEncontro(Number(d.encontroModo), { modo: e.target.value });
    else if (d.encontroFundo !== undefined) escolherEncontro(Number(d.encontroFundo), { profundidade: Number(e.target.value) || null });
    else if (d.encontrosChanfro !== undefined) { estado.encontros.chanfro = e.target.checked; }
  });
}
