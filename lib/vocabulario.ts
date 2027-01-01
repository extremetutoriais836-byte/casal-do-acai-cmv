/**
 * As palavras de cada tipo de loja (Etapa 5). Módulo puro.
 *
 * Os textos do app são escritos uma vez, com marcas, e `falar` troca pelas
 * palavras da loja:
 *   {copo} {copos}   o que ela vende: copo, lanche, marmita, pizza, produto
 *   {o|a}            masculino | feminino, conforme a palavra acima
 *   {comece}...      qualquer campo de `Vocabulario`
 * Primeira letra maiúscula na marca = maiúscula no texto ({Copo}).
 *
 * Na açaiteria o resultado é, letra por letra, o texto de sempre.
 */

import type { Nicho } from "./categorias";

export interface Vocabulario {
  nicho: Nicho;
  /** Resposta de "O que você vende?". */
  opcao: string;
  copo: string;
  copos: string;
  feminino: boolean;
  /** Pergunta o tamanho em ml? Só faz sentido em copo. */
  temMl: boolean;
  /** "Vamos achar o preço certo ..." */
  doSeu: string;
  /** O que sempre vai, em "O que vai em cada copo". */
  sempreVai: string;
  /** "Nada aqui ainda. Comece ..." */
  comece: string;
  /** "Quanto vai de ..." */
  quantoVai: string;
  exemploNome: string;
  exemploNome2: string;
  exemploIngrediente: string;
  exemploItem: string;
  /** Algo que se faz na loja. */
  exemploReceita: string;
  /** "Coloque ..." */
  asEmbalagens: string;
  embalagens: string;
  comidas: string;
  /** Uma conta de exemplo na ajuda dos gramas. */
  conta: string;
  /** Por que o lucro pode ser diferente em cada item. */
  metaDiferente: string;
  conte: string;
  /** Sugestões de "Quais são eles?". */
  sugestoes: string[];
  /** O cardápio modelo pronto; vazio quando o tipo de loja não tem um. */
  padrao: string;
  padraoCria: string;
  padraoTraz: string;
  padraoPronto: string;
}

const SEM_MODELO = {
  temMl: false,
  exemploIngrediente: "Arroz",
  conte: "Conte cada tamanho separado.",
  padrao: "",
  padraoCria: "Comece aqui: cadastre os ingredientes e as embalagens que você compra, com o preço da última compra.",
  padraoTraz: "Comece aqui: cadastre os ingredientes e as embalagens que você compra, com o preço da última compra. O resto abre depois.",
  padraoPronto: "",
};

