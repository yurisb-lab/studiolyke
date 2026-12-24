// Seção: girar, tamanho, espelhar, deitar, duplicar, copiar e colar peças.

import { IMPRESSORA } from '../../config.js';
import { caixaDoObjeto } from '../../base/placas.js';
import { translacao, compor as compor3mf, caixaDosObjetos, rotacao, escala, espelho, deitarNaFace, caixaDepoisDe, volumeEArea, estimarGramas, semEscala } from '../../base/pecas.js';
import { calcular } from '../../base/contas.js';
import { limparNome } from '../../base/mesa/renomear.js';
import { MAX_COPIAS } from '../../base/mesa/pecas.js';
import { renderizarPecas, renderizarBarraPecas } from '../../base/ui/painel-pecas.js';
import { todasAsPartes } from '../../base/projeto.js';
import * as sel from '../nucleo/selecao.js';
import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { aplicarOperacao } from './historico.js';
import { executarPesada } from './recortar.js';
import { ligarModoPecas, escolhaValida, escolherPecas, escolherTodas, faixasDaTela, objetoNoPonto, caixaVirtual, posicaoDaEscolha, avisosDaMesa, nomeDaEscolha, transformarEscolha, moverEscolha, definirPosicao, centralizarEscolha, baixarEscolha } from './pecas.js';
import { juntarEscolha, separarEscolha, ocultosNaMalha, esconderEscolha, mostrarTodas, placaDaVista, arrumarPlacas, temTravada } from './organizar.js';
import { objetoDoTriangulo, normalDoTriangulo } from './corte.js';
import { tamanhoNoCorte, refazerCorteNoTamanho } from './encaixes.js';
import { mudarTamanhoDoEncaixe } from './encontros.js';
import { copiadasAgora } from './lembrar-pecas.js';
import { sincronizar } from './abas.js';
import { renderizarPainelCriar, lembrarIgual, copiarPara } from './criar.js';
import { grudarNaGrade } from '../nucleo/arranjo.js';

// --- girar, tamanho, espelhar e deitar (etapa 1.10b) -------------------------------

export const MARGEM_CABER = 2; // mm de folga da borda da mesa ao "Caber na mesa"

/**
 * A mesma transformação "em volta de um ponto" nas duas coordenadas: virtual (como a
 * operação vê, já no espaço da placa) e real (como a tela mostra agora). ponto(c) diz
 * qual ponto da caixa usar (centro, centro de baixo). noChao: a parte de baixo
 * continua na mesma altura (como o Bambu faz ao girar).
 */
export function emVoltaDaEscolha(lista, fazer, ponto, { noChao = true, chao = null } = {}) {
  const m = estado.malha;
  const real = caixaDosObjetos(m, lista);
  const virt = caixaVirtual(lista);
  const dz = virt.min[2] - real.min[2];
  let Treal = fazer(ponto(real));
  let Tvirt = fazer(ponto(virt));
  if (noChao || chao != null) {
    const depois = caixaDepoisDe(m, lista, Treal);
    const alvo = chao != null ? chao - dz : real.min[2];
    const sobe = alvo - depois.min[2];
    Treal = compor3mf(Treal, translacao([0, 0, sobe]));
    Tvirt = compor3mf(Tvirt, translacao([0, 0, sobe]));
  }
  return { Treal, Tvirt, real, virt };
}

export const centroDe = (c) => [0, 1, 2].map((e) => (c.min[e] + c.max[e]) / 2);
export const baseDe = (c) => [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, c.min[2]];

export function girarEscolha(eixo, graus) {
  const lista = escolhaValida();
  const g = Math.round(Number(graus) * 1000) / 1000;
  if (!lista.length || !Number.isFinite(g) || Math.abs(g % 360) < 1e-6) return false;
  const { Tvirt } = emVoltaDaEscolha(lista, (c) => rotacao(eixo, g, c), centroDe);
  return transformarEscolha('girar', { T: Tvirt, extra: { eixo, graus: g } });
}

export function espelharEscolha(eixo) {
  const lista = escolhaValida();
  if (!lista.length) return false;
  const { Tvirt } = emVoltaDaEscolha(lista, (c) => espelho(eixo, c), centroDe);
  return transformarEscolha('espelhar', { T: Tvirt, extra: { eixo } });
}

