// Converte os documentos do Prismic (custom types seller, category e product) nos dados dos
// registros do Orbia (scripts/orbia/model.mjs). Funções puras, usadas só pela migração.
// Campos em branco são omitidos: o Orbia recusa texto vazio em campo obrigatório e não guarda
// opcionais vazios.

import { ART_KINDS, ART_TONES } from './model.mjs';

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
/** Rich text do Prismic → parágrafos separados por linha em branco. */
const text = (rt) => (Array.isArray(rt) ? rt : []).map((b) => str(b?.text)).filter(Boolean).join('\n\n');

function compact(data) {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== ''));
}

/** URL original da imagem do Prismic, sem os parâmetros de redimensionamento do imgix. */
export function imageUrl(field) {
  const url = typeof field?.url === 'string' ? field.url : '';
  if (!url) return undefined;
  const u = new URL(url);
  u.search = '';
  return u.toString();
}

export function categoryData(doc) {
  return compact({ slug: str(doc.uid), label: str(doc.data?.label) || str(doc.uid), order: num(doc.data?.order) });
}

export function productData(doc) {
  const d = doc.data ?? {};
  const rating = ['1', '2', '3', '4', '5'].includes(String(d.rating)) ? String(d.rating) : '5';
  return compact({
    slug: str(doc.uid),
    name: str(d.name),
    line: str(d.line),
    category: str(d.category?.uid),
    size: str(d.size),
    price: num(d.price) ?? 0,
    promoPrice: num(d.promo_price),
    stock: Math.max(0, Math.trunc(num(d.stock) ?? 0)),
    featured: d.featured === true ? true : undefined,
    description: text(d.description),
    howToUse: text(d.how_to_use),
    notesTop: str(d.notes_top),
    notesHeart: str(d.notes_heart),
    notesBase: str(d.notes_base),
    reviewText: text(d.review_text),
    rating,
    bestFor: str(d.best_for),
    highlights: (Array.isArray(d.highlights) ? d.highlights : []).map((h) => str(h?.highlight)).filter(Boolean).join('\n'),
    tip: str(d.tip),
    artKind: ART_KINDS.includes(d.art_kind) ? d.art_kind : 'perfume',
    artTone: ART_TONES.includes(d.art_tone) ? d.art_tone : 'cobalt',
  });
}

export function sellerData(doc) {
  const d = doc.data ?? {};
  return compact({
    name: str(d.name),
    role: str(d.role),
    city: str(d.city),
    whatsapp: str(d.whatsapp).replace(/\D/g, ''),
    instagram: str(d.instagram).replace(/^@/, ''),
    since: num(d.since) !== undefined ? Math.trunc(d.since) : undefined,
    bio: text(d.bio),
  });
}

export function sellerStats(doc) {
  return (doc.data?.stats ?? [])
    .filter((s) => num(s?.value) !== undefined && str(s?.label))
    .map((s, i) => compact({ label: str(s.label), value: s.value, suffix: str(s.suffix), order: i + 1 }));
}

export function sellerValues(doc) {
  return (doc.data?.values ?? [])
    .filter((v) => str(v?.title) && str(v?.text))
    .map((v, i) => ({ title: str(v.title), text: str(v.text), order: i + 1 }));
}

/**
 * Plano completo da migração a partir dos documentos do Prismic.
 * Cada item: { type, key, data, image? } — `key` é o primeiro campo de texto (o título na
 * Management API) e `image` a URL da foto a enviar para o campo de mídia.
 */
export function migrationPlan({ sellers, categories, products }) {
  const items = [];
  const cats = categories
    .map(categoryData)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  for (const data of cats) items.push({ type: 'category', key: data.slug, data });

  for (const doc of products) {
    const data = productData(doc);
    items.push({ type: 'product', key: data.slug, data, image: imageUrl(doc.data?.image), imageField: 'image' });
  }

  const seller = sellers[0];
  if (seller) {
    const data = sellerData(seller);
    items.push({ type: 'seller', key: data.name, data, image: imageUrl(seller.data?.photo), imageField: 'photo' });
    for (const data of sellerStats(seller)) items.push({ type: 'seller-stat', key: data.label, data });
    for (const data of sellerValues(seller)) items.push({ type: 'seller-value', key: data.title, data });
  }

  const problems = [];
  const slugs = new Set(cats.map((c) => c.slug));
  for (const item of items) {
    if (item.type === 'product') {
      if (!item.data.slug || !item.data.name) problems.push(`produto sem slug ou nome (${item.data.slug ?? '?'})`);
      if (!slugs.has(item.data.category)) problems.push(`produto ${item.data.slug}: categoria "${item.data.category ?? ''}" não existe`);
    }
    if (item.type === 'seller' && (!item.data.name || !item.data.role || !item.data.whatsapp)) {
      problems.push('vendedora sem nome, cargo ou WhatsApp');
    }
  }
  const keys = new Set();
  for (const item of items) {
    const k = `${item.type}:${item.key}`;
    if (keys.has(k)) problems.push(`registro repetido: ${k}`);
    keys.add(k);
  }

  return { items, categories: cats.map((c) => ({ id: c.slug, label: c.label })), problems };
}
