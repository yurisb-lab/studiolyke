# Plano das Canecas L.Y.K.E 3D

26/12/2026 · estudo pedido pelo Yuri ("Vamos estudar isso"). **Nada foi programado nem impresso ainda.**

> **Regra deste plano:** ao acabar cada trabalho, registrar aqui o que foi feito e quais as próximas fases sugeridas. Sempre.

De onde veio: a ideia "Editor de Canecas Personalizadas 3D", inspirada num vídeo que o Yuri viu. O estudo usou a transcrição que ele mandou; o vídeo não foi visto e a busca na internet não achou a ferramenta. Desenho, tela e código serão próprios.

**A ideia em uma frase:** uma capa com alça, impressa em 3D, onde entra um copo de verdade. Quem encosta na bebida é o copo, nunca o plástico impresso.

## Conclusão do estudo

1. **Dá para fazer, e cabe no Balcão** como mais um produto. Boa parte já existe: lote de nomes, fontes, guardados, ZIP, anel de teste, exportação com uma placa por cor.
2. **A cor decide o lucro.** A mesma caneca vai de 3 horas e 110 g (uma cor) para quase 24 horas e 363 g (listras em pé por troca de filamento). O app precisa mostrar isso na hora em que a cor é escolhida.
3. **Há um jeito de fazer listras sem troca de filamento:** duas peças, cada uma de uma cor, que se encaixam. Cai para umas 5 horas.
4. **Plaquinha reta não cola em corpo redondo:** com 50 mm de largura, sobram 7,7 mm de vão nas pontas. O corpo precisa de um apoio plano para ela.

![Estudo das canecas](imagens/canecas-estudo.png)

*Desenho de estudo. Medidas, cores e formas mudam na versão do app.*

## O que foi medido

Caneca de estudo para copo térmico de 473 ml: 89 mm de diâmetro, 132 mm de altura, parede de 2,4 mm. Fatiada no Bambu Studio 02.08.02.61, A1, PLA, camada de 0,20 mm, sem suporte.

| Versão | Trocas de cor | Tempo | Filamento |
| --- | --- | --- | --- |
| Uma cor, com alça | 0 | 3h08 | 110 g |
| Uma cor + plaquinha com nome colada | 1 | 3h29 | 117 g |
| Duas metades deitadas (horizontal) | 1 | 3h29 | 119 g |
| Seis faixas deitadas | 5 | 3h35 | 121 g |
| **Listras em diagonal por encaixe** (2 peças + alça) | 0 | 4h34 | 134 g |
| **Listras em pé por encaixe** (2 peças + alça) | 0 | 5h00 | 134 g |
| Nome de 22 mm em outra cor, direto na parede | 112 | 7h00 | 166 g |
| Xadrez só numa faixa de 33 mm | 166 | 8h33 | 182 g |
| Listras em diagonal por troca de cor | 659 | 22h48 | 363 g |
| Listras em pé por troca de cor | 659 | 23h34 | 363 g |
| Xadrez na caneca inteira | 659 | 23h45 | 371 g |
| Quatro canecas listradas na mesma placa (sem alça) | 659 | 34h12 (8h33 cada) | 679 g (170 g cada) |
| Anel de teste de 10 mm | 0 | 19 min | 7 g |

**Regra prática:** cada troca custa perto de 2 minutos e 0,4 a 0,5 g. O que conta é a **altura** que tem duas cores, não o tamanho do desenho.

**Limites da medida:** é estimativa do fatiador, com 280 mm³ de purga em toda troca. No Bambu Studio o valor muda conforme o par de cores. A alça solta foi fatiada ainda sem o encaixe. A caneca de estudo com apoio plano tem um teto reto de 1,4 mm no rebaixo, que no app vira chanfro de 45°.

## Decisões de projeto que saíram do estudo

