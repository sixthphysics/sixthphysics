/**
 * Local Node HTTP server executing the EXACT Cloudflare Worker `fetch()` handler
 * (`workers/agent-api/src/index.ts`) against pre-compiled Static Assets with a
 * real sliding-window per-IP rate limiter and JSONL telemetry log.
 *
 * Used for:
 *   - Local end-to-end verification and latency/rate-limit stress testing
 *   - Clean-room blind-agent student simulations with live HTTP traffic logs
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import worker, {
  type AgentApiEnv,
  type WorkerAssetsBinding,
  type WorkerRateLimitBinding,
} from './src/index';

export interface LocalWorkerServerOptions {
  assetsDir: string;
  host?: string;
  port?: number;
  logFile?: string;
  rateLimits?: {
    paperPerMin?: number;
    questionsPerMin?: number;
    discoveryPerMin?: number;
    windowMs?: number;
  };
}

class SlidingWindowRateLimiter implements WorkerRateLimitBinding {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  async limit({ key }: { key: string }): Promise<{ success: boolean }> {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= this.maxRequests) {
      this.buckets.set(key, active);
      return { success: false };
    }
    active.push(now);
    this.buckets.set(key, active);
    return { success: true };
  }
}

export function createDiskAssetsBinding(assetsDir: string): WorkerAssetsBinding {
  const root = path.resolve(assetsDir);
  return {
    async fetch(input: Request | string): Promise<Response> {
      const reqUrl = typeof input === 'string' ? input : input.url;
      const pathname = decodeURIComponent(new URL(reqUrl).pathname);
      const safeRel = pathname.replace(/^\/+/, '');
      const fullPath = path.resolve(root, safeRel);
      if (!fullPath.startsWith(root + path.sep) && fullPath !== root) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        return new Response('Not Found', { status: 404 });
      }
      const data = fs.readFileSync(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      const ct =
        ext === '.json'
          ? 'application/json; charset=utf-8'
          : ext === '.md'
            ? 'text/markdown; charset=utf-8'
            : ext === '.txt'
              ? 'text/plain; charset=utf-8'
              : 'application/octet-stream';
      return new Response(data, { status: 200, headers: { 'Content-Type': ct } });
    },
  };
}

export function createLocalWorkerEnv(options: LocalWorkerServerOptions): AgentApiEnv {
  const windowMs = options.rateLimits?.windowMs ?? 60_000;
  return {
    ASSETS: createDiskAssetsBinding(options.assetsDir),
    RL_PAPER: new SlidingWindowRateLimiter(options.rateLimits?.paperPerMin ?? 60, windowMs),
    RL_QUESTIONS: new SlidingWindowRateLimiter(options.rateLimits?.questionsPerMin ?? 120, windowMs),
    RL_DISCOVERY: new SlidingWindowRateLimiter(options.rateLimits?.discoveryPerMin ?? 300, windowMs),
  };
}

export async function startLocalWorkerServer(options: LocalWorkerServerOptions): Promise<{
  server: http.Server;
  url: string;
  port: number;
  close: () => Promise<void>;
}> {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 0;
  const env = createLocalWorkerEnv(options);
  const logFile = options.logFile ? path.resolve(options.logFile) : undefined;
  if (logFile) {
    fs.mkdirSync(path.dirname(logFile), { recursive: true });
  }

  const server = http.createServer(async (req, res) => {
    const startedAt = performance.now();
    try {
      const address = server.address();
      const boundPort = typeof address === 'object' && address ? address.port : port;
      const origin = `http://${host}:${boundPort}`;
      const fullUrl = new URL(req.url ?? '/', origin).toString();

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === undefined) continue;
        if (Array.isArray(v)) headers.set(k, v.join(', '));
        else headers.set(k, v);
      }
      // Inject authentic CF-Connecting-IP from socket address unless explicitly provided in tests
      if (!headers.has('CF-Connecting-IP')) {
        const remote = req.socket.remoteAddress ?? '127.0.0.1';
        headers.set('CF-Connecting-IP', remote);
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      const MAX_READ_CAP = 32 * 1024;
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
        await new Promise<void>((resolve, reject) => {
          req.on('data', (chunk: Buffer) => {
            if (totalBytes < MAX_READ_CAP) {
              const remaining = MAX_READ_CAP - totalBytes;
              chunks.push(chunk.byteLength <= remaining ? chunk : chunk.subarray(0, remaining));
              totalBytes += Math.min(chunk.byteLength, remaining);
            }
          });
          req.on('end', () => resolve());
          req.on('error', reject);
        });
      }

      const bodyBuf = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
      const webReq = new Request(fullUrl, {
        method: req.method ?? 'GET',
        headers,
        ...(bodyBuf ? { body: bodyBuf } : {}),
      });

      const webResp = await worker.fetch(webReq, env);
      const respBuf = Buffer.from(await webResp.arrayBuffer());

      const outHeaders: Record<string, string> = {};
      webResp.headers.forEach((v, k) => {
        outHeaders[k] = v;
      });
      res.writeHead(webResp.status, outHeaders);
      res.end(req.method === 'HEAD' ? undefined : respBuf);

      if (logFile) {
        const logEntry = {
          ts: new Date().toISOString(),
          method: req.method ?? 'GET',
          path: req.url ?? '/',
          status: webResp.status,
          bytes: respBuf.byteLength,
          latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
          workerLatencyMs: webResp.headers.get('X-SixthPhysics-Latency-Ms'),
          paperCode: webResp.headers.get('X-SixthPhysics-Paper-Code'),
          seed: webResp.headers.get('X-SixthPhysics-Seed'),
          questions: webResp.headers.get('X-SixthPhysics-Questions'),
          userAgent: req.headers['user-agent'] ?? null,
          clientIp: headers.get('CF-Connecting-IP'),
        };
        fs.appendFileSync(logFile, JSON.stringify(logEntry) + '\n', 'utf8');
      }
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host}:${actualPort}`;

  return {
    server,
    url,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function parseCliArgs(argv: readonly string[]): LocalWorkerServerOptions {
  const opts: LocalWorkerServerOptions = {
    assetsDir: path.resolve(process.cwd(), 'workers/agent-api/assets'),
    host: '127.0.0.1',
    port: 8787,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--assets-dir' && argv[i + 1]) opts.assetsDir = path.resolve(argv[++i]);
    else if (a === '--host' && argv[i + 1]) opts.host = argv[++i];
    else if (a === '--port' && argv[i + 1]) opts.port = Number.parseInt(argv[++i], 10);
    else if (a === '--log-file' && argv[i + 1]) opts.logFile = path.resolve(argv[++i]);
    else if (a === '--paper-rpm' && argv[i + 1]) {
      opts.rateLimits = { ...opts.rateLimits, paperPerMin: Number.parseInt(argv[++i], 10) };
    }
  }
  return opts;
}

if (require.main === module) {
  const opts = parseCliArgs(process.argv.slice(2));
  startLocalWorkerServer(opts)
    .then(({ url }) => {
      console.log(JSON.stringify({ ready: true, url, assetsDir: opts.assetsDir, logFile: opts.logFile ?? null }));
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
