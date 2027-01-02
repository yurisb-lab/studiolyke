// Seção: aparência na tela, pintura, filamentos e exportação do 3MF.

import { desenharTexturas } from './textura-tela.js';
import { formatarMB, MB } from '../../base/memoria.js';
import { transferiveis, caixaDaMalha } from '../../base/malha.js';
import { ehFuro } from '../../base/formas3d/objeto.js';
import { noEspacoDaPlaca } from '../../base/placas.js';
import { translacao, determinante, compor as compor3mf, avisosDaExportacao } from '../../base/pecas.js';
import { aparenciaDasPartes, faixasDasPartes, corDoFilamento, todasAsPartes, rotuloFilamento, filamentoDaParte } from '../../base/projeto.js';
import * as armazenamento from '../../base/armazenamento.js';
import { executar } from '../tarefas.js';
import { avisar } from '../../base/ui/paineis.js';
import { gramas } from '../ui/painel-purga.js';
import { itensDoDiagnostico } from '../ui/painel-consertar.js';
import { $, estado, visualizador } from '../estado.js';
import { mostrarProgresso, esconderProgresso } from './abrir.js';
import { aplicarOperacao, recuperarModelo } from './historico.js';
import { mostrarDestaque } from './selecao.js';
import { limiteConferir, definirDiagnostico, mapaLigado, coresDoMapaNaTela, abrirSecaoConsertar, previaConserto, irParaBloco } from './consertar.js';
import { mostrarPecasNaTela } from './girar-tamanho.js';
import { corteDepoisDeMudarModelo } from './corte.js';
import { atualizarMontagem } from './montagem.js';
import { atualizarPaineis, atualizarMedidor } from './paineis.js';
import { desenharRemendo } from './tela-pintada.js';
import { nomeSeguro, baixar } from '../../base/ui/baixar.js';

// --- filamentos e exportação ----------------------------------------------------

/**
 * Cores na tela: cada faixa (da malha leve ou da completa) é uma parte, ou, com
 * pintura, uma parte numa cor da pintura (estado 0 = cor da parte).
 */
export function aparencia() {
  const a = aparenciaDe(estado.malha, estado.tela, estado.ocultos);
  // mapa de espessura: as cores dos pontos no lugar das cores das partes (sem a pintura fina)
  if (a && mapaLigado()) return { faixas: a.faixas, partes: a.partes.map((p) => ({ ...p, cor: '#FFFFFF', cores: true, fantasma: false })), detalhe: null };
  return a;
}

/** A aparência de uma malha qualquer (a do app, ou a do "depois" da prévia do conserto). */
export function aparenciaDe(m, tela, ocultos = new Set()) {
  if (!m) return null;
  let partes = aparenciaDasPartes(m);
  if (ocultos.size) {
    const objDaParte = todasAsPartes(m).map((x) => x.indiceObjeto);
    partes = partes.map((a, k) => (ocultos.has(objDaParte[k]) ? { ...a, oculto: true } : a));
  }
  const faixas = tela && tela.faixas ? tela.faixas : faixasDasPartes(m);
  const de = (f, k) => {
    const base = partes[f.parte ?? k] || partes[0];
    if (f.estado > 0 && estado.mostrarPintura) return { ...base, cor: corDoFilamento(m, f.estado) };
    return base;
  };
  // cor suave (modelo colorido): onde não há pintura do Bambu, mostra a cor do modelo
  const comCor = !!(m.corSuave && estado.mostrarPintura && tela && tela.cores);
  // partes num filamento já escolhido para uma cor (pintar/separar) aparecem na cor dele
  const filDaParte = comCor ? todasAsPartes(m).map(({ parte, objeto }) => filamentoDaParte(parte, objeto)) : [];
  const definido = (n) => !!(m.filamentos && m.filamentos[n - 1] && m.filamentos[n - 1].definido);
  const deMalha = (f, k) => {
    const a = de(f, k);
    return comCor && !(f.estado > 0) && !a.fantasma && !definido(filDaParte[f.parte ?? k]) ? { ...a, cores: true } : a;
  };
  const det = tela && tela.detalhe;
  return {
    faixas,
    partes: faixas.map(deMalha),
    detalhe: det ? { faixas: det.faixas, partes: det.faixas.map(de) } : null,
  };
}

