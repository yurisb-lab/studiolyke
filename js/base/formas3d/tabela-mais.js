// A continuação da tabela das formas (js/base/formas3d/tabela.js): peças que encaixam (C7) e
// formas livres (C9). Além de "medidas", cada uma pode ter:
//   escolhas  [{ id, nome, opcoes: [[valor, nome]…], padrao }]   o que se escolhe numa lista
//   prontas   [{ nome, medidas }]                                tamanhos de um toque
//   papel     'furo' = nasce como furo
//   sobe      (p) → altura da peça, quando não é a medida "altura"
//   solidos   true, ou (p) → true: usa o manifold-3d
//   acertar   (r, medidas, acertarMedidas)                       o que depende de outra medida
//
// Escrito do zero para o Fatiador L.Y.K.E 3D. Tudo em mm.

const m = (id, nome, padrao, eixo, extra = {}) => ({ id, nome, padrao, min: 0.4, max: 256, passo: 0.1, eixo, inteiro: false, mm: true, ...extra });
const semUnidade = (d) => ({ ...d, mm: false });
const um = (v) => Math.round(v * 1000) / 1000;

/** O raio do nó da dobradiça: maior que a espessura, para as duas abas fecharem uma na outra. */
export const raioDaDobradica = (p) => Math.max(2.6, p.espessura + 0.2);
export const PASSA = 0.5; // mm: quanto um furo passa da face, para abrir de verdade
const folga = m('folga', 'Folga por lado', 0.15, '', { min: 0, max: 0.6, passo: 0.05 });
const passo = m('passo', 'Passo da rosca', 3, '', { min: 1.5, max: 8 });

/** Parafusos de metal: furo livre, cabeça cônica, cabeça cilíndrica (diâmetro e altura), porca (chave e altura) e rosca no plástico. */
export const PARAFUSOS = Object.freeze({
  M2: { livre: 2.4, cone: 4.4, cabeca: 4.3, altCabeca: 2.2, porca: 4.2, altPorca: 1.8, morde: 1.7 },
  'M2.5': { livre: 2.9, cone: 5.5, cabeca: 5, altCabeca: 2.7, porca: 5.2, altPorca: 2.2, morde: 2.2 },
  M3: { livre: 3.4, cone: 6.9, cabeca: 6, altCabeca: 3.2, porca: 5.7, altPorca: 2.7, morde: 2.6 },
  M4: { livre: 4.5, cone: 9.2, cabeca: 7.6, altCabeca: 4.2, porca: 7.2, altPorca: 3.5, morde: 3.5 },
  M5: { livre: 5.5, cone: 11.5, cabeca: 9.2, altCabeca: 5.2, porca: 8.2, altPorca: 5, morde: 4.4 },
});
const tamanho = { id: 'tamanho', nome: 'Parafuso', opcoes: Object.keys(PARAFUSOS).map((k) => [k, k.replace('.', ',')]), padrao: 'M3' };

export const JEITOS_DA_TAMPA = Object.freeze([
  ['capa', 'Por fora'], ['dentro', 'Por dentro'], ['corredica', 'De correr'], ['dobradica', 'Com dobradiça'],
]);

/** A rosca de um pote de diâmetro por fora 2R: { ponta, fundo (raios), prof, boca }. A tampa usa a mesma conta. */
export function medidasDaRosca({ diametro, parede, passo: p }) {
  const prof = profundidadeDaRosca(p), ponta = diametro / 2 - parede - 0.4;
  return { prof, ponta, fundo: ponta - prof, boca: ponta - prof - parede };
}
export const profundidadeDaRosca = (p) => Math.min(1.5, p * 0.3);

const acertarPote = (r) => {
  r.passo = um(Math.min(r.passo, r.rosca / 1.5));
  r.parede = um(Math.min(r.parede, r.diametro / 2 - 0.4 - profundidadeDaRosca(r.passo) - r.parede > 3 ? r.parede : 1.2));
};

const CONTORNOS_DA_LIGACAO = [['redondo', 'Redondo'], ['retangulo', 'Retângulo'], ['arredondado', 'Canto redondo'], ['triangulo', 'Triângulo'], ['hexagono', 'Hexágono'], ['estrela', 'Estrela'], ['flor', 'Flor'], ['coracao', 'Coração']];