/** Tamanho: fatores [fx, fy, fz] (1 = igual). Juntas: o conjunto em volta do centro de baixo; senão cada uma. */
export function escalarEscolha(fatores, acao = 'tamanho') {
  const m = estado.malha;
  const lista = escolhaValida();
  const f = fatores.map(Number);
  if (temTravada(lista)) return false;
  if (!m || !lista.length || f.some((x) => !(x > 0) || !Number.isFinite(x))) return false;
  if (f.every((x) => Math.abs(x - 1) < 1e-9)) return false;
  const pequeno = caixaVirtual(lista);
  if ([0, 1, 2].some((e) => (pequeno.max[e] - pequeno.min[e]) * f[e] < 0.1)) {
    avisar('Pequeno demais: a peça ficaria com menos de 0,1 mm.', 'aviso', 4000);
    return false;
  }
  // peças de um corte com conector (2.1c): o corte é refeito no tamanho novo, para os
  // conectores saírem no tamanho certo sem escalar a folga
  const noCorte = tamanhoNoCorte(lista, f);
  if (noCorte && noCorte.refazer) {
    refazerCorteNoTamanho(noCorte.refazer.u, noCorte.refazer.f);
    return 'corte';
  }
  if (noCorte && noCorte.aviso) avisar(noCorte.aviso, 'aviso', 8000);
  // peças encaixadas (2.10c): o encaixe é refeito no tamanho novo, com a mesma folga
  if (mudarTamanhoDoEncaixe(lista, f)) return 'corte';
  const extra = { fatores: f.map((x) => Math.round(x * 1e6) / 1e6) };
  if (estado.pecas.juntas || lista.length === 1) {
    const { Tvirt } = emVoltaDaEscolha(lista, (c) => escala(f, c), baseDe, { noChao: false });
    return transformarEscolha(acao, { T: Tvirt, extra });
  }
  const matrizes = lista.map((io) => emVoltaDaEscolha([io], (c) => escala(f, c), baseDe, { noChao: false }).Tvirt);
  return transformarEscolha(acao, { matrizes, extra });
}

/** Medida da escolha num eixo (mm, campos L/P/A). Com a proporção, as outras acompanham. */
export function definirMedida(eixo, mm) {
  const lista = escolhaValida();
  if (!lista.length || !(mm > 0)) return false;
  const c = caixaVirtual(lista);
  const k = { x: 0, y: 1, z: 2 }[eixo];
  const atual = c.max[k] - c.min[k];
  if (!(atual > 0)) return false;
  const f = mm / atual;
  return escalarEscolha(estado.pecas.proporcao ? [f, f, f] : [0, 1, 2].map((e) => (e === k ? f : 1)));
}

/** 100 %: cada peça volta ao tamanho do arquivo (tira a escala guardada na posição dela, mantém o giro). */
export function tamanhoDoArquivo() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!lista.length) return false;
  // peças de um corte que mudou de tamanho (2.1c): o corte volta ao tamanho de antes
  const noCorte = tamanhoNoCorte(lista, [1, 1, 1]);
  const escala = noCorte && noCorte.refazer && noCorte.refazer.u.passo.params.escala;
  if (escala && Number(escala.fator) > 0 && Math.abs(escala.fator - 1) > 1e-9) {
    refazerCorteNoTamanho(noCorte.refazer.u, 1 / Number(escala.fator));
    return 'corte';
  }
  if (mudarTamanhoDoEncaixe(lista, null)) return 'corte';
  const lineares = lista.map((io) => (m.objetos[io].matriz ? semEscala(m.objetos[io].matriz) : [1, 0, 0, 0, 1, 0, 0, 0, 1]));
  const igual = (L) => L.every((v, k) => Math.abs(v - [1, 0, 0, 0, 1, 0, 0, 0, 1][k]) < 1e-6);
  if (lineares.every(igual)) { avisar('Já está no tamanho do arquivo.', 'info', 2500); return false; }
  const emVolta = (L, c) => {
    const T = [...L, 0, 0, 0];
    const q = [c[0] * L[0] + c[1] * L[3] + c[2] * L[6], c[0] * L[1] + c[1] * L[4] + c[2] * L[7], c[0] * L[2] + c[1] * L[5] + c[2] * L[8]];
    T[9] = c[0] - q[0]; T[10] = c[1] - q[1]; T[11] = c[2] - q[2];
    return T;
  };
  const matrizes = lista.map((io, k) => emVoltaDaEscolha([io], (c) => emVolta(lineares[k], c), baseDe, { noChao: false }).Tvirt);
  return transformarEscolha('tamanho', { matrizes, extra: { fatores: [1, 1, 1], arquivo: true } });
}

