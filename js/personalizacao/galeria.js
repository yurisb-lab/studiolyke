// A tela inicial da Personalização (4.11a): todos os projetos abertos, por grupo. Digitando um
// nome, a foto de cada um troca, uma por vez, com o nome no lugar.
//
// São fotos, não peças 3D: o PC de 4 GB segura uma malha por vez. Quem faz a foto é a tela.js
// (aoFotografar), com o mesmo trabalhador que faz a prévia.
//
// Escrito do zero para o Fatiador L.Y.K.E 3D.

import { el } from '../base/ui/campos.js';
import { juntarProjetos, porGrupo } from './projetos.js';

const ESPERA_MS = 700;
const PEQUENA = 0.6; // letra com menos que isto da altura do original: o cartão avisa

/** aoFotografar(ficha, nome, vale) devolve { png (Blob), escala }; vale(): ainda interessa? aoAcabar: terminou todas. */
export function criarGaleria({ campo, lugar, aoFotografar, aoAcabar, maxTexto }) {
  const estado = { nome: '', fazendo: false, projetos: [] };
  const fotos = new Map(); // projeto → { url, escala } ou { erro }
  let vez = 0, rodando = false, espera = 0, visivel = true;

  const limpo = () => campo.value.replace(/\s+/g, ' ').trim().slice(0, maxTexto);
  const largar = (id) => { const f = fotos.get(id); if (f && f.url) URL.revokeObjectURL(f.url); fotos.delete(id); };

  function imagem(p) {
    const f = estado.nome && fotos.get(p.id);
    if (f && f.url) return el('span', { class: 'foto' }, el('img', { src: f.url, alt: '' }));
    const l = p.itens.filter((x) => x.miniatura).slice(0, 12);
    if (!l.length) return el('span', { class: 'foto', 'aria-hidden': 'true' });
    return el('span', { class: l.length > 1 ? 'foto varias' : 'foto' }, ...l.map((x) => el('img', { src: x.miniatura, alt: '' })));
  }

  function legenda(p) {
    const f = estado.nome && fotos.get(p.id), l = [];
    if (p.itens.length > 1) l.push(el('small', {}, `${p.itens.length} desenhos`));
    if (f && f.erro) l.push(el('small', { class: 'recado' }, f.erro));
    else if (f && f.escala < PEQUENA) l.push(el('small', { class: 'recado' }, `Letra pequena: ${Math.round(f.escala * 100)}% do original`));
    else if (!(f && f.url) && p.itens.every((x) => x.semDados)) l.push(el('small', { class: 'na-nuvem' }, 'Na nuvem: baixa ao abrir'));
    return l;
  }

  function encher(botao, p) {
    botao.classList.toggle('esperando', !!estado.nome && !fotos.has(p.id));
    botao.dataset.abrir = p.ultimo.id;
    botao.replaceChildren(imagem(p), el('span', { class: 'textos' }, el('strong', {}, p.nome), ...legenda(p)));
    return botao;
  }
  const cartao = (p) => el('li', { 'data-projeto': p.id }, encher(el('button', { type: 'button', class: 'cartao-arquivo' }), p));

  function desenhar() {
    const grupos = porGrupo(estado.projetos), titulo = grupos.length > 1 || (grupos.length === 1 && grupos[0].projetos[0].grupo);
    lugar.replaceChildren(...grupos.flatMap((g) => [titulo ? el('h2', {}, g.nome) : null, el('ul', { class: 'cartoes-arquivos' }, ...g.projetos.map(cartao))]).filter(Boolean));
  }

  const trocarCartao = (p) => { const li = [...lugar.querySelectorAll('[data-projeto]')].find((x) => x.dataset.projeto === p.id); if (li) encher(li.firstChild, p); }; // (o botão é o mesmo: não perde um toque no meio)
  const proximo = () => porGrupo(estado.projetos).flatMap((g) => g.projetos).find((p) => !fotos.has(p.id));

  /** Faz as fotos que faltam. Uma volta por vez; o nome mudou no meio, a volta nova começa quando esta larga. */
  async function fazer() {
    if (rodando) return;
    rodando = true;
    let fez = false;
    try {
      for (let p; visivel && estado.nome && (p = proximo());) {
        const minha = vez, vale = () => minha === vez && visivel;
        estado.fazendo = fez = true;
        let f;
        try {
          const { png, escala } = await aoFotografar(p.ultimo, estado.nome, vale);
          f = { url: URL.createObjectURL(png), escala };
        } catch (e) { if (vale()) console.warn(p.nome, e); f = { erro: e.message }; }
        if (!vale()) { if (f.url) URL.revokeObjectURL(f.url); continue; }
        largar(p.id);
        fotos.set(p.id, f);
        trocarCartao(estado.projetos.find((x) => x.id === p.id) || p);
      }
    } finally { rodando = false; estado.fazendo = false; }
    if (fez && visivel) aoAcabar();
  }

  /** O nome do campo passa a valer. Devolve se mudou. */
  function pegarNome() {
    if (limpo() === estado.nome) return false;
    vez++;
    [...fotos.keys()].forEach(largar);
    estado.nome = limpo();
    return true;
  }

  function mudouNome() {
    if (!pegarNome()) return;
    desenhar();
    fazer();
  }
  campo.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(mudouNome, limpo() ? ESPERA_MS : 0); });

  return {
    estado,
    /** A lista mudou (ou voltou para esta tela). */
    mostrar(fichas) {
      estado.projetos = juntarProjetos(fichas);
      for (const id of [...fotos.keys()]) if (!estado.projetos.some((p) => p.id === id)) largar(id);
      desenhar();
      if (visivel) fazer();
    },
    /** Saiu desta tela: larga a conta do meio. */
    parar() { clearTimeout(espera); vez++; visivel = false; },
    /** Voltou: o projeto que ele mexeu e os que deram erro são refeitos. */
    voltar(mexido) { visivel = true; pegarNome(); for (const [id, f] of [...fotos]) if (id === mexido || f.erro) largar(id); },
    /** O nome digitado, mesmo que ainda não tenha entrado nas fotos. */
    nome: limpo,
  };
}
