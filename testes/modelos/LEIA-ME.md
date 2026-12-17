# Modelos de referência

Coloque aqui (pelo GitHub: **Add file → Upload files**) os arquivos de teste:

- boneco smile pintado no Bambu Studio (3MF)
- arco rendilhado
- chaveiro de 2 cores
- figura com peças separadas

Os testes automáticos abrem todos os .stl, .obj e .3mf desta pasta.

## conferencia_pintura.3mf (gerado pelo app, etapa 1.3)

Serve para conferir se o app entende a pintura fina do Bambu do mesmo jeito que o Bambu Studio. São dois cubos brancos de 30 mm. Abrindo no Bambu Studio, deve aparecer:

- **Cubo da esquerda:**
  - em cima, a letra **F** azul, legível olhando de cima com a frente do cubo virada para você;
  - na frente, um **triângulo azul** apoiado na borda de baixo, com a ponta no centro da face;
  - na frente, um **triangulinho bege no canto de cima à esquerda**.
- **Cubo da direita:** é o espelho do outro. O F aparece ao contrário e o triangulinho bege fica no canto de cima à **direita**.

No app tem que aparecer igual. Se no Bambu o desenho sair embaralhado, o app está lendo a pintura fina errado. O arquivo é refeito por `testes/gerar-modelos.mjs` (função `conferenciaPintura3mf`).

## tripo_convert_22b41b5c_fatiador.3mf (enviado pelo Yuri em 16/12/2026)

Modelo do Tripo que passou pelo Fatiador e foi salvo no Bambu Studio 02.09.02.62. É o maior modelo de referência:

- 11 peças (`tripo_part_0` a `tripo_part_9` e uma "parte 2" recortada no app), em **7 placas**;
- 2.166.612 triângulos, 496.873 com pintura fina do Bambu;
- **6 filamentos** (rosa, verde, branco, preto, vermelho, azul), PLA Basic, A1 bico 0,4, 0,20 mm;
- cada objeto guardado num arquivo próprio em `3D/Objects/` (jeito do Bambu 02.09).

Serve para conferir abrir e exportar um modelo bem pesado no perfil do PC de 4 GB (abre em ~4,5 s com ~300 MB) e a ida e volta com 6 filamentos e 7 placas. Na volta, 2 dos 1,08 milhão de pontos mudam na última casa do número que o Bambu lê (menos de 0,00001 mm), por causa de uma matriz de rotação de ~1e-18 numa das peças; o teste aceita só isso.

## Enviados pelo Yuri em 17/12/2026

- `boneco_smile_azul_branco.3mf`: o smile em 2 partes (AZUL no filamento 2, BRANCO no 4), sem pintura, 1,9 milhão de triângulos. O sorriso e os olhos são da parte branca: separar o sorriso pede um filamento para a camada (v0.1.28).
- `Name_Keychain_Font_Basic(2).3mf`: chaveiro de 2 cores (vermelho e branco) com pintura fina do Bambu.
- `Minecraft_Bee_All_Parts_Bambu_Studio.3mf`: figura com peças separadas (corpo, cabeça, olhos, antenas, asas…) em 5 filamentos, perfil da X1C.
