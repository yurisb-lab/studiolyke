// Confere a lista de nomes antes de imprimir (Balcão, etapa 4.12e): nome repetido, acento que pode
// ter faltado ("Joao") e nome todo em minúsculas. Só aponta: quem decide é o Yuri.
// Trabalha no texto da lista ("Ana x2; 1º ano"), e só mexe no que vem antes do ponto e vírgula.
// Sem tela, para os testes rodarem no Node.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { linhasDaLista, quantidadeDoNome, comQuantidade } from '../base/lote.js';

// nomes que quase sempre levam acento (os que valem dos dois jeitos, como Nicolas, ficam de fora)
const COM_ACENTO = `Abílio Acácio Aécio Ágata Ágatha Alícia Amália Amélia Américo André Andréa Andréia Ângela Ângelo Antônia Antônio Araújo Átila Áurea Aurélio Bárbara
Benício Betânia Cássia Cássio Caíque Cândida Cândido Cecília Célia Célio César Cícera Cícero Cláudia Cláudio Conceição Débora Eloá Eloísa Emília Érica Érico Érika Estêvão Eugênia Eugênio
Fábia Fábio Fátima Fabrício Felícia Flávia Flávio Glória Gonçalves Hélio Heloísa Hortência Ícaro Inácio Inês Ísis Íris Jéssica João José Josué Júlia Júlio Júnior Laís Lázaro Leônidas
Letícia Lídia Lívia Lúcia Lúcio Luís Luísa Maísa Marília Mário Márcia Márcio Mônica Moisés Natália Nívea Noé Noêmia Olívia Otávio Patrícia Plínio Raíssa Régis Rogério Rômulo Rosângela Rúbia Sebastião Sérgio
Sílvia Sílvio Simão Sônia Taís Tânia Tarcísio Thaís Tomás Valéria Verônica Vinícius Vitória Zélia Zoé`.split(/\s+/);
const semAcento = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '');
const chaveDe = (t) => semAcento(t).toLowerCase().replace(/\s+/g, ' ').trim();
const CERTO = new Map(COM_ACENTO.map((n) => [chaveDe(n), n]));
const PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/** "joao" → "joão", "JOAO" → "JOÃO", "Joao" → "João"; null = nada a dizer. */
export function acentoDe(palavra) {
  const certo = CERTO.get(palavra.toLowerCase()); // (quem já tem acento não está no mapa)
  if (!certo) return null;
  return palavra === palavra.toLowerCase() ? certo.toLowerCase() : palavra === palavra.toUpperCase() ? certo.toUpperCase() : certo;
}
const temLetra = (t) => t.toLowerCase() !== t.toUpperCase();
const minusculo = (t) => temLetra(t) && t === t.toLowerCase();
const comMaiuscula = (t) => t.split(' ').map((p, i) => (i && PEQUENAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');

/** As linhas da lista: [{ nome (só o nome), linha (com a quantidade), qtd, tudo (sem a quantidade) }]. */
const lerLinhas = (texto) => linhasDaLista(texto, { virgulas: !String(texto).includes(';') }).map((linha) => {
  const { nome: tudo, qtd } = quantidadeDoNome(linha);
  return { linha, tudo, qtd, nome: tudo.split(';')[0].trim() };
});

/**
 * O que vale conferir: { repetidos: [{ chave, nome, vezes }], acentos: [{ de, para }], minusculas: [nome] }.
 * certos: o que o Yuri já disse que está certo ("joao", "2x:ana").
 */
export function conferirNomes(texto, certos = new Set()) {
  const linhas = lerLinhas(texto), iguais = new Map(), acentos = new Map(), minusculas = new Set();
  for (const x of linhas) {
    const k = chaveDe(x.tudo);
    iguais.set(k, { chave: `2x:${k}`, nome: (iguais.get(k) || x).nome, vezes: (iguais.get(k) || { vezes: 0 }).vezes + 1 });
    for (const p of x.nome.split(/[\s-]+/)) { const para = acentoDe(p); if (para && !certos.has(p.toLowerCase())) acentos.set(p, para); }
    if (minusculo(x.nome) && !certos.has(`min:${x.nome}`)) minusculas.add(x.nome);
  }
  return { repetidos: [...iguais.values()].filter((x) => x.vezes > 1 && !certos.has(x.chave)), acentos: [...acentos].map(([de, para]) => ({ de, para })), minusculas: [...minusculas] };
}

/** Troca só o nome da linha (a quantidade e o que vem depois do ";" ficam). */
const comNome = (x, nome) => { const i = x.tudo.indexOf(';'); return comQuantidade(i < 0 ? nome : `${nome}; ${x.tudo.slice(i + 1).trim()}`, x.qtd); };

/** A lista com os acentos trocados: trocas = [{ de, para }]. */
export function porAcentos(texto, trocas) {
  const mapa = new Map(trocas.map((t) => [t.de, t.para]));
  return lerLinhas(texto).map((x) => comNome(x, x.nome.split(/([\s-]+)/).map((p) => mapa.get(p) || p).join(''))).join('\n');
}
/** Os nomes todos em minúsculas, com a primeira letra maiúscula. */
export const porMaiusculas = (texto) => lerLinhas(texto).map((x) => (minusculo(x.nome) ? comNome(x, comMaiuscula(x.nome)) : x.linha)).join('\n');
/** Deixa só a primeira das linhas repetidas (chaves: as de conferirNomes). */
export function tirarRepetidos(texto, chaves) {
  const vistos = new Set();
  return lerLinhas(texto).filter((x) => { const k = `2x:${chaveDe(x.tudo)}`, sai = vistos.has(k) && chaves.includes(k); vistos.add(k); return !sai; }).map((x) => x.linha).join('\n');
}

/** Para imprimir uma prova: o nome mais comprido (é o que mostra primeiro se algo não couber). */
export function nomeDaProva(nomes) {
  return [...nomes].sort((a, b) => b.nome.length - a.nome.length)[0];
}
