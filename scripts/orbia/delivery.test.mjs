import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DeliveryError, deliveryClient } from './delivery.mjs';

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

test('pagina até o total e envia a chave só no cabeçalho', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.Authorization });
    const page = Number(new URL(url).searchParams.get('page'));
    return json(200, { items: Array.from({ length: page === 1 ? 100 : 5 }, (_, i) => ({ id: `${page}-${i}` })), page, pageSize: 100, total: 105 });
  };
  const items = await deliveryClient({ baseUrl: 'https://api.x/', apiKey: 'orbia_k', fetchImpl }).listAll('product');
  assert.equal(items.length, 105);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.auth === 'Bearer orbia_k' && !c.url.includes('orbia_k')));
  assert.ok(calls[0].url.startsWith('https://api.x/delivery/v1/content-types/product/entries?'));
});

test('Content Type inexistente conta como vazio', async () => {
  const fetchImpl = async () => json(404, { code: 'content_type_not_found' });
  assert.deepEqual(await deliveryClient({ baseUrl: 'https://api.x', apiKey: 'k', fetchImpl }).listAll('seller-stat'), []);
});

test('chave inválida falha sem nova tentativa', async () => {
  let n = 0;
  const fetchImpl = async () => (n++, json(401, { code: 'invalid_api_key' }));
  await assert.rejects(deliveryClient({ baseUrl: 'https://api.x', apiKey: 'k', fetchImpl }).listAll('product'), (e) => e instanceof DeliveryError && e.status === 401);
  assert.equal(n, 1);
});

test('5xx tenta mais uma vez e depois falha', async () => {
  let n = 0;
  const fetchImpl = async () => (n++, json(503, { code: 'unavailable' }));
  await assert.rejects(deliveryClient({ baseUrl: 'https://api.x', apiKey: 'k', fetchImpl, retryDelayMs: 1 }).listAll('product'), (e) => e.status === 503);
  assert.equal(n, 2);
});