/** O que vai para a tela: a malha leve, ou a completa (a tela com pintura pode usar as posições dela). */
/** Mostra o modelo na tela com as placas certas (quantas e se a peça já está no espaço da placa). */
export function mostrarModelo(tela, caixa, ap) {
  const m = estado.malha;
  visualizador.definirLayout({ placas: m && m.placas ? m.placas.length : 1, espacoDaPlaca: !!m && noEspacoDaPlaca(m) });
  visualizador.mostrar(tela, caixa, ap);
  mostrarPecasNaTela();
  desenharRemendo();
  desenharTexturas(); // textura em relevo (fase 5)
  atualizarMontagem(); // os números das partes (2.4b) acompanham a peça
}

/**
 * Peças que andaram (placas): desloca a malha leve da tela junto, sem refazê-la,
 * e mostra de novo. movimentos = [{ objeto, d: [dx, dy, dz] }].
 */
export function moverNaTela(movimentos) {
  transformarNaTela((movimentos || []).map((x) => ({ objeto: x.objeto, matriz: translacao(x.d) })));
}

/**
 * Peças que andaram, giraram, mudaram de tamanho ou foram espelhadas: aplica a mesma
 * transformação na malha leve da tela (e nos pedaços da pintura fina), sem refazê-la,
 * e mostra de novo. transformacoes = [{ objeto, matriz }] (em ordem).
 */
export function transformarNaTela(transformacoes) {
  const m = estado.malha, t = estado.tela;
  if (!m) return;
  if (transformacoes && transformacoes.length && t) {
    const partes = todasAsPartes(m);
    const porObjeto = new Map();
    for (const { objeto, matriz } of transformacoes) {
      const a = porObjeto.get(objeto);
      porObjeto.set(objeto, a ? compor3mf(a, matriz) : matriz);
    }
    const daFaixa = (f, k) => {
      const parte = partes[f.parte ?? k];
      return parte ? porObjeto.get(parte.indiceObjeto) : null;
    };
    const aplicar = (arr, i, T) => {
      const x = arr[i], y = arr[i + 1], z = arr[i + 2];
      arr[i] = x * T[0] + y * T[3] + z * T[6] + T[9];
      arr[i + 1] = x * T[1] + y * T[4] + z * T[7] + T[10];
      arr[i + 2] = x * T[2] + y * T[5] + z * T[8] + T[11];
    };
    const posPropria = t.posicoes && t.posicoes !== m.posicoes;
    const idxProprio = t.indices && t.indices !== m.indices;
    if (t.faixas && (posPropria || idxProprio)) {
      const marca = posPropria ? new Uint8Array(t.posicoes.length / 3) : null;
      t.faixas.forEach((f, k) => {
        const T = daFaixa(f, k);
        if (!T) return;
        const fim = (f.primeiroTriangulo + f.numTriangulos) * 3;
        if (posPropria) {
          for (let i = f.primeiroTriangulo * 3; i < fim; i++) {
            const v = t.indices[i];
            if (marca[v]) continue;
            marca[v] = 1;
            aplicar(t.posicoes, v * 3, T);
          }
        }
        // espelhada: os triângulos da tela também invertem a ordem
        if (idxProprio && determinante(T) < 0) {
          for (let i = f.primeiroTriangulo * 3; i < fim; i += 3) { const b = t.indices[i + 1]; t.indices[i + 1] = t.indices[i + 2]; t.indices[i + 2] = b; }
        }
      });
    }
    if (t.detalhe) {
      const pd = t.detalhe.posicoes;
      t.detalhe.faixas.forEach((f, k) => {
        const T = daFaixa(f, k);
        if (!T) return;
        const espelha = determinante(T) < 0;
        const fim = (f.primeiroTriangulo + f.numTriangulos) * 9;
        for (let i = f.primeiroTriangulo * 9; i < fim; i += 9) {
          aplicar(pd, i, T); aplicar(pd, i + 3, T); aplicar(pd, i + 6, T);
          if (espelha) for (let e = 0; e < 3; e++) { const b = pd[i + 3 + e]; pd[i + 3 + e] = pd[i + 6 + e]; pd[i + 6 + e] = b; }
        }
      });
    }
  }
  estado.caixa = caixaDaMalha(m);
  corteDepoisDeMudarModelo(false);
  mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
  mostrarDestaque();
}