export const FORMAS_MAIS = Object.freeze([
  // tampas e roscas (C7a, C7b e C7d)
  { id: 'pote', nome: 'Pote com rosca', grupo: 'encaixe', medidas: [m('diametro', 'Diâmetro', 50, 'xy', { min: 20 }), m('altura', 'Altura', 50, 'z', { min: 12 }), m('parede', 'Parede', 2, '', { min: 1.2, max: 8 }), m('piso', 'Fundo', 2, '', { min: 0.6, max: 20 }), m('rosca', 'Altura da rosca', 9, '', { min: 4, max: 40 }), passo],
    acertar(r) { acertarPote(r); r.altura = um(Math.max(r.altura, r.rosca + r.piso + 2 * r.parede + 4)); } },
  { id: 'tampa-rosca', nome: 'Tampa de rosca', grupo: 'encaixe', medidas: [m('diametro', 'Diâmetro do pote', 50, 'xy', { min: 20 }), m('topo', 'Espessura', 2, '', { min: 0.8, max: 20 }), m('parede', 'Parede do pote', 2, '', { min: 1.2, max: 8 }), m('rosca', 'Altura da rosca', 9, '', { min: 4, max: 40 }), passo, folga],
    escolhas: [{ id: 'pega', nome: 'Lado', opcoes: [['ranhuras', 'Com ranhuras'], ['lisa', 'Lisa']], padrao: 'ranhuras' }], sobe: (p) => p.topo + p.rosca + 0.4, acertar: acertarPote },
  { id: 'parafuso', nome: 'Parafuso', grupo: 'encaixe', medidas: [m('diametro', 'Diâmetro', 16, '', { min: 10, max: 100 }), m('altura', 'Comprimento da rosca', 25, 'z', { min: 4 }), m('chave', 'Largura da cabeça', 26, '', { min: 10, max: 160 }), m('cabeca', 'Altura da cabeça', 7, '', { min: 2, max: 60 }), passo],
    sobe: (p) => p.altura + p.cabeca, acertar(r) { r.chave = um(Math.max(r.chave, r.diametro + 2)); } },
  { id: 'porca', nome: 'Porca', grupo: 'encaixe', medidas: [m('diametro', 'Parafuso', 16, '', { min: 10, max: 100 }), m('altura', 'Altura', 10, 'z', { min: 4 }), m('chave', 'Largura', 26, '', { min: 14, max: 160 }), passo, folga],
    acertar(r) { r.chave = um(Math.max(r.chave, r.diametro + 5)); } },
  { id: 'furo-rosca', nome: 'Furo com rosca', grupo: 'encaixe', papel: 'furo', medidas: [m('diametro', 'Parafuso', 16, '', { min: 10, max: 100 }), m('altura', 'Fundura', 15, '', { min: 4 }), passo, folga], sobe: (p) => p.altura + PASSA },
  { id: 'dobradica', nome: 'Dobradiça', grupo: 'encaixe', par: true, solidos: true, clipper: true, medidas: [m('largura', 'Comprimento', 40, 'x', { min: 12 }), m('aba', 'Largura da aba', 18, '', { min: 6, max: 150 }), m('espessura', 'Espessura', 2.4, '', { min: 1.2, max: 6 }), folga],
    escolhas: [{ ...tamanho, id: 'furos', nome: 'Furos na aba', opcoes: [['', 'Sem furo'], ...tamanho.opcoes], padrao: 'M3' }],
    sobe: (p) => 2 * raioDaDobradica(p), acertar(r, v) { r.lado = v.lado === 'b' ? 'b' : 'a'; } },
  // nascem pelo botão "Fazer a tampa" (guardam as medidas da caixa)
  { id: 'tampa', nome: 'Tampa', grupo: 'feita', fixa: true, solidos: (p) => p.jeito === 'dobradica' || p.jeito === 'corredica' || !!p.trava, medidas: [m('topo', 'Espessura', 2, '', { min: 0.8, max: 20 }), m('encaixe', 'Quanto encaixa', 6, '', { min: 2, max: 60 }), m('parede', 'Parede da tampa', 1.6, '', { min: 0.8, max: 10 }), folga], sobe: alturaDaTampa, acertar: acertarTampa },
  { id: 'par-da-tampa', nome: 'Encaixe da tampa', grupo: 'feita', fixa: true, solidos: (p) => p.jeito !== 'corredica', medidas: [m('topo', 'Espessura', 2, '', { min: 0.8, max: 20 }), folga], sobe: (p) => p.caixa.medidas.altura, acertar: acertarTampa },

  // ferragem (C7c)
  { id: 'furo-ima', nome: 'Furo de ímã', grupo: 'ferragem', papel: 'furo', medidas: [m('diametro', 'Diâmetro do ímã', 8, '', { min: 2, max: 60 }), m('altura', 'Altura do ímã', 3, '', { min: 0.5, max: 40 }), folga], sobe: (p) => p.altura + 0.2 + PASSA,
    prontas: [[8, 3], [8, 2], [6, 3], [6, 2], [10, 2]].map(([diametro, altura]) => ({ nome: `${diametro} × ${altura}`, medidas: { diametro, altura } })) },
  { id: 'furo-parafuso', nome: 'Furo de parafuso', grupo: 'ferragem', papel: 'furo', medidas: [m('altura', 'Fundura', 20, '', { min: 2 })], sobe: (p) => p.altura + PASSA,
    escolhas: [tamanho, { id: 'cabeca', nome: 'Jeito', opcoes: [['passante', 'Reto, o parafuso passa'], ['cone', 'Cabeça cônica embutida'], ['cilindro', 'Cabeça cilíndrica embutida'], ['porca', 'Vaga de porca'], ['morde', 'Rosca direto no plástico']], padrao: 'passante' }] },
  { id: 'poste', nome: 'Pino de parafuso', grupo: 'ferragem', medidas: [m('diametro', 'Diâmetro', 7, '', { min: 4, max: 40 }), m('altura', 'Altura', 12, 'z', { min: 3 })], escolhas: [tamanho],
    acertar(r) { r.diametro = um(Math.max(r.diametro, PARAFUSOS[r.tamanho].morde + 2.4)); } },
  { id: 'furo-parede', nome: 'Furo de pendurar', grupo: 'ferragem', papel: 'furo', clipper: true, medidas: [m('cabeca', 'Cabeça do prego', 8, '', { min: 3, max: 30 }), m('haste', 'Haste', 4, '', { min: 1.5, max: 20 }), m('curso', 'Quanto desce', 8, '', { min: 2, max: 60 }), m('altura', 'Fundura', 5, '', { min: 2.4, max: 40 })], sobe: (p) => p.altura + PASSA,
    acertar(r) { r.haste = um(Math.min(r.haste, r.cabeca - 1)); } },

  // formas livres (C9a, C9b e C9d)
  { id: 'ligacao', nome: 'Ligar dois contornos', grupo: 'livre', medidas: [m('largura', 'Largura embaixo', 50, 'x', { min: 2 }), m('fundo', 'Prof. embaixo', 50, 'y', { min: 2 }), m('larguraCima', 'Largura em cima', 40, 'x', { min: 2 }), m('fundoCima', 'Prof. em cima', 40, 'y', { min: 2 }), m('altura', 'Altura', 60, 'z', { min: 1 }), semUnidade(m('giro', 'Torção', 0, '', { min: -720, max: 720 })), m('barriga', 'Barriga', 0, '', { min: -60, max: 60 }), m('parede', 'Parede (0: maciça)', 0, '', { min: 0, max: 30 }), m('piso', 'Fundo', 2, '', { min: 0, max: 50 })],
    escolhas: [{ id: 'embaixo', nome: 'Embaixo', opcoes: CONTORNOS_DA_LIGACAO, padrao: 'arredondado' }, { id: 'emcima', nome: 'Em cima', opcoes: CONTORNOS_DA_LIGACAO, padrao: 'redondo' }], clipper: true,
    acertar(r) { if (r.parede > 0) r.parede = Math.max(0.8, r.parede); r.piso = um(Math.min(r.piso, r.altura * 0.8)); } },
  { id: 'caminho', nome: 'Caminho', grupo: 'livre', dado: 'caminho', medidas: [m('largura', 'Largura', 40, 'x'), m('altura', 'Comprimento', 40, 'y'), m('grossura', 'Grossura', 6, '', { min: 0.8, max: 60 })], clipper: true,
    escolhas: [{ id: 'corte', nome: 'Formato', opcoes: [['meia', 'Meia-cana'], ['redondo', 'Redondo'], ['quadrado', 'Quadrado']], padrao: 'meia' }, { id: 'pose', nome: 'Posição', opcoes: [['deitado', 'Deitado'], ['pe', 'Em pé']], padrao: 'deitado' }],
    sobe: (p) => (p.pose === 'pe' ? p.altura : alturaDoCorte(p)) },
  { id: 'luminaria', nome: 'Casca vazada', grupo: 'livre', medidas: [m('diametro', 'Diâmetro', 90, 'xy', { min: 15 }), m('altura', 'Altura', 120, 'z', { min: 10 }), m('parede', 'Parede', 2, '', { min: 1.2, max: 10 }), m('vao', 'Tamanho do furo', 12, '', { min: 2, max: 80 }), m('barra', 'Entre os furos', 2.4, '', { min: 1.2, max: 40 }), m('aro', 'Aro liso', 6, '', { min: 1, max: 60 }), m('piso', 'Fundo', 0, '', { min: 0, max: 20 }), m('soquete', 'Furo do soquete', 40, '', { min: 0, max: 200 })], clipper: true, solidos: (p) => p.piso > 0,
    escolhas: [{ id: 'padrao', nome: 'Furos', opcoes: [['colmeia', 'Colmeia'], ['losangos', 'Losangos'], ['furos', 'Redondos'], ['listras', 'Listras']], padrao: 'losangos' }, { id: 'formato', nome: 'Formato', opcoes: [['redonda', 'Redonda'], ['quadrada', 'Quadrada'], ['ondulada', 'Ondulada']], padrao: 'redonda' }],
    acertar(r) { r.vao = um(Math.min(r.vao, r.diametro * 0.6)); r.aro = um(Math.min(r.aro, r.altura / 2 - 1)); r.soquete = um(Math.min(r.soquete, r.diametro * 0.7)); } },
  { id: 'trelica', nome: 'Treliça', grupo: 'feita', solidos: true, medidas: [m('largura', 'Largura', 40, 'x'), m('fundo', 'Profundidade', 40, 'y'), m('altura', 'Altura', 40, 'z'), m('celula', 'Tamanho da célula', 12, '', { min: 5, max: 80 }), m('parede', 'Parede', 1.2, '', { min: 0.8, max: 8 }), m('aro', 'Base e topo maciços', 1.2, '', { min: 0, max: 40 })],
    acertar(r) { r.parede = um(Math.min(r.parede, r.celula * 0.3)); } },
]);

