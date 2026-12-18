// Carta do dia (aba Diário): a pessoa escolhe uma de 3 cartas viradas e recebe uma mensagem de fé. No dia de gira, da
// linha da gira (sem linha, o baralho Geral); nos outros, de qualquer linha. As mensagens são um RASCUNHO para a Casa revisar: textos próprios, sem
// copiar de livros ou sites. Para ajustar, troque o texto; para tirar, apague a linha (a carta de quem já tinha tirado
// aquela some do dia). Cada mensagem tem um id fixo ('linha:n'): não reaproveite um número apagado para outro texto.
export const CARTAS = {
  'preto-velho': [
    [1, 'Devagar também se chega, meu filho. O que é seu ninguém tira, e o que não é, a pressa não segura.'],
    [2, 'Antes de pedir força, agradeça o chão que você pisa. Quem agradece o pouco aprende a carregar o muito.'],
    [3, 'Não carregue a dor que não é sua. Reze, entregue e siga com o coração leve.'],
    [4, 'O cachimbo queima devagar e a fumaça sobe. Assim é a paciência: arde por dentro e leva tudo para o alto.'],
    [5, 'Perdoar não é esquecer: é tirar a pedra do seu sapato para poder seguir caminhando.'],
    [6, 'A humildade abre portas que a força não abre. Escute mais do que fala.'],
    [7, 'Toda noite tem seu amanhecer. Firma a sua vela e confia no tempo de Deus.'],
    [8, 'Quem cuida da própria casa por dentro não teme a tempestade lá fora.'],
  ],
  caboclo: [
    [1, 'Firme como a raiz, livre como a flecha. Saiba onde quer chegar e não desvie o olhar.'],
    [2, 'A mata ensina: cada folha tem seu tempo e seu lugar. Respeite o seu tempo também.'],
    [3, 'Coragem não é não ter medo. É seguir em frente com o medo do lado, sem deixar que ele guie seus passos.'],
    [4, 'Ouça o silêncio da mata dentro de você. Nele está a resposta que você procura.'],
    [5, 'O caçador não desperdiça flecha. Use sua energia no que vale a pena.'],
    [6, 'Pé no chão, cabeça erguida. A força de Oxóssi caminha com quem tem foco.'],
    [7, 'A cachoeira não para diante da pedra: contorna e segue. Faça o mesmo com o que te trava.'],
    [8, 'Quem respeita a natureza aprende a respeitar a si mesmo.'],
  ],
  eres: [
    [1, 'Sorria hoje sem motivo. A alegria limpa o caminho mais do que você imagina.'],
    [2, 'Olhe o mundo com olhos de criança: tudo ainda pode ser novo.'],
    [3, 'Brincar também é rezar. Deixe a leveza entrar no seu dia.'],
    [4, 'Quem guarda mágoa fica pesado. Solta, que o doce é mais gostoso.'],
    [5, 'A pureza não é ingenuidade: é ter coragem de ser verdadeiro.'],
    [6, 'Um abraço sincero cura mais do que muita palavra.'],
    [7, 'Confia como criança no colo da mãe: você está amparado.'],
    [8, 'Faça hoje alguém sorrir. A alegria que você dá volta em dobro.'],
  ],
  baiano: [
    [1, 'Fé no peito e alegria no passo. Trabalho bem feito não pesa.'],
    [2, 'Nó que se apertou com raiva se desata com calma. Respire antes de responder.'],
    [3, 'Coco na mão e sorriso no rosto: a vida é dura, mas não precisa ser triste.'],
    [4, 'Não deixe ninguém apagar a sua luz. Você chegou até aqui com muita luta.'],
    [5, 'Quem tem fé e trabalha não fica parado no caminho.'],
    [6, 'Tire a mandinga do pensamento: o que te prende é o medo, não o destino.'],
    [7, 'Seja simples. O que é verdadeiro não precisa de enfeite.'],
    [8, 'Cada dia é um novo dendê no tacho: tempere a vida com o que você tem de melhor.'],
  ],
  boiadeiro: [
    [1, 'Laço firme e mão leve: conduza a sua vida com firmeza, mas sem maltratar ninguém.'],
    [2, 'Reúna o que está espalhado em você. Pensamento solto é boiada fora do curral.'],
    [3, 'A estrada é longa, mas a boiada chega. Um passo de cada vez.'],
    [4, 'Disciplina também é amor-próprio. Cumpra o que prometeu a si mesmo.'],
    [5, 'Quem conduz precisa enxergar longe. Levante a cabeça e olhe o horizonte.'],
    [6, 'O berrante chama de volta quem se perdeu. Volte para o seu centro.'],
    [7, 'Terra batida ensina a ser forte. Não desista no meio do caminho.'],
    [8, 'Trabalho honesto abre porteira que nenhuma chave abre.'],
  ],
  marinheiro: [
    [1, 'A maré sobe e desce, e o mar continua sendo mar. Mantenha seu equilíbrio no balanço da vida.'],
    [2, 'Não se afogue em água rasa: muita coisa que parece grande passa com a próxima onda.'],
    [3, 'Navegue pelo seu farol, não pelo vento dos outros.'],
    [4, 'O mar leva o que precisa ir. Entregue às águas o que já não te serve.'],
    [5, 'Mesmo no balanço o marinheiro firma o pé. Ache o seu ponto de equilíbrio.'],
    [6, 'Calmaria também é sinal: descanse enquanto o mar deixa.'],
    [7, 'Quem respeita o mar volta para casa. Respeite os seus limites.'],
    [8, 'Toda tempestade passa. Segure firme o leme da sua fé.'],
  ],
  cigano: [
    [1, 'A estrada é sua: escolha o caminho com o coração e caminhe com os pés no chão.'],
    [2, 'Sorte também se constrói. Prepare a terra e a semente encontra lugar.'],
    [3, 'Liberdade é não deixar que o medo decida por você.'],
    [4, 'A fogueira aquece quem senta perto. Fique perto de quem te faz bem.'],
    [5, 'Nem todo caminho é para sempre. Saiba a hora de levantar acampamento.'],
    [6, 'O ouro mais valioso é a palavra cumprida.'],
    [7, 'Dance com a vida mesmo quando a música muda. O ritmo você encontra.'],
    [8, 'As cartas mostram o caminho, mas quem caminha é você.'],
  ],
  malandro: [
    [1, 'Jogo de cintura não é falsidade: é saber passar pela vida sem perder a elegância.'],
    [2, 'Malandro de verdade não engana ninguém, nem a si mesmo.'],
    [3, 'Leve a vida a sério, mas não leve tudo para o lado pessoal.'],
    [4, 'Chapéu na cabeça e palavra no lugar: respeito se dá para ganhar.'],
    [5, 'Nem toda briga merece a sua presença. Saber sair também é vitória.'],
    [6, 'A rua ensina: quem anda certo não precisa olhar para trás.'],
    [7, 'Alegria não é fugir do problema: é enfrentar sem deixar ele te dominar.'],
    [8, 'Use a sua esperteza para o bem. O mundo dá voltas.'],
  ],
  exu: [
    [1, 'Toda escolha abre um caminho e fecha outro. Escolha com consciência.'],
    [2, 'Responsabilidade é a chave de todas as porteiras. O que você planta, você colhe.'],
    [3, 'Guarde a sua porta: nem tudo que bate merece entrar.'],
    [4, 'Na encruzilhada não há atalho, há decisão. Decida e siga.'],
    [5, 'A verdade pode doer, mas a mentira cobra mais caro.'],
    [6, 'Quem cumpre a palavra tem proteção na estrada.'],
    [7, 'Movimento é vida. O que está parado em você pede para andar.'],
    [8, 'Limpe o caminho antes de pedir que ele se abra.'],
  ],
  'pomba-gira': [
    [1, 'Ame-se primeiro. Quem se respeita ensina os outros a respeitarem também.'],
    [2, 'Seu valor não depende de quem não soube te enxergar.'],
    [3, 'Dizer não também é um ato de amor, por você.'],
    [4, 'Ande de cabeça erguida: a sua história é a sua força.'],
    [5, 'Desejo com consciência vira caminho; sem consciência, vira prisão.'],
    [6, 'Não diminua a sua luz para caber no espaço dos outros.'],
    [7, 'Tome as rédeas da sua vida. Ninguém escreve a sua história por você.'],
    [8, 'Cuide do que sente: as emoções também precisam de limpeza.'],
  ],
  'exu-mirim': [
    [1, 'Fala a verdade, mesmo rindo. Mentira tem perna curta.'],
    [2, 'Não complica o que é simples: o caminho mais reto às vezes é o mais curto.'],
    [3, 'Quem brinca com a vida dos outros um dia tropeça na própria.'],
    [4, 'Olha direito para o que você está evitando. Não some só porque você fecha o olho.'],
    [5, 'Seja inteiro no que faz. Metade não chega a lugar nenhum.'],
    [6, 'Nem tudo é o que parece. Olha de novo antes de julgar.'],
    [7, 'Cuida das suas coisas pequenas, que as grandes se arrumam.'],
    [8, 'Riso sincero desfaz muita demanda.'],
  ],
  oxala: [
    [1, 'A luz de Pai Oxalá congrega o que se dispersou dentro de você. Respire fundo: onde há fé serena, o coração volta a encontrar paz.'],
    [2, 'Que o manto branco de Oxalá acalme a pressa do pensamento e pacifique as suas águas internas. Na calma, a alma escuta a voz de Deus.'],
    [3, 'Onde você leva harmonia e palavra mansa, Oxalá faz morada. Seja hoje ponto de encontro, acolhimento e tranquilidade.'],
    [4, 'A fé não grita: ela sustenta, cura e ilumina. Entregue suas inquietações a Pai Oxalá e siga leve, porque você é amparado.'],
  ],
  loguna: [
    [1, 'O tempo de Mãe Logunã regula tudo o que parece fora do lugar. O que hoje parece demora está apenas amadurecendo na medida certa.'],
    [2, 'Confie na força viradora de Mãe Logunã: nenhum ciclo difícil é eterno. O vento do tempo gira e abre um novo horizonte diante de você.'],
    [3, 'Mãe Logunã absorve o excesso e devolve o equilíbrio à sua fé. Deixe o tempo decantar o que não te pertence mais.'],
    [4, 'Todo bem que você semeia retorna no tempo divino. Firme o propósito, porque Mãe Logunã reverte o que pesa em aprendizado e luz.'],
  ],
  oxum: [
    [1, 'Que as águas doces de Mãe Oxum abrandem o que endureceu no seu peito. A doçura verdadeira não é fraqueza: é a força que cura sem ferir.'],
    [2, 'O amor de Oxum agrega, harmoniza e multiplica. Quando você se trata com carinho, a prosperidade encontra morada na sua vida.'],
    [3, 'Permita-se sentir com profundidade e beleza. Mãe Oxum encanta os caminhos de quem abre o coração para amar com verdade.'],
    [4, 'Assim como a cachoeira concebe vida por onde passa, que o axé de Mãe Oxum faça florescer afeto, brilho e abundância no seu dia.'],
  ],
  oxumare: [
    [1, 'Sob o arco-íris de Pai Oxumaré, a vida se renova a cada instante. Deixe ir o que já cumpriu seu papel e receba o novo com leveza.'],
    [2, 'Pai Oxumaré dilui a tristeza que pesa e regenera a sua esperança. Depois de toda chuva, o céu volta a se encher de cores.'],
    [3, 'Que a força alegradora e coloridora de Oxumaré desperte beleza nos seus pequenos gestos hoje. A alegria sincera é um hino de gratidão.'],
    [4, 'O movimento contínuo da vida te regenera por inteiro. Confie nas curvas do caminho: Pai Oxumaré transforma o cinza em arco-íris.'],
  ],
  oxossi: [
    [1, 'Pai Oxóssi expande a sua visão para além das árvores próximas. Quando a mente se abre para aprender, o caminho inteiro se ilumina.'],
    [2, 'A flecha de Oxóssi une clareza e propósito. Use a razão com sabedoria e mire no que realmente alimenta a sua evolução.'],
    [3, 'Na mata de Pai Oxóssi nada falta a quem caminha com retidão. Que o axé provedor e prosperador alcance o seu trabalho e a sua casa.'],
    [4, 'Cada folha guarda um remédio, cada experiência guarda uma lição. Que Oxóssi cure o cansaço e renove a sua sede de crescer.'],
  ],
  oba: [
    [1, 'Mãe Obá enraíza o que você aprende para que nenhum vento leve embora. Crie raízes fundas na verdade e na constância.'],
    [2, 'Quando o pensamento se espalha, chame a força concentradora de Mãe Obá. Foco sereno transforma intenção em realização sólida.'],
    [3, 'A sabedoria de Mãe Obá fixa os bons passos e traz lucidez nas escolhas. Pés firmes na terra, mente clara, coração inteiro.'],
    [4, 'Não tenha pressa de parecer grande: condense a sua força no essencial. O que Mãe Obá firma em você permanece de pé.'],
  ],
  ogum: [
    [1, 'Pai Ogum ordena o que estava confuso e abre estrada onde parecia haver muro. Dê o primeiro passo com retidão e a Lei caminha com você.'],
    [2, 'Que o ferro de Pai Ogum fortaleça a sua coragem e potencialize tudo o que há de nobre no seu propósito hoje.'],
    [3, 'Verdadeira força é saber se governar. Com o domínio sereno de Ogum, você atravessa qualquer batalha sem perder a honra.'],
    [4, 'Levante a cabeça e siga adiante: Pai Ogum não deixa desamparado quem trabalha no bem, cumpre a palavra e não recua da própria verdade.'],
  ],
  iansa: [
    [1, 'Os ventos de Mãe Iansã chegam para movimentar o que estagnou e levar para longe o que já não faz sentido. Respire o ar novo!'],
    [2, 'Quando o caminho parecer nublado, peça a luz do raio de Iansã: ela direciona seus passos com clareza, ânimo e coragem.'],
    [3, 'Não tema a ventania que limpa o céu. Mãe Iansã sopra para abrir espaço ao que é vivo, verdadeiro e digno da sua caminhada.'],
    [4, 'Que a vibração viva de Mãe Iansã acenda o entusiasmo no seu peito e conduza a sua energia na direção certa hoje.'],
  ],
  xango: [
    [1, 'A balança de Pai Xangô equilibra o que pendeu demais. Aja com consciência limpa, porque a justiça divina nunca falha.'],
    [2, 'Que o fogo sagrado de Xangô energize o seu espírito, anime o seu dia e purifique todo peso que tentou tirar a sua firmeza.'],
    [3, 'Firme como a pedreira, justo como o machado de dois gumes: Pai Xangô fortalece quem escolhe a verdade mesmo quando ela exige coragem.'],
    [4, 'Quando a dúvida apertar, busque o ponto de equilíbrio. Onde há retidão e respeito, Pai Xangô derrama ânimo, proteção e vitória.'],
  ],
  oroina: [
    [1, 'A chama sagrada de Mãe Oroiná consome o cansaço da alma e purifica o coração. Renasça hoje mais leve, limpo e inteiro.'],
    [2, 'O fogo de Mãe Oroiná não destrói o que é verdadeiro: ele apenas derrete o que impedia a sua luz de brilhar.'],
    [3, 'Deixe o calor purificador de Oroiná recompor as suas forças. Depois de atravessar a prova, você sai mais sereno e energizado.'],
    [4, 'Que a fogueira divina de Mãe Oroiná queime ressentimentos e devolva vigor, clareza e calor humano ao seu caminho.'],
  ],
  obaluaye: [
    [1, 'Pai Obaluayê transmuta dor em sabedoria e cansaço em cura. Nada do que você viveu foi em vão: tudo serve à sua evolução.'],
    [2, 'Como o milho que estoura em flor branca, permita que a força transformadora de Obaluayê revele a beleza que já mora dentro de você.'],
    [3, 'Acolha as mudanças do caminho com confiança. Sob a proteção curadora de Pai Obaluayê, cada passo te eleva a um novo degrau.'],
    [4, 'Silêncio, respeito e renovação profunda: Pai Obaluayê cuida do seu corpo e do seu espírito para que você siga evoluindo em paz.'],
  ],
  nana: [
    [1, 'Com a paciência das águas calmas, Mãe Nanã decanta as mágoas e assenta a poeira da alma até que tudo volte a ficar transparente.'],
    [2, 'Não force o que precisa de tempo para amadurecer. No colo sábio de Mãe Nanã, o passado se transforma em paz e ensinamento.'],
    [3, 'Deixe que a serenidade de Mãe Nanã decante o que atrasa a sua caminhada. Leve consigo apenas a sabedoria que ilumina o futuro.'],
    [4, 'A transformação mais profunda acontece sem barulho. Confie na ternura ancestral de Mãe Nanã para renovar o seu coração.'],
  ],
  iemanja: [
    [1, 'Mãe Iemanjá abençoa tudo o que você deseja gerar no bem. Acolha as suas ideias com carinho: algo novo e bonito está nascendo.'],
    [2, 'Como o oceano infinito de criatividade, o axé de Mãe Iemanjá inspira soluções novas onde antes você só via repetição.'],
    [3, 'O abraço de Mãe Iemanjá é casa, abrigo e amparo. Descanse na certeza de que a vida cuida de você com amor de mãe.'],
    [4, 'Gere hoje palavras gentis, pensamentos limpos e gestos de afeto. O mar de Iemanjá devolve em bênçãos tudo o que nasce do amor.'],
  ],
  omolu: [
    [1, 'Pai Omolu paralisa o que te fere e ceifa o que já não traz vida. Cortar o que faz mal também é um ato profundo de cura e proteção.'],
    [2, 'O que precisava se esgotar chegou ao fim para que o novo possa respirar. Agradeça o encerramento e caminhe sob o manto curador de Omolu.'],
    [3, 'Na terra firme de Pai Omolu, toda ferida encontra repouso e regeneração. Tenha respeito pelo seu ritmo: a cura verdadeira é profunda.'],
    [4, 'Não carregue ciclos que já se fecharam. Pai Omolu guarda os seus limites e renova a sua saúde física, mental e espiritual.'],
  ],
  geral: [
    [1, 'A fé não tira as pedras do caminho: te dá força para atravessá-las.'],
    [2, 'Você não está sozinho. A espiritualidade caminha com quem caminha no bem.'],
    [3, 'Agradeça hoje por três coisas simples. A gratidão abre o coração.'],
    [4, 'O amor de Oxalá cobre todos os caminhos. Descanse nessa paz.'],
    [5, 'Caridade começa no olhar: veja o outro com o mesmo carinho que gostaria de receber.'],
    [6, 'Firme o pensamento no bem e deixe o resto com Deus.'],
    [7, 'Cada gira é uma chance de recomeçar. Chegue inteiro, saia renovado.'],
    [8, 'A luz que você leva para a Casa volta multiplicada para a sua vida.'],
  ],
};
export const CARTAS_ORIXA = {
  oxala: { titulo: 'Mensagem de Pai Oxalá', trono: 'Trono da Fé · Paz e Congregação' },
  loguna: { titulo: 'Mensagem de Mãe Logunã', trono: 'Trono da Fé · Tempo e Renovação' },
  oxum: { titulo: 'Mensagem de Mãe Oxum', trono: 'Trono do Amor · Doçura e Harmonia' },
  oxumare: { titulo: 'Mensagem de Pai Oxumaré', trono: 'Trono do Amor · Renovação e Alegria' },
  oxossi: { titulo: 'Mensagem de Pai Oxóssi', trono: 'Trono do Conhecimento · Expansão e Fartura' },
  oba: { titulo: 'Mensagem de Mãe Obá', trono: 'Trono do Conhecimento · Foco e Raiz' },
  ogum: { titulo: 'Mensagem de Pai Ogum', trono: 'Trono da Lei · Ordem e Coragem' },
  iansa: { titulo: 'Mensagem de Mãe Iansã', trono: 'Trono da Lei · Movimento e Direção' },
  xango: { titulo: 'Mensagem de Pai Xangô', trono: 'Trono da Justiça · Equilíbrio e Firmeza' },
  oroina: { titulo: 'Mensagem de Mãe Oroiná', trono: 'Trono da Justiça · Purificação e Vigor' },
  obaluaye: { titulo: 'Mensagem de Pai Obaluayê', trono: 'Trono da Evolução · Transmutação e Cura' },
  nana: { titulo: 'Mensagem de Mãe Nanã', trono: 'Trono da Evolução · Decantação e Sabedoria' },
  iemanja: { titulo: 'Mensagem de Mãe Iemanjá', trono: 'Trono da Geração · Vida e Criatividade' },
  omolu: { titulo: 'Mensagem de Pai Omolu', trono: 'Trono da Geração · Corte e Cura' },
};
export const CARTAS_TITULO = {
  geral: 'Mensagem de fé',
  ...Object.fromEntries(Object.entries(CARTAS_ORIXA).map(([k, v]) => [k, v.titulo])),
};
export const CARTAS_POR_TIRAGEM = 3;

