import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildCatalog, paragraphs } from './catalog.mjs';

const ID = '0192f0a4-5c1e-7a52-9d0b-2a6f3e1c9b10';
const media = (id = ID, mimeType = 'image/jpeg') => ({ id, url: `https://r2.example/x?X-Amz-Signature=s`, mimeType, fileName: 'f.jpg', sizeBytes: 10 });

const entries = () => ({
  seller: [{ data: { name: ' Ana ', role: 'Consultora', whatsapp: '+55 (11) 99999-9999', instagram: '@use', since: 2019, bio: 'Um\nparágrafo.\n\nDois.', photo: media() } }],
  'seller-stat': [
    { data: { label: 'pedidos', value: 1200, suffix: '+', order: 2 } },
    { data: { label: 'anos', value: 6, order: 1 } },
  ],
  'seller-value': [{ data: { title: 'Opinião sincera', text: 'Só o que eu usaria.' } }],
  category: [
    { data: { slug: 'skincare', label: 'Skincare', order: 2 } },
    { data: { slug: 'perfumaria', label: 'Perfumaria', order: 1 } },
  ],
  product: [
    {
      data: {
        slug: 'lily', name: 'Lily', category: 'perfumaria', price: 389.9, promoPrice: 299.9, stock: 3,
        rating: '4', notesTop: 'Bergamota, Mandarina', highlights: 'Fixação\n\nPresente', artKind: 'perfume', artTone: 'rose',
        featured: true, image: media('0192F0A4-5C1E-7A52-9D0B-2A6F3E1C9B11', 'image/webp'),
      },
    },
    { data: { slug: 'agua', name: 'Água', category: 'sumiu', price: 10, stock: 0, rating: '5', artKind: 'cream', artTone: 'sand' } },
    { data: { slug: 'lily', name: 'Duplicado', category: 'perfumaria', price: 1, stock: 1, rating: '5', artKind: 'perfume', artTone: 'ink' } },
  ],
});

test('paragraphs separa por linha em branco e junta quebras simples', () => {
  assert.deepEqual(paragraphs('a\nb\n\n  c  \r\n\r\nd'), ['a b', 'c', 'd']);
  assert.deepEqual(paragraphs(undefined), []);
});

test('sem vendedora ou produtos, usa o mock', () => {
  assert.equal(buildCatalog({ seller: [], product: [] }).content, null);
  assert.equal(buildCatalog({ ...entries(), product: [] }).content, null);
});

test('monta vendedora, números ordenados e foto local', () => {
  const { content, media: files } = buildCatalog(entries());
  assert.equal(content.seller.name, 'Ana');
  assert.equal(content.seller.whatsapp, '5511999999999');
  assert.equal(content.seller.instagram, 'use');
  assert.deepEqual(content.seller.bio, ['Um parágrafo.', 'Dois.']);
  assert.deepEqual(content.seller.stats.map((s) => s.label), ['anos', 'pedidos']);
  assert.equal(content.seller.photo, `/content/${ID}.jpg`);
  assert.equal(files.get(`${ID}.jpg`), 'https://r2.example/x?X-Amz-Signature=s');
});

test('categorias por ordem e produtos com listas, nota e foto', () => {
  const { content, warnings } = buildCatalog(entries());
  assert.deepEqual(content.categories, [{ id: 'perfumaria', label: 'Perfumaria' }, { id: 'skincare', label: 'Skincare' }]);
  assert.deepEqual(content.products.map((p) => p.slug), ['agua', 'lily']);
  const lily = content.products.find((p) => p.slug === 'lily');
  assert.equal(lily.name, 'Lily');
  assert.deepEqual(lily.notes, { top: ['Bergamota', 'Mandarina'], heart: [], base: [] });
  assert.deepEqual(lily.review.highlights, ['Fixação', 'Presente']);
  assert.equal(lily.review.rating, 4);
  assert.equal(lily.image, '/content/0192f0a4-5c1e-7a52-9d0b-2a6f3e1c9b11.webp');
  assert.equal(lily.featured, true);
  assert.equal(content.products.find((p) => p.slug === 'agua').notes, undefined);
  assert.ok(warnings.some((w) => w.includes('repetido')));
  assert.ok(warnings.some((w) => w.includes('agua')));
});

test('ignora mídia com id ou tipo inesperado (nunca vira caminho de arquivo)', () => {
  const e = entries();
  e.seller[0].data.photo = { id: '../../etc/passwd', url: 'https://x', mimeType: 'image/jpeg' };
  e.product[0].data.image = media(ID, 'image/svg+xml');
  const { content, media: files } = buildCatalog(e);
  assert.equal(content.seller.photo, undefined);
  assert.equal(content.products.find((p) => p.slug === 'lily').image, undefined);
  assert.equal(files.size, 0);
});

test('a saída não contém URLs assinadas', () => {
  const { content } = buildCatalog(entries());
  assert.ok(!JSON.stringify(content).includes('X-Amz'));
});
