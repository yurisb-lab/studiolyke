// Seção: textura em relevo (fase 5). O desenho aparece na peça na hora (só a luz, sem peso); ao
// aplicar, a peça guarda a receita, e o relevo de verdade nasce no arquivo exportado.

import { avisar, modoGaveta } from '../../base/ui/paineis.js';
import { corDoFilamento, rotuloFilamento, filamentoDaParte, numFilamentos } from '../../base/projeto.js';
import { nomeSeguro } from '../../base/ui/baixar.js';
import * as sel from '../nucleo/selecao.js';
import { normalEmVolta } from '../nucleo/superficie.js';
import { PADROES, fotoEmRelevo } from '../nucleo/padroes-textura.js';
import { finezas, marcasDaMalha } from '../nucleo/textura.js';
import { TEXTURA } from '../padroes.js';
import { htmlTextura, htmlBarraTextura, nomesDasCamadas } from '../ui/painel-textura.js';
import { $, estado, visualizador, paineis } from '../estado.js';
import { objetoDoTriangulo, renderizarPainelCorte } from './corte.js';
import { executarPesada, segundos } from './recortar.js';
import { ultimoPassoDoModelo } from './faixas.js';
import { ocultosNaMalha } from './organizar.js';
import { escolhaValida } from './pecas.js';
import { editarPasso } from './historico.js';
import { abrirArquivo } from './abrir.js';
import { desenharTexturas } from './textura-tela.js';
import { mostrarFerramenta, soltarModos, fecharAnalises } from './abas.js';

let op = null; // js/oficina/ops/textura.js, baixado ao abrir o painel

/** O painel ainda vale? Se o modelo mudou, ele se ajusta à peça de agora. */
export function texturaValida() {
  const s = estado.textura, m = estado.malha;
  if (!s.ativo) return false;
  if (!m && estado.ocupado) return true;
  if (!m) { fecharTextura({ redesenhar: false }); return false; }
  if (s.aplicando || (m.indices.length === s.nInd && ultimoPassoDoModelo() === s.ultimo)) return true;
  if (s.editando != null) { fecharTextura({ redesenhar: false }); return false; }
  comecar();
  verTextura();
  return true;
}

const pecasDaMesa = () => estado.malha.objetos.map((o, i) => [i, o.nome]).filter(([i]) => !estado.malha.objetos[i].pino);
const objetos = () => (estado.textura.objeto < 0 ? pecasDaMesa().map(([i]) => i) : [estado.textura.objeto]);
const nomeDaEscolha = (lista) => (lista.length === 1 ? estado.malha.objetos[lista[0]].nome : `${lista.length} peças`);

function contarMarcados() {
  const mascara = estado.sel.mascara, n = estado.malha.indices.length / 3;
  return mascara && mascara.length === n ? mascara.reduce((a, x) => a + (x ? 1 : 0), 0) : 0;
}

function comecar() {
  const s = estado.textura, m = estado.malha, escolha = escolhaValida().filter((io) => !m.objetos[io].pino), pecas = pecasDaMesa(), marcados = contarMarcados();
  Object.assign(s, { objeto: escolha.length === 1 ? escolha[0] : pecas.length === 1 ? pecas[0][0] : -1, parte: 0, marcados, adesivo: null, aviso: '', nInd: m.indices.length, ultimo: ultimoPassoDoModelo(), conta: null, medidas: null });
  if (marcados) s.onde = 'marcado';
  else if (s.onde === 'marcado') s.onde = 'tudo';
  const cores = coresDaPeca();
  if (!cores.includes(s.filamento)) s.filamento = cores[0] || 1;
}

/** Os filamentos que aparecem nas peças escolhidas. */
function coresDaPeca() {
  const m = estado.malha, r = new Set(), resumo = m.pinturaCor && m.pinturaCor.resumo;
  for (const io of objetos()) for (const p of m.objetos[io].partes) r.add(filamentoDaParte(p, m.objetos[io]));
  if (resumo && resumo.estados) for (const e of resumo.estados) { const n = Number(typeof e === 'object' ? e.estado : e); if (n > 0) r.add(n); }
  return [...r].filter((n) => n > 0).sort((a, b) => a - b);
}