/** Quanto sobe o corte de um caminho deitado. */
export const alturaDoCorte = (p) => (p.corte === 'meia' ? p.grossura * 0.6 : p.grossura);

function alturaDaTampa(p) {
  if (p.jeito === 'corredica') return p.topo;
  if (p.jeito === 'dobradica') return p.trava ? p.topo + COMPRIDA : Math.max(p.topo, 2 * RAIO_DO_PINO);
  return Math.max(p.topo + p.encaixe, p.trava ? p.topo + COMPRIDA : 0);
}
export const RAIO_DO_PINO = 3; // mm: o nó da dobradiça da tampa
export const COMPRIDA = 10; // mm: a lingueta da trava

function acertarTampa(r, v, acertarMedidas) {
  const c = v.caixa && v.caixa.medidas ? v.caixa : { forma: 'caixa', medidas: { largura: 40, fundo: 30, altura: 20, parede: 2 } };
  r.caixa = { forma: c.forma, medidas: acertarMedidas(c.forma, c.medidas) };
  r.jeito = JEITOS_DA_TAMPA.some(([id]) => id === v.jeito) ? v.jeito : 'dentro';
  if (r.jeito !== 'capa' && r.jeito !== 'corredica') r.trava = !!v.trava; // (a de correr e a de fora seguram sozinhas)
  if (r.jeito === 'dobradica' || r.jeito === 'corredica') r.topo = Math.max(1.6, r.topo);
  if (r.encaixe != null) r.encaixe = um(Math.min(r.encaixe, r.caixa.medidas.altura * 0.8));
}
