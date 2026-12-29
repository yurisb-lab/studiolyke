// Personalização (L.Y.K.E 3D, bloco 4.9): os modelos do Yuri ("Meus arquivos") ficam guardados no
// aparelho e, a cada pedido, só o nome muda. Aqui ficam a prévia 3D, a exportação e a ida para
// a Oficina; o formulário está em tela.js, e a leitura e as contas no trabalhador.js.

import { VERSAO_PERSONALIZACAO, CDN } from '../config.js';
import { registrarBiblioteca, temBiblioteca } from '../base/bibliotecas.js';
import { medirCapacidade, perfilEmUso } from '../base/capacidade.js';
import { VISTAS, Visualizador } from '../base/ui/visualizador.js';
import { avisar } from '../base/ui/paineis.js';
import { ligarAtualizacao } from '../base/ui/atualizar.js';
import { baixar, nomeSeguro } from '../base/ui/baixar.js';
import { iniciarTema } from '../base/tema.js';
import { SLOTS_AMS, carregarFilamentosAms } from '../base/filamentos-ams.js';
import { guardarNaCaixa, endereco } from '../base/caixa-entrada.js';
import { criarTelaArquivos } from './tela.js';
import { vistaDaFoto, aparar, juntarPlacas } from './foto.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, casas = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: casas });
const mostrado = { layout: '', quem: '', largura: 0 }; // o que está no 3D: mudou, enquadra de novo
let visualizador = null, tela = null, ocupado = false;

// --- prévia -----------------------------------------------------------------------

const nomeDoFilamento = (n, slots) => { const s = slots.find((x) => x.n === n); return s ? s.nome.toLowerCase() : `filamento ${n}`; };

/** "≈ 12 g (preto 8 g, branco 4 g)" */
function textoGramas(g, slots = SLOTS_AMS) {
  const partes = Object.entries(g.porFilamento).filter(([, x]) => x > 0.05).map(([f, x]) => `${nomeDoFilamento(Number(f), slots)} ${fmt(x, x < 10 ? 1 : 0)} g`);
  return `≈ ${fmt(g.total, g.total < 10 ? 1 : 0)} g${partes.length > 1 ? ` (${partes.join(', ')})` : ''}`;
}

/** A vista de sempre, com o nome de frente para quem olha (há arquivo com a peça de cabeça para baixo na mesa). */
function enquadrar(opcoes = {}) {
  const g = Math.round((mostrado.giro || 0) / 90) * Math.PI / 2, c = Math.cos(g), s = Math.sin(g), { x, y, z } = VISTAS.iso, { min, max } = visualizador.caixa || {};
  if (min && Math.abs(c - 1) > 0.01) visualizador.enquadrarCaixa(min, max, { ...opcoes, lado: [c * x - s * y, s * x + c * y, z] });
  else visualizador.enquadrar('iso', opcoes);
}

/** A peça vem pronta do trabalhador, com as cores e as placas do arquivo. */
function mostrar(res) {
  const t = res.tela, layout = `${t.layout.placas}:${t.layout.espacoDaPlaca}`, quem = String(res.quem);
  if (mostrado.layout !== layout) visualizador.definirLayout(t.layout);
  visualizador.mostrar({ posicoes: t.posicoes, indices: t.indices, detalhe: t.detalhe }, t.caixa, t.aparencia);
  const largura = t.caixa.max[0] - t.caixa.min[0];
  if (mostrado.layout !== layout || mostrado.quem !== quem || Math.abs(largura - mostrado.largura) > 0.25 * largura) {
    Object.assign(mostrado, { layout, quem, largura, giro: res.giro });
    enquadrar();
  }
  const m = res.medidas;
  const titulo = res.quantos ? `${res.quantos} ${res.quantos === 1 ? 'peça' : 'peças'}` : `${fmt(m.largura)} × ${fmt(m.altura)} × ${fmt(m.espessura)} mm`;
  const mesa = res.placas ? ` · ${res.placas} ${res.placas === 1 ? 'placa' : 'placas'} da A1` : '';
  const forte = document.createElement('strong');
  forte.textContent = titulo;
  $('medidas').replaceChildren(forte, `${res.detalhe ? ` · ${res.detalhe}` : ''}${mesa}${res.gramas ? ` · ${textoGramas(res.gramas, res.slots || res.cores)}${res.doArquivo > 1 ? ` nas ${res.doArquivo} placas do arquivo` : ''}` : ''}`);
  ligarBotoes();
}