export function renderizarTextura(el) {
  const m = estado.malha, s = estado.textura;
  if (!m) return;
  const marcas = marcasDaMalha(m), o = s.objeto >= 0 ? m.objetos[s.objeto] : null;
  let tem = false;
  if (marcas) for (const io of objetos()) { const x = m.objetos[io]; for (let t = x.primeiroTriangulo; t < x.primeiroTriangulo + x.numTriangulos && !tem; t++) tem = marcas[t] > 0; }
  const fils = coresDaPeca();
  el.innerHTML = htmlTextura({
    t: s, pecas: pecasDaMesa(), partes: o ? o.partes.map((p, i) => [i, p.nome || `Parte ${i + 1}`]).filter(([i]) => !o.partes[i].subtipo || o.partes[i].subtipo === 'normal_part') : [], tem,
    filamentos: (fils.length ? fils : Array.from({ length: Math.min(4, numFilamentos(m)) }, (_, i) => i + 1)).map((n) => ({ n, rotulo: rotuloFilamento(m, n), cor: corDoFilamento(m, n) })),
    finas: finezas({ ...s, adesivo: s.adesivo || { largura: s.largura } }, TEXTURA.bico),
  });
}

export function renderizarBarraTextura(el) {
  el.hidden = !modoGaveta();
  if (!el.hidden) el.innerHTML = htmlBarraTextura(estado.textura);
}

export function abrirTextura() {
  const s = estado.textura;
  if (!estado.malha || !estado.malha.objetos.length || estado.ocupado) return false;
  if (s.ativo && s.editando == null) return true;
  soltarModos();
  fecharAnalises('textura', { redesenhar: false });
  Object.assign(s, { ativo: true, aplicando: false, editando: null });
  comecar();
  renderizarPainelCorte();
  verTextura();
  return true;
}

export function fecharTextura({ redesenhar = true } = {}) {
  const s = estado.textura;
  if (!s.ativo) return;
  Object.assign(s, { ativo: false, previa: null, editando: null, aviso: '', adesivo: null, marcados: 0, guardada: null, conta: null, medidas: null, nInd: -1, ultimo: null });
  if (estado.malha) desenharTexturas();
  if (redesenhar) renderizarPainelCorte();
}

function receita() {
  const s = estado.textura, adesivo = s.projecao === 'adesivo';
  return {
    camadas: s.camadas.map((c) => ({ ...c })), fundo: s.fundo, sentido: s.sentido, projecao: s.projecao, lado: s.lado, semSuporte: s.semSuporte,
    onde: adesivo ? 'tudo' : s.onde, parte: s.parte, filamento: s.filamento, olha: s.olha,
    ...(adesivo && s.adesivo ? { adesivo: { ...s.adesivo, giro: s.giroDoAdesivo, largura: s.largura } } : {}),
  };
}

/** Desenha na peça o que o painel está montando. Devolve quantos triângulos da tela levaram. */
export async function verTextura() {
  const s = estado.textura;
  if (!s.ativo) return 0;
  if (!op) { try { op = await import('../ops/textura.js'); } catch { avisar('Não consegui carregar a textura. Confira a internet e tente de novo.', 'erro', 6000); return 0; } }
  const m = estado.malha;
  if (!s.ativo || !m) return 0;
  const p = op.paramsDaTextura(receita());
  if (!p.camadas.length || (p.projecao === 'adesivo' && !p.adesivo)) { s.previa = null; desenharTexturas(); return 0; }
  const mascara = s.guardada ? sel.expandir(s.guardada, m.indices.length / 3) : estado.sel.mascara;
  const pedido = { ...p, objetos: objetos(), mascara: p.onde === 'marcado' ? mascara || new Uint8Array(m.indices.length / 3) : null };
  // onde ela vai só muda com estas escolhas: o resto do painel reaproveita a conta
  const chave = JSON.stringify([pedido.objetos, p.onde, p.parte, p.filamento, p.olha, p.adesivo, p.projecao === 'adesivo' && p.camadas[0].padrao, s.vezDaSelecao, m.indices.length, ultimoPassoDoModelo()]);
  if (!s.conta || s.conta.chave !== chave) s.conta = { chave, vai: op.ondeVai(m, pedido), medidas: new Map() };
  const cadastros = new Map();
  for (const io of pedido.objetos) {
    const o = m.objetos[io];
    let tem = false;
    for (let t = o.primeiroTriangulo; t < o.primeiroTriangulo + o.numTriangulos && !tem; t++) tem = s.conta.vai[t] === 1;
    if (!tem) continue;
    const c = op.cadastroDaTextura(m, o, s.conta.vai, p, s.conta.medidas.get(io));
    s.conta.medidas.set(io, { meio: c.meio, raio: c.raio });
    cadastros.set(io, c);
  }
  s.previa = { vai: s.conta.vai, cadastros };
  return desenharTexturas();
}