const idsValidos = new Set(Object.entries(CARTAS).flatMap(([l, L]) => L.map(([n]) => `${l}:${n}`)));
export const cartaValida = (id) => (typeof id === 'string' && idsValidos.has(id) ? id : undefined);
// { linha, texto } da carta tirada, ou null se ela saiu do baralho.
export function cartaDe(id) {
  if (!cartaValida(id)) return null;
  const [linha, n] = id.split(':');
  return { linha, texto: CARTAS[linha].find(([x]) => String(x) === n)[1] };
}
// Baralho do dia: o da linha ou, sem linha (ou sem cartas para ela), o Geral.
export const baralhoDe = (linha) => (CARTAS[linha] ? linha : 'geral');
// Baralho de fora da gira: todas as linhas (e o Geral) misturadas.
export const TODAS_AS_CARTAS = 'todas';
// Tira uma carta do baralho. rnd: número de 0 a 1 (Math.random no aparelho; fixo nos testes).
export function tirarCarta(linha, rnd = Math.random()) {
  const L = linha === TODAS_AS_CARTAS ? [...idsValidos] : CARTAS[baralhoDe(linha)].map(([n]) => `${baralhoDe(linha)}:${n}`);
  return L[Math.min(L.length - 1, Math.floor(rnd * L.length))];
}
