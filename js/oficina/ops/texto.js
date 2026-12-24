// Operação: texto na peça. As letras saem saltadas (uma parte nova do mesmo objeto, na cor
// escolhida) ou gravadas (um sulco na própria peça), em face plana ou em curva suave.
//
// Receita: { ponto, normal, giro, contornos, modo: 'saltado' | 'gravado', relevo, filamento, texto, nome, carimbo }
//   contornos: as letras já prontas, [[x, y, x, y…]] em mm, com o meio do texto em 0, 0 (assim
//   a fonte não precisa estar aqui, e o projeto reabre igual). filamento 0 = a cor da peça.
//   carimbo: true quando é o carimbo da face da mesa (só muda os nomes e os avisos).
//   (fonte e altura vão junto só para o painel poder mudar o texto depois.)
//
//   1. o molde é um prisma reto com a forma das letras, só na altura da superfície tocada;
//   2. saltado: a peça copiada "relevo" mm para fora, menos a peça, dentro do molde. O topo e
//      o fundo da letra acompanham a curva, e a peça não muda nada;
//   3. gravado: a peça menos ela mesma "relevo" mm para dentro, dentro do molde. Embaixo do
//      sulco fica pelo menos 1,2 mm; se não couber, ele fica mais raso.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { eixosDaFace, retalho, pousar, raioDosContornos } from '../nucleo/superficie.js';
import { matrizDe } from './booleana.js';
import { pegarParte, porParte, trocarCorpo, ErroNaPeca } from './na-peca.js';
import { PAREDE, TEXTO } from '../padroes.js';
import { FICHAS } from '../fichas.js';

const SOBRA = 0.5; // mm: o molde passa disto da superfície
const COBRE = 0.97; // parte das letras que precisa cair na face, para não avisar
const MINIMO = 0.6; // menos que isso: não dá

export const texto = {
  ...FICHAS.texto,

  aplicar(malha, p) {
    return { volta: null, tela: 'refazer', info: porTexto(malha, p) };
  },
};

const mm = (x, c = 1) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: c });
const limitar = (x, a, b, padrao) => (x != null && Number.isFinite(Number(x)) ? Math.min(b, Math.max(a, Number(x))) : padrao);
const naoCabe = () => new ErroNaPeca('O texto não cabe nesse lugar: a superfície faz curva demais ou acaba antes. Diminua as letras ou toque em outro ponto.');

/** Põe o texto da receita. Muda a malha. Devolve { nome, modo, relevo, filamento, cobre, volume, avisos, painel }. */
export function porTexto(malha, p = {}) {
  if (!Array.isArray(p.ponto) || !Array.isArray(p.normal)) throw new ErroNaPeca('Toque na peça para dizer onde o texto fica.');
  if (!Array.isArray(p.contornos) || !p.contornos.length) throw new ErroNaPeca('Escreva o texto antes.');
  const E = eixosDaFace(p.normal, p.giro || 0), gravado = p.modo === 'gravado', avisos = [];
  const relevo = limitar(p.relevo, TEXTO.relevoMin, TEXTO.relevoMax, gravado ? TEXTO.gravado : TEXTO.relevo);
  const lixo = [], guardar = (x) => { lixo.push(x); return x; };
  try {
    const pega = pegarParte(malha, p.ponto, E[2], guardar), { wasm, entrada, parte, w } = pega;
    // onde a superfície passa embaixo das letras
    const ret = retalho(malha, pega.semente, p.ponto, E, raioDosContornos(p.contornos), [parte.primeiroTriangulo, parte.primeiroTriangulo + parte.numTriangulos], w.sinal);
    const pouso = pousar(p.contornos, p.ponto, E, ret.altura);
    if (pouso.fora > 1 - MINIMO) throw naoCabe();

    const area = guardar(new wasm.CrossSection(p.contornos.map((l) => l.reduce((r, _, i) => (i % 2 ? r : [...r, [l[i], l[i + 1]]]), [])), 'NonZero'));
    if (area.isEmpty()) throw new ErroNaPeca('Escreva o texto antes.');
    // o molde anda junto com as letras; a peça copiada anda na direção de fora
    const molde = (z0, z1) => guardar(guardar(guardar(area.extrude(z1 - z0)).translate([0, 0, z0])).transform(matrizDe(E[0], E[1], E[2], p.ponto)));
    const andar = (d) => guardar(entrada.m.translate(E[2].map((x) => x * d)));
    const deFrente = (m) => { const q = [0, 1, 2].map((c) => E.map((e) => e[c])); return guardar(guardar(m.transform(matrizDe(q[0], q[1], q[2], [0, 0, 0]))).project()).area(); };
    const casca = (h) => (h > 0
      ? guardar(guardar(andar(h).intersect(molde(pouso.baixo - SOBRA, pouso.alto + h + SOBRA))).subtract(entrada.m))
      : guardar(guardar(entrada.m.intersect(molde(pouso.baixo + h - SOBRA, pouso.alto + SOBRA))).subtract(andar(h))));

    let h = relevo;
    if (gravado) {
      // embaixo do sulco sobra a parede mínima?
      const cheio = area.area() * (1 - pouso.fora), temParede = (x) => casca(-(x + PAREDE)).volume() >= 0.95 * cheio * (x + PAREDE);
      while (!temParede(h)) {
        h = Math.round((h - 0.1) * 10) / 10;
        if (h < TEXTO.relevoMin) throw new ErroNaPeca(`A peça é fina ali: embaixo das letras precisa sobrar ${mm(PAREDE)} mm.${p.carimbo ? ' O carimbo não foi feito.' : ' Use as letras saltadas.'}`);
      }
      if (h < relevo) avisos.push(`A peça é fina ali: as letras entram ${mm(h)} mm em vez de ${mm(relevo)} mm.`);
    }
    const letras = casca(gravado ? -h : h), cobre = Math.min(1, deFrente(letras) / area.area());
    if (letras.isEmpty() || cobre < MINIMO) throw naoCabe();
    if (cobre < COBRE) avisos.push('Um pedaço das letras ficou para fora da face e não saiu. Diminua o texto ou mude o lugar.');

    const nome = `${p.carimbo ? 'Carimbo' : 'Texto'} "${p.texto || ''}"`, filamento = p.filamento > 0 ? Math.round(p.filamento) : pega.filamento, volume = letras.volume();
    if (gravado) trocarCorpo(malha, pega, guardar(entrada.m.subtract(letras)), filamento);
    else porParte(malha, pega, letras, nome, filamento);
    return { nome, peca: pega.objeto.nome, modo: gravado ? 'gravado' : 'saltado', relevo: h, filamento, cobre, volume, avisos, painel: { avisos } };
  } finally {
    for (const x of lixo) x.delete();
  }
}