/** Muda uma opção do painel. camada: o que muda no desenho em uso. */
export async function mudarTextura(novo = {}, camada = null) {
  const s = estado.textura;
  if (!s.ativo || estado.ocupado) return;
  Object.assign(s, novo, { aviso: '' });
  if (camada) {
    const c = s.camadas[s.atual];
    if (camada.padrao && camada.padrao !== c.padrao) {
      const d = PADROES[camada.padrao];
      c.tamanho = d.tamanho;
      if (!s.atual) s.fundo = d.fundo;
      delete c.foto;
    }
    Object.assign(c, camada);
    const [a, b] = PADROES[c.padrao].limites;
    c.tamanho = Math.min(b, Math.max(a, Number(c.tamanho) || PADROES[c.padrao].tamanho));
    c.giro = Math.round(Math.min(180, Math.max(-180, Number(c.giro) || 0)));
  }
  s.fundo = Math.round(Math.min(TEXTURA.fundos[1], Math.max(TEXTURA.fundos[0], Number(s.fundo) || 0.5)) * 100) / 100;
  s.largura = Math.min(250, Math.max(5, Number(s.largura) || 40));
  s.giroDoAdesivo = Math.round(Math.min(180, Math.max(-180, Number(s.giroDoAdesivo) || 0)));
  if (novo.objeto !== undefined) { s.parte = 0; s.adesivo = null; }
  renderizarPainelCorte();
  await verTextura();
}

/** Mais um desenho por cima (até 3), ou tira o que está em uso. */
export function maisTextura() {
  const s = estado.textura;
  if (s.camadas.length >= TEXTURA.camadas) return null;
  s.camadas.push({ padrao: 'couro', tamanho: PADROES.couro.tamanho, giro: 0, mistura: 'somar', forca: 1 });
  return mudarTextura({ atual: s.camadas.length - 1 });
}
export function menosTextura() {
  const s = estado.textura;
  if (s.camadas.length < 2) return null;
  s.camadas.splice(s.atual, 1);
  return mudarTextura({ atual: Math.max(0, s.atual - 1) });
}

/** A seleção mudou com o painel aberto: "O que marquei" acompanha. */
export function texturaMudouSelecao() {
  const s = estado.textura;
  if (!s.ativo || !estado.malha || s.aplicando) return;
  s.vezDaSelecao = (s.vezDaSelecao || 0) + 1;
  const antes = s.marcados;
  s.marcados = contarMarcados();
  if (s.editando == null && s.marcados && !antes && s.projecao !== 'adesivo') s.onde = 'marcado';
  if (antes !== s.marcados) renderizarPainelCorte();
  if (s.onde === 'marcado') verTextura();
}

/** Toque na peça: o lugar do adesivo, a parte ou a cor. Devolve true se o toque é daqui. */
export function tocarNaTextura({ x, y }) {
  const s = estado.textura, m = estado.malha;
  if (!s.ativo || !m || estado.ocupado || (s.projecao !== 'adesivo' && !['parte', 'cor'].includes(s.onde))) return false;
  const { origem, direcao } = visualizador.raio(x, y), a = sel.raioNaMalha(m, origem, direcao, ocultosNaMalha());
  if (a) porTexturaNoPonto(a.ponto, a.triangulo);
  return true;
}

