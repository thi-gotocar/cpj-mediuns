// Carta do dia (aba Diário): no dia de gira, a pessoa escolhe uma de 3 cartas viradas e recebe uma mensagem de fé da
// linha da gira (sem linha, o baralho Geral). As mensagens são um RASCUNHO para a Casa revisar: textos próprios, sem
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
export const CARTAS_TITULO = { geral: 'Mensagem de fé' };
export const CARTAS_POR_TIRAGEM = 3;

const idsValidos = new Set(Object.entries(CARTAS).flatMap(([l, L]) => L.map(([n]) => `${l}:${n}`)));
export const cartaValida = (id) => (typeof id === 'string' && idsValidos.has(id) ? id : undefined);
// { linha, texto } da carta gravada, ou null se ela saiu do baralho.
export function cartaDe(id) {
  if (!cartaValida(id)) return null;
  const [linha, n] = id.split(':');
  return { linha, texto: CARTAS[linha].find(([x]) => String(x) === n)[1] };
}
// Baralho do dia: o da linha ou, sem linha (ou sem cartas para ela), o Geral.
export const baralhoDe = (linha) => (CARTAS[linha] ? linha : 'geral');
// Tira uma carta do baralho, evitando as que a pessoa já recebeu (recentes primeiro) enquanto houver outras.
// rnd: número de 0 a 1 (Math.random no aparelho; fixo nos testes).
export function tirarCarta(linha, jaTiradas = [], rnd = Math.random()) {
  const b = baralhoDe(linha);
  const ids = CARTAS[b].map(([n]) => `${b}:${n}`);
  const usadas = new Set(jaTiradas);
  const livres = ids.filter((id) => !usadas.has(id));
  const L = livres.length ? livres : ids;
  return L[Math.min(L.length - 1, Math.floor(rnd * L.length))];
}
