// Converte os registros publicados na Delivery API do Orbia no formato que o site consome
// (src/app/core/models/product.model.ts). Funções puras: sem rede e sem disco.

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const list = (v, sep) => str(v).split(sep).map((x) => x.trim()).filter(Boolean);
/** Parágrafos separados por linha em branco. */
export const paragraphs = (v) => str(v).replace(/\r\n/g, '\n').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
const byOrder = (a, b) => (num(a.data.order) ?? 999) - (num(b.data.order) ?? 999);

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Mídia entregue pela Delivery API ({ id, url, mimeType, ... }). A URL é assinada e expira em
 * minutos, então o site estático baixa o arquivo no build e serve uma cópia própria.
 * Devolve o caminho público e registra o download em `media`.
 */
function localMedia(value, media) {
  if (!value || typeof value !== 'object') return undefined;
  const { id, url, mimeType } = value;
  const ext = EXTENSIONS[mimeType];
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id) || typeof url !== 'string' || !ext) return undefined;
  const file = `${id.toLowerCase()}.${ext}`;
  media.set(file, url);
  return `/content/${file}`;
}

/**
 * @param {Record<string, Array<{ data: Record<string, unknown> }>>} entries registros por slug do Content Type
 * @returns {{ content: object | null, media: Map<string, string>, warnings: string[] }}
 */
export function buildCatalog(entries) {
  const media = new Map();
  const warnings = [];
  const sellers = entries['seller'] ?? [];
  const products = entries['product'] ?? [];

  if (!sellers.length || !products.length) {
    return { content: null, media, warnings: ['Orbia ainda sem vendedora ou produtos publicados'] };
  }
  if (sellers.length > 1) warnings.push(`${sellers.length} vendedoras publicadas: usando a publicada mais recente`);

  const s = sellers[0].data;
  const seller = {
    name: str(s.name),
    role: str(s.role),
    city: str(s.city),
    whatsapp: str(s.whatsapp).replace(/\D/g, ''),
    instagram: str(s.instagram).replace(/^@/, ''),
    since: num(s.since) ?? new Date().getFullYear(),
    photo: localMedia(s.photo, media),
    bio: paragraphs(s.bio),
    stats: [...(entries['seller-stat'] ?? [])]
      .sort(byOrder)
      .filter((e) => num(e.data.value) !== undefined && str(e.data.label))
      .map((e) => ({ value: e.data.value, suffix: str(e.data.suffix) || undefined, label: str(e.data.label) })),
    values: [...(entries['seller-value'] ?? [])]
      .sort(byOrder)
      .filter((e) => str(e.data.title))
      .map((e) => ({ title: str(e.data.title), text: str(e.data.text) })),
  };

  const categories = [...(entries['category'] ?? [])]
    .sort(byOrder)
    .filter((e) => str(e.data.slug))
    .map((e) => ({ id: str(e.data.slug), label: str(e.data.label) || str(e.data.slug) }));

  const seen = new Set();
  const mapped = [];
  for (const { data: d } of products) {
    const slug = str(d.slug);
    if (!slug || seen.has(slug)) {
      warnings.push(slug ? `Slug de produto repetido, ignorado: ${slug}` : 'Produto sem slug, ignorado');
      continue;
    }
    seen.add(slug);
    const notes = { top: list(d.notesTop, ','), heart: list(d.notesHeart, ','), base: list(d.notesBase, ',') };
    mapped.push({
      slug,
      name: str(d.name),
      line: str(d.line),
      category: str(d.category),
      size: str(d.size),
      price: num(d.price) ?? 0,
      promoPrice: num(d.promoPrice),
      stock: num(d.stock) ?? 0,
      description: paragraphs(d.description).join('\n\n'),
      howToUse: paragraphs(d.howToUse).join('\n\n'),
      notes: notes.top.length + notes.heart.length + notes.base.length ? notes : undefined,
      review: {
        text: paragraphs(d.reviewText).join('\n\n'),
        rating: Math.min(5, Math.max(1, Number(d.rating) || 5)),
        bestFor: str(d.bestFor),
        highlights: list(d.highlights, '\n'),
        tip: str(d.tip) || undefined,
      },
      featured: d.featured === true || undefined,
      image: localMedia(d.image, media),
      art: { kind: str(d.artKind) || 'perfume', tone: str(d.artTone) || 'cobalt' },
    });
  }
  mapped.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  const orphans = mapped.filter((p) => !categories.some((c) => c.id === p.category));
  if (orphans.length) warnings.push(`Produtos sem categoria publicada: ${orphans.map((p) => p.slug).join(', ')}`);

  return { content: { seller, categories, products: mapped }, media, warnings };
}
