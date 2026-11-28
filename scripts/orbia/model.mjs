// Content Types do site no Orbia, no formato de campos da Management API.
//
// O Orbia ainda não tem listas, grupos nem referências entre registros. Por isso:
// - a categoria do produto é um campo `enum` cujos valores são os slugs das categorias
//   (o rótulo e a ordem ficam nos registros de `category`);
// - notas olfativas são textos separados por vírgula e destaques, um por linha;
// - os números e os valores da vendedora são Content Types próprios, ordenados por `order`;
// - parágrafos (bio, descrição, opinião) são `textarea` com uma linha em branco entre eles.
//
// O primeiro campo de texto de cada tipo identifica o registro (slug, nome ou título): é o
// título que a Management API mostra na lista, usado pela migração para não duplicar registros.

export const ART_KINDS = ['perfume', 'colonia', 'lotion', 'cream', 'serum', 'lipstick'];
export const ART_TONES = ['cobalt', 'rose', 'amber', 'sage', 'plum', 'ink', 'sand'];

const SLUG_HELP = 'Só letras minúsculas, números e hífens. Aparece na URL.';

const options = (values, labels = {}) => values.map((value) => ({ value, label: labels[value] ?? value }));

export const CATEGORY = {
  slug: 'category',
  name: 'Categoria',
  description: 'Categorias dos filtros do catálogo.',
  fields: [
    { type: 'text', name: 'slug', label: 'ID', description: SLUG_HELP, required: true, maxLength: 80 },
    { type: 'text', name: 'label', label: 'Nome', required: true, maxLength: 80 },
    { type: 'integer', name: 'order', label: 'Ordem nos filtros', required: false, minimum: 0, maximum: 999 },
  ],
};

export const SELLER = {
  slug: 'seller',
  name: 'Vendedora',
  description: 'Dados da consultora. Publique um único registro.',
  fields: [
    { type: 'text', name: 'name', label: 'Nome', required: true, maxLength: 80 },
    { type: 'text', name: 'role', label: 'Cargo', required: true, maxLength: 120 },
    { type: 'text', name: 'city', label: 'Cidade', required: false, maxLength: 120 },
    {
      type: 'text',
      name: 'whatsapp',
      label: 'WhatsApp',
      description: 'Só números, com DDI e DDD. Ex.: 5511999999999',
      required: true,
      maxLength: 20,
    },
    { type: 'text', name: 'instagram', label: 'Instagram (sem @)', required: false, maxLength: 60 },
    { type: 'integer', name: 'since', label: 'Consultora desde (ano)', required: false, minimum: 1950, maximum: 2100 },
    { type: 'media', name: 'photo', label: 'Foto', required: false },
    {
      type: 'textarea',
      name: 'bio',
      label: 'Bio',
      description: 'Deixe uma linha em branco entre os parágrafos. O 1º é o destaque do Sobre e o 2º aparece na Home.',
      required: false,
      maxLength: 5000,
    },
  ],
};

export const SELLER_STAT = {
  slug: 'seller-stat',
  name: 'Número da vendedora',
  description: 'Números da seção "em números" (ex.: 1200+ pedidos entregues).',
  fields: [
    { type: 'text', name: 'label', label: 'Legenda', required: true, maxLength: 80 },
    { type: 'number', name: 'value', label: 'Valor', required: true, minimum: 0, maximum: 1e9 },
    { type: 'text', name: 'suffix', label: 'Sufixo', description: 'Ex.: +', required: false, maxLength: 5 },
    { type: 'integer', name: 'order', label: 'Ordem', required: false, minimum: 0, maximum: 999 },
  ],
};

export const SELLER_VALUE = {
  slug: 'seller-value',
  name: 'Como eu trabalho',
  description: 'Valores da vendedora exibidos no Sobre.',
  fields: [
    { type: 'text', name: 'title', label: 'Título', required: true, maxLength: 80 },
    { type: 'textarea', name: 'text', label: 'Texto', required: true, maxLength: 500 },
    { type: 'integer', name: 'order', label: 'Ordem', required: false, minimum: 0, maximum: 999 },
  ],
};

