// As peças que encaixam (aba Criar, C7): rosca (pote, tampa, parafuso, porca e furo com rosca),
// ferragem (ímã, parafuso, furo de pendurar), dobradiça com eixo de filamento de 1,75 mm e as
// tampas feitas a partir de uma caixa.
//
// A rosca tem flanco de 45° (imprime em pé, sem suporte), mão direita, e sai de anéis empilhados
// (js/base/torno.js): o raio de cada anel muda ao longo da volta. O afastamento nas roscas é
// folga × √2 no raio, para dar a folga pedida nos flancos.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm; peças apoiadas em z = 0.

import { extrudar, novaMontagem } from '../extrudar.js';
import { bocaDoRecipiente, empilhar } from '../camadas.js';
import { caixa as caixaDe, capsula, circulo, inflar, poligonosParaExtrudar, retangulo, unir, ESCALA } from '../formas2d.js';
import { comSolidos } from '../solidos.js';
import { angulosDaVolta, tornear } from '../torno.js';
import { COMPRIDA, PARAFUSOS, PASSA, RAIO_DO_PINO, medidasDaRosca, profundidadeDaRosca, raioDaDobradica } from './tabela-mais.js';
import { alturaDaForma } from './tabela.js';

const VOLTA = 2 * Math.PI, RAIZ2 = Math.SQRT2;
const FIO = 1.75; // mm: o filamento que serve de eixo

// --- rosca (C7b) ------------------------------------------------------------------------------

/** O raio da rosca em cada ângulo e altura: ponta e fundo em patamares iguais, flancos de 45°. */
function raioDaRosca({ ponta, prof, passo }) {
  const plano = (passo - 2 * prof) / 4; // metade do patamar
  return (z, a) => {
    const u = (((z - (passo * a) / VOLTA) % passo) + passo) % passo, d = Math.abs(u - passo / 2);
    return ponta - Math.min(prof, Math.max(0, d - plano));
  };
}

/** As alturas dos anéis de z0 a z1 (o passo certo para a hélice sair lisa). */
function alturasDaRosca(z0, z1, passo) {
  const n = Math.max(2, Math.ceil((z1 - z0) / (passo / ((z1 - z0) / passo > 30 ? 12 : 16))));
  return Array.from({ length: n + 1 }, (_, i) => z0 + ((z1 - z0) * i) / n);
}
const voltaDaRosca = (raio) => angulosDaVolta([], VOLTA / (raio > 60 ? 240 : raio > 22 ? 144 : 96));

/** Anéis da rosca de fora. entra: a ponta de cima (e a de baixo) nasce fina, para achar o fio. */
function roscaDeFora(o, z0, z1, { cima = true, baixo = false } = {}) {
  const r = raioDaRosca(o), fundo = o.ponta - o.prof;
  return alturasDaRosca(z0, z1, o.passo).map((z) => ({ z, r: (a) => Math.min(r(z, a), cima ? fundo + z1 - z : Infinity, baixo ? fundo + z - z0 : Infinity) }));
}
/** Anéis do vão com rosca, de baixo para cima. entrada: abre na boca de cima (e na de baixo). */
function roscaDeDentro(o, afasta, z0, z1, { cima = true, baixo = false } = {}) {
  const r = raioDaRosca(o);
  return alturasDaRosca(z0, z1, o.passo).map((z) => ({ z, r: (a) => afasta + Math.max(r(z, a), cima ? o.ponta - (z1 - z) : 0, baixo ? o.ponta - (z - z0) : 0) }));
}

