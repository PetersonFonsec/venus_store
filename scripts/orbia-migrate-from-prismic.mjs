// Migração única do conteúdo do Prismic para o Orbia.
//
//   node scripts/orbia-migrate-from-prismic.mjs            # simulação: só lê e mostra o plano
//   node scripts/orbia-migrate-from-prismic.mjs --apply    # cria Content Types, registros e fotos e publica
//
// Opções: --no-publish (deixa os registros como rascunho).
//
// Variáveis:
//   PRISMIC_REPO            repositório do Prismic (padrão kntukai1)
//   PRISMIC_ACCESS_TOKEN    opcional, se a Content API do Prismic for privada
//   PRISMIC_API_URL         opcional, só para testes (padrão https://<repo>.cdn.prismic.io/api/v2)
//   ORBIA_API_URL           padrão https://api.orbiacms.com.br
//   ORBIA_ORGANIZATION_ID   e ORBIA_PROJECT_ID: copie da URL do projeto no painel
//   ORBIA_EMAIL             e ORBIA_PASSWORD: conta com papel de administrador do projeto
//
// É idempotente: Content Types que já existem não são recriados e registros cujo identificador
// (slug, nome ou título) já existe no projeto são pulados. Pode rodar de novo depois de uma falha.
// A senha, os tokens e as URLs assinadas nunca são impressos.
import { productType, CATEGORY, SELLER, SELLER_STAT, SELLER_VALUE } from './orbia/model.mjs';
import { migrationPlan } from './orbia/prismic.mjs';

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const PUBLISH = !args.has('--no-publish');

const env = (name, fallback) => process.env[name]?.trim() || fallback;
const PRISMIC_REPO = env('PRISMIC_REPO', 'kntukai1');
const PRISMIC_TOKEN = env('PRISMIC_ACCESS_TOKEN');
const PRISMIC_API = env('PRISMIC_API_URL', `https://${PRISMIC_REPO}.cdn.prismic.io/api/v2`).replace(/\/+$/, '');
const API = env('ORBIA_API_URL', 'https://api.orbiacms.com.br').replace(/\/+$/, '');
const ORG = env('ORBIA_ORGANIZATION_ID');
const PROJECT = env('ORBIA_PROJECT_ID');
const EMAIL = env('ORBIA_EMAIL');
const PASSWORD = process.env.ORBIA_PASSWORD;

const ALLOWED_IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

// ---------------------------------------------------------------- Prismic

