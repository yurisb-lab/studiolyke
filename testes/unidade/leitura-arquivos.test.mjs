// Etapa 1.14e: cores padrão do 3MF, cor 0 a 255 no OBJ, números inválidos, arquivos pela
// metade e a foto do 3MF depois de mexer na peça.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { ler3mf } from '../../js/base/io/3mf.js';
import { gravar3mf } from '../../js/base/io/3mf-gravar.js';
import { lerObj, lerObjColorido } from '../../js/base/io/obj.js';
import { lerPly } from '../../js/base/io/ply.js';
import { lerStl } from '../../js/base/io/stl.js';
import { caixaDaMalha } from '../../js/base/malha.js';

const bytes = (t) => new TextEncoder().encode(t);

// ---------- 3MF de outros programas ----------

const TETRA = [[0, 0, 0], [10, 0, 0], [0, 10, 0], [0, 0, 10]];
const FACES = [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]];
const malhaXml = (atributos = []) => `<mesh><vertices>${TETRA.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices><triangles>${FACES.map(([a, b, c], i) => `<triangle v1="${a}" v2="${b}" v3="${c}" ${atributos[i] || ''}/>`).join('')}</triangles></mesh>`;

async function tresMf(recursos, itens, extras = {}) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
  zip.file('3D/3dmodel.model', `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02"><resources>${recursos}</resources><build>${itens}</build></model>`);
  for (const [k, v] of Object.entries(extras)) zip.file(k, v);
  return zip.generateAsync({ type: 'uint8array' });
}
const tons = (m, t) => [...m.corSuave.slice(t * 9, t * 9 + 9)];
const VERMELHO = [255, 0, 0], AZUL = [0, 0, 255], VERDE = [0, 128, 0], BRANCO = [255, 255, 255];
const tres = (c) => [...c, ...c, ...c];
const BASES = '<basematerials id="1"><base name="a" displaycolor="#FF0000"/><base name="b" displaycolor="#0000FFFF"/></basematerials>';

test('3MF com cor por peça (basematerials): cada peça abre com a cor dela', async () => {
  const m = await ler3mf(await tresMf(`${BASES}<object id="2" type="model" pid="1" pindex="0">${malhaXml()}</object><object id="3" type="model" pid="1" pindex="1">${malhaXml()}</object><object id="4" type="model">${malhaXml()}</object>`,
    '<item objectid="2"/><item objectid="3" transform="1 0 0 0 1 0 0 0 1 30 0 0"/><item objectid="4" transform="1 0 0 0 1 0 0 0 1 60 0 0"/>'), JSZip);
  assert.equal(m.corSuave.length, m.indices.length * 3);
  assert.deepEqual([tons(m, 0), tons(m, 7), tons(m, 9)], [tres(VERMELHO), tres(AZUL), tres(BRANCO)]);
});

test('3MF com cor por triângulo e por canto (colorgroup), também espelhado', async () => {
  const grupo = '<m:colorgroup id="5"><m:color color="#FF0000"/><m:color color="#0000FF"/><m:color color="#008000"/></m:colorgroup>';
  const xml = `${grupo}<object id="2" type="model">${malhaXml(['', 'pid="5" p1="1"', 'pid="5" p1="0" p2="1" p3="2"', ''])}</object>`;
  const m = await ler3mf(await tresMf(xml, '<item objectid="2"/>'), JSZip);
  assert.deepEqual([0, 1, 2, 3].map((t) => tons(m, t)), [tres(BRANCO), tres(AZUL), [...VERMELHO, ...AZUL, ...VERDE], tres(BRANCO)]);
  const e = await ler3mf(await tresMf(xml, '<item objectid="2" transform="-1 0 0 0 1 0 0 0 1 0 0 0"/>'), JSZip);
  // a cor continua no mesmo ponto da peça
  for (let k = 0; k < 3; k++) {
    const v = e.indices[6 + k], ponto = [-e.posicoes[v * 3], e.posicoes[v * 3 + 1], e.posicoes[v * 3 + 2]].map((x) => x + 0);
    const canto = FACES[2].findIndex((f) => TETRA[f].join() === ponto.join());
    assert.deepEqual([...e.corSuave.slice(18 + k * 3, 21 + k * 3)], [VERMELHO, AZUL, VERDE][canto], `canto ${canto}`);
  }
});