/** Fator para caber na mesa da impressora (≤ 1), ou 1 se já cabe. */
export function fatorParaCaber(c) {
  const t = [0, 1, 2].map((e) => c.max[e] - c.min[e]);
  return Math.min(1, (IMPRESSORA.mesaX - 2 * MARGEM_CABER) / t[0], (IMPRESSORA.mesaY - 2 * MARGEM_CABER) / t[1], IMPRESSORA.alturaMax / t[2]);
}

export function caberNaMesa() {
  const lista = escolhaValida();
  if (!lista.length) return false;
  const c = caixaVirtual(lista);
  const f = fatorParaCaber(c);
  if (f >= 1 - 1e-9) {
    avisar('Já cabe na mesa.', 'info', 2500);
    return false;
  }
  const juntas = estado.pecas.juntas;
  estado.pecas.juntas = true; // caber é sempre o conjunto
  const ok = escalarEscolha([f, f, f], 'caber');
  estado.pecas.juntas = juntas;
  if (ok === true) {
    // e vai para o centro da placa (o corte refeito já arruma as peças sozinho), para não sobrar pedaço para fora
    const p = posicaoDaEscolha();
    if (p) moverEscolha([IMPRESSORA.mesaX / 2 - p.x, IMPRESSORA.mesaY / 2 - p.y, 0], 'centralizar');
  }
  return ok;
}

/** Deitar pela face: a face embaixo do ponteiro vira para baixo e a peça fica apoiada na mesa. */
export function deitarNoPonto(x, y) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  const { origem, direcao } = visualizador.raio(x, y);
  const a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (!a) return false;
  const io = objetoDoTriangulo(a.triangulo);
  if (io == null) return false;
  const n = normalDoTriangulo(a.triangulo);
  escolherPecas([io]);
  const { Tvirt } = emVoltaDaEscolha([io], (c) => deitarNaFace(n, c), centroDe, { chao: 0 });
  return transformarEscolha('deitar', { T: Tvirt, objetos: [io] });
}

export function ligarDeitar(sim = !estado.pecas.deitar) {
  if (sim && !estado.pecas.ativo) ligarModoPecas(true);
  estado.pecas.deitar = !!sim;
  renderizarPainelPecas();
}

export function ligarArgolas(sim = !estado.pecas.argolas) {
  if (sim && !estado.pecas.ativo) ligarModoPecas(true);
  estado.pecas.argolas = !!sim;
  mostrarPecasNaTela();
  renderizarPainelPecas();
}

/** Gramas estimados da escolha (guardados até o modelo ou a escolha mudar). */
export function gramasDaEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length) return null;
  const chave = `${estado.historico.versao}|${estado.historico.posicao}|${m.indices.length}|${lista.join(',')}`;
  const g = estado.pecas.gramas;
  if (g && g.chave === chave && g.malha === m) return g;
  const { volume, area } = volumeEArea(m, lista);
  estado.pecas.gramas = { chave, malha: m, volume, area, gramas: estimarGramas(volume, area) };
  return estado.pecas.gramas;
}

/** Prévia ao vivo (régua de giro e de tamanho): guarda a tela das peças escolhidas. */
export let previaRegua = null;
export let baseRegua = null; // medidas tiradas antes da prévia
export function previaDaEscolha() {
  if (previaRegua) return previaRegua;
  const m = estado.malha;
  const partes = todasAsPartes(m);
  const dentro = new Set(estado.pecas.escolhidas);
  const daEscolha = (f, k) => { const pt = partes[f.parte ?? k]; return pt && dentro.has(pt.indiceObjeto); };
  const faixas = (faixasDaTela() || []).filter(daEscolha);
  const det = estado.tela && estado.tela.detalhe ? estado.tela.detalhe.faixas.filter(daEscolha) : [];
  previaRegua = visualizador.prepararPrevia(faixas, det);
  return previaRegua;
}
export function soltarPreviaRegua() {
  if (previaRegua) visualizador.restaurarPrevia(previaRegua);
  previaRegua = null;
  baseRegua = null;
}

/** Mostra na tela a transformação T (coordenadas da tela), mantendo a parte de baixo no lugar. */
export function mostrarPrevia(previa, T, zAntes = null) {
  const z = visualizador.aplicarPrevia(previa, T);
  if (zAntes != null && Number.isFinite(z) && Math.abs(z - zAntes) > 1e-6) visualizador.aplicarPrevia(previa, compor3mf(T, translacao([0, 0, zAntes - z])));
}

