import { WSLProvider, WSLInstance } from '../providers/WSLProvider';
import { Logger } from '../utils/Logger';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

export type Runtime = 'bun' | 'node' | 'deno';

export interface WebServiceConfig {
  name: string;
  runtime: Runtime;
  port: number;
  sourceDir: string;
  entrypoint?: string;
  replicas?: number;
  environment?: Record<string, string>;
  healthCheckPath?: string;
  autoRestart?: boolean;
  nodes?: WSLInstance[]; // Deploy to existing nodes instead of creating new ones
}

export interface DeploymentResult {
  service: string;
  nodes: Array<{
    name: string;
    ip: string;
    status: 'running' | 'failed';
  }>;
}

export class WebService {
  private config: WebServiceConfig & { 
    entrypoint: string; 
    replicas: number; 
    environment: Record<string, string>; 
    healthCheckPath: string; 
    autoRestart: boolean;
  };
  private logger: Logger;
  private deployedNodes: WSLInstance[] = [];

  constructor(config: WebServiceConfig) {
    this.config = {
      entrypoint: 'index.ts',
      replicas: 1,
      environment: {},
      healthCheckPath: '/health',
      autoRestart: true,
      ...config,
    };
    this.logger = new Logger(`Service: ${config.name}`);
  }

  async deploy(providerOrNodes: WSLProvider | WSLInstance[]): Promise<DeploymentResult> {
    const result: DeploymentResult = {
      service: this.config.name,
      nodes: [],
    };

    let targetNodes: WSLInstance[];

    // Determine if we're creating new nodes or using existing ones
    if (Array.isArray(providerOrNodes)) {
      // Deploy to existing nodes
      targetNodes = providerOrNodes;
      this.logger.info(`Deploying ${this.config.name} to ${targetNodes.length} existing node(s)`);
    } else if (this.config.nodes) {
      // Use nodes from config
      targetNodes = this.config.nodes;
      this.logger.info(`Deploying ${this.config.name} to ${targetNodes.length} configured node(s)`);
    } else {
      // Create new nodes
      const provider = providerOrNodes as WSLProvider;
      this.logger.info(`Deploying ${this.config.name} with ${this.config.replicas} new replica(s)`);
      
      targetNodes = [];
      for (let i = 1; i <= this.config.replicas; i++) {
        const nodeName = `${this.config.name}-${i}`;
        
        try {
          this.logger.info(`Provisioning ${nodeName}...`);
          
          const node = await provider.createInstance({
            name: nodeName,
            memory: 2048,
            processors: 2,
          });

          targetNodes.push(node);
        } catch (error) {
          this.logger.error(`Failed to provision ${nodeName}: ${error}`);
        }
      }
    }

    // Deploy to all target nodes
    for (const node of targetNodes) {
      try {
        this.logger.info(`Deploying to ${node.name}...`);

        // Install runtime if not already present
        await this.installRuntime(node);

        // Deploy application
        await this.deployApplication(node, node.name);

        // Start service
        await this.startService(node);

        const ip = await node.getIP();
        result.nodes.push({
          name: node.name,
          ip,
          status: 'running',
        });

        this.deployedNodes.push(node);
        this.logger.success(`${node.name} deployed at ${ip}`);
      } catch (error) {
        this.logger.error(`Failed to deploy ${node.name}: ${error}`);
        result.nodes.push({
          name: node.name,
          ip: 'N/A',
          status: 'failed',
        });
      }
    }

    return result;
  }

  private async installRuntime(node: WSLInstance): Promise<void> {
    this.logger.info(`Installing ${this.config.runtime} runtime...`);

    switch (this.config.runtime) {
      case 'bun':
        await node.execute('apt-get update -qq && apt-get install -y -qq unzip > /dev/null 2>&1');
        await node.execute('curl -fsSL https://bun.sh/install | bash');
        await node.execute('$HOME/.bun/bin/bun --version');
        break;

      case 'node':
        await node.execute(`
          curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
          apt-get install -y nodejs
          node --version
        `);
        break;

      case 'deno':
        await node.execute(`
          curl -fsSL https://deno.land/install.sh | sh
          export DENO_INSTALL="$HOME/.deno"
          export PATH="$DENO_INSTALL/bin:$PATH"
          deno --version
        `);
        break;
    }

    this.logger.success(`${this.config.runtime} installed`);
  }

  private async deployApplication(node: WSLInstance, nodeName: string): Promise<void> {
    this.logger.info('Deploying application files...');

    // Create app directory
    await node.execute('mkdir -p /app');

    // Get all files from source directory
    const files = this.getAllFiles(this.config.sourceDir);

    for (const file of files) {
      const relativePath = relative(this.config.sourceDir, file);
      const targetPath = `/app/${relativePath}`;
      const targetDir = targetPath.substring(0, targetPath.lastIndexOf('/'));

      // Create directory structure
      if (targetDir !== '/app') {
        await node.execute(`mkdir -p ${targetDir}`);
      }

      // Read and upload file
      const content = readFileSync(file, 'utf-8');
      
      await node.execute(`cat > ${targetPath} << 'EOF'
${content}
EOF`);
    }

    // Install dependencies based on runtime
    this.logger.info('Installing dependencies...');
    
    switch (this.config.runtime) {
      case 'bun':
        await node.execute('cd /app && $HOME/.bun/bin/bun install');
        break;
      case 'node':
        await node.execute('cd /app && npm install');
        break;
      case 'deno':
        // Deno doesn't need npm install
        break;
    }

    // Create systemd service
    await this.createSystemdService(node, nodeName);

    this.logger.success('Application deployed');
  }