async function prismicGet(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Prismic respondeu ${res.status}`);
  return res.json();
}

async function readPrismic() {
  const base = PRISMIC_API;
  const auth = PRISMIC_TOKEN ? { access_token: PRISMIC_TOKEN } : {};
  const { refs } = await prismicGet(`${base}?${new URLSearchParams(auth)}`);
  const ref = refs.find((r) => r.isMasterRef).ref;
  const all = async (type) => {
    const docs = [];
    for (let page = 1; ; page++) {
      const q = new URLSearchParams({ ...auth, ref, q: `[[at(document.type,"${type}")]]`, pageSize: '100', page: String(page) });
      const res = await prismicGet(`${base}/documents/search?${q}`);
      docs.push(...res.results);
      if (page >= res.total_pages) return docs;
    }
  };
  const [sellers, categories, products] = await Promise.all([all('seller'), all('category'), all('product')]);
  return { sellers, categories, products };
}

// ---------------------------------------------------------------- Orbia (Management API)

class ApiError extends Error {
  constructor(method, path, status, body) {
    const detail = body?.details ? ` ${JSON.stringify(body.details)}` : '';
    super(`${method} ${path} → ${status} ${body?.code ?? ''} ${body?.message ?? ''}${detail}`.trim());
    this.status = status;
    this.code = body?.code;
  }
}

function orbia() {
  let session;

  async function raw(method, path, body, token) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    let json;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined; // resposta não JSON (proxy, CDN)
    }
    if (!res.ok) throw new ApiError(method, path, res.status, json);
    return json;
  }

  async function login() {
    // Cliente "mobile": o refresh token vem no corpo, sem cookie de navegador.
    session = await raw('POST', '/auth/login', { email: EMAIL, password: PASSWORD, client: 'mobile' });
  }

  async function refresh() {
    const attemptId = crypto.randomUUID().replace(/-/g, '');
    session = await raw('POST', '/auth/refresh', { refreshToken: session.refreshToken, attemptId });
  }

  async function call(method, path, body) {
    try {
      return await raw(method, path, body, session.accessToken);
    } catch (err) {
      if (err.status !== 401) throw err;
      await refresh();
      return raw(method, path, body, session.accessToken);
    }
  }

  async function logout() {
    if (!session) return;
    await raw('POST', '/auth/logout', { refreshToken: session.refreshToken, sessionId: session.sessionId }).catch(() => {});
  }

  const project = `/management/organizations/${encodeURIComponent(ORG)}/projects/${encodeURIComponent(PROJECT)}`;

  async function listAll(path) {
    const items = [];
    for (let page = 1; ; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const res = await call('GET', `${path}${sep}page=${page}&pageSize=100`);
      items.push(...res.items);
      if (page * 100 >= res.total || res.items.length === 0) return items;
    }
  }

  return { login, logout, call, listAll, project };
}

// ---------------------------------------------------------------- Migração

async function uploadImage(api, url, name) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`download da imagem de ${name}: ${res.status}`);
  const mimeType = (res.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!ALLOWED_IMAGES.includes(mimeType)) {
    console.warn(`  ⚠ ${name}: imagem ${mimeType || 'sem tipo'} não aceita pelo Orbia (JPEG, PNG ou WebP), ficou sem foto`);
    return undefined;
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  const ext = mimeType.split('/')[1].replace('jpeg', 'jpg');
  const upload = await api.call('POST', `${api.project}/assets/uploads`, {
    originalName: `${name}.${ext}`,
    mimeType,
    sizeBytes: bytes.length,
  });
  const put = await fetch(upload.uploadUrl, { method: 'PUT', headers: upload.headers, body: bytes });
  if (!put.ok) throw new Error(`envio da imagem de ${name} ao storage: ${put.status}`);
  await api.call('POST', `${api.project}/assets/uploads/confirm`, { assetId: upload.assetId });
  return { assetId: upload.assetId };
}

function definitionFor(slug, categories) {
  return { category: CATEGORY, product: productType(categories), seller: SELLER, 'seller-stat': SELLER_STAT, 'seller-value': SELLER_VALUE }[slug];
}

async function ensureContentTypes(api, categories) {
  const existing = new Map((await api.listAll(`${api.project}/content-types`)).map((ct) => [ct.slug, ct]));
  const ids = {};
  for (const slug of ['category', 'product', 'seller', 'seller-stat', 'seller-value']) {
    const def = definitionFor(slug, categories);
    const found = existing.get(slug);
    if (!found) {
      const created = await api.call('POST', `${api.project}/content-types`, def);
      console.log(`  + Content Type ${slug} criado`);
      ids[slug] = created.id;
      continue;
    }
    ids[slug] = found.id;
    console.log(`  = Content Type ${slug} já existe (versão ${found.currentVersion})`);
    if (slug === 'product') {
      // As opções de categoria precisam cobrir as categorias migradas.
      const details = await api.call('GET', `${api.project}/content-types/${found.id}`);
      const current = details.version.schema.properties?.category?.enum ?? [];
      const missing = categories.filter((c) => !current.includes(c.id));
      if (missing.length) {
        const merged = [
          ...current.map((id) => categories.find((c) => c.id === id) ?? { id, label: details.version.ui.fields.find((f) => f.name === 'category')?.options?.find((o) => o.value === id)?.label ?? id }),
          ...missing,
        ];
        await api.call('POST', `${api.project}/content-types/${found.id}/versions`, {
          expectedVersion: found.currentVersion,
          fields: productType(merged).fields,
        });
        console.log(`  ~ Content Type product: nova versão com as categorias ${missing.map((c) => c.id).join(', ')}`);
      }
    }
  }
  return ids;
}

async function main() {
  console.log(`Lendo o Prismic "${PRISMIC_REPO}"...`);
  const docs = await readPrismic();
  const plan = migrationPlan(docs);
  const count = (t) => plan.items.filter((i) => i.type === t).length;
  console.log(
    `Prismic: ${count('product')} produtos, ${count('category')} categorias, ${count('seller')} vendedora, ` +
      `${count('seller-stat')} números, ${count('seller-value')} valores, ${plan.items.filter((i) => i.image).length} fotos.`,
  );
  for (const p of plan.problems) console.error(`  ✗ ${p}`);
  if (plan.problems.length) throw new Error('corrija os problemas acima no Prismic antes de migrar');
  if (!plan.items.some((i) => i.type === 'seller') || !count('product')) throw new Error('o Prismic não tem vendedora ou produtos publicados');

  if (!APPLY) {
    for (const i of plan.items) console.log(`  · ${i.type} ${i.key}${i.image ? ' (com foto)' : ''}`);
    console.log('\nSimulação: nada foi gravado no Orbia. Rode com --apply para migrar.');
    return;
  }

  for (const [name, value] of Object.entries({ ORBIA_ORGANIZATION_ID: ORG, ORBIA_PROJECT_ID: PROJECT, ORBIA_EMAIL: EMAIL, ORBIA_PASSWORD: PASSWORD })) {
    if (!value) throw new Error(`defina ${name}`);
  }

  const api = orbia();
  await api.login();
  try {
    console.log(`\nOrbia ${API}`);
    const ids = await ensureContentTypes(api, plan.categories);

    const existing = {};
    for (const [slug, id] of Object.entries(ids)) {
      existing[slug] = new Set((await api.listAll(`${api.project}/content-types/${id}/entries`)).map((e) => e.title));
    }

    let created = 0;
    let skipped = 0;
    for (const item of plan.items) {
      if (existing[item.type].has(item.key)) {
        skipped++;
        console.log(`  = ${item.type} ${item.key} já existe, pulado`);
        continue;
      }
      const data = { ...item.data };
      if (item.image) {
        const media = await uploadImage(api, item.image, item.key);
        if (media) data[item.imageField] = media;
      }
      const path = `${api.project}/content-types/${ids[item.type]}/entries`;
      const entry = await api.call('POST', path, { data });
      if (PUBLISH) await api.call('POST', `${path}/${entry.id}/publish`, { expectedRevision: entry.draft.revision });
      existing[item.type].add(item.key);
      created++;
      console.log(`  + ${item.type} ${item.key}${PUBLISH ? ' publicado' : ' (rascunho)'}`);
    }
    console.log(`\n✓ ${created} registros criados, ${skipped} já existiam.`);
  } finally {
    await api.logout();
  }
}

main().catch((err) => {
  console.error(`✗ Migração interrompida: ${err.message}`);
  process.exit(1);
});
