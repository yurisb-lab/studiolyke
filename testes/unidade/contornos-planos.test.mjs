// Balcão, etapa 4.6c: os jeitos do contorno no nome do lápis e no topo de bolo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerar, conferirPeca } from '../ajuda/planos.mjs';
import { area, subtrair, intersecao } from '../../js/base/formas2d.js';
import { JEITOS, nomeDoDetalhe } from '../../js/balcao/contornos.js';
import { LAPIS } from '../../js/balcao/planos/lapis.js';
import { TOPO } from '../../js/balcao/planos/topo.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';

const sobra = (a, b) => area(subtrair(a, b));
const juntos = (a, b) => area(intersecao(a, b));

for (const [produto, muda] of [[LAPIS, { texto: 'Maria Clara', enfeite: 'estrela' }], [TOPO, { texto: 'Maria Flor', idade: '5' }]]) {
  test(`${produto.nome}: os quatro jeitos novos`, async () => {
    for (const j of JEITOS) {
      const s = gerar(produto, { ...muda, contorno: j.id, filDetalhe: 3 });
      conferirPeca(s, `${produto.nome} ${j.nome}`);
      const parte = s.malha.objetos[0].partes.find((x) => x.extrusora === 3);
      assert.equal(parte ? parte.nome : '', nomeDoDetalhe(j.id), j.nome);
      if (j.detalhe) {
        assert.ok(sobra(s.formaDetalhe, s.base) < 0.02 && juntos(s.formaDetalhe, s.letras) < 0.02, `${j.nome}: detalhe na base e fora das letras`);
        assert.ok((await gravar3mf(s.malha, {})).pedacos.length > 0);
      }
    }
  });
}