test('3MF: tudo no mesmo cinza não é cor; cor em imagem avisa; com filamentos do Bambu nada muda', async () => {
  const cinza = await ler3mf(await tresMf(`<basematerials id="1"><base name="a" displaycolor="#B4B4B4"/></basematerials><object id="2" pid="1" pindex="0">${malhaXml()}</object>`, '<item objectid="2"/>'), JSZip);
  assert.ok(!cinza.corSuave && !cinza.avisos.length);
  const imagem = await ler3mf(await tresMf(`<m:texture2dgroup id="7" texid="6"><m:tex2coord u="0" v="0"/></m:texture2dgroup><object id="2" pid="7" pindex="0">${malhaXml()}</object>`, '<item objectid="2"/>'), JSZip);
  assert.ok(!imagem.corSuave && imagem.avisos.some((a) => /imagem \(textura\)/.test(a)), imagem.avisos.join());
  const bambu = await ler3mf(await tresMf(`${BASES}<object id="2" pid="1" pindex="0">${malhaXml()}</object>`, '<item objectid="2"/>',
    { 'Metadata/project_settings.config': JSON.stringify({ filament_colour: ['#00FF00'], filament_settings_id: ['PLA'] }) }), JSZip);
  assert.ok(!bambu.corSuave && bambu.filamentos.length === 1);
});

// ---------- OBJ ----------

const objCor = (cores) => bytes(`${TETRA.map((p, i) => `v ${p.join(' ')} ${cores[i]}`).join('\n')}\n${FACES.map((f) => `f ${f.map((v) => v + 1).join(' ')}`).join('\n')}\n`);

test('OBJ com cor de 0 a 255: o 1 continua escuro; de 0 a 1 continua igual', async () => {
  const a = await lerObjColorido(objCor(['1 40 200', '0 1 1', '1 1 1', '255 128 0']));
  assert.deepEqual([...a.corSuave.slice(0, 9)], [1, 40, 200, 1, 1, 1, 0, 1, 1]);
  const b = await lerObjColorido(objCor(['1 0.5 0', '0 1 1', '1 1 1', '0 0 0']));
  assert.deepEqual([...b.corSuave.slice(0, 3)], [255, 128, 0]);
});

// ---------- números inválidos e arquivos pela metade ----------

const finita = (m, nome) => {
  assert.ok(m.posicoes.every(Number.isFinite), `${nome}: sobrou número inválido`);
  const c = caixaDaMalha(m);
  assert.ok(c.tamanho.every((x) => x <= 10.001), `${nome}: medidas estragadas (${c.tamanho})`);
  assert.ok(m.avisos.some((a) => /números inválidos/.test(a)), `${nome}: sem aviso (${m.avisos})`);
};
const stlTexto = (tris, fim = true) => bytes(`solid peca\n${tris.map((t) => `facet normal 0 0 0\nouter loop\n${t.map((p) => `vertex ${p.join(' ')}`).join('\n')}\nendloop\nendfacet`).join('\n')}\n${fim ? 'endsolid peca\n' : ''}`);
const TRIS = FACES.map((f) => f.map((v) => TETRA[v]));

