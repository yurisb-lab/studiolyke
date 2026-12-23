// A dica dos botões (etapa 1.15b): o que o botão faz, o atalho e, se ele estiver apagado,
// o motivo. Aparece com o mouse parado em cima, com o foco do teclado ou com o dedo (ou a
// caneta) segurando o botão. O texto vem do "title" de cada um; enquanto a dica está na
// tela, o "title" fica guardado, para o navegador não mostrar a dele junto.

const ESPERA = 380;       // mouse parado
const SEGURAR = 450;      // dedo segurando (o mesmo tempo do menu da peça)
const EMENDA = 300;       // de um botão para o vizinho, sem esperar de novo
const ALVO = '[title], [data-dica], button:disabled, [aria-disabled="true"]';
const TECLA = /^([\s\S]*?)\s*\(((?:(?:Ctrl|Shift|Alt)\s?\+\s?)*(?:Delete|Enter|Esc|[A-Z0-9]))\)\.?$/;

/** "Refazer (Ctrl+Y)" → { texto: 'Refazer', tecla: 'Ctrl Y' } */
export function separarTecla(titulo) {
  const r = TECLA.exec(String(titulo || '').trim());
  return r ? { texto: r[1], tecla: r[2].replace(/\s?\+\s?/g, ' ') } : { texto: String(titulo || '').trim(), tecla: '' };
}

/**
 * @param {{ dados?: (el: Element) => ({ nome?: string, texto?: string, tecla?: string, motivo?: string }|null) }} opcoes
 *   dados: o que o app sabe do botão (completa ou troca o que veio do "title")
 */
export function ligarDicas({ dados = () => null } = {}) {
  const caixa = document.createElement('div');
  caixa.id = 'dica';
  caixa.className = 'dica-botao';
  caixa.setAttribute('role', 'tooltip');
  caixa.hidden = true;
  document.body.appendChild(caixa);

  let espera = 0, sumiu = 0, atual = null, segurou = false, toque = null;

  const alvoDe = (e) => (e.target && e.target.closest ? e.target.closest(ALVO) : null);

  function esconder() {
    clearTimeout(espera);
    if (atual) {
      if (atual.dataset.titulo !== undefined) {
        if (!atual.title) atual.title = atual.dataset.titulo;
        delete atual.dataset.titulo;
      }
      atual = null;
      sumiu = performance.now();
    }
    caixa.hidden = true;
  }

  function mostrar(el) {
    if (atual === el) return;
    esconder();
    if (!el.isConnected || !el.getClientRects().length) return;
    const doApp = dados(el) || {};
    const { texto, tecla } = separarTecla(el.title);
    const d = { nome: '', texto, tecla, motivo: '', ...doApp };
    if (!d.nome && !d.texto && !d.motivo) return;
    if (el.title) { el.dataset.titulo = el.title; el.title = ''; }
    atual = el;
    const linha = (classe, t) => { const p = document.createElement('p'); p.className = classe; p.textContent = t; return p; };
    caixa.replaceChildren();
    const topo = linha(d.nome ? 'nome' : 'texto', d.nome || d.texto);
    if (d.tecla) topo.appendChild(Object.assign(document.createElement('kbd'), { textContent: d.tecla }));
    if (d.nome || d.texto) caixa.appendChild(topo);
    if (d.nome && d.texto) caixa.appendChild(linha('texto', d.texto));
    if (d.motivo) caixa.appendChild(linha('motivo', d.motivo));
    // do teclado o toque não precisa: quem segurou o dedo não tem Ctrl
    caixa.classList.toggle('do-toque', !!toque);
    caixa.hidden = false;
    posicionar(el);
  }

  function posicionar(el) {
    const m = 8;
    const r = el.getBoundingClientRect(), w = caixa.offsetWidth, h = caixa.offsetHeight;
    // o painel fica encostado na direita: a dica sai para o lado da peça
    const lateral = innerWidth >= 700 && el.closest('.lado');
    let x = lateral ? r.left - w - 10 : r.left + r.width / 2 - w / 2;
    let y = lateral ? r.top + r.height / 2 - h / 2 : r.bottom + m;
    if (!lateral && (toque || y + h > innerHeight - m) && r.top - h - m >= m) y = r.top - h - m; // o dedo taparia embaixo
    if (lateral && x < m) { x = r.left; y = r.top - h - m >= m ? r.top - h - m : r.bottom + m; }
    caixa.style.left = `${Math.max(m, Math.min(innerWidth - w - m, x))}px`;
    caixa.style.top = `${Math.max(m, Math.min(innerHeight - h - m, y))}px`;
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const el = alvoDe(e);
    if (el === atual && el) return;
    toque = null;
    esconder();
    if (el) espera = setTimeout(() => mostrar(el), performance.now() - sumiu < EMENDA ? 0 : ESPERA);
  });
  document.documentElement.addEventListener('pointerleave', esconder);
  document.addEventListener('focusin', (e) => {
    const el = alvoDe(e);
    if (el && el === e.target && el.matches(':focus-visible') && !el.matches('input, select, textarea')) { toque = null; mostrar(el); }
  });
  document.addEventListener('focusout', esconder);
  document.addEventListener('pointerdown', (e) => {
    esconder();
    segurou = false;
    toque = null;
    if (e.pointerType === 'mouse') return;
    const el = alvoDe(e);
    if (!el || el.closest('input, select, textarea')) return;
    toque = { x: e.clientX, y: e.clientY };
    espera = setTimeout(() => { mostrar(el); segurou = !!atual; }, SEGURAR);
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (toque && !segurou && Math.hypot(e.clientX - toque.x, e.clientY - toque.y) > 10) clearTimeout(espera);
  }, { passive: true, capture: true });
  for (const n of ['pointerup', 'pointercancel']) {
    document.addEventListener(n, () => {
      if (!toque) return;
      clearTimeout(espera);
      // a dica do dedo fica mais um pouco, para dar tempo de ler
      if (segurou) espera = setTimeout(esconder, 2500);
    }, true);
  }
  // quem segurou queria ler, não apertar
  document.addEventListener('click', (e) => {
    if (!segurou) return;
    segurou = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  document.addEventListener('contextmenu', (e) => { if (toque && alvoDe(e)) e.preventDefault(); });
  document.addEventListener('scroll', esconder, true);
  document.addEventListener('keydown', esconder, true);
  window.addEventListener('blur', esconder);
  return { esconder };
}
