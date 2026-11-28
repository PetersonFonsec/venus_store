# Use Vênus

Vitrine O Boticário com curadoria e opinião da consultora. Pedidos pelo WhatsApp.

Angular 19 com saída **estática** (`outputMode: "static"`): no build todas as rotas —
inclusive uma página por produto — são pré-renderizadas em `dist/venus-store/browser`.

## Rodando

```bash
npm install
npm start          # dev em http://localhost:4200
npm run build      # gera o site estático
```

## Onde fica cada coisa

| Caminho | O quê |
| --- | --- |
| `src/app/core/data/catalog.mock.ts` | Conteúdo de exemplo (produtos, opinião, dados da vendedora, WhatsApp) |
| `src/app/core/models/product.model.ts` | Formato dos dados que o site consome (convertido dos Content Types do Orbia) |
| `src/app/core/services/catalog.service.ts` | Única porta de leitura do conteúdo |
| `src/app/core/services/bag.service.ts` | Sacola (localStorage) e montagem da mensagem do WhatsApp |
| `src/app/core/services/motion.service.ts` | Smooth scroll (Lenis) + GSAP/ScrollTrigger |
| `src/app/app.routes.server.ts` | Lista de slugs pré-renderizados |
| `src/app/shared/directives` | `reveal`, `parallax`, `magnetic`, `tilt` |
| `src/app/shared/ui` | Cursor, header, sacola, preloader, card, ilustração dos produtos... |

## Efeitos

- `reveal="words|fade|clip|scrub"` — entrada ligada ao scroll (`revealOnLoad` para o topo da página).
- `parallax="-10"` — deslocamento vertical no scroll.
- `magnetic="0.3"` — elemento puxado pelo cursor (filho com `data-magnetic-inner` anda mais).
- `data-cursor="Ver"` — o cursor vira um círculo com o texto ao passar por cima.
- Tudo respeita `prefers-reduced-motion`; cursor customizado só aparece com mouse.

## Conteúdo (Orbia)

O conteúdo é editado no [Orbia](https://orbiacms.com.br) (painel web e app) e baixado **no build** da [Delivery API](https://api.orbiacms.com.br) por `scripts/orbia-fetch-content.mjs`, que grava `src/app/core/data/catalog.content.json` e copia as fotos para `public/content/`. Os scripts `prebuild`, `prestart` e `pretest` rodam isso automaticamente. Só o conteúdo **publicado** entra no site; rascunhos nunca aparecem.

| Variável | Para quê |
| --- | --- |
| `ORBIA_DELIVERY_API_KEY` | Chave da Delivery API do projeto (painel → projeto → Chaves da Delivery API). Sem ela, o site usa o `catalog.mock.ts`. |
| `ORBIA_API_URL` | Opcional. Padrão `https://api.orbiacms.com.br`. |

- **A chave é um segredo de servidor.** Fica só nas variáveis de ambiente da Vercel e nos segredos do GitHub, nunca no código nem em variáveis expostas ao navegador. O site é estático: a chave só é usada no build e não vai para o bundle (confira com `grep -r orbia_ dist/` depois do build).
- Sem a chave, o build usa o mock, exceto na produção da Vercel (`VERCEL_ENV=production`), onde ele falha e o deploy anterior continua no ar.
- Sem vendedora ou sem produtos publicados no Orbia, o build usa o mock e avisa no log.
- Com a chave definida e a API ou uma foto falhando, o build falha, para nunca publicar o mock no lugar do conteúdo real.
- As URLs de mídia da Delivery API são assinadas e expiram em minutos; por isso o build baixa as fotos e serve cópias próprias em `/content/`.
- `catalog.content.json` fica versionado como `null`. Não faça commit dele com conteúdo.

### Modelos

Os Content Types estão descritos em `scripts/orbia/model.mjs`: `category`, `product`, `seller`, `seller-stat` e `seller-value`. O Orbia ainda não tem listas nem referências entre registros, então:

- a categoria do produto é uma lista de opções com os slugs das categorias. **Categoria nova:** crie o registro em *Categoria* e, no painel web, adicione a opção no campo *Categoria* do Content Type *Produto*;
- notas olfativas são separadas por vírgula, destaques ficam um por linha;
- os números e os valores ("Como eu trabalho") da vendedora são registros próprios, ordenados pelo campo *Ordem*;
- parágrafos (bio, descrição, opinião) são separados por uma linha em branco.

### Publicação

O Orbia ainda não tem webhooks. O workflow `.github/workflows/republish.yml` confere a cada 10 minutos se algo foi publicado, alterado ou despublicado e, só nesse caso, chama o Deploy Hook da Vercel. Ele precisa dos segredos `ORBIA_DELIVERY_API_KEY` e `VERCEL_DEPLOY_HOOK_URL` no repositório. Para publicar na hora, rode o workflow manualmente em *Actions*.

### Migração do Prismic

O conteúdo antigo ficava no Prismic (`kntukai1`). `scripts/orbia-migrate-from-prismic.mjs` copia tudo para o Orbia: cria os Content Types, envia as fotos, cria e publica os registros. Sem `--apply` ele só simula. Pode rodar de novo: o que já existe é pulado.

```bash
npm run orbia:migrate                       # simulação: lê o Prismic e mostra o plano
read -rs ORBIA_PASSWORD && export ORBIA_PASSWORD   # senha sem eco e fora do histórico
ORBIA_ORGANIZATION_ID=... ORBIA_PROJECT_ID=... ORBIA_EMAIL=... npm run orbia:migrate -- --apply
```

Os ids da organização e do projeto estão na URL do projeto no painel. A conta precisa ser administradora do projeto.

### Testes dos scripts

```bash
npm run test:scripts
```