- **O copo é um cone.** São precisas três medidas por fora: boca, base e altura. Só o diâmetro não basta.
- **Medidas dos copos: medir o copo de verdade.** As lojas não concordam: o térmico de 473 ml aparece com 87 e com 90 mm de boca. Não achei medida padrão para 350, 500 e 600 ml; um copo de 500 ml citado por um criador tem 89 mm de boca, 63 de base e 126 de altura. Os tamanhos prontos do app só entram depois de medidos.
- **O copo fica uns 16 mm para fora,** para a boca encostar no copo.
- **O copo encosta só em cima e no fundo.** A parede tem grossura igual e não precisa acompanhar o cone.
- **Folga:** começa em 0,4 mm no diâmetro, como pedido. O anel de teste traz três folgas, com 1, 2 e 3 riscos, como na Luminária.
- **Alça solta como padrão,** impressa deitada (20 min, 7 g) e encaixada. Deitada, as camadas correm ao longo da alça e ela fica mais resistente do que em pé. Também pode ter outra cor sem troca, e sem ela cabem quatro corpos numa placa. A alça fixa fica como opção, com os braços a 45° para sair sem suporte.
- **Nome:** o padrão é a plaquinha no apoio plano. Nome em relevo na mesma cor da caneca não tem troca. Nome em outra cor direto na parede é permitido, com o custo na tela.
- **Fundo da caneca é o melhor lugar para QR code, Pix e logo:** é plano e fica nas primeiras camadas, então são poucas trocas. Na parede curva o QR ficaria difícil de ler. Um Pix comum cabe em uns 60 mm, com quadradinhos de 1 mm.
- **Xadrez e onda** não têm versão por encaixe: só por troca de cor, com aviso, ou numa faixa baixa.

## Pedido por pedido

✅ entra como foi pedido · 🔧 entra com mudança · ⏸ fica para outro lugar ou para depois

| Pedido | | Como fica |
| --- | --- | --- |
| 4 tamanhos + tamanho próprio, folga ajustável | ✅ | K1. Os 4 entram com medida de copo real |
| Alça fixa ou removível | ✅ | K1. A removível é o padrão |
| Anel de teste de 10 mm | ✅ | K1, com três folgas |
| Paleta de 32 cores + HEX + cores em estoque | 🔧 | K2. Hoje o app só conhece os 4 do AMS. Entra uma lista "Meus filamentos", que serve a todos os produtos. Slot 1 preto e 4 branco continuam nas placas de várias cores |
| Pintar corpo, aro, alça, base e fundo | ✅ | K2. O que é peça solta vai na placa da cor dela |
| Divisão horizontal, faixas, anel no aro e na base | ✅ | K2 |
| Divisão e listras verticais e diagonais | 🔧 | K4, por encaixe. Por troca de cor, só com aviso |
| Curva/onda e xadrez | 🔧 | K4, por troca de cor, com o custo na tela |
| Textura canelada, tecido, lisa | ✅ | K2 a canelada e a lisa; K7 o tecido |
| Texto em alto e baixo-relevo, curvado | ✅ | K3 |
| Plaquinha com nome | 🔧 | K3, com apoio plano no corpo |
| Lote de nomes, CSV, ZIP, folha de conferência, grafia | ✅ | K3. Lista e ZIP já existem; entram a folha e a conferência de acentos |
| Arte, texto e QR/Pix no fundo | ✅ | K3 o texto e o QR; K5 a arte |
| SVG na caneca e aplique | ✅ | K5. O leitor de SVG já existe na Oficina e vai para a base comum |
| PNG com remoção de fundo | 🔧 | K5, só para logo limpo, de poucas cores. Foto ruim continua na skill logo-fiel, no chat |
| Aviso de escudo e marca de terceiros | ✅ | K5, na hora de importar |
| Imagem para o cliente, opções lado a lado | ✅ | K6, em PNG e com botão de compartilhar no celular |
| Link para o cliente aprovar | ⏸ | O app não tem servidor. A imagem no WhatsApp resolve agora |
| Projeto com nome, duplicar, catálogo | ✅ | K6. Guardar e abrir já existem |
| Histórico de versões | ⏸ | Depois. O Balcão guarda cópias com outro nome, não versões |
| 3MF por cor, STL, inteira ou em partes | ✅ | Em todas. O app ainda não grava STL: entra em K2, sem cor |
| Peso, tempo e custo por cor | 🔧 | Peso e tempo no app, em K2. O custo vai para a Calculadora 3D |
| Calculadora de preço (1, 10, 50) | ⏸ | Já decidido em 14/12/2026: fica na Calculadora 3D |
| Registro de pedidos e status | ⏸ | Já decidido em 14/12/2026: fica no CRM |
| Designs prontos | ✅ | K6, próprios, sem time nem marca |
| Tampa e pingente | ✅ | K7. O pingente já existe; o que levanta o lacre da lata precisa de teste de força |
| Aviso de peça frágil | ✅ | Em cada bloco, para o que ele cria |
| SVG do nome ou do logo para cartão | ✅ | K5 |
| Offline e ajuda | ✅ | Offline já funciona; a ajuda entra em cada campo |

## Material e segurança

