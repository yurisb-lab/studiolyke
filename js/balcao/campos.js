// Campos que se repetem nos formulários do Balcão: fontes, filamentos do AMS e enfeites.

import { FONTES, NOMES_ESTILO, fichaDaFonte } from '../base/fontes.js';
import { ENFEITES, iconeDoEnfeite } from './enfeites.js';
import { SLOTS } from './padroes.js';

export const familiaCss = (f) => `"L ${f.arquivo.replace(/-[^-]*\.ttf$/, '')}"`;

/**
 * A grade de fontes (cada cartão mostra a amostra na própria letra), com os botões que
 * filtram pelo grupo. Só o grupo aberto baixa as letras das amostras (modo leve).
 */
export function montarFontes(caixa, nomeCampo = 'fonte') {
  const filtro = document.createElement('div');
  filtro.className = 'filtro-fontes';
  filtro.setAttribute('role', 'group');
  filtro.setAttribute('aria-label', 'Grupo de fontes');
  for (const [id, nome] of [...Object.entries(NOMES_ESTILO), ['todas', 'Todas']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.grupoFontes = id;
    const n = document.createElement('small');
    n.textContent = String(id === 'todas' ? FONTES.length : FONTES.filter((f) => f.estilo === id).length);
    b.append(`${nome} `, n);
    b.addEventListener('click', () => filtrarFontes(caixa, id));
    filtro.append(b);
  }
  caixa.replaceChildren(filtro);
  for (const f of FONTES) {
    const l = document.createElement('label');
    l.className = 'fonte';
    l.title = `${f.nome} (${f.licenca})`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = f.id;
    const amostra = document.createElement('span');
    amostra.className = 'amostra';
    amostra.style.fontFamily = `${familiaCss(f)}, system-ui, sans-serif`;
    amostra.textContent = f.nome;
    const nome = document.createElement('span');
    nome.className = 'nome-fonte';
    nome.textContent = f.nome;
    l.append(r, amostra, nome);
    caixa.append(l);
  }
  filtrarFontes(caixa, FONTES[0].estilo);
}

/** Mostra só as fontes do grupo ('todas' = o catálogo inteiro). A escolhida continua valendo, mesmo escondida. */
function filtrarFontes(caixa, grupo) {
  caixa.dataset.grupo = grupo;
  caixa.querySelectorAll('[data-grupo-fontes]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.grupoFontes === grupo)));
  caixa.querySelectorAll('.fonte').forEach((l) => { l.hidden = grupo !== 'todas' && fichaDaFonte(l.querySelector('input').value).estilo !== grupo; });
}

/** Abriu outra receita: se a fonte dela está escondida, abre o grupo dela. */
export function mostrarFonteEscolhida(caixa) {
  const r = caixa.querySelector('.fonte input:checked');
  if (r && r.closest('.fonte').hidden) filtrarFontes(caixa, fichaDaFonte(r.value).estilo);
}

/** Lista suspensa de fontes, por grupo. geral: o texto da primeira opção (segue a fonte geral). */
export function seletorDeFonte(rotulo, valor = '', geral = 'Fonte geral') {
  const s = document.createElement('select');
  s.setAttribute('aria-label', rotulo);
  s.append(new Option(geral, ''));
  for (const [id, nome] of Object.entries(NOMES_ESTILO)) {
    const g = document.createElement('optgroup');
    g.label = nome;
    g.append(...FONTES.filter((f) => f.estilo === id).map((f) => new Option(f.nome, f.id)));
    s.append(g);
  }
  s.value = valor;
  return s;
}

/** Os quatro filamentos do AMS. */
export function montarSlots(caixa, nomeCampo) {
  caixa.replaceChildren();
  for (const s of SLOTS) {
    const l = document.createElement('label');
    l.className = 'slot';
    l.title = `Filamento ${s.n}: ${s.nome}`;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = nomeCampo;
    r.value = String(s.n);
    r.setAttribute('aria-label', `Filamento ${s.n}, ${s.nome}`);
    const b = document.createElement('span');
    b.className = 'bolinha';
    b.style.background = s.cor;
    b.style.color = clara(s.cor) ? '#15171a' : '#ffffff';
    b.textContent = String(s.n);
    l.append(r, b);
    caixa.append(l);
  }
}

/** Os botões das formas de enfeite (o ícone é desenhado depois que o Clipper2 chega). */
export function montarFormas(caixa) {
  const campo = caixa.dataset.campo;
  caixa.replaceChildren();
  const lista = [...(caixa.dataset.nenhum ? [{ id: 'nenhum', nome: 'Nenhum' }] : []), ...ENFEITES];
  for (const e of lista) {
    const l = document.createElement('label');
    l.className = 'forma';
    l.title = e.nome;
    const r = document.createElement('input');
    r.type = 'radio';
    r.name = campo;
    r.value = e.id;
    r.setAttribute('aria-label', e.nome);
    let figura;
    if (e.id === 'nenhum') {
      figura = document.createElement('span');
      figura.className = 'sem';
    } else {
      figura = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      figura.setAttribute('viewBox', '-11 -11 22 22');
      figura.setAttribute('aria-hidden', 'true');
      figura.dataset.forma = e.id;
    }
    const nome = document.createElement('span');
    nome.className = 'nome-forma';
    nome.textContent = e.nome;
    l.append(r, figura, nome);
    caixa.append(l);
  }
}

/** Desenha os ícones das formas (precisa do Clipper2). */
export function desenharIcones() {
  const icones = new Map(ENFEITES.map((e) => [e.id, iconeDoEnfeite(e.id)]));
  document.querySelectorAll('.forma svg[data-forma]').forEach((svg) => {
    const ic = icones.get(svg.dataset.forma);
    svg.innerHTML = `<path class="corpo" fill-rule="evenodd" d="${ic.d}"/>${ic.miolo ? `<path class="miolo" d="${ic.miolo}"/>` : ''}`;
  });
}

function clara(cor) {
  const n = parseInt(cor.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
