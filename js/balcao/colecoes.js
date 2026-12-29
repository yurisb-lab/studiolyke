// Coleções por tema (Balcão, etapa 4.12h): receitas prontas do chaveiro para pets, profissões,
// futebol, igreja, formatura, datas e lembrancinha de festa. Escolher uma troca os ajustes e
// guarda o nome, como nos modelos prontos. As cores são dos slots do AMS (1 preto, 4 branco).
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { unir, inflar, semFuros, retangulo, arredondar, mover, caixa, escalar, caminhoSvgDaForma } from '../base/formas2d.js';
import { desenhar } from '../base/desenhos.js';
import { formaDaBase } from './contornos.js';

const com = (enfeite, mais = {}) => ({ enfeite, posEnfeite: 'depois', tamanhoEnfeite: 95, ...mais });
const LEMBRANCA = { altura: 11, maximo: 65, base: 2.4, relevo: 0.8, borda: 3 };

export const COLECOES = Object.freeze([
  { id: 'pets', nome: 'Pets', modelos: [
    { id: 'pets-osso', nome: 'Ossinho', dica: 'Escreva o telefone em "Gravado no verso": quem achar o bichinho liga.', receita: { fonte: 'chewy', altura: 14, formato: 'osso', furo: 'cima', borda: 4 } },
    { id: 'pets-patinha', nome: 'Patinha', dica: 'A patinha vai junto do nome. O telefone cabe no verso.', receita: { fonte: 'fredoka', altura: 14, contorno: 'fofo', borda: 3, ...com('patinha') } },
    { id: 'pets-medalha', nome: 'Medalha', dica: 'Redonda, para nome curto. O telefone cabe no verso.', receita: { fonte: 'lilitaone', altura: 10, formato: 'circulo', furo: 'meio', borda: 3 } },
    { id: 'pets-casinha', nome: 'Casinha', dica: 'Placa com a casinha antes do nome.', receita: { fonte: 'baloo2', altura: 13, formato: 'arredondado', borda: 4, ...com('casa', { posEnfeite: 'antes' }) } },
  ] },
  { id: 'profissoes', nome: 'Profissões', modelos: [
    { id: 'prof-dentista', nome: 'Dentista', dica: 'Na segunda linha vai bem o sobrenome ou o CRO.', receita: { fonte: 'righteous', altura: 13, formato: 'capsula', borda: 4, ...com('dente', { posEnfeite: 'antes' }) } },
    { id: 'prof-professora', nome: 'Professora', dica: 'Letra de colégio e uma estrela. Na segunda linha: "Prof." ou a matéria.', receita: { fonte: 'graduate', altura: 13, formato: 'placa', borda: 4.5, ...com('estrela', { posEnfeite: 'antes' }) } },
    { id: 'prof-musica', nome: 'Música', dica: 'Para músicos e alunos: a nota acompanha o nome.', receita: { fonte: 'lobster', altura: 15, contorno: 'sombra', borda: 3, filDetalhe: 3, ...com('musica') } },
    { id: 'prof-saude', nome: 'Saúde', dica: 'Coração antes do nome, para enfermagem, cuidadores e agentes de saúde.', receita: { fonte: 'fredoka', altura: 13, formato: 'orelha', furo: 'dentro', borda: 5, ...com('coracao', { posEnfeite: 'antes', tamanhoEnfeite: 85 }) } },
    { id: 'prof-costura', nome: 'Costura', dica: 'Base com pesponto e um laço, para ateliê e artesanato.', receita: { fonte: 'leckerlione', altura: 15, contorno: 'costura', borda: 4.5, filDetalhe: 4, ...com('laco') } },
    { id: 'prof-eletricista', nome: 'Eletricista', dica: 'Placa reta com um raio.', receita: { fonte: 'anton', altura: 14, formato: 'hexagono', borda: 4, ...com('raio', { posEnfeite: 'antes' }) } },
  ] },
  { id: 'futebol', nome: 'Futebol', modelos: [
    { id: 'fut-camisa', nome: 'Nome e número', dica: 'Escreva o número da camisa na segunda linha. Na lista: Ana; 10', receita: { fonte: 'graduate', altura: 12, tamanhoLinha2: 100, formato: 'arredondado', borda: 4.5, furo: 'meio', aro: true, larguraAro: 1.4, filAro: 4 } },
    { id: 'fut-bola', nome: 'Com a bola', dica: 'A bola acompanha o nome. Troque as cores pelas do time.', receita: { fonte: 'passionone', altura: 15, contorno: 'duplo', borda: 4, filDetalhe: 2, ...com('bola', { filMiolo: 1 }) } },
    { id: 'fut-faixa', nome: 'Faixa de campeão', dica: 'Faixa com uma estrela de cada lado.', receita: { fonte: 'bebasneue', altura: 15, formato: 'faixa', borda: 4, ...com('estrela', { posEnfeite: 'lados', tamanhoEnfeite: 70 }) } },
  ] },
  { id: 'igreja', nome: 'Igreja', modelos: [
    { id: 'igr-cruz', nome: 'Cruz', dica: 'Para grupos, retiros e catequese.', receita: { fonte: 'oleoscript', altura: 14, formato: 'oval', borda: 3.5, ...com('cruz', { posEnfeite: 'antes' }) } },
    { id: 'igr-batismo', nome: 'Batizado', dica: 'Nuvem com a cruz. A data do batizado cabe na segunda linha ou no verso.', receita: { fonte: 'sniglet', altura: 12, formato: 'nuvem', borda: 4, ...com('cruz', { posEnfeite: 'antes', tamanhoEnfeite: 85 }) } },
    { id: 'igr-coral', nome: 'Coral', dica: 'A nota musical para o coral e o louvor.', receita: { fonte: 'galada', altura: 14, formato: 'capsula', borda: 4, ...com('musica', { posEnfeite: 'antes' }) } },
  ] },
  { id: 'formatura', nome: 'Formatura', modelos: [
    { id: 'form-capelo', nome: 'Capelo', dica: 'Escreva o ano ou o curso na segunda linha.', receita: { fonte: 'graduate', altura: 13, formato: 'etiqueta', furo: 'dentro', borda: 4.5, ...com('capelo', { posEnfeite: 'antes', tamanhoEnfeite: 120 }) } },
    { id: 'form-abc', nome: 'Turma do ABC', dica: 'Para a formatura dos pequenos. O ano cabe na segunda linha.', receita: { fonte: 'chewy', altura: 14, contorno: 'fofo', jeitoNome: 'danca', borda: 3.5, ...com('capelo', { tamanhoEnfeite: 120 }) } },
    { id: 'form-placa', nome: 'Placa da turma', dica: 'Com borda. Na segunda linha: "Direito 2026".', receita: { fonte: 'oswald', altura: 13, formato: 'placa', borda: 5, furo: 'meio', aro: true, larguraAro: 1.4, filAro: 4 } },
  ] },
  { id: 'datas', nome: 'Datas', modelos: [
    { id: 'data-maes', nome: 'Dia das Mães', dica: 'Uma flor de cada lado. No verso cabe um recado curto.', receita: { fonte: 'lobster', altura: 15, formato: 'ondinhas', borda: 4.5, ...com('flor', { posEnfeite: 'lados', tamanhoEnfeite: 70, filMiolo: 1 }) } },
    { id: 'data-pais', nome: 'Dia dos Pais', dica: 'Letra forte com uma estrela.', receita: { fonte: 'alfaslabone', altura: 12, formato: 'etiqueta', furo: 'dentro', borda: 4, ...com('estrela', { posEnfeite: 'antes', tamanhoEnfeite: 90 }) } },
    { id: 'data-namorados', nome: 'Namorados', dica: 'Para dois nomes que se encaixam, veja também o "Par que se completa".', receita: { fonte: 'pacifico', altura: 15, contorno: 'sombra', borda: 3, filDetalhe: 3, ...com('coracao', { tamanhoEnfeite: 80 }) } },
    { id: 'data-criancas', nome: 'Dia das Crianças', dica: 'As letras dançam, com uma estrela no fim.', receita: { fonte: 'dynapuff', altura: 14, contorno: 'fofo', jeitoNome: 'danca', borda: 3.5, ...com('estrela') } },
    { id: 'data-natal', nome: 'Natal', dica: 'Serve de etiqueta de presente e de enfeite da árvore.', receita: { fonte: 'sansitaswashed', altura: 14, formato: 'faixa', borda: 4, ...com('arvore', { posEnfeite: 'antes', tamanhoEnfeite: 115 }) } },
  ] },
  { id: 'festa', nome: 'Lembrancinha', festa: true, modelos: [
    { id: 'festa-infantil', nome: 'Festa infantil', dica: 'O nome do convidado na frente, e a festa no verso.', receita: { fonte: 'sniglet', contorno: 'fofo', ...LEMBRANCA, ...com('estrela') } },
    { id: 'festa-jardim', nome: 'Jardim', dica: 'Borboleta para festa e chá de bebê.', receita: { fonte: 'bubblegumsans', formato: 'nuvem', ...LEMBRANCA, ...com('borboleta', { posEnfeite: 'antes' }) } },
    { id: 'festa-realeza', nome: 'Realeza', dica: 'A coroa para 15 anos e festa de princesa ou príncipe.', receita: { fonte: 'oleoscript', formato: 'oval', ...LEMBRANCA, ...com('coroa', { posEnfeite: 'antes' }) } },
    { id: 'festa-casamento', nome: 'Casamento', dica: 'O nome do convidado na frente; os noivos e a data no verso.', receita: { fonte: 'grandhotel', formato: 'capsula', ...LEMBRANCA, altura: 13, ...com('coracao', { tamanhoEnfeite: 75 }) } },
  ] },
]);