- **PLA Basic amolece perto de 57 °C e PETG HF perto de 69 °C** (fichas da Bambu Lab). Nenhum dos dois é garantido dentro de carro fechado no sol.
- **Aviso no app:** é porta-copo, não recipiente. Não vai ao micro-ondas nem à lava-louças. Em PLA, só bebida gelada.
- **O PETG muda a regra de hoje** (só PLA). Hoje o Balcão grava sempre PLA no 3MF, e com PETG a folga e os ajustes de impressão são outros. Só entra se o Yuri quiser.
- **"Stanley" é marca registrada:** no app o tamanho se chama "Térmico 473 ml".

## Blocos

Cada bloco é uma sessão, com um PR. A letra K evita confusão com o bloco C e com a aba Criar.

| Bloco | O que entra | Categoria | Pronto quando |
| --- | --- | --- | --- |
| **K1. A caneca** | Medidas do copo, corpo, alça solta e fixa, anel de teste | 🟡 | O copo entra e sai sem forçar, e a alça aguenta 2 kg pendurados |
| **K2. Cores baratas** | Cor por parte, faixas deitadas, canelada, "Meus filamentos", tempo e gramas com o custo das trocas na tela | 🟡 | O tempo do app fica a até 15% do Bambu Studio |
| **K3. Nome e lote** | Plaquinha no apoio plano, nome em relevo, fundo com texto e QR, folha de conferência | 🟡 | 10 nomes saem num ZIP e o QR impresso abre no celular |
| **K4. Listras por encaixe** | Em pé e em diagonal, em duas peças; xadrez e onda por troca, com aviso | 🔴 | As duas peças entram até o fim, com a mão, e não giram |
| **K5. Logo** | SVG e PNG limpo, aplique solto, arte no fundo, SVG para cartão | 🟡 | Um logo de 3 cores sai no fundo e em aplique |
| **K6. Venda** | Imagem para o cliente, opções lado a lado, designs prontos, catálogo | 🟡 | O Yuri manda uma imagem pelo WhatsApp sem sair do app |
| **K7. Acessórios** | Tampa, pingente com nome, textura de tecido | 🟡 | A tampa encaixa na primeira impressão |

**Com K1, K2 e K3 já dá para vender** caneca lisa ou com faixas, com nome, inclusive em lote.

**Parar para imprimir depois do K1.** Se a folga ou a alça estiverem erradas, tudo o que vem depois muda junto.

**Mudanças na base comum:** o medidor de purga (`js/oficina/nucleo/purga.js`) e a leitura de SVG saem da Oficina para `js/base/`, porque o Balcão não pode usar nada da Oficina. A tela do produto ganha abas (Tamanho, Cores, Texto, Logo, Acessórios, Lote, Exportar), porque um formulário só ficaria comprido demais no celular.

## Falta o Yuri decidir

1. **Qual copo vem primeiro?** Medir por fora, com paquímetro: boca, base e altura. Sugestão: começar por um só, o que ele pretende vender mais.
2. **PLA ou PETG?** Sugestão: PLA, vendido como porta-copo para bebida gelada.
3. **Preço e pedidos** continuam na Calculadora 3D e no CRM? Sugestão: sim. O app entrega um resumo pronto para copiar (cliente, nome, cor, tamanho, gramas e tempo).
4. **Quando entra na fila?** A próxima do Balcão era a P1 (quadro de foto).

## Registro: o que foi feito

| Quando | O que |
| --- | --- |
| 26/12/2026 | Estudo: comparação com o que o app já tem, 15 versões fatiadas no Bambu Studio, ideia das listras por encaixe conferida no computador e divisão em blocos |

**Conferido no computador, não na impressora:** a caneca, a alça e as peças de encaixe saem fechadas e sem suporte. As listras em pé entram sem encostar. As em diagonal entram girando; no meio do caminho encostam no máximo 0,4 mm³, por causa do passo da malha de estudo. A folga usada foi de 0,15 mm.

## Próximas fases sugeridas

1. O Yuri medir o copo e responder as quatro perguntas.
2. K1, e imprimir o anel de teste e uma caneca lisa.
3. K2 e K3, para começar a vender. Depois K4.

## Fontes

- Copo térmico de 473 ml, medidas de loja: [uma](https://www.casasbahia.com.br/copo-termico-stanley-para-cerveja-473ml-sem-tampa/p/1511147439) e [outra](https://www.casasbahia.com.br/copo-termico-de-cerveja-stanley-473ml/p/1532583325)
- [Copo de 500 ml, medidas de um criador](https://cults3d.com/en/users/3DX-Design/comments)
- [Ficha técnica do Bambu PLA Basic](https://cdn.shopify.com/s/files/1/0380/5149/files/Bambu_PLA_Basic_Technical_Data_Sheet.pdf)
- [Bambu PETG HF](https://eu.store.bambulab.com/en-ro/products/petg-hf)