function semPeca(texto = 'Escolha um arquivo') {
  visualizador.limpar();
  mostrado.quem = '';
  $('medidas').textContent = texto;
  ligarBotoes();
}

/** A foto de uma peça que veio do trabalhador, vista do lado do nome: PNG (Blob). */
async function fotografar(daTela, { lado, giro }, maior) {
  const t = juntarPlacas(daTela);
  visualizador.definirLayout(t.layout);
  visualizador.mostrar({ posicoes: t.posicoes, indices: t.indices, detalhe: t.detalhe }, t.caixa, t.aparencia);
  Object.assign(mostrado, { layout: '', quem: '' }); // a próxima prévia enquadra de novo
  const png = await visualizador.capturarMiniatura(Math.min(1024, maior * 2), vistaDaFoto(t.caixa, lado, giro));
  if (!png) throw new Error('Não consegui fazer a foto.');
  return aparar(png, maior);
}

function ligarBotoes() {
  const sim = !ocupado && !!tela && tela.prontaParaExportar();
  document.querySelectorAll('[data-acao="exportar"], [data-acao="oficina"]').forEach((b) => { b.disabled = !sim; });
}

// --- exportar ---------------------------------------------------------------------

/** Faz o 3MF da prévia e entrega: { blob, nome }. */
async function gerar3mf(entregar, erro) {
  if (ocupado || !tela.prontaParaExportar()) return;
  ocupado = true;
  ligarBotoes();
  try {
    await tela.pedirPrevia(); // o que acabou de digitar entra
    const miniatura = await visualizador.capturarMiniatura(512).catch(() => null);
    const { blob, nome } = await tela.gravar(miniatura || null);
    await entregar({ blob, nome: nomeSeguro(nome) });
  } catch (e) {
    console.error(e);
    avisar(`${erro}: ${e.message}`, 'erro', 0);
  } finally {
    ocupado = false;
    ligarBotoes();
  }
}

const exportar = () => gerar3mf(({ blob, nome }) => {
  baixar(blob, nome);
  avisar(`Pronto: ${nome}. Abra no Bambu Studio.`, 'ok', 7000);
}, 'Não consegui exportar');

const abrirNaOficina = () => gerar3mf(async ({ blob, nome }) => {
  const id = await guardarNaCaixa({ nome, dados: blob, destino: 'oficina', origem: 'personalizacao', tipo: 'model/3mf' });
  location.href = endereco('oficina', id);
}, 'Não consegui mandar para a Oficina');

const ACOES = { exportar, oficina: abrirNaOficina, enquadrar: () => enquadrar({ animar: true }) };

// --- início -----------------------------------------------------------------------

async function iniciar() {
  iniciarTema().catch((e) => console.warn('Tema:', e));
  document.querySelectorAll('[data-versao]').forEach((el) => { el.textContent = VERSAO_PERSONALIZACAO; });
  await carregarFilamentosAms(); // os nomes e cores dos slots 2 e 3 que o Yuri guardou
  if (!temBiblioteca('clipper')) registrarBiblioteca('clipper', await import(CDN.clipper));
  visualizador = new Visualizador($('area-3d'), perfilEmUso(medirCapacidade(), 'auto'));
  tela = criarTelaArquivos({
    caixa: $('telas'), mostrar, vazio: semPeca, progresso: (t) => { $('medidas').textContent = t; },
    limite: () => visualizador.perfil.limiteTela, fotografar,
  });
  window.__personalizacao = tela.estado; // para os testes no navegador
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (b && !b.disabled && ACOES[b.dataset.acao]) ACOES[b.dataset.acao]();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); exportar(); }
  });
  await tela.iniciar();
  ligarAtualizacao().catch((e) => console.warn('Service worker não registrado:', e));
  document.documentElement.dataset.pronto = 'sim';
}

iniciar().catch((e) => {
  console.error(e);
  document.body.classList.remove('na-galeria'); // o recado fica no lugar da prévia
  const el = $('erro-inicio');
  el.textContent = `Não consegui abrir a Personalização: ${e.message}. Confira a internet (na primeira vez as bibliotecas vêm de fora) e recarregue a página.`;
  el.hidden = false;
  $('medidas').hidden = true;
  document.documentElement.dataset.pronto = 'sim';
});