export function porTexturaNoPonto(ponto, t) {
  const s = estado.textura, m = estado.malha, io = objetoDoTriangulo(t), o = m.objetos[io], k = o.partes.findIndex((p) => t >= p.primeiroTriangulo && t < p.primeiroTriangulo + p.numTriangulos);
  if (s.projecao === 'adesivo') {
    s.objeto = io;
    const n = normalEmVolta(m, t, ponto, Math.max(1, s.largura / 6), [o.partes[k].primeiroTriangulo, o.partes[k].primeiroTriangulo + o.partes[k].numTriangulos]);
    return mudarTextura({ adesivo: { p: [...ponto], n: [...n] } });
  }
  if (s.onde === 'parte') { s.objeto = io; return mudarTextura({ parte: k }); }
  return mudarTextura({ filamento: sel.corPrincipal(m.pinturaCor, t, filamentoDaParte(o.partes[k], o)) });
}

/** A imagem da pessoa vira relevo (fica só no projeto, neste aparelho). */
export async function usarFoto(arquivo, inverter = false) {
  const s = estado.textura;
  try {
    const img = await createImageBitmap(arquivo), lado = Math.min(1, 512 / Math.max(img.width, img.height)), w = Math.max(8, Math.round(img.width * lado)), h = Math.max(8, Math.round(img.height * lado));
    const tela = document.createElement('canvas');
    Object.assign(tela, { width: w, height: h });
    const c = tela.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.drawImage(img, 0, 0, w, h);
    s.arquivoDaFoto = arquivo;
    await mudarTextura({}, { padrao: 'foto', foto: fotoEmRelevo(c.getImageData(0, 0, w, h).data, w, h, { inverter }), inverter });
    return true;
  } catch {
    avisar('Não consegui abrir essa imagem. Use uma foto JPG ou PNG.', 'erro', 6000);
    return false;
  }
}

const inverterFoto = (sim) => { const s = estado.textura; if (s.arquivoDaFoto) usarFoto(s.arquivoDaFoto, sim); else avisar('Escolha a imagem de novo para inverter.', 'info', 5000); };

/** "Aplicar": um passo do histórico (ou o passo editado, refeito). */
export async function aplicarTextura() {
  const s = estado.textura;
  if (!texturaValida() || estado.ocupado || s.aplicando) return null;
  const p = receita();
  if (p.camadas.some((c) => c.padrao === 'foto' && !c.foto)) { avisar('Escolha a imagem primeiro.', 'aviso', 4000); return null; }
  if (p.projecao === 'adesivo' && !p.adesivo) { avisar('Toque na peça, no lugar do adesivo.', 'aviso', 4000); return null; }
  if (modoGaveta()) paineis.fechar();
  s.aplicando = true;
  s.previa = null;
  if (s.editando != null) {
    const ok = await editarPasso(s.editando, p).finally(() => { s.aplicando = false; });
    if (ok) fecharTextura();
    return ok;
  }
  const lista = objetos();
  const r = await executarPesada('textura', { ...p, objetos: lista, nome: nomeDaEscolha(lista), ...(p.onde === 'marcado' ? { selecao: sel.compactar(estado.sel.mascara) } : {}) }, 'Pondo a textura…').finally(() => { s.aplicando = false; });
  return terminou(r, () => `${nomesDasCamadas(p.camadas)} na peça, em ${segundos(r.segundos)} s. O relevo de verdade sai no arquivo exportado. Ctrl+Z desfaz.`);
}

export async function tirarTextura() {
  const s = estado.textura;
  if (!texturaValida() || estado.ocupado || s.aplicando) return null;
  if (modoGaveta()) paineis.fechar();
  s.aplicando = true;
  s.previa = null;
  const lista = objetos(), r = await executarPesada('textura', { tirar: true, objetos: lista, onde: 'tudo', nome: nomeDaEscolha(lista) }, 'Tirando a textura…').finally(() => { s.aplicando = false; });
  return terminou(r, () => 'A peça voltou a ser lisa. Ctrl+Z desfaz.');
}

function terminou(r, texto) {
  const s = estado.textura;
  if (!r) return null;
  if (r.erro) { avisar(r.erro, 'erro', 0); s.aviso = r.erro; renderizarPainelCorte(); verTextura(); return r; }
  fecharTextura();
  avisar(texto(), 'ok', 9000);
  return r;
}

