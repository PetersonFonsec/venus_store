// Baixa da Delivery API do Orbia o conteúdo publicado do site antes do build.
// Uso: ORBIA_DELIVERY_API_KEY=orbia_... node scripts/orbia-fetch-content.mjs
// Opcional: ORBIA_API_URL (padrão https://api.orbiacms.com.br).
//
// Grava src/app/core/data/catalog.content.json e copia as imagens para public/content/, porque
// as URLs de mídia da Delivery API são assinadas e expiram em minutos.
//
// Sem ORBIA_DELIVERY_API_KEY (CI, dev local, previews), ou com o Orbia ainda sem vendedora ou produtos
// publicados, grava `null` e o site usa o catalog.mock.ts. Com a chave definida e a API ou uma
// imagem falhando, o build falha, para nunca publicar o mock no lugar do conteúdo real. Na
// produção da Vercel (VERCEL_ENV=production) a chave é obrigatória pelo mesmo motivo.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildCatalog } from './orbia/catalog.mjs';
import { deliveryClient } from './orbia/delivery.mjs';
import { CONTENT_TYPE_SLUGS } from './orbia/model.mjs';

const OUT = 'src/app/core/data/catalog.content.json';
const MEDIA_DIR = 'public/content';

const apiKey = process.env.ORBIA_DELIVERY_API_KEY?.trim();
const baseUrl = process.env.ORBIA_API_URL?.trim() || 'https://api.orbiacms.com.br';

const save = (content) => writeFileSync(OUT, JSON.stringify(content, null, 2) + '\n');

rmSync(MEDIA_DIR, { recursive: true, force: true });

if (!apiKey && process.env.VERCEL_ENV === 'production') {
  // Nunca publicar o mock em produção: o build falha e a Vercel mantém o deploy anterior no ar.
  console.error('✗ ORBIA_DELIVERY_API_KEY não definida no ambiente de produção da Vercel.');
  process.exit(1);
}

if (!apiKey) {
  save(null);
  console.log('ORBIA_DELIVERY_API_KEY não definida: usando o conteúdo de exemplo (catalog.mock.ts).');
  process.exit(0);
}

async function download(url, file) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`imagem ${file}: ${res.status}`);
  writeFileSync(join(MEDIA_DIR, file), Buffer.from(await res.arrayBuffer()));
}

try {
  const client = deliveryClient({ baseUrl, apiKey });
  const entries = {};
  for (const slug of CONTENT_TYPE_SLUGS) entries[slug] = await client.listAll(slug);

  const { content, media, warnings } = buildCatalog(entries);
  for (const w of warnings) console.warn(`⚠ ${w}`);

  if (!content) {
    save(null);
    console.warn('⚠ Usando o conteúdo de exemplo (catalog.mock.ts).');
    process.exit(0);
  }

  mkdirSync(MEDIA_DIR, { recursive: true });
  for (const [file, url] of media) await download(url, file);

  save(content);
  console.log(`✓ Orbia: ${content.products.length} produtos, ${content.categories.length} categorias, ${media.size} imagens.`);
} catch (err) {
  // A mensagem nunca contém a chave nem URLs assinadas.
  console.error(`✗ Não consegui ler o conteúdo do Orbia: ${err.message}`);
  process.exit(1);
}
