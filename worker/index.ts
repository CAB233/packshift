import { handleTelegramProxyRequest, withIsolationHeaders } from './tg-proxy.ts';

export interface Env {
  ASSETS: Fetcher;
}

const worker: ExportedHandler<Env> = {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/tg' || url.pathname.startsWith('/api/tg/')) {
      return handleTelegramProxyRequest(request);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return withIsolationHeaders(assetResponse);
  },
};

export default worker;
