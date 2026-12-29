import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { handleTelegramProxyRequest, SECURITY_HEADERS } from './worker/tg-proxy.ts';

const MAX_DEV_BODY_BYTES = 64 * 1024;

function readIncomingBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_DEV_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      const merged = Buffer.concat(chunks, totalBytes);
      resolve(new Uint8Array(merged));
    });

    req.on('error', reject);
  });
}

async function handleNodeTelegramProxy(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): Promise<void> {
  const rawUrl = req.url ?? '/';
  const host = req.headers.host ?? 'localhost';
  const url = new URL(rawUrl, `http://${host}`);

  if (url.pathname !== '/api/tg' && !url.pathname.startsWith('/api/tg/')) {
    next();
    return;
  }

  const method = (req.method ?? 'GET').toUpperCase();
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value || key.startsWith(':')) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else {
      headers.set(key, value);
    }
  }

  let body: Uint8Array<ArrayBuffer> | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      body = await readIncomingBody(req);
    } catch (error) {
      const isTooLarge = error instanceof Error && error.message === 'PAYLOAD_TOO_LARGE';
      res.statusCode = isTooLarge ? 413 : 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store');
      for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
        res.setHeader(key, value);
      }
      res.end(
        JSON.stringify({
          ok: false,
          code: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'INVALID_PARAMS',
          message: '参数无效',
        }),
      );
      return;
    }
  }

  const webRequest = new Request(url, {
    method,
    headers,
    body,
  });

  const webResponse = await handleTelegramProxyRequest(webRequest);

  res.statusCode = webResponse.status;
  webResponse.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });

  if (!webResponse.body || method === 'HEAD') {
    res.end();
    return;
  }

  const reader = webResponse.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (res.writableEnded || res.destroyed) {
        await reader.cancel();
        break;
      }
      res.write(value);
    }
  } finally {
    reader.releaseLock();
    if (!res.writableEnded) {
      res.end();
    }
  }
}

function telegramProxyPlugin(): Plugin {
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    void handleNodeTelegramProxy(req, res, next).catch(() => {
      if (!res.headersSent) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'private, no-store');
        for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
          res.setHeader(key, value);
        }
        res.end(
          JSON.stringify({
            ok: false,
            code: 'UPSTREAM_ERROR',
            message: 'Telegram 请求失败',
          }),
        );
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  };

  return {
    name: 'telegram-stateless-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), telegramProxyPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
  },
  server: {
    headers: SECURITY_HEADERS,
  },
  preview: {
    headers: SECURITY_HEADERS,
  },
});
