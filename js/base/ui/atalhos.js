// Atalhos de teclado (computador).
//   Ctrl+O abrir · Ctrl+E exportar 3MF · Ctrl+S salvar projeto
//   Ctrl+Z desfazer · Ctrl+Y ou Ctrl+Shift+Z refazer
//   F ou Z enquadrar (a seleção, se houver) · 0/1/3/7 vistas · P mostrar/esconder a pintura
//   Seleção: W varinha · L laço · Ctrl+D limpar · Ctrl+A tudo · Ctrl+I inverter · Ctrl+X recortar
//            Ctrl+Shift+X separar por cor (incrustação)
//   Corte: C liga/desliga · X Y Z direção · R gira 90° · setas/PageUp/PageDown movem
//          (Shift = 0,1 mm) · Enter corta · Esc sai
//   Pintar: T liga/desliga · B pincel · E borracha · K balde · I conta-gotas · R trocar cor · X espelho · [ ] tamanho · Esc sai
//   Peças: M liga/desliga · Ctrl+A todas · Ctrl+C copia · Ctrl+V cola · Delete exclui
//          setas movem (Shift = 0,1 mm) · Esc solta a escolha (de novo: sai)
//          R argolas de girar · F deitar pela face (fora do modo Peças, F e Z enquadram)

export function ligarAtalhos(acoes) {
  document.addEventListener('keydown', (e) => {
    const alvo = e.target;
    if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      acoes.abrir();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      acoes.exportar();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (acoes.salvar) acoes.salvar();
      return;
    }
    if (ctrl && !e.altKey && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      if (acoes.refazer) acoes.refazer();
      return;
    }
    if (ctrl && !e.altKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (acoes.desfazer) acoes.desfazer();
      return;
    }
    if (acoes.medida && acoes.medida.ativo() && !ctrl && e.key === 'Escape') {
      e.preventDefault();
      acoes.medida.sair();
      return;
    }
    const pecas = acoes.pecas;
    if (pecas && pecas.ativo() && !e.altKey) {
      const k = e.key.toLowerCase();
      let feito = true;
      if (ctrl && !e.shiftKey && k === 'a') pecas.todas();
      else if (ctrl && !e.shiftKey && k === 'c') pecas.copiar();
      else if (ctrl && !e.shiftKey && k === 'v') pecas.colar();
      else if (!ctrl && (k === 'delete' || k === 'backspace')) pecas.excluir();
      else if (!ctrl && k === 'escape') pecas.soltar();
      else if (!ctrl && k === 'm') pecas.alternar();
      else if (!ctrl && k === 'r' && pecas.argolas) pecas.argolas();
      else if (!ctrl && k === 'f' && pecas.deitar) pecas.deitar();
      else if (!ctrl && k.startsWith('arrow')) {
        const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k];
        if (d) pecas.mover(d[0], d[1], e.shiftKey);
        else feito = false;
      } else feito = false;
      if (feito) {
        e.preventDefault();
        return;
      }
    }
    const sel = acoes.selecao || {};
    if (ctrl && !e.altKey && e.shiftKey && e.key.toLowerCase() === 'x' && sel.incrustar) {
      e.preventDefault();
      sel.incrustar();
      return;
    }
    if (ctrl && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'x' && acoes.selecao && acoes.selecao.recortar) {
      e.preventDefault();
      acoes.selecao.recortar();
      return;
    }
    if (ctrl && !e.altKey && ['d', 'a', 'i'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      const f = { d: sel.limpar, a: sel.tudo, i: sel.inverter }[e.key.toLowerCase()];
      if (f) f();
      return;
    }
    if (ctrl || e.altKey) return;
    if (pecas && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      pecas.alternar();
      return;
    }
    // modo Pintar: T liga/desliga; dentro dele, B pincel, E borracha, K balde, I conta-gotas, R trocar cor, [ ] tamanho, Esc sai
    const tinta = acoes.tinta;
    if (tinta) {
      const k = e.key.toLowerCase();
      const dentro = { b: () => tinta.ferramenta('pincel'), e: () => tinta.ferramenta('borracha'), k: () => tinta.ferramenta('balde'), i: () => tinta.ferramenta('gotas'), r: () => tinta.ferramenta('trocar'), x: () => tinta.espelho(), '[': () => tinta.tamanho(-1), ']': () => tinta.tamanho(1), escape: () => tinta.alternar() };
      const fazer = k === 't' ? () => tinta.alternar() : tinta.ativo() ? dentro[k] : null;
      if (fazer) {
        e.preventDefault();
        fazer();
        return;
      }
    }
    const corte = acoes.corte;
    if (corte) {
      const k = e.key.toLowerCase();
      if (k === 'c') {
        e.preventDefault();
        corte.alternar();
        return;
      }
      if (corte.ativo()) {
        const fino = e.shiftKey ? 0.1 : 1;
        const passos = { arrowup: 1, arrowdown: -1, pageup: 10, pagedown: -10 };
        let feito = true;
        if (k === 'x' || k === 'y' || k === 'z') corte.eixo(k);
        else if (k === 'r') corte.girar();
        else if (k === 'enter') corte.confirmar();
        else if (k === 'escape') corte.sair();
        else if (passos[k]) corte.mover(passos[k] * fino);
        else feito = false;
        if (feito) {
          e.preventDefault();
          return;
        }
      }
    }
    const mapa = {
      f: () => acoes.enquadrar(),
      z: () => acoes.enquadrar(),
      w: () => sel.ferramenta && sel.ferramenta('varinha'),
      l: () => sel.ferramenta && sel.ferramenta('laco'),
      p: () => acoes.pintura && acoes.pintura(),
      b: () => sel.ferramenta && sel.ferramenta('pincel'),
      g: () => sel.pintar && sel.pintar(),
      '[': () => sel.pincel && sel.pincel(-1),
      ']': () => sel.pincel && sel.pincel(1),
      1: () => acoes.vista('frente'),
      3: () => acoes.vista('lado'),
      7: () => acoes.vista('cima'),
      0: () => acoes.vista('iso'),
    };
    const fazer = mapa[e.key.toLowerCase()];
    if (fazer) {
      e.preventDefault();
      fazer();
    }
  });
}