export async function duplicarEscolha(copias = estado.pecas.copias, objetos = null) {
  const m = estado.malha;
  const lista = objetos || escolhaValida();
  if (!m || !lista.length || estado.ocupado) return null;
  const n = Math.min(MAX_COPIAS, Math.max(1, Math.round(copias) || 1));
  const fonte = [...lista];
  const antes = m.objetos.length;
  const r = await executarPesada('pecas', { acao: 'duplicar', objetos: [...lista], copias: n, nome: nomeDaEscolha(lista) }, 'Duplicando…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para duplicar: ${r.erro}`, 'erro', 8000);
    return r;
  }
  // as cópias ficam escolhidas (prontas para arrastar)
  const depois = estado.malha.objetos.length;
  estado.pecas.escolhidas = Array.from({ length: depois - antes }, (_, i) => antes + i);
  if (n === 1) lembrarIgual(fonte, estado.pecas.escolhidas);
  if (!estado.pecas.ativo) ligarModoPecas(true);
  mostrarPecasNaTela();
  renderizarPainelPecas();
  for (const a of r.info.avisos || []) avisar(a, 'info', 5000);
  avisar(`${depois - antes === 1 ? 'Uma cópia pronta' : `${depois - antes} cópias prontas`}.`, 'ok', 2500);
  return r;
}

export async function excluirEscolha() {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || !lista.length || estado.ocupado) return null;
  if (temTravada(lista)) return null;
  const nome = nomeDaEscolha(lista);
  const r = await executarPesada('pecas', { acao: 'excluir', objetos: [...lista], nome }, 'Excluindo…');
  if (!r) return null;
  if (r.erro) {
    avisar(`Não deu para excluir: ${r.erro}`, 'erro', 8000);
    return r;
  }
  estado.pecas.escolhidas = [];
  mostrarPecasNaTela();
  renderizarPainelPecas();
  avisar(`${nome[0].toUpperCase()}${nome.slice(1)} excluída${lista.length > 1 ? 's' : ''}. Ctrl+Z (ou Desfazer) traz de volta.`, 'ok', 3500);
  return r;
}

export function copiarEscolha() {
  const lista = escolhaValida();
  if (!lista.length) return false;
  estado.pecas.copiadas = { uids: lista.map((io) => estado.malha.objetos[io].uid) };
  avisar(`${lista.length === 1 ? 'Peça copiada' : `${lista.length} peças copiadas`}. Ctrl+V (ou Colar) cola.`, 'ok', 2500);
  renderizarPainelPecas();
  return true;
}

export function podeColar() {
  return !!copiadasAgora();
}

export function colarPecas() {
  const lista = copiadasAgora();
  if (!lista) avisar('Copie uma peça primeiro (Ctrl+C).', 'info', 2500);
  return lista ? duplicarEscolha(1, lista) : null;
}

export function renomearEscolha(nome) {
  const m = estado.malha;
  const lista = escolhaValida();
  if (!m || lista.length !== 1) return false;
  const limpo = limparNome(nome);
  const io = lista[0];
  if (!limpo || limpo === m.objetos[io].nome) return false;
  try {
    aplicarOperacao('renomear', { objeto: io, nome: limpo, antes: m.objetos[io].nome });
  } catch (erro) {
    avisar(erro.message, 'aviso', 5000);
    return false;
  }
  return true;
}

/** Caixas na tela: as escolhidas (laranja) e, no modo Peças, as que saem da mesa (vermelho). */
export function mostrarPecasNaTela() {
  const m = estado.malha;
  if (!m) { visualizador.limparCaixasPecas(); return; }
  const lista = escolhaValida();
  const fora = new Set();
  if (estado.pecas.ativo) for (const a of avisosDaMesa()) if (a.tipo === 'fora' || a.tipo === 'alta') fora.add(a.objeto);
  const caixas = [];
  for (const io of lista) caixas.push({ ...caixaDoObjeto(m, io), aviso: fora.has(io) });
  if (estado.pecas.ativo) for (const io of fora) if (!lista.includes(io)) caixas.push({ ...caixaDoObjeto(m, io), aviso: true });
  if (caixas.length) visualizador.mostrarCaixasPecas(caixas);
  else visualizador.limparCaixasPecas();
  if (estado.pecas.ativo && estado.pecas.argolas && lista.length) {
    const c = caixaDosObjetos(m, lista);
    const t = [0, 1, 2].map((e) => c.max[e] - c.min[e]);
    visualizador.mostrarArgolas(centroDe(c), Math.max(4, Math.hypot(...t) * 0.55));
  } else visualizador.limparArgolas();
}