test('número inválido no STL de texto, no OBJ e no PLY: a face sai, com aviso, e as medidas ficam certas', async () => {
  const ruim = ['nan', '-nan', 'inf', '1e999'];
  for (const r of ruim) {
    const s = lerStl(stlTexto([...TRIS, [[r, 0, 0], [5, 0, 0], [0, 5, 0]]]));
    finita(s, `STL ${r}`);
    assert.equal(s.indices.length / 3, 4);
    // o primeiro vértice é o ruim (não há vértice bom antes dele)
    const o = lerObj(bytes(`v ${r} 0 0\n${TETRA.map((p) => `v ${p.join(' ')}`).join('\n')}\nf 1 2 3\n${FACES.map((f) => `f ${f.map((v) => v + 2).join(' ')}`).join('\n')}\n`));
    finita(o, `OBJ ${r}`);
    assert.equal(o.indices.length / 3, 4);
    const p = await lerPly(bytes(`ply\nformat ascii 1.0\nelement vertex 5\nproperty float x\nproperty float y\nproperty float z\nelement face 5\nproperty list uchar int vertex_indices\nend_header\n${r} 0 0\n${TETRA.map((q) => q.join(' ')).join('\n')}\n3 0 1 2\n${FACES.map((f) => `3 ${f.map((v) => v + 1).join(' ')}`).join('\n')}\n`));
    finita(p, `PLY ${r}`);
    assert.equal(p.indices.length / 3, 4);
  }
  // sem nada errado: nenhum aviso
  assert.deepEqual(lerStl(stlTexto(TRIS)).avisos, []);
});

test('STL e PLY pela metade dizem isso, em português', async () => {
  const n = 40, b = new Uint8Array(84 + n * 50), dv = new DataView(b.buffer);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) dv.setFloat32(84 + t * 50 + 12 + k * 4, t + k * k, true);
  assert.equal(lerStl(b).indices.length / 3, n);
  assert.throws(() => lerStl(b.subarray(0, 84 + 15 * 50 + 7)), /pela metade: chegaram 15 de 40/);
  const s = lerStl(stlTexto(TRIS, false));
  assert.ok(s.indices.length === 12 && s.avisos.some((a) => /cortado no fim/.test(a)));
  // um texto que não é STL não ganha o aviso errado
  assert.equal(lerStl(bytes('<html>página de erro do site</html>'.repeat(10))).indices.length, 0);
  const cab = (f) => `ply\nformat ${f} 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nelement face 4\nproperty list uchar int vertex_indices\nend_header\n`;
  await assert.rejects(lerPly(bytes(`${cab('ascii')}0 0 0\n1 0 0\n`)), /pela metade/);
  await assert.rejects(lerPly(new Uint8Array([...bytes(cab('binary_little_endian')), ...new Uint8Array(30)])), /pela metade/);
  await assert.rejects(lerPly(bytes(`${cab('ascii')}0 0 0\n1 0 0\n0 1 0\n0 0 1\nnan 0 1 2\n`)), /estragado/);
});

// ---------- foto do 3MF ----------

test('foto nova no 3MF: as antigas saem; sem foto nova, as do arquivo voltam iguais', async () => {
  const foto = (x) => new Uint8Array([0x89, 0x50, x]);
  const fotos = { 'Metadata/plate_1.png': foto(1), 'Metadata/plate_1_small.png': foto(2), 'Metadata/plate_no_light_1.png': foto(3), 'Metadata/plate_2.png': foto(4), 'Auxiliaries/.thumbnails/thumbnail_3mf.png': foto(5) };
  const m = await ler3mf(await tresMf(`<object id="2">${malhaXml()}</object>`, '<item objectid="2"/>', { ...fotos, 'Metadata/meu-anexo.png': foto(6) }), JSZip);
  const abrir = async (o) => JSZip.loadAsync(await new Blob((await gravar3mf(m, o)).pedacos).arrayBuffer());
  const igual = await abrir({});
  for (const c of Object.keys(fotos)) assert.ok(igual.file(c), c);
  const nova = await abrir({ miniatura: foto(9) });
  assert.deepEqual([...(await nova.file('Metadata/plate_1.png').async('uint8array'))], [...foto(9)]);
  for (const c of Object.keys(fotos).slice(1)) assert.ok(!nova.file(c), `${c} é da peça de antes`);
  assert.ok(nova.file('Metadata/meu-anexo.png'), 'o resto do arquivo continua');
  assert.match(await nova.file('_rels/.rels').async('string'), /plate_1\.png/);
});