const sextavado = (chave) => (a) => chave / 2 / Math.cos(((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6);
const daRosca = (diametro, passo) => ({ ponta: diametro / 2, prof: profundidadeDaRosca(passo), passo });

function pote(p, mo) {
  const R = p.diametro / 2, { ponta, fundo, prof, boca } = medidasDaRosca(p), ombro = p.altura - p.rosca;
  const funil = ombro - 0.42 * p.parede, dentro = R - p.parede;
  tornear(mo, voltaDaRosca(R), [
    { centro: true, z: 0 }, { r: R, z: 0 }, { r: R, z: ombro },
    ...roscaDeFora({ ponta, prof, passo: p.passo }, ombro, p.altura),
    { r: boca, z: p.altura }, { r: boca, z: funil }, { r: dentro, z: funil - (dentro - boca) }, { r: dentro, z: p.piso }, { centro: true, z: p.piso },
  ]);
  return fundo;
}

function tampaDeRosca(p, mo) {
  const R = p.diametro / 2, { ponta, prof } = medidasDaRosca(p), h = alturaDaForma('tampa-rosca', p), afasta = p.folga * RAIZ2;
  const dentes = Math.min(40, Math.max(12, 4 * Math.round((VOLTA * R) / 16)));
  const lisa = p.pega === 'lisa', fora = lisa ? R : (a) => R + 0.35 * (1 - Math.cos(dentes * a));
  tornear(mo, lisa ? voltaDaRosca(R) : angulosDaVolta([], VOLTA / (dentes * 8)), [
    { centro: true, z: 0 }, { r: fora, z: 0 }, { r: fora, z: h },
    ...roscaDeDentro({ ponta, prof, passo: p.passo }, afasta, p.topo, h).reverse(), { centro: true, z: p.topo },
  ]);
}

function parafuso(p, mo) {
  const hex = sextavado(p.chave), topo = p.cabeca + p.altura;
  tornear(mo, voltaDaRosca(p.diametro / 2), [
    { centro: true, z: 0 }, { r: hex, z: 0 }, { r: hex, z: p.cabeca },
    ...roscaDeFora(daRosca(p.diametro, p.passo), p.cabeca, topo), { centro: true, z: topo },
  ]);
}

function porca(p, mo) {
  const hex = sextavado(p.chave), dentro = roscaDeDentro(daRosca(p.diametro, p.passo), p.folga * RAIZ2, 0, p.altura, { baixo: true });
  tornear(mo, voltaDaRosca(p.diametro / 2), [{ r: hex, z: 0 }, { r: hex, z: p.altura }, ...dentro.reverse()]);
}

function furoComRosca(p, mo) {
  const o = daRosca(p.diametro, p.passo), r = o.ponta + p.folga * RAIZ2;
  tornear(mo, voltaDaRosca(o.ponta), [{ centro: true, z: 0 }, ...roscaDeDentro(o, p.folga * RAIZ2, 0, p.altura), { r, z: p.altura + PASSA }, { centro: true, z: p.altura + PASSA }]);
}

// --- ferragem (C7c) -----------------------------------------------------------------------------

/** Peça redonda (ou sextavada) de perfil [[raio, z]…], do fundo para cima. */
function cheio(mo, perfil, n = 96) {
  tornear(mo, angulosDaVolta([], VOLTA / n), [{ centro: true, z: perfil[0][1] }, ...perfil.map(([r, z]) => ({ r, z })), { centro: true, z: perfil[perfil.length - 1][1] }]);
}

function furoDeParafuso(p, mo) {
  const f = PARAFUSOS[p.tamanho], face = p.altura, topo = face + PASSA, r = (p.cabeca === 'morde' ? f.morde : f.livre) / 2;
  if (p.cabeca === 'passante' || p.cabeca === 'morde') return cheio(mo, [[r, 0], [r, topo]], 48);
  if (p.cabeca === 'cone') { const c = f.cone / 2; return cheio(mo, [[r, 0], [r, Math.max(0.2, face - (c - r))], [c, face], [c, topo]], 48); }
  const [largo, fundo] = p.cabeca === 'porca' ? [sextavado(f.porca), f.altPorca + 0.2] : [f.cabeca / 2 + 0.2, f.altCabeca + 0.3];
  const z = Math.max(0.2, face - fundo);
  return cheio(mo, [[r, 0], [r, z], [largo, z], [largo, topo]], 48);
}

function poste(p, mo) {
  const R = p.diametro / 2, r = PARAFUSOS[p.tamanho].morde / 2;
  tornear(mo, angulosDaVolta([], VOLTA / 64), [{ centro: true, z: 0 }, { r: R, z: 0 }, { r: R, z: p.altura }, { r, z: p.altura }, { r, z: 1 }, { centro: true, z: 1 }]);
}

/** Fechadura: a cabeça do prego entra embaixo e a peça desce; por dentro o vão é largo até o fim. */
function furoDePendurar(p, mo) {
  const y = -p.curso / 2, R = p.cabeca / 2 + 0.3, r = p.haste / 2 + 0.2, labio = Math.min(Math.max(1.6, p.altura * 0.4), p.altura - 0.8);
  const largo = capsula(0, y, 0, -y, R + 0.1), estreito = unir(circulo(0, y, R), capsula(0, y, 0, -y, r));
  empilhar(mo, [{ forma: largo, z: 0 }, { forma: largo, z: p.altura - labio }, { forma: estreito, z: p.altura - labio }, { forma: estreito, z: p.altura + PASSA }]);
}

// --- dobradiça (C7d) ------------------------------------------------------------------------------

/** Extrusão ao longo de x: o desenho está no plano (y, z). */
function aoLongoDeX(forma, x0, x1) {
  const mo = novaMontagem();
  extrudar(mo, poligonosParaExtrudar(forma), x0, x1);
  const V = mo.pos.final(), P = new Float64Array(V.length);
  for (let i = 0; i < V.length; i += 3) { P[i] = V[i + 2]; P[i + 1] = V[i]; P[i + 2] = V[i + 1]; }
  return { V: P, T: mo.tri.final() };
}
const placaReta = (x0, y0, x1, y1, z0, z1) => { const mo = novaMontagem(); extrudar(mo, poligonosParaExtrudar(retangulo(x0, y0, x1, y1)), z0, z1); return { V: mo.pos.final(), T: mo.tri.final() }; };
const forma2 = (pts) => [pts.map(([x, y]) => ({ x: Math.round(x * ESCALA), y: Math.round(y * ESCALA) }))];
const furoDoFio = (y, z, r, L) => aoLongoDeX(circulo(y, z, r), -L / 2 - 1, L / 2 + 1);
/** O eixo fica firme numa metade e roda solto na outra. */
const fioFirme = FIO / 2 + 0.1, fioSolto = (folga) => FIO / 2 + 0.05 + folga;

/** Onde começa e acaba cada gomo: [[x0, x1]…], número ímpar deles. */
function gomos(L, cada, vao) {
  const n = Math.min(15, Math.max(3, 2 * Math.round((L / cada - 1) / 2) + 1)), g = (L - (n - 1) * vao) / n;
  return Array.from({ length: n }, (_, i) => [-L / 2 + i * (g + vao), -L / 2 + i * (g + vao) + g]);
}

function dobradica(p) {
  const L = p.largura, t = p.espessura, R = raioDaDobradica(p), s = p.lado === 'b' ? -1 : 1, vao = 2 * p.folga + 0.1, meio = (s * (p.aba - R)) / 2;
  const lista = gomos(L, 10, vao), meus = lista.filter((_, i) => (i % 2 === 0) === (s > 0)), outros = lista.filter((_, i) => (i % 2 === 0) !== (s > 0));
  const y = (v) => s * v - meio, faixa = (a, b, z0, z1, x0 = -L / 2, x1 = L / 2) => placaReta(x0, Math.min(y(a), y(b)), x1, Math.max(y(a), y(b)), z0, z1);
  return comSolidos(({ de, soma, menos, guardar }) => {
    const no = circulo(y(0), R, R), livre = unir(circulo(y(0), R, R + 0.4), retangulo(y(0) - R - 0.4, -1, y(0) + R + 0.4, R));
    let m = menos(de(faixa(0, p.aba, 0, t)), outros.map(([a, b]) => de(aoLongoDeX(livre, a - vao, b + vao))));
    m = soma(m, meus.map(([a, b]) => de(aoLongoDeX(no, a, b))), meus.map(([a, b]) => de(faixa(0, R, 0, Math.min(t, R), a, b))));
    m = menos(m, de(furoDoFio(y(0), R, s > 0 ? fioFirme : fioSolto(p.folga), L)));
    const f = PARAFUSOS[p.furos];
    if (!f || p.aba - R - 0.4 < f.cone + 1.6) return m;
    const c = f.cone / 2, r = f.livre / 2, yf = y((p.aba + R + 0.4) / 2), quantos = L < f.cone * 2 + 6 ? 1 : L > 60 ? 3 : 2, d = L / 2 - Math.max(c + 2, L * 0.18);
    const xs = quantos === 1 ? [0] : quantos === 2 ? [-d, d] : [-d, 0, d];
    const mo = novaMontagem();
    cheio(mo, [[r, -1], [r, Math.max(-0.5, t - (c - r))], [c, t], [c, t + 1]], 48);
    const furo = de({ V: mo.pos.final(), T: mo.tri.final() });
    return menos(m, xs.map((x) => guardar(furo.translate([x, yf, 0]))));
  });
}

// --- tampas feitas da caixa (C7a e C7d) -----------------------------------------------------------

const virarForma = (forma) => forma.map((c) => c.map((q) => ({ x: q.x, y: -q.y })).reverse());
const inclinacaoDe = (c) => Math.tan(((c.medidas.inclinacao || 0) * Math.PI) / 180);

/** Meia largura do canal da tampa de correr e quanto ela entra em cada parede. */
const entraNaParede = (parede, topo) => Math.min(parede - 0.95, 2, topo * 0.8);
const LINGUETA = Object.freeze({ largura: 12, grossura: 1.4, vao: 0.8, dente: 0.6, fundura: 6 });

/** Dá para fazer esta tampa nesta caixa? Devolve o motivo do não, ou ''. */
export function porQueNaoTampa(jeito, caixa, { trava = false } = {}) {
  const m = caixa.medidas;
  if (!(m.parede > 0)) return 'Esta peça não é um recipiente. Marque "Oca, aberta em cima" nela primeiro.';
  if (!(m.piso > 0)) return 'Esta peça é aberta embaixo também. Dê um fundo a ela primeiro.';
  if (jeito === 'capa' || (jeito === 'dentro' && !trava)) return '';
  const o = jeito === 'corredica' ? 'A tampa de correr' : jeito === 'dobradica' ? 'A tampa com dobradiça' : 'A trava';
  if (caixa.forma !== 'caixa' || m.inclinacao) return `${o} é só para caixa de paredes retas, em pé.`;
  if (jeito === 'corredica') {
    if (m.canto > 0 || m.cima) return 'A tampa de correr é para caixa de canto vivo, sem borda redonda em cima. Zere o canto e a borda.';
    if (m.parede < 1.6) return 'A tampa de correr precisa de parede de 1,6 mm ou mais, para caber o trilho.';
    if (Math.min(m.largura, m.fundo) < 15) return 'A caixa é pequena demais para a tampa de correr.';
    return '';
  }
  if (jeito === 'dobradica' && m.largura - 2 * m.canto < 22) return 'A caixa é estreita demais para a dobradiça (o lado de trás precisa de 22 mm retos).';
  if (trava && m.largura - 2 * m.canto < LINGUETA.largura + 4) return 'A caixa é estreita demais para a trava.';
  if (trava && m.altura < COMPRIDA + 2) return 'A caixa é baixa demais para a trava (precisa de 12 mm de altura).';
  return '';
}

const conferir = (p) => { const e = porQueNaoTampa(p.jeito, p.caixa, p); if (e) throw new Error(e); };

/** A tampa de correr (ou o rasgo dela na caixa, com a folga). z = 0 é a face de baixo dela. */
function corredica(p, { rasgo = false } = {}) {
  const m = p.caixa.medidas, e = entraNaParede(m.parede, p.topo), g = rasgo ? p.folga : 0, vx = m.largura / 2 - m.parede, vy = m.fundo / 2 - m.parede;
  // contorno de baixo (com a aba que entra na parede) e o de cima; a frente (+x) é reta
  const frente = rasgo ? m.largura / 2 + 1 : m.largura / 2, base = (s) => forma2([[-vx - s, -vy - s], [frente, -vy - s], [frente, vy + s], [-vx - s, vy + s]]);
  const largo = base(e + g), liso = base(g + 0.01), z1 = rasgo ? p.topo + PASSA : p.topo, z0 = rasgo ? -p.folga : 0;
  const mo = novaMontagem(), ombro = e + (rasgo ? g * (RAIZ2 - 1) : 0);
  // sólido de 45°: um tronco reto e, em cima dele, as paredes em pé
  const L = [[largo, z0], [largo, g * (RAIZ2 - 1)], [liso, ombro], [liso, z1]].filter((x, i, l) => !i || x[1] > l[i - 1][1] + 1e-6);
  for (const [f, z] of L) for (const q of f[0]) mo.pos.push3(q.x / ESCALA, q.y / ESCALA, z);
  const n = L.length;
  mo.tri.push3(0, 2, 1); mo.tri.push3(0, 3, 2);
  for (let k = 0; k + 1 < n; k++) for (let i = 0; i < 4; i++) { const a = k * 4 + i, b = k * 4 + ((i + 1) % 4); mo.tri.push3(a, b, b + 4); mo.tri.push3(a, b + 4, a + 4); }
  const t = (n - 1) * 4;
  mo.tri.push3(t, t + 1, t + 2); mo.tri.push3(t, t + 2, t + 3);
  return { V: mo.pos.final(), T: mo.tri.final() };
}

/** Os gomos da dobradiça de trás: da caixa (os do meio) e da tampa (as pontas). */
function gomosDaCaixa(m) { return gomos(Math.min(m.largura - 2 * m.canto - 2, 90), 9, 0.4); }
const eixoDaTampa = (p) => ({ y: p.caixa.medidas.fundo / 2 + RAIO_DO_PINO + 0.4, z: p.caixa.medidas.altura + p.topo - RAIO_DO_PINO });

/** Tudo o que a tampa tem além da placa, no lugar da caixa fechada: gomos e linguetas. */
function pecasDaTampa(p, { de, soma, menos }) {
  const m = p.caixa.medidas, H = m.altura, r = [];
  if (p.jeito === 'dobradica') {
    const { y, z } = eixoDaTampa(p), lista = gomosDaCaixa(m).filter((_, i) => i % 2 === 0), braco = unir(retangulo(m.fundo / 2 - 0.5, H, y, H + p.topo), circulo(y, z, RAIO_DO_PINO));
    r.push(menos(soma(lista.map(([a, b]) => de(aoLongoDeX(braco, a, b)))), de(furoDoFio(y, z, fioFirme, m.largura))));
  }
  if (p.trava) {
    const { largura: L, grossura: g, vao, dente, fundura } = LINGUETA, zd = H - fundura - 0.4 - p.folga;
    for (const s of p.jeito === 'dobradica' ? [-1] : [-1, 1]) {
      const y0 = m.fundo / 2 + vao, q = (pts) => forma2(s < 0 ? pts.map(([y, z]) => [-y, z]).reverse() : pts);
      r.push(de(aoLongoDeX(unir(
        q([[m.fundo / 2 - 0.5, H], [y0 + g, H], [y0 + g, H + p.topo], [m.fundo / 2 - 0.5, H + p.topo]]),
        q([[y0, H - COMPRIDA], [y0 + g, H - COMPRIDA], [y0 + g, H + 0.5], [y0, H + 0.5]]),
        q([[y0 - dente, zd], [y0 + 0.2, zd - dente - 0.2], [y0 + 0.2, zd + dente + 0.2]]),
      ), -L / 2, L / 2)));
    }
  }
  return r;
}

function tampa(p) {
  conferir(p);
  if (p.jeito === 'corredica') {
    const m = p.caixa.medidas;
    return comSolidos(({ de, menos }) => {
      // a unha: um rebaixo redondo perto da frente, para puxar
      const r = 9, x = m.largura / 2 - Math.min(10, m.largura * 0.2), meia = Math.min(8, m.fundo / 4), mo = novaMontagem();
      extrudar(mo, poligonosParaExtrudar(circulo(x, p.topo + r - 0.7, r)), -meia, meia);
      const V = mo.pos.final(), P = new Float64Array(V.length);
      for (let i = 0; i < V.length; i += 3) { P[i] = V[i]; P[i + 1] = -V[i + 2]; P[i + 2] = V[i + 1]; }
      return menos(de(corredica(p)), de({ V: P, T: mo.tri.final() }));
    });
  }
  const { forma: contorno } = p, m = p.caixa.medidas, boca = bocaDoRecipiente(contorno, m), fora = virarForma(boca.fora), tan = inclinacaoDe(p.caixa), mo = novaMontagem();
  const topo = p.topo, h = topo + (p.encaixe || 0);
  if (p.jeito === 'capa') {
    // a tampa desce por fora: vale o contorno mais largo do pedaço que ela cobre
    const dentro = inflar(fora, p.folga + Math.max(0, tan) * p.encaixe, { reto: true }), casca = inflar(dentro, p.parede), abre = inflar(dentro, 0.4);
    empilhar(mo, [{ forma: casca, z: 0 }, { forma: casca, z: h }, { forma: abre, z: h }, { forma: dentro, z: h - 0.4 }, { forma: dentro, z: topo }]);
  } else if (p.jeito === 'dobradica') {
    empilhar(mo, [{ forma: fora, z: 0 }, { forma: fora, z: topo }]);
  } else {
    const aba = inflar(virarForma(boca.vao), -p.folga - Math.max(0, -tan) * p.encaixe);
    if (!caixaDe(aba)) throw new Error('A boca desta caixa é pequena demais para uma tampa por dentro.');
    const fina = inflar(aba, -0.4), oco = inflar(aba, -p.parede), niveis = [{ forma: fora, z: 0 }, { forma: fora, z: topo }, { forma: aba, z: topo }, { forma: aba, z: h - 0.4 }, { forma: fina.length ? fina : aba, z: h }];
    if (caixaDe(oco)) niveis.push({ forma: oco, z: h }, { forma: oco, z: topo });
    empilhar(mo, niveis);
  }
  const placa = { V: mo.pos.final(), T: mo.tri.final() };
  if (p.jeito !== 'dobradica' && !p.trava) return placa;
  const alto = m.altura + topo;
  return comSolidos((s) => {
    // os pedaços estão no lugar da caixa fechada; a tampa imprime de cabeça para baixo
    const mais = pecasDaTampa(p, s).map((x) => s.guardar(s.guardar(x.rotate([180, 0, 0])).translate([0, 0, alto])));
    return s.soma(s.de(placa), mais);
  });
}

/** O que muda na caixa: o rasgo da tampa de correr, os gomos da dobradiça e o ressalto da trava. */
function parDaTampa(p) {
  conferir(p);
  const m = p.caixa.medidas, H = m.altura;
  if (p.jeito === 'corredica') { const r = corredica(p, { rasgo: true }); for (let i = 2; i < r.V.length; i += 3) r.V[i] += H - p.topo; return r; }
  return comSolidos(({ de, soma, menos }) => {
    const l = [], y0 = m.fundo / 2;
    if (p.jeito === 'dobradica') {
      const { y, z } = eixoDaTampa(p), R = RAIO_DO_PINO, k = R / RAIZ2, zp = Math.min(H, z + R - 0.3);
      // o braço desce a 45° até a parede: imprime sem suporte
      const braco = unir(forma2([[y0 - 0.5, z - k - (y + k - y0) - 0.5], [y + k, z - k], [y, zp], [y0 - 0.5, zp]]), circulo(y, z, R));
      const lista = gomosDaCaixa(m).filter((_, i) => i % 2 === 1);
      l.push(menos(soma(lista.map(([a, b]) => de(aoLongoDeX(braco, a, b)))), de(furoDoFio(y, z, fioSolto(p.folga), m.largura))));
    }
    if (p.trava) {
      const d = LINGUETA.dente, z = H - LINGUETA.fundura, L = LINGUETA.largura - 1;
      for (const s of p.jeito === 'dobradica' ? [-1] : [-1, 1]) {
        const pts = [[y0 - 0.4, z - d - 0.4], [y0 + d, z], [y0 - 0.4, z + d + 0.4]];
        l.push(de(aoLongoDeX(forma2(s < 0 ? pts.map(([a, b]) => [-a, b]).reverse() : pts), -L / 2, L / 2)));
      }
    }
    return soma(l);
  });
}

const comMontagem = (fazer) => (p) => { const mo = novaMontagem(); fazer(p, mo); return { V: mo.pos.final(), T: mo.tri.final() }; };
export const ENCAIXES = {
  pote: comMontagem(pote), 'tampa-rosca': comMontagem(tampaDeRosca), parafuso: comMontagem(parafuso), porca: comMontagem(porca), 'furo-rosca': comMontagem(furoComRosca),
  'furo-ima': comMontagem((p, mo) => cheio(mo, [[p.diametro / 2 + p.folga, 0], [p.diametro / 2 + p.folga, alturaDaForma('furo-ima', p)]])),
  'furo-parafuso': comMontagem(furoDeParafuso), poste: comMontagem(poste), 'furo-parede': comMontagem(furoDePendurar),
  dobradica, tampa, 'par-da-tampa': parDaTampa,
};
/** A tampa precisa de algo na caixa também? */
export const mudaACaixa = (jeito, trava) => jeito === 'corredica' || jeito === 'dobradica' || !!trava;