export function dadosPecas() {
  const m = estado.malha;
  const lista = escolhaValida();
  const pos = m && lista.length ? posicaoDaEscolha() : null;
  return {
    temModelo: !!m,
    ativo: estado.pecas.ativo,
    somar: estado.pecas.somar,
    escolhidas: m ? lista.map((io) => ({ io, nome: m.objetos[io].nome })) : [],
    total: m ? m.objetos.length : 0,
    caixa: pos ? pos.caixa : null,
    posicao: pos,
    passo: estado.pecas.passo,
    copias: estado.pecas.copias,
    avisos: m ? avisosDaMesa() : [],
    podeColar: podeColar(),
    giroEixo: estado.pecas.giroEixo,
    graus: estado.pecas.graus,
    argolas: estado.pecas.argolas,
    deitar: estado.pecas.deitar,
    proporcao: estado.pecas.proporcao,
    juntas: estado.pecas.juntas,
    gramas: m && lista.length ? gramasDaEscolha() : null,
    ocultos: estado.ocultos.size,
    grandeDemais: pos && fatorParaCaber(pos.caixa) < 1 - 1e-9
      ? `Com esse tamanho (${[0, 1, 2].map((e) => (pos.caixa.max[e] - pos.caixa.min[e]).toLocaleString('pt-BR', { maximumFractionDigits: 1 })).join(' × ')} mm), passa da mesa da ${IMPRESSORA.nome.replace('Bambu Lab ', '')} (${IMPRESSORA.mesaX} × ${IMPRESSORA.mesaY} × ${IMPRESSORA.alturaMax} mm).`
      : '',
  };
}

export function renderizarPainelPecas() {
  sincronizar();
  const el = $('conteudo-pecas');
  const d = dadosPecas();
  // não redesenha enquanto a pessoa digita num campo do painel
  const foco = document.activeElement;
  if (!(el.contains(foco) && foco.tagName === 'INPUT' && (foco.type === 'number' || foco.type === 'text'))) renderizarPecas(el, d);
  renderizarBarraPecas($('barra-pecas'), d);
  renderizarPainelCriar();
}