/** Placas: nova, remover, mudar peça de placa (entra no histórico). */
export function aplicarPlacas(params) {
  const m = estado.malha;
  if (!m || estado.ocupado) return false;
  try {
    aplicarOperacao('placas', params);
  } catch (erro) {
    avisar(erro.message, 'aviso', 6000);
    return false;
  }
  // mostra a placa que mudou
  if (params.acao === 'nome') return true;
  const alvo = params.acao === 'nova' ? m.placas.length - 1 : params.acao === 'remover' ? 0 : params.acao === 'ordem' ? params.para : params.placa == null ? 0 : params.placa;
  visualizador.enquadrarPlaca(Math.min(alvo, m.placas.length - 1), { animar: true });
  return true;
}

export function telaParaMostrar() {
  const m = estado.malha, t = estado.tela;
  if (mapaLigado()) {
    const cores = coresDoMapaNaTela();
    if (cores) return { posicoes: t ? t.posicoes || m.posicoes : m.posicoes, indices: t ? t.indices : m.indices, detalhe: null, cores };
  }
  if (!t) return m;
  return { posicoes: t.posicoes || m.posicoes, indices: t.indices, detalhe: t.detalhe || null, cores: t.cores || null };
}

export function temPintura() {
  return !!(estado.malha && estado.malha.pinturaCor && estado.malha.pinturaCor.resumo && estado.malha.pinturaCor.resumo.estados.length);
}

/** Tem alguma cor para mostrar/esconder (pintura do Bambu ou cor do modelo)? */
export function temCorNaTela() {
  return temPintura() || !!(estado.malha && estado.malha.corSuave);
}

export function recolorir() {
  const a = aparencia();
  if (a) visualizador.colorir(a.faixas, a.partes, a.detalhe);
  desenharRemendo();
  desenharTexturas();
}

export async function mudarMostrarPintura(mostrar) {
  estado.mostrarPintura = !!mostrar;
  recolorir();
  atualizarPaineis();
  try {
    await armazenamento.gravar('preferencias', 'mostrarPintura', estado.mostrarPintura);
  } catch (e) {
    console.warn('Não salvou a preferência da pintura', e);
  }
}

/**
 * Troca uma cor da pintura por outra (para = 0 tira a pintura dessa cor), numa
 * parte ou no modelo todo. Entra no histórico (dá para desfazer e editar).
 */
