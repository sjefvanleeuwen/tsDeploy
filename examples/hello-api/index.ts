/**
 * Simple Hello World TypeScript API with Bun
 * Returns node information and health status
 */

const port = process.env.PORT || 3000;
const nodeName = process.env.NODE_NAME || 'unknown';

const server = Bun.serve({
  port: Number(port),
  hostname: '0.0.0.0', // Bind to all interfaces
  async fetch(req) {
    const url = new URL(req.url);

    // Health check endpoint
    if (url.pathname === '/health') {
      return new Response(
        JSON.stringify({
          status: 'healthy',
          node: nodeName,
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
        }),
        {
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Hello endpoint
    if (url.pathname === '/') {
      return new Response(
        JSON.stringify({
          message: 'Hello from tsDeploy!',
          node: nodeName,
          runtime: 'Bun',
          version: Bun.version,
          timestamp: new Date().toISOString(),
        }),
        {
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    // Info endpoint
    if (url.pathname === '/info') {
      return new Response(
        JSON.stringify({
          node: nodeName,
          runtime: {
            name: 'Bun',
            version: Bun.version,
          },
          process: {
            pid: process.pid,
            uptime: process.uptime(),
            memoryUsage: process.memoryUsage(),
          },
          system: {
            platform: process.platform,
            arch: process.arch,
            hostname: process.env.HOSTNAME,
          },
        }),
        {
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response('Not Found', { status: 404 });
  },
});

console.log(`🚀 API Server running on ${nodeName}`);
console.log(`📡 Listening on http://localhost:${port}`);
console.log(`💚 Health: http://localhost:${port}/health`);
console.log(`📊 Info: http://localhost:${port}/info`);
