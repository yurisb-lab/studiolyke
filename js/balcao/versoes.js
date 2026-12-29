// "Um nome, várias versões" (Balcão, etapa 4.12d): o mesmo chaveiro em 6, 9 ou 12 visuais, numa
// imagem numerada para mandar pelo WhatsApp. O cliente responde o número e só aquele é impresso.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { O_QUE_VARIA, variarTudo } from './variar.js';
import { pintarNoMeio } from '../base/vista-de-cima.js';

export const QUANTAS = [6, 9, 12];

/** As receitas das versões, na ordem dos números. vez: outro número, outras versões. */
export function fazerVersoes({ receita, quantas = 6, estilo = 'todos', vez = 0, partes = [], slots = [] }) {
  const nomes = Array.from({ length: quantas }, (_, i) => ({ chave: `v${i + 1}`, texto: receita.texto, texto2: receita.texto2 }));
  const { fontes, cores, visuais } = variarTudo({ nomes, receita, oque: O_QUE_VARIA.map((x) => x.id), estilo, vez, partes, slots });
  return nomes.map(({ chave }) => ({ ...receita, fonte: fontes[chave] || receita.fonte, fonte2: '', fontesPalavras: {}, ...cores[chave], ...visuais[chave], pingente: 'nenhum' }));
}

const LETRA = 'Archivo, system-ui, sans-serif';
/**
 * A imagem numerada. malhas: uma por versão (null = não deu); titulo: o nome. 1080 px de largura,
 * a do WhatsApp. Devolve o canvas.
 */
export function imagemDasVersoes(malhas, { titulo = '' } = {}) {
  const colunas = malhas.length > 6 ? 3 : 2, linhas = Math.ceil(malhas.length / colunas), W = 1080, M = 24, TOPO = 128, PE = 64;
  const larga = (W - M * (colunas + 1)) / colunas, alta = Math.round(larga * (colunas === 2 ? 0.62 : 0.78)), tela = document.createElement('canvas');
  tela.width = W;
  tela.height = TOPO + linhas * (alta + M) + PE;
  const ctx = tela.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, tela.width, tela.height);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f1a2a';
  ctx.font = `700 46px ${LETRA}`;
  ctx.fillText(titulo, M, 46, W - 2 * M);
  ctx.font = `500 27px ${LETRA}`;
  ctx.fillStyle = '#4a586e';
  ctx.fillText('Escolha pelo número', M, 93);
  malhas.forEach((malha, i) => {
    const x = M + (i % colunas) * (larga + M), y = TOPO + Math.floor(i / colunas) * (alta + M);
    ctx.fillStyle = '#dfe6ee';
    ctx.beginPath();
    ctx.roundRect(x, y, larga, alta, 14);
    ctx.fill();
    if (malha) pintarNoMeio(ctx, malha, { x, y: y + 20, largura: larga, altura: alta - 20, margem: 22, escalaMaxima: 9 });
    ctx.fillStyle = '#0f1a2a';
    ctx.beginPath();
    ctx.arc(x + 32, y + 32, 23, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `700 26px ${LETRA}`;
    ctx.fillText(String(i + 1), x + 32, y + 34);
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = '#4a586e';
  ctx.font = `600 24px ${LETRA}`;
  ctx.fillText('L.Y.K.E 3D', M, tela.height - 34);
  return tela;
}