export function trocarPintura({ de, para, parteIndice = null }) {
  const m = estado.malha;
  if (!m || !m.pinturaCor || estado.ocupado) return 0;
  if (de !== 'todas' && de === para) {
    avisar('Escolha uma cor diferente para trocar.', 'aviso');
    return 0;
  }
  const onde = parteIndice == null ? 'no modelo todo' : `em ${nomeDaParte(parteIndice)}`;
  const resumo = m.pinturaCor.resumo;
  const partesR = parteIndice == null ? resumo.partes : [resumo.partes[parteIndice]];
  const tem = de === 'todas' ? partesR.some((p) => p && p.pintada) : partesR.some((p) => p && p.areas[de] > 0);
  if (!tem) {
    avisar(de === 'todas' ? `Não há pintura ${onde}.` : `A cor ${de} não aparece ${onde}.`, 'aviso');
    return 0;
  }
  let r;
  try {
    r = aplicarOperacao('pintura-trocar', { de, para, parteIndice, nome: parteIndice == null ? null : nomeDaParte(parteIndice).replace(/"/g, '') });
  } catch (erro) {
    avisar(erro.message, 'erro');
    return 0;
  }
  const n = r.mudaram;
  if (de === 'todas') avisar(`Pintura apagada ${onde} (${n.toLocaleString('pt-BR')} triângulos). Ctrl+Z desfaz.`, 'ok');
  else {
    const para2 = para === 0 ? 'sem pintura' : `filamento ${rotuloFilamento(m, para)}`;
    avisar(`Cor ${rotuloFilamento(m, de)} trocada por ${para2} ${onde} (${n.toLocaleString('pt-BR')} triângulos).`, 'ok');
  }
  return n;
}

export function nomeDaParte(k) {
  const item = todasAsPartes(estado.malha)[k];
  if (!item) return 'parte';
  return item.objeto.partes.length > 1 ? `"${item.objeto.nome} › ${item.parte.nome}"` : `"${item.objeto.nome}"`;
}

export async function apagarPinturaDaParte(k) {
  if (!estado.malha || estado.ocupado) return;
  const ok = await confirmar(`Apagar toda a pintura de ${nomeDaParte(k)}? Dá para desfazer depois (Ctrl+Z ou o Histórico).`, 'Apagar pintura');
  if (ok) trocarPintura({ de: 'todas', parteIndice: k });
}

export function confirmar(texto, botao, { titulo = 'Confirmar', nao = 'Cancelar' } = {}) {
  const dialogo = $('dialogo-confirmar');
  $('confirmar-titulo').textContent = titulo;
  $('confirmar-texto').textContent = texto;
  $('confirmar-sim').textContent = botao;
  $('confirmar-nao').textContent = nao;
  return new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    $('confirmar-sim').onclick = () => responder(true);
    $('confirmar-nao').onclick = () => responder(false);
    dialogo.oncancel = (e) => { e.preventDefault(); responder(false); };
    dialogo.showModal();
  });
}

/**
 * Pergunta um filamento numa lista de botões com a bolinha da cor.
 * opcoes: [{ n, rotulo, cor }]. Devolve o n escolhido ou null (cancelou).
 */
export function escolherFilamento(texto, opcoes, { titulo = 'Escolha o filamento', marcado = 0 } = {}) {
  const dialogo = $('dialogo-filamento');
  $('filamento-titulo').textContent = titulo;
  $('filamento-texto').textContent = texto;
  const lista = $('filamento-opcoes');
  lista.replaceChildren();
  return new Promise((resolver) => {
    const responder = (v) => { dialogo.close(); resolver(v); };
    for (const o of opcoes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip-cor${o.n === marcado ? ' ativo' : ''}`;
      b.dataset.filamento = String(o.n);
      const bolinha = document.createElement('span');
      bolinha.className = 'bolinha';
      bolinha.style.background = o.cor;
      b.append(bolinha, document.createTextNode(o.rotulo));
      b.onclick = () => responder(o.n);
      lista.append(b);
    }
    $('filamento-cancelar').onclick = () => responder(null);
    dialogo.oncancel = (e) => { e.preventDefault(); responder(null); };
    dialogo.showModal();
    const foco = lista.querySelector('.ativo') || lista.firstElementChild;
    if (foco) foco.focus();
  });
}

export function mudarFilamento(io, ip, n) {
  const m = estado.malha;
  if (!m || estado.ocupado) return;
  const o = m.objetos[io];
  const p = o && o.partes[ip];
  if (!p) return;
  const de = filamentoDaParte(p, o);
  if (de === n) return;
  const nome = o.partes.length > 1 ? `${o.nome} › ${p.nome}` : o.nome;
  try {
    aplicarOperacao('filamento', { objeto: io, parte: ip, filamento: n, de, nome });
  } catch (erro) {
    avisar(erro.message, 'erro');
    atualizarPaineis();
  }
}

/** Nome do arquivo exportado: "boneco.3mf" vira "boneco_fatiador.3mf". */
export function nomeExportado(nome) {
  const base = String(nome || 'modelo').replace(/\.[a-z0-9]+$/i, '').replace(/_fatiador$/i, '');
  return `${base}_fatiador.3mf`;
}

/** A cor própria do modelo (textura) ainda não virou filamento? (no Bambu sairia tudo no filamento 1) */
export function corDoModeloSemFilamentos(m = estado.malha) {
  return !!(m && m.corSuave && !(m.filamentos || []).some((f) => f && f.novo));
}

/**
 * Antes de exportar (v0.1.38): avisa do que vai dar errado no Bambu Studio e leva até o
 * conserto. Devolve true para seguir com a exportação.
 *   - cor do modelo que não virou filamento: no Bambu sai tudo na cor do filamento 1;
 *   - peça fora da placa ou mais alta que a impressora (como o Bambu vai acusar).
 */
async function conferirAntesDeExportar() {
  const m = estado.malha;
  if (corDoModeloSemFilamentos(m)) {
    const transformar = await confirmar(
      'Este modelo tem cor própria (textura), mas ela ainda não virou filamento. O Bambu Studio não lê essa cor: as peças vão sair todas na cor do filamento 1. Use "Cores do modelo para filamentos" (seção Consertar) antes de exportar.',
      'Transformar em filamentos', { titulo: 'As cores não vão para o Bambu', nao: 'Exportar assim' },
    );
    if (transformar) {
      irParaBloco('cores-filamentos');
      return false;
    }
  }
  const avisos = avisosDaExportacao(m);
  if (!avisos.length) return true;
  const fora = avisos.filter((a) => a.tipo === 'fora');
  const altas = avisos.filter((a) => a.tipo === 'alta');
  const lista = (l) => l.slice(0, 3).map((a) => a.texto).join(' ') + (l.length > 3 ? ` (e mais ${l.length - 3})` : '');
  const texto = [
    fora.length ? `${lista(fora)} O Bambu Studio não fatia com peça fora da placa.` : '',
    altas.length ? `${lista(altas)} Use "Caber na mesa", "Deitar pela face" ou divida a peça.` : '',
  ].filter(Boolean).join(' ');
  if (fora.length) {
    const arrumar = await confirmar(`${texto} "Arrumar nas placas" espalha as peças pelas placas (cria placas novas se precisar).`,
      'Arrumar nas placas', { titulo: 'Peças fora da placa', nao: 'Exportar assim' });
    if (!arrumar) return true;
    const n = m.placas.length;
    if (aplicarPlacas({ acao: 'arrumar', placa: null })) {
      const novas = estado.malha.placas.length - n;
      const restam = avisosDaExportacao(estado.malha).filter((a) => a.tipo === 'fora').length;
      avisar(`Peças arrumadas${novas > 0 ? ` (${novas === 1 ? 'uma placa nova' : `${novas} placas novas`})` : ''}.${restam ? ` ${restam} ainda não ${restam === 1 ? 'cabe' : 'cabem'} numa placa: confira.` : ''} Confira e toque em Exportar 3MF de novo.`, restam ? 'aviso' : 'ok', 9000);
    }
    return false;
  }
  return !(await confirmar(texto, 'Voltar e ajustar', { titulo: 'Peça alta demais', nao: 'Exportar assim' }));
}

export async function exportar3mf(opcoes = {}) {
  if (!estado.malha) {
    avisar('Abra um modelo antes de exportar.', 'aviso');
    return;
  }
  if (estado.ocupado) {
    avisar('Espere terminar o que está em andamento.', 'aviso');
    return;
  }
  const furos = estado.malha.objetos.filter(ehFuro);
  if (furos.length === estado.malha.objetos.length) {
    avisar(furos.length ? 'Na mesa só tem furo, e furo não imprime. Ponha um sólido e junte as formas.' : 'A mesa está vazia. Ponha uma forma ou abra um modelo.', 'aviso', 5000);
    return;
  }
  const cs = estado.conserto;
  if (cs.previa) {
    avisar('Aplique ou cancele o conserto antes de exportar.', 'aviso');
    return;
  }
  // proporções mudadas só na prévia: sairiam no tamanho antigo
  const pr = estado.boneco.prop;
  if (pr && !opcoes.semPerguntar && [...pr.ajustes.values()].some((a) => a.pct !== 100 || a.giro.some((x) => x))) {
    if (await confirmar('A mudança que está na tela ainda não foi aplicada. Sem aplicar, a peça sai no formato antigo.', 'Voltar e aplicar', { titulo: 'Mudança não aplicada', nao: 'Exportar assim' })) return;
  }
  // o Bambu Studio pediria para consertar: avisa antes (pode consertar aqui, com a pintura)
  if (cs.diag && cs.valido && cs.diag.bambuPedeReparo && !opcoes.semPerguntar) {
    const lista = itensDoDiagnostico(cs.diag).filter((i) => i.importante).map((i) => i.texto).slice(0, 3).join(', ');
    const consertar = await confirmar(
      `O Bambu Studio vai pedir para consertar esta malha (${lista}). O conserto de lá pode estragar a pintura; o daqui leva a pintura junto.`,
      'Consertar antes', { titulo: 'A malha tem problemas', nao: 'Exportar assim' },
    );
    if (consertar) {
      abrirSecaoConsertar();
      previaConserto();
      return;
    }
  }
  // furo que ainda não furou nada (aba Criar)
  if (furos.length && !opcoes.semPerguntar) {
    const quais = furos.length === 1 ? `"${furos[0].nome}" é um furo e ainda não furou nada.` : `Há ${furos.length} furos que ainda não furaram nada.`;
    if (await confirmar(`${quais} Escolha o furo e a peça e use "Juntar formas" (Ctrl+G). Se exportar assim, o furo fica de fora do arquivo.`, 'Voltar e juntar', { titulo: 'Furo esquecido', nao: 'Exportar sem o furo' })) return;
  }
  if (!opcoes.semPerguntar && !(await conferirAntesDeExportar())) return;
  estado.ocupado = true;
  atualizarBotoes();
  const m = estado.malha;
  const nome = nomeSeguro(nomeExportado(m.nome));
  mostrarProgresso('Preparando o 3MF…', 0);
  const t0 = performance.now();
  let miniatura = null;
  // a foto do arquivo só vale se a peça não mudou desde que abriu
  const temMiniatura = estado.historico.posicao === 0 && m.arquivo3mf && m.arquivo3mf.extras.some((e) => e.caminho === 'Metadata/plate_1.png');
  if (!temMiniatura) {
    try {
      miniatura = await visualizador.capturarMiniatura(512);
    } catch (e) {
      console.warn('Sem miniatura:', e);
    }
  }
  // A malha vai emprestada ao worker (transferida, sem cópia) e volta junto com o arquivo.
  estado.malha = null;
  try {
    // sem conferência válida, o worker confere junto (para avisar se o Bambu vai pedir conserto)
    const conferir = cs.diag && cs.valido ? 0 : limiteConferir();
    const r = await executar('exportar', { malha: m, miniatura, conferir, semFuros: furos.length > 0 }, transferiveis(m), mostrarProgresso);
    estado.malha = r.malha;
    // Sem malha leve, a tela usava os próprios dados da malha: mostra de novo.
    if (!estado.tela || !estado.tela.posicoes) {
      mostrarModelo(telaParaMostrar(), estado.caixa, aparencia());
      mostrarDestaque();
    }
    if (r.erro) throw new Error(r.erro);
    baixar(r.arquivo, nome);
    estado.ultimaExportacao = { nome, bytes: r.arquivo.size, info: r.info, relevo: r.relevo };
    const seg = (performance.now() - t0) / 1000;
    const tamanho = r.arquivo.size < MB
      ? `${Math.max(1, Math.round(r.arquivo.size / 1024)).toLocaleString('pt-BR')} KB`
      : formatarMB(r.arquivo.size / MB);
    const tempo = seg >= 1 ? `, ${seg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s` : '';
    avisar(`Pronto: ${nome} (${tamanho}${tempo}). Abra no Bambu Studio.`, 'ok', 8000);
    if (r.relevo && r.relevo.segurados > 0.15) avisar('Em alguns lugares a textura ficou mais rasa, para não furar a parede nem fechar um vão.', 'info', 10000);
    if (r.relevo && r.relevo.parou) avisar('A peça é grande para o tamanho do desenho, e o relevo saiu um pouco mais simples. Um desenho maior sai mais nítido.', 'info', 10000);
    if (r.torre >= 0.5) avisar(`Dica: cada camada usa uma cor só. No Bambu Studio, dá para desligar a torre de limpeza (Prime tower, na aba Outros) e poupar ≈ ${gramas(r.torre)}.`, 'info', 12000);
    if (r.diagnostico) {
      definirDiagnostico(r.diagnostico);
      if (r.diagnostico.bambuPedeReparo) avisar('Atenção: o Bambu Studio vai pedir para consertar esta malha. Use "Consertar" aqui (a pintura vai junto) e exporte de novo.', 'aviso', 12000);
    }
  } catch (erro) {
    console.error(erro);
    avisar(`Não consegui exportar: ${erro.message}`, 'erro', 0);
    if (!estado.malha) await recuperarModelo();
  } finally {
    estado.ocupado = false;
    esconderProgresso();
    atualizarPaineis();
    atualizarMedidor();
  }
}

export { nomeSeguro, baixar };

export function atualizarBotoes() {
  const pode = !!estado.malha && !estado.ocupado;
  const h = estado.historico;
  const liga = (acao, sim) => document.querySelectorAll(`[data-acao="${acao}"]`).forEach((b) => { b.disabled = !sim; });
  liga('exportar', pode);
  liga('adicionar', pode);
  liga('medir', pode);
  liga('salvar-projeto', pode);
  liga('baixar-projeto', pode);
  liga('desfazer', pode && h.podeDesfazer);
  liga('refazer', pode && h.podeRefazer);
  const ultimo = h.passos[h.posicao - 1];
  const proximo = h.passos[h.posicao];
  document.querySelectorAll('[data-acao="desfazer"]').forEach((b) => { b.title = ultimo ? `Desfazer: ${ultimo.rotulo} (Ctrl+Z)` : 'Desfazer (Ctrl+Z)'; });
  document.querySelectorAll('[data-acao="refazer"]').forEach((b) => { b.title = proximo ? `Refazer: ${proximo.rotulo} (Ctrl+Y)` : 'Refazer (Ctrl+Y)'; });
}