/**
 * Produto. `categories` são as categorias existentes ({ id, label }): viram as opções do campo
 * `category`. Uma categoria nova exige um registro em `category` e uma nova versão deste tipo
 * no painel web com a opção correspondente.
 */
export function productType(categories) {
  if (!categories.length) throw new Error('O produto precisa de pelo menos uma categoria');
  return {
    slug: 'product',
    name: 'Produto',
    description: 'Produtos do catálogo, com a opinião da consultora.',
    fields: [
      { type: 'text', name: 'slug', label: 'Slug (URL do produto)', description: SLUG_HELP, required: true, maxLength: 120 },
      { type: 'text', name: 'name', label: 'Nome', required: true, maxLength: 120 },
      { type: 'text', name: 'line', label: 'Linha', description: 'Ex.: Lily, Malbec, Nativa SPA', required: false, maxLength: 80 },
      {
        type: 'enum',
        name: 'category',
        label: 'Categoria',
        required: true,
        widget: 'select',
        options: categories.map((c) => ({ value: c.id, label: c.label })),
      },
      { type: 'text', name: 'size', label: 'Tamanho', description: 'Ex.: 75 ml', required: false, maxLength: 40 },
      { type: 'number', name: 'price', label: 'Preço (R$)', required: true, minimum: 0, maximum: 100000 },
      {
        type: 'number',
        name: 'promoPrice',
        label: 'Preço promocional (R$)',
        description: 'Deixe em branco se não estiver em promoção.',
        required: false,
        minimum: 0,
        maximum: 100000,
      },
      { type: 'integer', name: 'stock', label: 'Estoque', required: true, minimum: 0, maximum: 100000 },
      { type: 'boolean', name: 'featured', label: 'Meu favorito (marque só um)', required: false },
      { type: 'media', name: 'image', label: 'Foto', description: 'Vazia = usa a ilustração.', required: false },
      { type: 'textarea', name: 'description', label: 'Descrição', description: 'Linha em branco entre parágrafos.', required: false, maxLength: 5000 },
      { type: 'textarea', name: 'howToUse', label: 'Como usar', required: false, maxLength: 3000 },
      { type: 'text', name: 'notesTop', label: 'Notas de topo', description: 'Separadas por vírgula.', required: false, maxLength: 300 },
      { type: 'text', name: 'notesHeart', label: 'Notas de coração', description: 'Separadas por vírgula.', required: false, maxLength: 300 },
      { type: 'text', name: 'notesBase', label: 'Notas de fundo', description: 'Separadas por vírgula.', required: false, maxLength: 300 },
      { type: 'textarea', name: 'reviewText', label: 'Minha opinião', required: false, maxLength: 5000 },
      {
        type: 'enum',
        name: 'rating',
        label: 'Nota',
        required: true,
        widget: 'radio',
        options: options(['1', '2', '3', '4', '5']),
      },
      { type: 'text', name: 'bestFor', label: 'Ideal para', description: 'Ex.: Noite, eventos e presente certeiro', required: false, maxLength: 160 },
      { type: 'textarea', name: 'highlights', label: 'Destaques', description: 'Um por linha.', required: false, maxLength: 1000 },
      { type: 'text', name: 'tip', label: 'Dica', required: false, maxLength: 300 },
      { type: 'enum', name: 'artKind', label: 'Formato da ilustração', required: true, widget: 'select', options: options(ART_KINDS) },
      { type: 'enum', name: 'artTone', label: 'Cor da ilustração', required: true, widget: 'select', options: options(ART_TONES) },
    ],
  };
}

/** Ordem de criação: as opções do produto dependem das categorias. */
export const CONTENT_TYPE_SLUGS = ['category', 'product', 'seller', 'seller-stat', 'seller-value'];
