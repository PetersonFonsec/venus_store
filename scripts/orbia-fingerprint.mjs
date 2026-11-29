// Imprime uma impressão digital do conteúdo publicado no Orbia (ids e versões dos registros).
// Usada pelo workflow de republicação para disparar o deploy só quando algo foi publicado,
// alterado ou despublicado. Não baixa imagens nem grava arquivos.
import { createHash } from 'node:crypto';

import { deliveryClient } from './orbia/delivery.mjs';
import { CONTENT_TYPE_SLUGS } from './orbia/model.mjs';

const apiKey = process.env.ORBIA_DELIVERY_API_KEY?.trim();
const baseUrl = process.env.ORBIA_API_URL?.trim() || 'https://api.orbiacms.com.br';

if (!apiKey) {
  console.error('✗ defina ORBIA_DELIVERY_API_KEY');
  process.exit(1);
}

try {
  const client = deliveryClient({ baseUrl, apiKey });
  const lines = [];
  for (const slug of CONTENT_TYPE_SLUGS) {
    for (const e of await client.listAll(slug)) lines.push(`${slug}:${e.id}:${e.version}:${e.contentTypeVersion}`);
  }
  console.log(createHash('sha256').update(lines.sort().join('\n')).digest('hex'));
} catch (err) {
  console.error(`✗ Não consegui ler o Orbia: ${err.message}`);
  process.exit(1);
}
