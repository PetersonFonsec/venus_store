// Cliente mínimo da Delivery API do Orbia. Roda só no build (Node): a chave é um segredo de
// servidor e nunca vai para o bundle do navegador.

export class DeliveryError extends Error {
  constructor(status, code, retryAfter) {
    super(`Delivery API respondeu ${status} ${code}`);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const PAGE_SIZE = 100;

export function deliveryClient({ baseUrl, apiKey, fetchImpl = fetch, timeoutMs = 10_000, retryDelayMs = 1_000 }) {
  const base = baseUrl.replace(/\/+$/, '');

  async function request(path) {
    let res;
    try {
      res = await fetchImpl(`${base}${path}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
      });
    } catch {
      throw new DeliveryError(0, 'network_error');
    }
    if (res.ok) return res.json();
    let code = 'unknown_error';
    try {
      const body = await res.json();
      if (typeof body?.code === 'string') code = body.code;
    } catch {
      // corpo não JSON (proxy, CDN)
    }
    const retryAfter = Number(res.headers.get('retry-after')) || undefined;
    throw new DeliveryError(res.status, code, retryAfter);
  }

  /** Uma nova tentativa para rede, 5xx e 429 (respeitando Retry-After até 30 s). Nunca para 4xx. */
  async function get(path) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await request(path);
      } catch (err) {
        const retryable = err instanceof DeliveryError && (err.status === 0 || err.status >= 500 || err.status === 429);
        if (!retryable || attempt >= 1) throw err;
        const wait = err.status === 429 ? Math.min(err.retryAfter ?? 5, 30) * 1000 : retryDelayMs;
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  /** Todos os registros publicados de um Content Type. Um tipo inexistente conta como vazio. */
  async function listAll(slug) {
    const items = [];
    for (let page = 1; ; page++) {
      let res;
      try {
        res = await get(`/delivery/v1/content-types/${encodeURIComponent(slug)}/entries?page=${page}&pageSize=${PAGE_SIZE}`);
      } catch (err) {
        if (err instanceof DeliveryError && err.code === 'content_type_not_found') return [];
        throw err;
      }
      items.push(...res.items);
      if (page * PAGE_SIZE >= res.total || res.items.length === 0) return items;
    }
  }

  return { listAll };
}
