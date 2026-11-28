import assert from 'node:assert/strict';
import { test } from 'node:test';

import { imageUrl, migrationPlan, productData, sellerData } from './prismic.mjs';

const rt = (...ps) => ps.map((text) => ({ type: 'paragraph', text, spans: [] }));

const product = {
  uid: 'lily',
  data: {
    name: 'Lily', line: '', category: { uid: 'perfumaria' }, size: '75 ml', price: 389.9, promo_price: null, stock: 3,
    featured: false, image: { url: 'https://images.prismic.io/r/lily.jpg?auto=format,compress&w=600' },
    description: rt('Um.', 'Dois.'), how_to_use: [], notes_top: 'Bergamota', notes_heart: null, notes_base: '',
    review_text: rt('Amo.'), rating: '4', best_for: 'Noite', highlights: [{ highlight: 'Fixação' }, { highlight: ' ' }, { highlight: 'Presente' }],
    tip: null, art_kind: 'perfume', art_tone: 'desconhecida',
  },
};

const seller = {
  data: {
    name: 'Ana', role: 'Consultora', city: '', whatsapp: '+55 11 99999-9999', instagram: '@use', since: 2019,
    photo: {}, bio: rt('Bio 1', 'Bio 2'),
    stats: [{ value: 6, suffix: '+', label: 'anos' }, { value: null, label: 'sem valor' }],
    values: [{ title: 'Sincera', text: 'Sempre.' }, { title: '', text: 'x' }],
  },
};

test('produto: omite vazios, converte rich text e listas', () => {
  const d = productData(product);
  assert.equal(d.slug, 'lily');
  assert.equal(d.category, 'perfumaria');
  assert.equal(d.description, 'Um.\n\nDois.');
  assert.equal(d.highlights, 'Fixação\nPresente');
  assert.equal(d.rating, '4');
  assert.equal(d.artTone, 'cobalt');
  for (const k of ['line', 'promoPrice', 'howToUse', 'notesHeart', 'notesBase', 'tip', 'featured']) assert.ok(!(k in d), k);
});

test('vendedora: WhatsApp só com números e Instagram sem @', () => {
  const d = sellerData(seller);
  assert.equal(d.whatsapp, '5511999999999');
  assert.equal(d.instagram, 'use');
  assert.equal(d.bio, 'Bio 1\n\nBio 2');
  assert.ok(!('city' in d));
});

test('imageUrl remove os parâmetros do imgix', () => {
  assert.equal(imageUrl(product.data.image), 'https://images.prismic.io/r/lily.jpg');
  assert.equal(imageUrl({}), undefined);
});

test('plano: categorias primeiro, números e valores válidos, fotos', () => {
  const plan = migrationPlan({
    sellers: [seller],
    categories: [{ uid: 'skincare', data: { label: 'Skincare', order: 2 } }, { uid: 'perfumaria', data: { label: 'Perfumaria', order: 1 } }],
    products: [product],
  });
  assert.deepEqual(plan.problems, []);
  assert.deepEqual(plan.items.map((i) => `${i.type}:${i.key}`), [
    'category:perfumaria', 'category:skincare', 'product:lily', 'seller:Ana', 'seller-stat:anos', 'seller-value:Sincera',
  ]);
  assert.equal(plan.items[2].image, 'https://images.prismic.io/r/lily.jpg');
  assert.equal(plan.items[3].image, undefined);
  assert.deepEqual(plan.categories, [{ id: 'perfumaria', label: 'Perfumaria' }, { id: 'skincare', label: 'Skincare' }]);
});

test('plano: aponta categoria inexistente e registro repetido', () => {
  const plan = migrationPlan({ sellers: [], categories: [], products: [product, product] });
  assert.ok(plan.problems.some((p) => p.includes('categoria')));
  assert.ok(plan.problems.some((p) => p.includes('repetido')));
});
