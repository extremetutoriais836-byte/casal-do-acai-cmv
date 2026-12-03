/**
 * Os materiais que vêm junto com a calculadora.
 *
 * O texto mora aqui (é contrato com quem comprou); os PDFs moram no
 * Supabase Storage, bucket privado `materiais`, no caminho `arquivo`. O
 * admin sobe cada um pelo /admin. Enquanto o arquivo não existe, a aba de
 * bônus mostra o material como "em breve" em vez de um link quebrado.
 *
 * Para trocar um texto: edite aqui. Para trocar um PDF: suba de novo pelo
 * admin, com o mesmo material — o arquivo é substituído.
 */

export type Origem = "guia" | "casal";

export interface Material {
  /** Identificador estável: entra na URL de download e no nome do arquivo. */
  slug: string;
  titulo: string;
  /** Linha que explica o que tem dentro, em uma frase. */
  descricao: string;
  origem: Origem;
  /** Caminho no bucket. */
  arquivo: string;
  /** Nome com que o arquivo chega no celular de quem baixa. */
  nomeDownload: string;
}

export const BUCKET_MATERIAIS = "materiais";

export const MATERIAIS: Material[] = [
  {
    slug: "guia-ifood",
    titulo: "Guia de boas práticas do iFood",
    descricao:
      "As boas práticas para a sua loja ser encontrada, vender mais e ser bem avaliada dentro do iFood.",
    origem: "guia",
    arquivo: "guia-ifood.pdf",
    nomeDownload: "Guia de boas práticas do iFood.pdf",
  },
  {
    slug: "a-montagem",
    titulo: "A montagem",
    descricao:
      "As duas camadas, a tabela mestre de gramaturas, a jogada dos cremes e os seis erros que comem sua margem.",
    origem: "casal",
    arquivo: "a-montagem.pdf",
    nomeDownload: "Casal do Açaí - A montagem.pdf",
  },
  {
    slug: "operacao-de-pico",
    titulo: "Operação de pico",
    descricao:
      "Como três pessoas dão conta de 850 pedidos: bancada montada, estações fixas e checklist de abertura.",
    origem: "casal",
    arquivo: "operacao-de-pico.pdf",
    nomeDownload: "Casal do Açaí - Operação de pico.pdf",
  },
  {
    slug: "estoque-e-fornecedor",
    titulo: "Estoque e fornecedor",
    descricao:
      "Compra enxuta no começo, quando migrar para prazo e cinco falas que baixam o preço do distribuidor.",
    origem: "casal",
    arquivo: "estoque-e-fornecedor.pdf",
    nomeDownload: "Casal do Açaí - Estoque e fornecedor.pdf",
  },
  {
    slug: "marca-e-tiktok",
    titulo: "Marca e TikTok",
    descricao:
      "Como uma live com o celular na bancada virou o ativo mais valioso da loja — e o caminho da audiência até o pedido.",
    origem: "casal",
    arquivo: "marca-e-tiktok.pdf",
    nomeDownload: "Casal do Açaí - Marca e TikTok.pdf",
  },
];

export function materialPorSlug(slug: string): Material | undefined {
  return MATERIAIS.find((m) => m.slug === slug);
}
