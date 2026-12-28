// Balcão, etapa 4.7a: beirada macia, miolo aberto, brilho e argola em cima, no meio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fontes, conferirPeca, arestasRuins } from '../ajuda/planos.mjs';
import { area, caixa, subtrair, intersecao, inflar, circulo, separar, textoEmForma, girar } from '../../js/base/formas2d.js';
import { volumeDe, novaMontagem } from '../../js/base/extrudar.js';
import { extrudarMacio, miolosAbertos, miolosDaForma, brilhoDasLetras, raioMacio } from '../../js/balcao/acabamento.js';
import { desenhar, gerarChaveiro, normalizar } from '../../js/balcao/chaveiro.js';

const juntos = (a, b) => area(intersecao(a, b));
const volume = (s, nome) => { const p = s.malha.objetos[0].partes.find((x) => x.nome === nome); return volumeDe(s.malha.posicoes, s.malha.indices, p.primeiroTriangulo, p.primeiroTriangulo + p.numTriangulos); };
const tudo = { macia: true, mioloAberto: true, brilho: true, relevo: 2, furo: 'meio' };

test('guardados antigos abrem iguais: nada ligado por padrão', () => {
  const r = normalizar({ texto: 'Ana' });
  assert.deepEqual([r.macia, r.mioloAberto, r.brilho], [false, false, false]);
  assert.equal(normalizar({ macia: 'sim', furo: 'meio' }).macia, true);
  assert.equal(normalizar({ furo: 'meio' }).furo, 'meio');
});

for (const lote of [['pacifico', 'leckerlione', 'cookie', 'modak'], ['dynapuff', 'chango', 'fredoka', 'bevan'], ['creepster', 'pressstart2p', 'titanone', 'bangers']]) {
  test(`tudo ligado, a peça fecha e fica inteira: ${lote.join(', ')}`, () => {
    for (const fonte of lote) for (const texto of ['Emily', 'João Bê']) {
      const p = { ...tudo, texto, fonte, altura: 16 };
      const s = gerarChaveiro(p, fontes), d = desenhar(p, fontes), rotulo = `${fonte} ${texto}`;
      conferirPeca({ ...s, base: d.base }, rotulo);
      assert.ok(juntos(d.buracos, d.base) < 0.02 && juntos(d.buracos, d.letras) < 0.02, `${rotulo}: o miolo fica livre`);
      assert.ok(area(subtrair(d.letrasInteiras, d.base)) < 0.02, `${rotulo}: nenhuma letra no ar`);
      assert.ok(juntos(d.brilho, d.letras) < 0.02 && area(subtrair(d.brilho, d.base)) < 0.02, `${rotulo}: o brilho mostra a base`);
      // a beirada tira um pouco da letra, nunca mais que a curva
      const cheio = area(d.letras) * p.relevo, v = volume(s, 'Letras');
      assert.ok(v <= cheio * 1.001 && v > cheio * 0.6, `${rotulo}: volume ${(v / cheio).toFixed(2)}`);
      assert.equal(s.malha.objetos[0].partes.length, 2, 'nenhuma cor a mais');
    }
  });
}

test('beirada macia: a altura é a mesma e a quina vira curva', () => {
  const m = novaMontagem(), forma = circulo(0, 0, 10);
  const n = extrudarMacio(m, forma, 3, 5, raioMacio(2));
  const pos = Float32Array.from(m.pos.final()), malha = { posicoes: pos, indices: m.tri.final() };
  assert.equal(arestasRuins(malha, { primeiroTriangulo: 0, numTriangulos: n }), 0);
  const raio = (z) => { let r = 0; for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i + 2] - z) < 1e-4) r = Math.max(r, Math.hypot(pos[i], pos[i + 1])); return r; };
  assert.ok(Math.abs(raio(3) - 10) < 0.02 && Math.abs(raio(5) - 8.8) < 0.05, `${raio(3)} embaixo, ${raio(5)} em cima`);
});