const TODOS = COLECOES.flatMap((c) => c.modelos.map((m) => ({ ...m, colecao: c.id, festa: !!c.festa })));
export const daColecao = (id) => TODOS.find((m) => m.id === id);

/** O que vai no verso da lembrancinha: de quem é a festa e o dia. */
export const versoDaFesta = (quem, dia) => [quem, dia].map((t) => String(t || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ').slice(0, 60);

/** O desenho do botão, com risquinhos no lugar do nome: { corpo, miolo, nome } (caminhos SVG numa caixa de 64 × 22). */
export function iconeDaColecao({ receita: r }) {
  let nome = unir(...[[-8.6, 8], [-2.9, 6], [2.9, 6], [8.6, 6]].map(([x, h]) => arredondar(retangulo(x - 2.1, -4, x + 2.1, h - 4), 1)));
  if (r.formato === 'circulo') nome = escalar(nome, 0.55);
  let enfeite = null;
  if (r.enfeite) {
    const T = 9.5, c = caixa(nome), um = (lado) => mover(desenhar(r.enfeite, T).corpo, lado < 0 ? c.x0 - T / 2 - 1.4 : c.x1 + T / 2 + 1.4, 0);
    enfeite = r.posEnfeite === 'lados' ? unir(um(-1), um(1)) : um(r.posEnfeite === 'antes' ? -1 : 1);
  }
  const conteudo = enfeite ? unir(nome, enfeite) : nome;
  const base = r.formato ? formaDaBase(r.formato, conteudo, 2) : semFuros(inflar(conteudo, 2.2));
  const c = caixa(base), f = Math.min(60 / c.largura, 21 / c.altura);
  const d = (g) => (g ? caminhoSvgDaForma(escalar(mover(g, -(c.x0 + c.x1) / 2, -(c.y0 + c.y1) / 2), f)) : '');
  return { corpo: d(base), miolo: d(enfeite), nome: d(nome) };
}