  private async createSystemdService(node: WSLInstance, nodeName: string): Promise<void> {
    const envVars = Object.entries({
      ...this.config.environment,
      NODE_NAME: nodeName,
      PORT: this.config.port.toString(),
    })
      .map(([key, value]) => `Environment="${key}=${value}"`)
      .join('\n');

    let execStart: string;
    switch (this.config.runtime) {
      case 'bun':
        execStart = `/root/.bun/bin/bun run ${this.config.entrypoint}`;
        break;
      case 'node':
        execStart = `/usr/bin/node ${this.config.entrypoint}`;
        break;
      case 'deno':
        execStart = `/root/.deno/bin/deno run --allow-all ${this.config.entrypoint}`;
        break;
    }

    const serviceContent = `[Unit]
Description=${this.config.name} Web Service
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/app
${envVars}
ExecStart=${execStart}
Restart=${this.config.autoRestart ? 'always' : 'no'}
RestartSec=10

[Install]
WantedBy=multi-user.target`;

    await node.execute(`cat > /etc/systemd/system/${this.config.name}.service << 'EOF'
${serviceContent}
EOF`);

    this.logger.success('Systemd service created');
  }

  private async startService(node: WSLInstance): Promise<void> {
    this.logger.info('Starting service...');

    await node.execute(`
      systemctl daemon-reload
      systemctl enable ${this.config.name}
      systemctl start ${this.config.name}
    `);

    // Wait for service to start
    await new Promise(resolve => setTimeout(resolve, 2000));

    this.logger.success('Service started');
  }

  async healthCheck(): Promise<Array<{ node: string; healthy: boolean; response?: string }>> {
    const results = [];

    for (const node of this.deployedNodes) {
      try {
        const { stdout } = await node.execute(
          `curl -s http://localhost:${this.config.port}${this.config.healthCheckPath}`
        );
        
        results.push({
          node: node.name,
          healthy: true,
          response: stdout.trim(),
        });
      } catch (error) {
        results.push({
          node: node.name,
          healthy: false,
        });
      }
    }

    return results;
  }

  async stop(): Promise<void> {
    this.logger.info('Stopping service...');

    for (const node of this.deployedNodes) {
      try {
        await node.execute(`systemctl stop ${this.config.name}`);
        this.logger.success(`Stopped service on ${node.name}`);
      } catch (error) {
        this.logger.error(`Failed to stop service on ${node.name}`);
      }
    }
  }

  async restart(): Promise<void> {
    this.logger.info('Restarting service...');

    for (const node of this.deployedNodes) {
      try {
        await node.execute(`systemctl restart ${this.config.name}`);
        this.logger.success(`Restarted service on ${node.name}`);
      } catch (error) {
        this.logger.error(`Failed to restart service on ${node.name}`);
      }
    }
  }

  async getLogs(lines: number = 50): Promise<Array<{ node: string; logs: string }>> {
    const results = [];

    for (const node of this.deployedNodes) {
      try {
        const { stdout } = await node.execute(
          `journalctl -u ${this.config.name} -n ${lines} --no-pager`
        );
        
        results.push({
          node: node.name,
          logs: stdout,
        });
      } catch (error) {
        results.push({
          node: node.name,
          logs: `Failed to retrieve logs: ${error}`,
        });
      }
    }

    return results;
  }

  private getAllFiles(dir: string): string[] {
    const files: string[] = [];
    const items = readdirSync(dir);

    for (const item of items) {
      const fullPath = join(dir, item);
      const stat = statSync(fullPath);

      if (stat.isDirectory()) {
        // Skip node_modules and hidden directories
        if (item === 'node_modules' || item.startsWith('.')) {
          continue;
        }
        files.push(...this.getAllFiles(fullPath));
      } else {
        files.push(fullPath);
      }
    }

    return files;
  }

  getConfig() {
    return { ...this.config };
  }

  getDeployedNodes(): WSLInstance[] {
    return [...this.deployedNodes];
  }

  async verify(): Promise<void> {
    this.logger.info('Verifying deployment health...');
    
    const healthResults = await this.healthCheck();
    
    for (const result of healthResults) {
      if (result.healthy) {
        this.logger.success(`${result.node}: Healthy ✓`);
      } else {
        this.logger.error(`${result.node}: Unhealthy ✗`);
        throw new Error(`Health check failed for ${result.node}`);
      }
    }
    
    this.logger.success('All nodes healthy');
  }

  async getInfo(): Promise<Array<{ nodeName: string; ip: string; url: string; status: string }>> {
    const info = [];
    
    for (const node of this.deployedNodes) {
      try {
        const ip = await node.getIP();
        const { stdout } = await node.execute(`systemctl is-active ${this.config.name}`);
        const status = stdout.trim();
        
        info.push({
          nodeName: node.name,
          ip,
          url: `http://${ip}:${this.config.port}`,
          status,
        });
      } catch (error) {
        info.push({
          nodeName: node.name,
          ip: 'unknown',
          url: 'N/A',
          status: 'error',
        });
      }
    }
    
    return info;
  }
}