/** O lápis do histórico: o painel com as escolhas daquele passo. */
export function editarNaTextura(i) {
  const passo = estado.historico.passos[i], s = estado.textura;
  if (!passo || passo.tipo !== 'textura' || passo.params.tirar || !estado.malha || estado.ocupado) return false;
  if (s.ativo) fecharTextura({ redesenhar: false });
  if (!abrirTextura()) return false;
  const p = passo.params, a = p.adesivo;
  Object.assign(s, {
    editando: i, objeto: p.objetos.length === 1 ? p.objetos[0] : -1, camadas: p.camadas.map((c) => ({ ...c })), atual: 0, fundo: p.fundo, sentido: p.sentido, projecao: p.projecao, lado: p.lado, semSuporte: p.semSuporte,
    onde: p.onde, parte: p.parte || 0, filamento: p.filamento || 1, olha: p.olha || 'lados', guardada: p.selecao || null, marcados: 0, ...(a ? { adesivo: { p: a.p, n: a.n }, giroDoAdesivo: a.giro, largura: a.largura } : {}),
  });
  mostrarFerramenta('textura');
  renderizarPainelCorte();
  verTextura();
  return true;
}

// --- placa de amostras --------------------------------------------------------------------

/** Monta a placa de amostras (já com o relevo de verdade) e abre como um modelo novo. */
export async function abrirPlacaDeAmostras() {
  if (estado.ocupado) return false;
  avisar('Montando a placa de amostras…', 'info', 4000);
  let arquivo, legenda;
  try {
    const [placa, gravar] = await Promise.all([import('../ops/placa-textura.js'), import('../../base/io/3mf-gravar.js')]);
    const r = placa.criarPlacaDeAmostras();
    legenda = r.legenda;
    arquivo = new File((await gravar.gravar3mf(r.malha)).pedacos, nomeSeguro('Placa_de_amostras_de_textura.3mf'), { type: 'model/3mf' });
  } catch (erro) {
    avisar(`Não consegui montar a placa de amostras: ${erro.message}`, 'erro', 0);
    return false;
  }
  fecharTextura();
  await abrirArquivo(arquivo);
  avisar(`Placa de amostras aberta, com ${legenda.length} plaquinhas numeradas. A lista dos números está em Cor › Textura.`, 'ok', 9000);
  return true;
}

export function ligarTextura() {
  const clicar = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.texturaAbrir !== undefined) { abrirTextura(); return; }
    if (d.texturaAmostras !== undefined) { abrirPlacaDeAmostras(); return; }
    if (!estado.textura.ativo) return;
    if (d.texturaPadrao !== undefined) { if (d.texturaPadrao === 'foto') $('entrada-foto').click(); else mudarTextura({}, { padrao: d.texturaPadrao }); } else if (d.texturaMistura !== undefined) mudarTextura({}, { mistura: d.texturaMistura });
    else if (d.texturaEscolha !== undefined) mudarTextura({ [d.texturaEscolha]: d.texturaEscolha === 'atual' ? Number(d.valor) : d.valor });
    else if (d.texturaMais !== undefined) maisTextura();
    else if (d.texturaMenos !== undefined) menosTextura();
    else if (d.texturaAplicar !== undefined) aplicarTextura();
    else if (d.texturaTirar !== undefined) tirarTextura();
    else if (d.texturaOpcoes !== undefined) paineis.abrir();
    else if (d.texturaSair !== undefined) fecharTextura();
  };
  $('conteudo-corte').addEventListener('click', clicar);
  $('barra-corte').addEventListener('click', clicar);
  $('conteudo-corte').addEventListener('toggle', (e) => { if (e.target.dataset && e.target.dataset.texturaMaisOpcoes !== undefined) estado.textura.maisOpcoes = e.target.open; }, true);
  $('conteudo-corte').addEventListener('change', (e) => {
    const t = e.target, d = t.dataset;
    if (d.texturaCamada !== undefined) mudarTextura({}, { [d.texturaCamada]: Number(t.value) });
    else if (d.texturaNumero !== undefined) mudarTextura({ [d.texturaNumero]: Number(t.value) });
    else if (d.texturaInverter !== undefined) inverterFoto(t.checked);
    else if (d.texturaSuporte !== undefined) mudarTextura({ semSuporte: t.checked });
  });
  $('entrada-foto').addEventListener('change', (e) => { const a = e.target.files[0]; e.target.value = ''; if (a) usarFoto(a); });
}