export function ligarPecas() {
  const el = $('conteudo-pecas');
  const barra = $('barra-pecas');
  const clique = (e) => {
    const b = e.target.closest('[data-pecas-modo], [data-pecas-todas], [data-pecas-nenhuma], [data-pecas-somar], [data-pecas-mover], [data-pecas-passo], [data-pecas-centralizar], [data-pecas-baixar], [data-pecas-duplicar], [data-pecas-copiar], [data-pecas-colar], [data-pecas-excluir], [data-pecas-giro-eixo], [data-pecas-girar], [data-pecas-escala], [data-pecas-caber], [data-pecas-deitar], [data-pecas-espelhar], [data-pecas-juntas], [data-pecas-juntar], [data-pecas-separar], [data-pecas-esconder], [data-pecas-mostrar], [data-pecas-arrumar]');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.pecasModo !== undefined) {
      if (!estado.pecas.ativo && modoGaveta()) paineis.fechar();
      ligarModoPecas(!estado.pecas.ativo);
    } else if (d.pecasTodas !== undefined) escolherTodas();
    else if (d.pecasNenhuma !== undefined) escolherPecas([]);
    else if (d.pecasSomar !== undefined) { estado.pecas.somar = !estado.pecas.somar; renderizarPainelPecas(); }
    else if (d.pecasMover) {
      const [dx, dy] = d.pecasMover.split(',').map(Number);
      const passo = e.shiftKey ? 0.1 : estado.pecas.passo;
      moverEscolha([dx * passo, dy * passo, 0]);
    } else if (d.pecasPasso) { estado.pecas.passo = Number(d.pecasPasso); renderizarPainelPecas(); }
    else if (d.pecasCentralizar !== undefined) centralizarEscolha();
    else if (d.pecasBaixar !== undefined) baixarEscolha();
    else if (d.pecasDuplicar !== undefined) duplicarEscolha();
    else if (d.pecasCopiar !== undefined) copiarEscolha();
    else if (d.pecasColar !== undefined) colarPecas();
    else if (d.pecasExcluir !== undefined) excluirEscolha();
    else if (d.pecasGiroEixo) { estado.pecas.giroEixo = d.pecasGiroEixo; renderizarPainelPecas(); }
    else if (d.pecasGirar) {
      const eixo = b.closest('#barra-pecas') ? 'z' : estado.pecas.giroEixo;
      const g = d.pecasGirar === 'campo' ? estado.pecas.graus : Number(d.pecasGirar);
      girarEscolha(eixo, g);
    } else if (d.pecasEscala) {
      const v = Number(d.pecasEscala);
      if (v === 100) tamanhoDoArquivo();
      else escalarEscolha([v / 100, v / 100, v / 100]);
    } else if (d.pecasCaber !== undefined) caberNaMesa();
    else if (d.pecasDeitar !== undefined) {
      if (!estado.pecas.deitar && modoGaveta()) paineis.fechar();
      ligarDeitar();
    } else if (d.pecasEspelhar) espelharEscolha(d.pecasEspelhar);
    else if (d.pecasJuntas) { estado.pecas.juntas = d.pecasJuntas === 'juntas'; renderizarPainelPecas(); }
    else if (d.pecasJuntar !== undefined) juntarEscolha();
    else if (d.pecasSeparar !== undefined) separarEscolha();
    else if (d.pecasEsconder !== undefined) esconderEscolha();
    else if (d.pecasMostrar !== undefined) mostrarTodas();
    else if (d.pecasArrumar !== undefined) arrumarPlacas(d.pecasArrumar === 'todas' ? null : placaDaVista());
  };
  el.addEventListener('click', clique);
  barra.addEventListener('click', clique);
  el.addEventListener('change', (e) => {
    const id = e.target.id, v = calcular(e.target.value);
    if (id === 'pecas-x' || id === 'pecas-y' || id === 'pecas-z') {
      e.target.blur();
      if (!definirPosicao(id.slice(-1), v)) renderizarPainelPecas();
    } else if (id === 'pecas-copias') estado.pecas.copias = Math.min(MAX_COPIAS, Math.max(1, Math.round(v) || 1));
    else if (id === 'pecas-graus') estado.pecas.graus = Number.isFinite(v) ? v : estado.pecas.graus;
    else if (id === 'pecas-giro') {
      soltarPreviaRegua();
      if (v) girarEscolha(estado.pecas.giroEixo, v);
      else renderizarPainelPecas();
    } else if (id === 'pecas-escala') {
      soltarPreviaRegua();
      if (v && v !== 100) escalarEscolha([v / 100, v / 100, v / 100]);
      else renderizarPainelPecas();
    } else if (id === 'pecas-pct') {
      e.target.blur();
      if (!(v > 0 && escalarEscolha([v / 100, v / 100, v / 100]))) renderizarPainelPecas();
    } else if (/^pecas-mm-[xyz]$/.test(id)) {
      e.target.blur();
      if (!definirMedida(id.slice(-1), v)) renderizarPainelPecas();
    } else if (id === 'pecas-proporcao') estado.pecas.proporcao = e.target.checked;
    else if (id === 'pecas-argolas') ligarArgolas(e.target.checked);
    else if (id === 'pecas-somar') { estado.pecas.somar = e.target.checked; renderizarPainelPecas(); }
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && /^pecas-([xyz]|mm-[xyz]|pct|graus)$/.test(e.target.id)) e.target.blur(); // o "change" faz o resto
  });
  // réguas de giro e de tamanho: prévia ao vivo (a operação vem ao soltar).
  // As medidas são tiradas ANTES da prévia: a tela pode usar as posições da própria malha.
  el.addEventListener('input', (e) => {
    const id = e.target.id, v = Number(e.target.value);
    if (id !== 'pecas-giro' && id !== 'pecas-escala') return;
    const lista = escolhaValida();
    if (!lista.length) return;
    if (!previaRegua) {
      const real = caixaDosObjetos(estado.malha, lista);
      baseRegua = { real, virt: caixaVirtual(lista), gramas: gramasDaEscolha() };
    }
    const b = baseRegua;
    if (id === 'pecas-giro') {
      $('pecas-giro-valor').textContent = `${v}°`;
      mostrarPrevia(previaDaEscolha(), rotacao(estado.pecas.giroEixo, v, centroDe(b.real)), b.real.min[2]);
    } else {
      $('pecas-escala-valor').textContent = `${v} %`;
      const f = v / 100;
      const gr = b.gramas;
      const novo = gr ? estimarGramas(gr.volume * f ** 3, gr.area * f ** 2) : 0;
      const t = [0, 1, 2].map((k) => (b.virt.max[k] - b.virt.min[k]) * f);
      const passa = t[0] > IMPRESSORA.mesaX || t[1] > IMPRESSORA.mesaY || t[2] > IMPRESSORA.alturaMax;
      const el2 = $('pecas-escala-gramas');
      el2.textContent = `${t.map((x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 0 })).join(' × ')} mm · ≈ ${novo < 10 ? novo.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : Math.round(novo).toLocaleString('pt-BR')} g${passa ? ' · passa da mesa!' : ''}`;
      el2.classList.toggle('perigo', passa);
      mostrarPrevia(previaDaEscolha(), escala([f, f, f], baseDe(b.real)));
    }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const campo = $('pecas-nome');
    if (!campo) return;
    campo.blur();
    if (!renomearEscolha(campo.value)) renderizarPainelPecas();
  });

  // Na área 3D, no modo Peças (mouse, dedo ou S Pen):
  //   arrastar a peça: ela anda no plano da altura tocada;
  //   arrastar uma argola: gira em volta daquele eixo (de 15 em 15°; Shift = livre);
  //   um dedo na peça + o segundo dedo torcendo: gira na mesa (eixo Z);
  //   "Deitar pela face" ligado: o toque escolhe a face que vai para baixo.
  const area = $('area-3d');
  const canvas = visualizador.renderer.domElement;
  let arrasto = null;
  const previaDoArrasto = () => {
    const m = estado.malha;
    const partes = todasAsPartes(m);
    const dentro = new Set(estado.pecas.escolhidas);
    const daEscolha = (f, k) => { const pt = partes[f.parte ?? k]; return pt && dentro.has(pt.indiceObjeto); };
    const faixas = (faixasDaTela() || []).filter(daEscolha);
    const det = estado.tela && estado.tela.detalhe ? estado.tela.detalhe.faixas.filter(daEscolha) : [];
    return visualizador.prepararPrevia(faixas, det);
  };
  const cancelar = () => {
    if (!arrasto) return;
    visualizador.restaurarPrevia(arrasto.previa);
    arrasto = null;
    visualizador.controles.enabled = true;
  };
  /** O ponto da tela está perto (px) da caixa da escolha na tela? */
  const pertoDaEscolha = (x, y, folga) => {
    const lista = escolhaValida();
    if (!lista.length) return false;
    const c = caixaDosObjetos(estado.malha, lista);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const q = visualizador.pontoParaTela([k & 1 ? c.max[0] : c.min[0], k & 2 ? c.max[1] : c.min[1], k & 4 ? c.max[2] : c.min[2]]);
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
    }
    return x >= x0 - folga && x <= x1 + folga && y >= y0 - folga && y <= y1 + folga;
  };
  const anguloTela = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const voltaGraus = (r) => {
    let g = (r * 180) / Math.PI;
    while (g > 180) g -= 360;
    while (g < -180) g += 360;
    return g;
  };
  area.addEventListener('pointerdown', (e) => {
    const p = estado.pecas;
    if (arrasto && e.pointerId !== arrasto.id) {
      // segundo dedo: com o primeiro arrastando uma peça e este perto dela, torcer gira na mesa
      if (arrasto.tipo === 'mover' && e.pointerType === 'touch' && pertoDaEscolha(e.clientX, e.clientY, 60)) {
        visualizador.restaurarPrevia(arrasto.previa);
        const um = arrasto.ultimo || [arrasto.x, arrasto.y];
        const lista = escolhaValida();
        const real = caixaDosObjetos(estado.malha, lista);
        arrasto = {
          tipo: 'torcer', id: arrasto.id, id2: e.pointerId, p1: um, p2: [e.clientX, e.clientY],
          a0: anguloTela(um, [e.clientX, e.clientY]), graus: 0, previa: previaDoArrasto(), centro: centroDe(real), zAntes: real.min[2],
        };
        return;
      }
      cancelar(); // senão: pinça e dois dedos mexem na vista
      return;
    }
    if (estado.criar.armada || estado.criar.tocar) return; // forma na mão (aba Criar): arrastar gira a vista e o toque põe a forma
    if (!p.ativo || !estado.malha || estado.ocupado || e.target !== canvas || e.button !== 0 || !e.isPrimary || e.ctrlKey || e.metaKey) return;
    // argola de girar
    const eixo = p.argolas ? visualizador.pegarArgola(e.clientX, e.clientY, e.pointerType === 'touch' ? 22 : 12) : null;
    if (eixo) {
      const lista = escolhaValida();
      const real = caixaDosObjetos(estado.malha, lista);
      const centro = centroDe(real);
      const ct = visualizador.pontoParaTela(centro);
      p.pressionou = performance.now();
      arrasto = { tipo: 'argola', id: e.pointerId, eixo, centro, ct, a0: anguloTela(ct, [e.clientX, e.clientY]), graus: 0, previa: previaDoArrasto(), zAntes: real.min[2], lado: visualizador.ladoDoEixo(eixo) };
      visualizador.controles.enabled = false;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
      return;
    }
    // deitar pela face
    if (p.deitar) {
      if (!objetoNoPonto(e.clientX, e.clientY)) return;
      p.pressionou = performance.now();
      deitarNoPonto(e.clientX, e.clientY);
      visualizador.controles.enabled = false;
      arrasto = { tipo: 'so', id: e.pointerId };
      return;
    }
    const acerto = objetoNoPonto(e.clientX, e.clientY);
    if (!acerto || acerto.objeto == null) return;
    p.pressionou = performance.now();
    const io = acerto.objeto;
    const lista = escolhaValida();
    const somar = p.somar || e.shiftKey;
    if (somar && lista.includes(io)) {
      // tirar da escolha (sem arrastar)
      escolherPecas(lista.filter((x) => x !== io));
      visualizador.controles.enabled = false;
      arrasto = { tipo: 'so', id: e.pointerId };
      return;
    }
    if (!lista.includes(io)) escolherPecas(somar ? [...lista, io] : [io]);
    arrasto = { tipo: 'mover', id: e.pointerId, x: e.clientX, y: e.clientY, altura: acerto.ponto[2], inicio: null, previa: null, d: [0, 0], copia: e.altKey }; // Alt: a cópia é que vai
    visualizador.controles.enabled = false;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* sem captura */ }
  }, true);
  area.addEventListener('pointermove', (e) => {
    if (!arrasto || arrasto.tipo === 'so') return;
    const a = arrasto;
    if (a.tipo === 'torcer') {
      if (e.pointerId === a.id) a.p1 = [e.clientX, e.clientY];
      else if (e.pointerId === a.id2) a.p2 = [e.clientX, e.clientY];
      else return;
      const bruto = voltaGraus(anguloTela(a.p1, a.p2) - a.a0) * -visualizador.ladoDoEixo('z');
      a.graus = Math.round(bruto / 5) * 5;
      mostrarPrevia(a.previa, rotacao('z', a.graus, a.centro), a.zAntes);
      estado.pecas.pressionou = performance.now();
      return;
    }
    if (e.pointerId !== a.id) return;
    if (a.tipo === 'argola') {
      const bruto = voltaGraus(anguloTela(a.ct, [e.clientX, e.clientY]) - a.a0) * -a.lado;
      a.graus = e.shiftKey ? Math.round(bruto) : Math.round(bruto / 15) * 15;
      mostrarPrevia(a.previa, rotacao(a.eixo, a.graus, a.centro), a.zAntes);
      estado.pecas.pressionou = performance.now();
      return;
    }
    a.ultimo = [e.clientX, e.clientY];
    if (!a.inicio) {
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) < 4) return;
      a.inicio = visualizador.pontoNoChao(a.x, a.y, a.altura);
      if (!a.inicio) return;
      a.previa = previaDoArrasto();
    }
    const q = visualizador.pontoNoChao(e.clientX, e.clientY, a.altura);
    if (!q) return;
    if (!a.meio) { const o = posicaoDaEscolha(); a.meio = [o.x, o.y]; }
    a.d = grudarNaGrade(a.meio, [q[0] - a.inicio[0], q[1] - a.inicio[1]], estado.criar.grade);
    visualizador.aplicarPrevia(a.previa, translacao([a.d[0], a.d[1], 0]));
    estado.pecas.pressionou = performance.now();
  }, true);
  const soltar = (e) => {
    if (!arrasto || (e.pointerId !== arrasto.id && e.pointerId !== arrasto.id2)) return;
    const a = arrasto;
    arrasto = null;
    visualizador.controles.enabled = true;
    estado.pecas.pressionou = performance.now();
    if (a.tipo === 'so') return;
    visualizador.restaurarPrevia(a.previa);
    if (e.type !== 'pointerup') return;
    if (a.tipo === 'argola' || a.tipo === 'torcer') {
      if (a.graus) girarEscolha(a.tipo === 'torcer' ? 'z' : a.eixo, a.graus);
    } else if (a.inicio && (Math.abs(a.d[0]) >= 0.05 || Math.abs(a.d[1]) >= 0.05)) {
      const d = [Math.round(a.d[0] * 100) / 100, Math.round(a.d[1] * 100) / 100, 0];
      if (a.copia) copiarPara(translacao(d));
      else moverEscolha(d);
    }
  };
  area.addEventListener('pointerup', soltar, true);
  area.addEventListener('pointercancel', soltar, true);
}