export const VOCABULARIOS: Record<Nicho, Vocabulario> = {
  acaiteria: {
    nicho: "acaiteria",
    opcao: "Açaí",
    copo: "copo",
    copos: "copos",
    feminino: false,
    temMl: true,
    doSeu: "do seu açaí",
    sempreVai: "Açaí, leite, embalagem — tudo que entra em todo copo deste tamanho.",
    comece: "pelo açaí",
    quantoVai: "açaí, leite, copo e colher",
    exemploNome: "Copo de açaí 400 ml",
    exemploNome2: "Açaí 300 ml tradicional",
    exemploIngrediente: "Banana",
    exemploItem: "Milk-shake",
    exemploReceita: "Creme de ninho da casa",
    asEmbalagens: "o copo, a tampa e a colher",
    embalagens: "copo, tampa, colher",
    comidas: "açaí, fruta, leite em pó",
    conta: "Com o açaí a R$ 10 o quilo, 200 g custam R$ 2.",
    metaDiferente: "no copo pequeno não é o mesmo que no de 1 litro",
    conte: "Conte cada tamanho separado.",
    sugestoes: ["300 ml", "400 ml", "500 ml", "700 ml", "1 litro", "Barca", "Combo"],
    padrao: "Ingredientes, embalagens e os copos de 300 ml a 1 litro já montados, com os adicionais grátis configurados. Você só troca os preços.",
    padraoCria: "Comece aqui: “Usar o cardápio padrão” cria 14 ingredientes e 4 copos de açaí. Depois é só trocar pelos preços da sua última compra.",
    padraoTraz: "Comece aqui: “Usar o cardápio padrão” traz 14 ingredientes com preços de exemplo. Troque ou confirme cada preço. Os copos abrem depois.",
    padraoPronto: " O cardápio padrão do passo 1 já traz 4 copos prontos.",
  },
  hamburgueria: {
    nicho: "hamburgueria",
    opcao: "Hambúrguer",
    copo: "lanche",
    copos: "lanches",
    feminino: false,
    temMl: false,
    doSeu: "do seu hambúrguer",
    sempreVai: "Pão, carne, queijo, embalagem — tudo que vai neste lanche.",
    comece: "pela carne",
    quantoVai: "pão, carne, queijo e embalagem",
    exemploNome: "Hambúrguer com bacon",
    exemploNome2: "Hambúrguer da casa",
    exemploIngrediente: "Queijo",
    exemploItem: "Batata frita",
    exemploReceita: "Blend da casa",
    asEmbalagens: "a caixa e a sacola",
    embalagens: "caixa, sacola, guardanapo",
    comidas: "pão, carne, queijo",
    conta: "Com a carne a R$ 40 o quilo, 150 g custam R$ 6.",
    metaDiferente: "no lanche simples não é o mesmo que no mais caro",
    conte: "Conte cada item separado.",
    sugestoes: ["Hambúrguer simples", "Hambúrguer com bacon", "Combo com batata", "Batata frita"],
    padrao: "Ingredientes, embalagens, um hambúrguer simples, um com bacon e um combo com batata já montados. Você só troca os preços e acerta os gramas.",
    padraoCria: "Comece aqui: “Usar o cardápio padrão” cria 12 ingredientes e 3 lanches. Depois é só trocar pelos preços da sua última compra.",
    padraoTraz: "Comece aqui: “Usar o cardápio padrão” traz 12 ingredientes com preços de exemplo. Troque ou confirme cada preço. Os lanches abrem depois.",
    padraoPronto: " O cardápio padrão do passo 1 já traz 3 lanches prontos.",
  },
  marmitaria: {
    ...SEM_MODELO,
    nicho: "marmitaria",
    opcao: "Marmita",
    copo: "marmita",
    copos: "marmitas",
    feminino: true,
    doSeu: "da sua marmita",
    sempreVai: "Arroz, feijão, carne, embalagem — tudo que entra em toda marmita deste tamanho.",
    comece: "pelo arroz",
    quantoVai: "arroz, feijão, carne e embalagem",
    exemploNome: "Marmita M",
    exemploNome2: "Marmita M de frango",
    exemploItem: "Marmita fitness",
    exemploReceita: "Feijão temperado",
    asEmbalagens: "o marmitex, o talher e a sacola",
    embalagens: "marmitex, talher, sacola",
    comidas: "arroz, feijão, carne",
    conta: "Com a carne pronta a R$ 50 o quilo, 100 g custam R$ 5.",
    metaDiferente: "na marmita pequena não é o mesmo que na grande",
    sugestoes: ["Marmita P", "Marmita M", "Marmita G"],
    padrao: "Ingredientes, embalagens e as marmitas P, M e G já montadas, com o peso da comida pronta. Você só troca os preços e acerta os gramas.",
    padraoCria: "Comece aqui: “Usar o cardápio padrão” cria 10 ingredientes e 3 marmitas. Depois é só trocar pelos preços da sua última compra.",
    padraoTraz: "Comece aqui: “Usar o cardápio padrão” traz 10 ingredientes com preços de exemplo. Troque ou confirme cada preço. As marmitas abrem depois.",
    padraoPronto: " O cardápio padrão do passo 1 já traz 3 marmitas prontas.",
  },
  pizzaria: {
    ...SEM_MODELO,
    nicho: "pizzaria",
    opcao: "Pizza",
    copo: "pizza",
    copos: "pizzas",
    feminino: true,
    doSeu: "da sua pizza",
    sempreVai: "Massa, molho, queijo, embalagem — tudo que vai nesta pizza.",
    comece: "pela massa",
    quantoVai: "massa, molho, queijo e caixa",
    exemploNome: "Mussarela grande",
    exemploNome2: "Calabresa grande",
    exemploIngrediente: "Mussarela",
    exemploItem: "Pizza doce",
    exemploReceita: "Massa da casa",
    asEmbalagens: "a caixa",
    embalagens: "caixa, lacre, sacola",
    comidas: "massa, molho, queijo",
    conta: "Com a mussarela a R$ 40 o quilo, 250 g custam R$ 10.",
    metaDiferente: "na pizza broto não é o mesmo que na grande",
    conte: "Conte cada sabor e cada tamanho separado.",
    sugestoes: ["Mussarela grande", "Calabresa grande", "Frango grande", "Mussarela broto", "Calabresa broto", "Frango broto", "Meio a meio grande"],
    padrao: "Ingredientes, caixas e as pizzas de mussarela, calabresa e frango, broto e grande, já montadas. Você só troca os preços e acerta os gramas.",
    padraoCria: "Comece aqui: “Usar o cardápio padrão” cria 10 ingredientes e 6 pizzas. Depois é só trocar pelos preços da sua última compra.",
    padraoTraz: "Comece aqui: “Usar o cardápio padrão” traz 10 ingredientes com preços de exemplo. Troque ou confirme cada preço. As pizzas abrem depois.",
    padraoPronto: " O cardápio padrão do passo 1 já traz 6 pizzas prontas.",
  },
  outro: {
    ...SEM_MODELO,
    nicho: "outro",
    opcao: "Outro",
    copo: "produto",
    copos: "produtos",
    feminino: false,
    doSeu: "do seu produto",
    sempreVai: "Ingredientes e embalagem — tudo que vai neste produto.",
    comece: "pelo ingrediente principal",
    quantoVai: "cada ingrediente e embalagem",
    exemploNome: "Bolo de cenoura",
    exemploNome2: "Bolo de cenoura com calda",
    exemploIngrediente: "Farinha de trigo",
    exemploItem: "Bolo de pote",
    exemploReceita: "Massa do bolo",
    asEmbalagens: "o que você entrega junto",
    embalagens: "caixa, pote, sacola",
    comidas: "tudo o que vai na receita",
    conta: "Com um ingrediente a R$ 10 o quilo, 200 g custam R$ 2.",
    metaDiferente: "no produto pequeno não é o mesmo que no grande",
    sugestoes: [],
  },
};

/** Na ordem da pergunta "O que você vende?". */
export const NICHOS = Object.keys(VOCABULARIOS) as Nicho[];

/** Conta sem resposta (todas as de antes desta pergunta) é açaiteria. */
export function nichoDe(valor: unknown): Nicho {
  return NICHOS.includes(valor as Nicho) ? (valor as Nicho) : "acaiteria";
}

export function vocabulario(nicho: unknown): Vocabulario {
  return VOCABULARIOS[nichoDe(nicho)];
}

export function falar(v: Vocabulario, texto: string): string {
  return texto.replace(/\{([^{}]+)\}/g, (_, marca: string) => {
    if (marca.includes("|")) return marca.split("|")[v.feminino ? 1 : 0];
    const campo = marca[0].toLowerCase() + marca.slice(1);
    const palavra = String(v[campo as keyof Vocabulario] ?? "");
    return campo === marca ? palavra : palavra.charAt(0).toUpperCase() + palavra.slice(1);
  });
}
