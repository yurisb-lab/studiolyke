// Letras soltas (bloco 4.8): cada letra numa peça, para a placa de encaixar e o alfabeto avulso.
//
//   letraSolta     a letra (ou o símbolo ♥ ★ ✿ ☁) com as ligações baixas do acento e do pingo
//   enfileirar     as letras lado a lado, sempre com a mesma parede entre elas
//   pecaDaLetra    a peça: beirada macia em cima e o pé um tiquinho menor, para entrar no vão
//   coresDasLetras o filamento de cada uma: todas iguais, coloridas ou escolhidas

import { inflar, aliviar, unir, intersecao, mover, escalar, caixa, area, textoEmForma } from '../../base/formas2d.js';
import { letrasDaFonte, letrasVistas, fichaDaFonte } from '../../base/fontes.js';
import { raioMacio } from '../acabamento.js';
import { enfeitarPingos } from '../pingos.js';
import { distanciaDasCores } from '../cores-livres.js';
import { formaDeBase } from './formas-de-base.js';
import { camadaMacia } from './pecas-de-letra.js';
import { ErroPlano, conferirTraco, montarPeca, ligar, opcao, filamento } from './comum.js';

const SIMBOLOS = [['coracao', /^[♥❤♡💙💚💛💜🧡🖤🤍🤎💗💖]/u, 'coração'], ['estrela', /^[★☆⭐🌟]/u, 'estrela'], ['flor', /^[✿❀🌸🌼🌺]/u, 'flor'], ['nuvem', /^[☁]/u, 'nuvem']];
const PE = 0.4, PE_RECUO = 0.2; // mm: o pé da letra é menor, para a primeira camada amassada não travar no vão
const CONTRASTE = 170; // (distanciaDasCores)

const simbolo = (l) => SIMBOLOS.find(([, r]) => r.test(l));
/** As letras e os símbolos do texto, sem os espaços. */
export const letrasDoTexto = (texto) => letrasVistas(String(texto || '').normalize('NFC')).filter((l) => l.trim());
/** Como a letra se chama na lista de peças do Bambu. */
export const nomeDaLetra = (l) => (simbolo(l) || [])[2] || l;

/** { forma, ligacao } apoiada na linha de base, começando em x = 0; null se a fonte não tem a letra. */
export function letraSolta(fonte, l, altura, { engrossar = false, coracao = false, avisos = [] } = {}) {
  const s = simbolo(l);
  let forma;
  if (s) {
    // do tamanho de uma maiúscula, apoiado na linha
    const f = formaDeBase(s[0], altura), c = caixa(f), k = altura / c.altura;
    forma = mover(escalar(f, k), -c.x0 * k, -c.y0 * k);
  } else {
    const { texto, faltam } = letrasDaFonte(fonte, l);
    if (faltam.length || !texto) return null;
    const t = textoEmForma(fonte, texto, { altura, pingos: coracao });
    forma = t.forma;
    if (!forma.length) return null;
    if (coracao && /[ij]/.test(texto)) {
      const c = enfeitarPingos(forma, t.glifos, altura, 'coracao');
      if (c) forma = unir(c.letras, c.corpo); else avisos.push('Nesta fonte o "i" não tem pingo solto: o coração não entra. Escolha outra fonte.');
    }
    forma = conferirTraco(mover(forma, -caixa(forma).x0, 0), engrossar, avisos);
  }
  const ligacao = ligar(forma, { largura: Math.max(3, altura * 0.12) });
  return { forma: aliviar(forma, 0.01), ligacao: ligacao.length ? ligacao : [] };
}

/** As peças lado a lado: "vao" mm no ponto mais apertado. formas: [forma ou número (um espaço, em mm)]. Devolve os x. */
export function enfileirar(formas, vao) {
  const xs = [];
  let antes = null, espaco = 0, fim = 0; // antes: a última forma, já no lugar
  for (const f of formas) {
    if (typeof f === 'number') { espaco += f; xs.push(null); continue; }
    const c = caixa(f);
    let x = -c.x0;
    if (antes) {
      const gorda = inflar(antes, vao), bate = (d) => area(intersecao(gorda, mover(f, d, 0))) > 1e-3;
      // do lado (não bate nunca) voltando até encostar, sem entrar debaixo da vizinha
      let hi = fim + vao - c.x0, lo = hi - c.largura * 0.35;
      if (!bate(lo)) hi = lo; else for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (bate(m)) lo = m; else hi = m; }
      x = hi + espaco;
    }
    antes = mover(f, x, 0);
    fim = Math.max(fim, caixa(antes).x1);
    espaco = 0;
    xs.push(x);
  }
  return xs;
}

/** A peça de uma letra: base = até onde vai a ligação do acento (mm). */
export function pecaDaLetra({ forma, ligacao }, { nome, fil, grossura, ligacaoAte, macia }) {
  const pe = inflar(forma, -PE_RECUO), raio = macia ? Math.min(raioMacio(grossura), 1.2) : 0;
  return montarPeca(nome, [{ nome: 'Letra', fil, fatias: [[pe, 0, PE], ...(ligacao.length ? [[ligacao, 0, ligacaoAte]] : [])], solidos: [camadaMacia(forma, PE, grossura, raio)] }]);
}

/** Os filamentos que aparecem em cima de "fil" (null = todos; pelo menos dois), na ordem do AMS. */
function comContraste(r, fil) {
  const todos = [1, 2, 3, 4].filter((n) => n !== fil);
  if (!fil || !r.cores) return todos;
  const longe = (n) => distanciaDasCores(r.cores[n - 1], r.cores[fil - 1]), bons = todos.filter((n) => longe(n) >= CONTRASTE);
  return bons.length > 1 ? bons : todos.sort((a, b) => longe(b) - longe(a)).slice(0, 2).sort();
}
/** O filamento de cada letra. fundo: o da placa (as coloridas não repetem ele). */
export function coresDasLetras(r, quantas, fundo = null) {
  const fila = comContraste(r, fundo);
  return Array.from({ length: quantas }, (_, i) => (r.pintar === 'uma' ? r.filLetras : (r.pintar === 'escolher' && r.coresLetras[i]) || fila[i % fila.length]));
}

/** Os campos de cor das letras (os dois produtos usam). letras(r): as que estão no texto; fundo(r): a cor embaixo delas. */
export const camposDasCores = (letras, fundo = () => null) => [
  opcao('pintar', 'Cores das letras', 'variadas', [['uma', 'Uma cor'], ['variadas', 'Coloridas'], ['escolher', 'Eu escolho', (r, lote) => !lote]], { efetiva: (r, lote) => (lote && r.pintar === 'escolher' ? 'variadas' : r.pintar) }),
  filamento('filLetras', 'Letras', 2, { mostrar: (r) => r.pintar === 'uma' }),
  { k: 'coresLetras', tipo: 'letras', rotulo: 'Toque na letra para trocar a cor', padrao: [], letras, cores: (r) => coresDasLetras(r, letras(r).length, fundo(r)), mostrar: (r, lote) => r.pintar === 'escolher' && !lote },
];

/** Avisa das letras que a fonte não tem. */
export function avisarFaltam(faltam, idDaFonte, avisos) {
  if (faltam.length) avisos.push(`A fonte ${fichaDaFonte(idDaFonte).nome} não tem: ${[...new Set(faltam)].join(' ')}. Troque a fonte ou tire do texto.`);
  if (faltam.length > 60) throw new ErroPlano('A fonte escolhida não tem essas letras.');
}