test('forma fina demais para a curva sai reta, e não some', () => {
  const m = novaMontagem(), fina = [[{ x: 0, y: 0 }, { x: 20000, y: 0 }, { x: 20000, y: 250 }, { x: 0, y: 250 }]];
  const n = extrudarMacio(m, fina, 0, 2, 1.2);
  assert.ok(Math.abs(volumeDe(Float32Array.from(m.pos.final()), m.tri.final(), 0, n) - 10) < 0.2);
});

test('miolo aberto: os dois do B e o do a; letra sem buraco não muda', () => {
  const letra = (t, altura = 40) => textoEmForma(fontes.get('titanone'), t, { altura }).forma;
  assert.equal(miolosDaForma(letra('B')).length, 2);
  assert.equal(separar(miolosAbertos(letra('B'))).length, 2);
  assert.equal(miolosAbertos(letra('M')).length, 0);
  // letra pequena: o buraco que o bico fecharia não é cortado
  assert.equal(miolosAbertos(letra('e', 5)).length, 0);
  // sobra um filete de base em volta, quando cabe
  const b = letra('O'), buraco = miolosAbertos(b), miolo = miolosDaForma(b)[0];
  assert.ok(area(subtrair(inflar(buraco, 1), miolo)) < 0.05);
});

test('brilho: um por letra, sempre com parede em volta; letra fina avisa', () => {
  for (const fonte of ['modak', 'dynapuff', 'chango', 'pacifico']) for (const altura of [14, 20, 50]) {
    const { forma, glifos } = textoEmForma(fontes.get(fonte), 'Emily', { altura });
    const b = brilhoDasLetras(forma, glifos, altura);
    if (b.forma.length) assert.ok(area(subtrair(inflar(b.forma, 0.65), forma)) < 0.05, `${fonte} ${altura}: parede em volta do risquinho`);
    if (altura >= 20 && fonte !== 'pacifico') assert.equal(b.sem, 0, `${fonte} ${altura}: ${b.sem} sem brilho`);
  }
  const s = gerarChaveiro({ texto: 'Ana', fonte: 'graduate', altura: 8, brilho: true }, fontes);
  assert.ok(s.avisos.some((a) => /finas demais para o brilho/.test(a)), s.avisos.join(' | '));
});

test('argola em cima, no meio: no centro do nome, com qualquer formato', () => {
  for (const formato of ['contorno', 'nuvem', 'coracao']) for (const texto of ['Emily', 'Bia']) {
    const p = { texto, formato, furo: 'meio' }, d = desenhar(p, fontes), c = caixa(d.base);
    assert.ok(Math.abs(d.furo.x - (c.x0 + c.x1) / 2) < 0.6, `${texto} ${formato}: furo em ${d.furo.x.toFixed(1)}`);
    assert.ok(d.furo.y > 0 && c.y1 - d.furo.y < 4.2, 'lá em cima');
    conferirPeca({ ...gerarChaveiro(p, fontes), base: d.base }, `${texto} ${formato}`);
  }
});

test('embutido, contornos e borda colorida combinam com o acabamento', () => {
  for (const muda of [{ estilo: 'embutido' }, { contorno: 'duplo' }, { contorno: 'sombra' }, { contorno: 'costura' }, { contorno: 'fofo', aro: true }, { enfeite: 'flor', filMiolo: 2 }, { enfeite: 'coracao' }]) {
    const p = { ...tudo, texto: 'Bia', fonte: 'dynapuff', altura: 18, ...muda };
    conferirPeca({ ...gerarChaveiro(p, fontes), base: desenhar(p, fontes).base }, JSON.stringify(muda));
  }
});

test('girar: 90° no sentido contrário ao do relógio', () => {
  const c = caixa(girar([[{ x: 0, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 2000 }, { x: 0, y: 2000 }]], 90));
  assert.deepEqual([c.x0, c.x1, c.y0, c.y1], [-2, 0, 0, 10]);
});
