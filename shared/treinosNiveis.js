// Mais três tipos de treino para cada nível, que o root põe no cadastro com um toque (treinosAdmin.js), no texto da ficha
// (shared/treino.js lerFicha). Com o Básico 2, o Intermediário 2 e o Avançado 2, cada nível fica com quatro. O nome do bloco começa pelo
// nível, que é o grupo na tela da pessoa (gruposProntos). Só usam exercícios com vídeo da casa.
export const TREINOS_NIVEIS = [
  // ---------- Básico ----------
  `Ficha: Básico Máquinas

# Básico Máquinas: A
> Para quem está começando na academia: só aparelhos, corpo todo.
> Alterne A e B, 2 ou 3 vezes na semana, com um dia de descanso entre eles.
> Carga: termine a série sentindo que ainda faria 2 ou 3 repetições.
> Peça ajuda para ajustar o banco de cada aparelho na primeira vez.
Leg Press Horizontal | 3x12 | 60s
Supino Máquina | 3x12 | 60s
Puxada Aberta Barra reta | 3x12 | 60s
Cadeira Flexora | 3x12 | 60s
Rosca Scott Máquina | 2x12 | 60s
Abdominal Máquina | 3x15 | 45s

# Básico Máquinas: B
> Carga: termine a série sentindo que ainda faria 2 ou 3 repetições.
> Volte o peso devagar, sem deixar as placas baterem.
Cadeira Extensora | 3x12 | 60s
Remada Unilateral Máquina | 3x12 | 60s
Voador (Peck Deck) | 3x12 | 60s
Abdução de Quadril Máquina | 3x15 | 60s
Desenvolvimento Máquina | 2x12 | 60s
Panturrilha Sentada Máquina | 3x15 | 45s
`,
  `Ficha: Básico Halteres

# Básico Halteres: A
> Só halteres e um banco: serve para casa ou para a academia cheia.
> Alterne A e B, 2 ou 3 vezes na semana, com um dia de descanso entre eles.
> Comece com pesos leves até acertar o movimento.
> Remada: faça as repetições com cada braço.
Agachamento Sumô com Halteres | 3x12 | 60s
Supino Reto com Halteres | 3x12 | 60s
Remada Unilateral | 3x12 | 60s
Elevação Lateral | 2x12 | 60s
Rosca Alternada com Halteres | 2x12 | 60s
Abdominal Supra | 3x15 | 45s

# Básico Halteres: B
> Afundo: faça as repetições de cada perna. Sem equilíbrio? Faça sem peso, com a mão na parede.
> Tríceps testa: use pouco peso e desça devagar.
Afundo com Halteres | 3x8 a 10 | 60s
Desenvolvimento com Halteres | 3x12 | 60s
Pullover com Halteres | 3x12 | 60s
Ponte de Glúteos | 3x15 | 45s
Tríceps Testa com Halteres | 2x12 | 60s
Abdominal Prancha | 3x20 a 30 s | 45s
`,
  `Ficha: Básico em Casa

# Básico em Casa: A
> Sem aparelho: precisa só de uma parede e de um banco ou sofá firme, que não escorregue.
> Alterne A e B, 3 vezes na semana, com um dia de descanso entre eles.
> Termine a série sentindo que ainda faria 2 ou 3 repetições.
Agachamento sem Peso | 3x10 a 15 | 60s
Flexão Inclinada no Banco | 3x8 a 12 | 60s
Ponte de Glúteos | 3x15 | 45s
Panturrilha em Pé sem Peso | 3x15 | 45s
Abdominal Prancha | 3x20 s | 45s

# Básico em Casa: B
> Afundo: faça as repetições de cada perna, com a mão na parede se precisar.
> Mergulho: desça só até onde o ombro não incomodar. Joelhos dobrados deixam mais fácil.
Afundo sem Peso | 3x8 a 10 | 60s
Mergulho no Banco | 3x6 a 10 | 60s
Agachamento Isométrico na Parede | 3x20 s | 60s
Abdominal Supra | 3x12 a 15 | 45s
Ponte de Glúteos | 3x15 | 45s
`,
  // ---------- Intermediário ----------
  `Ficha: Intermediário ABC

# Intermediário ABC: A (peito, ombros e tríceps)
> Um grupo por dia: A, B e C, 3 vezes na semana. Com 6 dias livres, dá para repetir.
> Carga: termine a série sentindo que ainda faria 1 ou 2 repetições.
> Antes do supino, faça uma série leve para aquecer.
Supino Reto com Halteres | 4x8 a 10 | 90s
Supino Inclinado com Halteres | 3x10 | 60s
Voador (Peck Deck) | 3x12 | 60s
Desenvolvimento com Halteres | 3x10 | 60s
Elevação Lateral | 3x12 | 45s
Tríceps na Polia com Corda | 3x12 | 60s

# Intermediário ABC: B (costas e bíceps)
> Carga: termine a série sentindo que ainda faria 1 ou 2 repetições.
> Graviton: quanto mais peso no aparelho, mais fácil fica.
Barra Fixa no Graviton | 4x8 a 10 | 90s
Remada Sentada | 3x10 | 60s
Pulldown com Corda | 3x12 | 60s
Crucifixo Inverso no Voador | 3x12 | 60s
Rosca Direta com Barra Reta | 3x10 | 60s
Rosca Martelo com Halteres | 2x12 | 60s

# Intermediário ABC: C (pernas e abdome)
> Carga: termine a série sentindo que ainda faria 1 ou 2 repetições.
> Antes do agachamento, faça duas séries leves para aquecer.
Agachamento no Smith | 4x8 a 10 | 90s
Leg Press 45 | 3x12 | 90s
Cadeira Extensora | 3x12 | 60s
Mesa Flexora | 3x12 | 60s
Panturrilha Sentada Máquina | 4x15 | 45s
Abdominal na Polia | 3x15 | 45s
`,
  `Ficha: Intermediário Glúteos e Pernas

# Intermediário Glúteos e Pernas: A (glúteos)
> Para quem quer dar mais atenção às pernas: A, B e C na semana, com um dia de descanso entre eles.
> Carga: termine a série sentindo que ainda faria 1 ou 2 repetições.
> Elevação de quadril: suba até alinhar o tronco com as coxas, sem arquear a lombar.
Elevação de Quadril com Barra | 4x8 a 10 | 90s
Agachamento Sumô com Halteres | 3x12 | 60s
Afundo Búlgaro no Smith | 3x10 | 60s
Abdução de Quadril Máquina | 3x15 | 60s
Abdominal Prancha | 3x40 s | 45s

# Intermediário Glúteos e Pernas: B (superiores)
> Dia de braços, costas e peito, para as pernas descansarem.
Puxada Neutra triângulo | 3x10 | 60s
Supino Máquina | 3x10 | 60s
Remada Sentada | 3x10 | 60s
Elevação Lateral | 3x12 | 45s
Rosca Direta na Polia | 2x12 | 45s
+ Tríceps na Polia com Corda | 2x12 | 45s

# Intermediário Glúteos e Pernas: C (coxas)
> Carga: termine a série sentindo que ainda faria 1 ou 2 repetições.
> Stiff: coluna reta o tempo todo. Antes dele, faça uma série leve para aquecer.
Agachamento Hack | 4x8 a 10 | 90s
Stiff | 3x10 | 90s
Cadeira Extensora | 3x12 | 60s
Cadeira Flexora | 3x12 | 60s
Adução de Quadril Máquina | 3x15 | 60s
Panturrilha no Leg Press 45 | 4x15 | 45s
`,
  `Ficha: Intermediário Halteres

# Intermediário Halteres: A (peito e tríceps)
> Só halteres e um banco que incline. Faça A, B e C na semana, com um dia de descanso entre eles.
> Carga: termine a série sentindo que ainda faria 1 ou 2 repetições.
Supino Reto com Halteres | 4x8 a 10 | 90s
Supino Inclinado com Halteres | 3x10 | 60s
Crucifixo com Halteres | 3x12 | 60s
Tríceps Testa com Halteres | 3x12 | 60s
Flexão de Braço | 2x10 a 15 | 60s

# Intermediário Halteres: B (pernas e abdome)
> Afundo: faça as repetições de cada perna.
> Sumô: desça até onde a coluna continuar reta.
Agachamento Sumô com Halteres | 4x10 a 12 | 90s
Afundo com Halteres | 3x10 | 60s
Ponte de Glúteos | 3x20 | 45s
Agachamento Isométrico na Parede | 3x40 s | 60s
Panturrilha em Pé sem Peso | 3x20 | 45s
Abdominal Supra | 3x20 | 45s

# Intermediário Halteres: C (costas, ombros e bíceps)
> Remada: faça as repetições com cada braço, sem girar o tronco.
Remada Unilateral | 4x8 a 10 | 60s
Pullover com Halteres | 3x12 | 60s
Desenvolvimento com Halteres | 3x10 | 60s
Elevação Lateral | 3x12 | 45s
Rosca Alternada Banco Inclinado | 3x10 | 60s
Rosca Martelo com Halteres | 2x12 | 60s
`,
  // ---------- Avançado ----------
  `Ficha: Avançado ABCDE

# Avançado ABCDE: A (peito)
> Um grupo por dia, 5 dias na semana. Para quem já treina há mais de um ano, sem parar.
> Carga: nas últimas séries, pare quando faltar 1 repetição para não conseguir mais.
> Supino com barra: com carga alta, peça para alguém acompanhar.
Supino Reto com Barra | 4x6 a 8 | 120s
Supino Inclinado com Halteres | 4x8 a 10 | 90s
Mergulho nas Paralelas | 3x8 a 12 | 90s
Crucifixo na Polia Média | 3x12 | 60s
Voador (Peck Deck) | 3x12 a 15 | 60s

# Avançado ABCDE: B (costas)
> Remada curvada: coluna reta e barriga firme. Se a lombar cansar antes, troque pela remada sentada.
Barra Fixa Pronada | 4x6 a 10 | 120s
Remada Curvada com Barra | 4x8 | 90s
Puxada Neutra triângulo | 3x10 | 60s
Remada Unilateral | 3x10 | 60s
Pulldown com Corda | 3x12 a 15 | 60s

# Avançado ABCDE: C (pernas)
> Antes do agachamento, faça duas ou três séries, subindo a carga aos poucos.
Agachamento Livre com Barra | 4x6 a 8 | 150s
Leg Press 45 | 4x10 a 12 | 90s
Stiff | 3x8 a 10 | 90s
Cadeira Extensora | 3x12 a 15 | 60s
Mesa Flexora | 3x10 a 12 | 60s
Panturrilha no Smith | 5x12 | 45s

# Avançado ABCDE: D (ombros e abdome)
> Elevação lateral: suba até a altura do ombro, sem balançar o corpo.
Desenvolvimento com Halteres | 4x8 a 10 | 90s
Elevação Lateral | 4x12 | 45s
Crucifixo Inverso no Voador | 4x12 | 60s
Encolhimento de Ombros no Smith pela Frente | 3x12 | 60s
Abdominal Infra Suspenso | 3x10 a 15 | 60s
Abdominal na Polia | 3x15 | 45s

# Avançado ABCDE: E (braços)
> Combinados: faça os dois exercícios seguidos e só então descanse.
Rosca Direta com Barra Reta | 4x8 a 10 | 60s
+ Tríceps Testa com Barra W | 4x8 a 10 | 60s
Rosca Alternada Banco Inclinado | 3x10 a 12 | 60s
+ Tríceps na Polia com Corda | 3x10 a 12 | 60s
Rosca Martelo com Halteres | 3x12 | 60s
+ Tríceps Francês Unilateral na Polia | 3x12 | 60s
`,
  `Ficha: Avançado Força

# Avançado Força: A (agachamento)
> Poucas repetições, carga alta e descanso longo: A, B e C na semana, com um dia de descanso entre eles.
> Só para quem já domina o agachamento, o supino e o terra.
> Antes do primeiro exercício, faça 3 ou 4 séries, subindo a carga aos poucos.
> Pare a série se a técnica piorar. Use as travas de segurança.
Agachamento Livre com Barra | 5x5 | 180s
Leg Press 45 | 3x8 | 120s
Mesa Flexora | 3x8 a 10 | 90s
Panturrilha no Smith | 4x10 | 60s
Abdominal Rodinha | 3x8 a 12 | 60s

# Avançado Força: B (supino)
> Supino: com carga alta, só com alguém acompanhando.
> Antes do primeiro exercício, faça 3 ou 4 séries, subindo a carga aos poucos.
Supino Reto com Barra | 5x5 | 180s
Barra Fixa Pronada | 4x5 a 8 | 120s
Desenvolvimento com Halteres | 3x8 | 90s
Remada Unilateral | 3x8 | 90s
Tríceps Testa com Barra W | 3x8 a 10 | 60s

# Avançado Força: C (terra)
> Terra: barra perto da perna e coluna reta do começo ao fim. Se a lombar arredondar, diminua a carga.
> Antes do primeiro exercício, faça 3 ou 4 séries, subindo a carga aos poucos.
Levantamento Terra | 4x5 | 180s
Supino Inclinado com Barra Reta | 3x8 | 120s
Remada Sentada | 3x8 | 90s
Afundo no Smith | 3x8 | 90s
Rosca com Barra W | 3x8 a 10 | 60s
Abdominal Prancha | 3x1 min | 60s
`,
  `Ficha: Avançado Superior e Inferior

# Avançado Superior e Inferior: Superior pesado
> 4 dias na semana: os dois pesados, um dia de descanso e os dois de volume.
> Dia pesado: menos repetições e mais carga. Deixe sobrar 1 ou 2 repetições.
> Antes do supino e da remada, faça duas séries leves para aquecer.
Supino Reto com Barra | 4x5 a 6 | 150s
Remada Curvada com Barra | 4x6 a 8 | 120s
Desenvolvimento com Halteres | 3x6 a 8 | 90s
Barra Fixa Supinada | 3x6 a 8 | 90s
Rosca com Barra W | 3x8 | 60s
+ Tríceps Testa com Barra W | 3x8 | 60s

# Avançado Superior e Inferior: Inferior pesado
> Antes do agachamento, faça duas ou três séries, subindo a carga aos poucos.
Agachamento Livre com Barra | 4x5 a 6 | 150s
Stiff | 4x6 a 8 | 120s
Agachamento Hack | 3x8 | 90s
Cadeira Flexora | 3x8 a 10 | 60s
Panturrilha no Smith | 4x8 a 10 | 60s
Abdominal Infra Suspenso | 3x10 a 12 | 60s

# Avançado Superior e Inferior: Superior volume
> Dia de volume: mais repetições, menos carga e descanso menor.
Supino Inclinado com Halteres | 4x10 a 12 | 60s
Puxada Neutra barra H | 4x10 a 12 | 60s
Crucifixo na Polia Média | 3x12 a 15 | 60s
Remada Cavalinho (Pegada Neutra) | 3x12 | 60s
Elevação Lateral | 4x15 | 45s
+ Face Pull | 4x15 | 45s
Rosca Martelo com Halteres | 3x12 | 45s
+ Tríceps na Polia com Corda | 3x12 | 45s

# Avançado Superior e Inferior: Inferior volume
> Dia de volume: mais repetições, menos carga e descanso menor.
> Búlgaro: faça as repetições de cada perna.
Elevação de Quadril com Barra | 4x10 a 12 | 90s
Leg Press 45 | 4x12 a 15 | 90s
Afundo Búlgaro no Smith | 3x10 a 12 | 60s
Cadeira Extensora | 3x15 | 45s
+ Mesa Flexora | 3x15 | 45s
Panturrilha Sentada Máquina | 4x15 a 20 | 45s
Abdominal na Polia | 3x15 a 20 | 45s
`,
];
