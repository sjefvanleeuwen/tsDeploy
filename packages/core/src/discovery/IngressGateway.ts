/**
 * Simple Ingress Gateway
 * 
 * Routes HTTP requests to services via service discovery.
 * No hardcoded ports - discovers services dynamically.
 */

import { IServiceDiscovery } from './ServiceDiscovery';
import { Logger } from '../utils/Logger';
import http from 'http';

export interface IngressConfig {
  port: number;
  host?: string;
  routes: IngressRoute[];
}

export interface IngressRoute {
  path: string;          // e.g., '/api'
  service: string;       // Service name in discovery
  stripPrefix?: boolean; // Remove path prefix before forwarding
  rewrite?: string;      // Rewrite path to this
}

export class IngressGateway {
  private config: IngressConfig;
  private discovery: IServiceDiscovery;
  private logger: Logger;
  private server?: http.Server;

  constructor(config: IngressConfig, discovery: IServiceDiscovery) {
    this.config = config;
    this.discovery = discovery;
    this.logger = new Logger('IngressGateway');
  }

  async start(): Promise<void> {
    const host = this.config.host || '0.0.0.0';
    
    this.server = http.createServer(async (req, res) => {
      await this.handleRequest(req, res);
    });

    return new Promise((resolve) => {
      this.server!.listen(this.config.port, host, () => {
        this.logger.success(`Ingress gateway listening on ${host}:${this.config.port}`);
        this.logRoutes();
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }

    return new Promise((resolve, reject) => {
      this.server!.close((err) => {
        if (err) {
          reject(err);
        } else {
          this.logger.info('Ingress gateway stopped');
          resolve();
        }
      });
    });
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const reqPath = req.url || '/';
    
    // Find matching route
    const route = this.findRoute(reqPath);
    
    if (!route) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        error: 'Not Found',
        path: reqPath,
        message: 'No route matches this path',
      }));
      return;
    }

    // Discover service instance
    const instance = await this.discovery.getInstance(route.service);
    
    if (!instance) {
      // Log more details about why no instance is available
      const allInstances = await this.discovery.discover(route.service);
      this.logger.error(`No healthy instance for ${route.service}. Total instances: ${allInstances.length}, Statuses: ${allInstances.map(i => `${i.endpoint.nodeName}=${i.status}`).join(', ')}`);
      
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        error: 'Service Unavailable',
        service: route.service,
        message: 'No healthy instances available',
      }));
      return;
    }

    // Forward request
    await this.forwardRequest(req, res, instance.endpoint.ip, instance.endpoint.port, route, reqPath);
  }

  private findRoute(path: string): IngressRoute | null {
    // Find longest matching prefix
    let bestMatch: IngressRoute | null = null;
    let bestMatchLength = 0;

    for (const route of this.config.routes) {
      if (path.startsWith(route.path) && route.path.length > bestMatchLength) {
        bestMatch = route;
        bestMatchLength = route.path.length;
      }
    }

    return bestMatch;
  }

  private async forwardRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    targetIp: string,
    targetPort: number,
    route: IngressRoute,
    originalPath: string
  ): Promise<void> {
    // Determine target path
    let targetPath = originalPath;
    
    if (route.rewrite) {
      targetPath = route.rewrite + originalPath.substring(route.path.length);
    } else if (route.stripPrefix) {
      targetPath = originalPath.substring(route.path.length) || '/';
    }

    const options = {
      hostname: targetIp,
      port: targetPort,
      path: targetPath,
      method: req.method,
      headers: {
        ...req.headers,
        'X-Forwarded-For': req.socket.remoteAddress || '',
        'X-Forwarded-Proto': 'http',
        'X-Forwarded-Host': req.headers.host || '',
      },
    };

    const proxyReq = http.request(options, (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
      proxyRes.pipe(res);
    });

    proxyReq.on('error', (err) => {
      this.logger.error(`Proxy error: ${err.message}`);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ 
        error: 'Bad Gateway',
        message: 'Failed to connect to upstream service',
      }));
    });

    req.pipe(proxyReq);
  }

  private logRoutes(): void {
    this.logger.info('Configured routes:');
    for (const route of this.config.routes) {
      const action = route.stripPrefix ? '(strip prefix)' : route.rewrite ? `(rewrite: ${route.rewrite})` : '';
      this.logger.info(`  ${route.path} → ${route.service} ${action}`);
    }
  }

  getConfig(): IngressConfig {
    return { ...this.config };
  }
}
