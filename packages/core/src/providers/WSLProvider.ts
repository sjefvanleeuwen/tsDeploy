import { execFile } from 'child_process';
import { promisify } from 'util';
import { join } from 'path';
import { SSHClient } from '../remote/SSHClient';
import { Logger } from '../utils/Logger';
import cliProgress from 'cli-progress';

const execFileAsync = promisify(execFile);

export interface WSLInstanceConfig {
  name: string;
  distribution?: string;
  memory?: number;
  processors?: number;
  installPath?: string;
}

export interface WSLProviderConfig {
  clusterDir?: string;
  baseDistribution?: string;
  logger?: Logger;
}

export class WSLProvider {
  private instances: Map<string, WSLInstance> = new Map();
  private clusterDir: string;
  private baseDistribution: string;
  private logger: Logger;
  private baseExportPath: string;
  
  /**
   * WSL2 instances share the same virtual network adapter and IP address.
   * This means services on different instances must use unique ports.
   */
  readonly sharedIPAddress: boolean = true;

  constructor(config: WSLProviderConfig = {}) {
    this.clusterDir = config.clusterDir || 'C:\\WSL\\tsdeploy';
    this.baseDistribution = config.baseDistribution || 'Ubuntu-22.04';
    this.logger = config.logger || new Logger();
    this.baseExportPath = join(this.clusterDir, 'ubuntu-base.tar');
  }

  async initialize(): Promise<void> {
    this.logger.info('Initializing WSL provider...');

    // Check WSL is installed
    try {
      await execFileAsync('wsl', ['--version']);
      this.logger.success('WSL2 detected');
    } catch (error) {
      throw new Error('WSL2 not installed. Run: wsl --install');
    }

    // Create cluster directory
    const { mkdir, access } = await import('fs/promises');
    await mkdir(this.clusterDir, { recursive: true });
    this.logger.success(`Cluster directory: ${this.clusterDir}`);

    // Check if base image exists, if not download Ubuntu rootfs
    let baseExists = true;
    try {
      await access(this.baseExportPath);
    } catch {
      baseExists = false;
    }
    
    if (!baseExists) {
      // Check if any existing distribution can be used as base
      const distributions = await this.listDistributions();
      const existingBase = distributions.find(d => 
        d.toLowerCase().includes('ubuntu') || d.toLowerCase().includes('debian')
      );
      
      if (existingBase) {
        this.logger.info(`Using existing distribution '${existingBase}' as base...`);
        await execFileAsync('wsl', [
          '--export',
          existingBase,
          this.baseExportPath,
        ]);
        this.logger.success('Base image exported');
      } else {
        // Download Ubuntu rootfs directly
        this.logger.info('No Ubuntu distribution found, downloading Ubuntu 22.04 rootfs...');
        await WSLProviderHelper.downloadUbuntuRootfs(this.baseExportPath, this.logger);
        this.logger.success('Ubuntu rootfs downloaded');
      }
    }
  }

  async createInstance(config: WSLInstanceConfig): Promise<WSLInstance> {
    this.logger.info(`Creating WSL instance: ${config.name}`);

    const instance = new WSLInstance(
      {
        name: config.name,
        distribution: config.distribution || this.baseDistribution,
        memory: config.memory || 2048,
        processors: config.processors || 2,
        installPath:
          config.installPath || join(this.clusterDir, config.name),
      },
      this.logger
    );

    // Check if already exists
    const distributions = await this.listDistributions();
    if (distributions.includes(config.name)) {
      this.logger.warn(`Instance ${config.name} already exists`);
      this.instances.set(config.name, instance);
      return instance;
    }

    // Import from base export
    this.logger.info(`Importing ${config.name} from base image...`);
    await execFileAsync('wsl', [
      '--import',
      config.name,
      instance.installPath,
      this.baseExportPath,
    ]);

    this.logger.success(`Instance ${config.name} imported`);

    // Configure the instance
    await instance.configure();

    this.instances.set(config.name, instance);
    return instance;
  }

  async createCluster(
    nodeCount: number,
    nodePrefix: string = 'node',
    config: Partial<WSLInstanceConfig> = {}
  ): Promise<WSLInstance[]> {
    this.logger.info(`Creating cluster with ${nodeCount} nodes...`);

    const instances: WSLInstance[] = [];

    for (let i = 1; i <= nodeCount; i++) {
      const nodeName = `${nodePrefix}-${i}`;
      const instance = await this.createInstance({
        name: nodeName,
        memory: config.memory || 2048,
        processors: config.processors || 2,
        ...config,
      });
      instances.push(instance);
    }

    this.logger.success(`Cluster created with ${nodeCount} nodes`);
    return instances;
  }

  async deleteInstance(name: string): Promise<void> {
    this.logger.info(`Deleting instance: ${name}`);

    const instance = this.instances.get(name);
    if (instance) {
      await instance.stop();
    }

    await execFileAsync('wsl', ['--unregister', name]);
    this.instances.delete(name);

    this.logger.success(`Instance ${name} deleted`);
  }

  async listDistributions(): Promise<string[]> {
    const { stdout } = await execFileAsync('wsl', ['--list', '--quiet']);
    return stdout
      .split('\n')
      .map((line) => line.trim().replace(/\0/g, ''))
      .filter((line) => line.length > 0);
  }

  async listRunning(): Promise<string[]> {
    try {
      const { stdout } = await execFileAsync('wsl', ['--list', '--running']);
      return stdout
        .split('\n')
        .map((line) => line.trim().replace(/\0/g, ''))
        .filter((line) => line.length > 0 && !line.includes('Windows'));
    } catch {
      return [];
    }
  }

  async getInstance(name: string): Promise<WSLInstance | undefined> {
    return this.instances.get(name);
  }

  async stopAll(): Promise<void> {
    this.logger.info('Stopping all WSL instances...');
    await execFileAsync('wsl', ['--shutdown']);
    this.logger.success('All instances stopped');
  }

  async getClusterInfo(): Promise<
    Array<{ name: string; ip: string; running: boolean }>
  > {
    const info: Array<{ name: string; ip: string; running: boolean }> = [];
    const running = await this.listRunning();

    for (const [name, instance] of this.instances) {
      const isRunning = running.includes(name);
      let ip = 'N/A';

      if (isRunning) {
        try {
          ip = await instance.getIP();
        } catch {
          ip = 'Error';
        }
      }

      info.push({ name, ip, running: isRunning });
    }

    return info;
  }
}

export class WSLInstance {
  public name: string;
  public distribution: string;
  public memory: number;
  public processors: number;
  public installPath: string;
  private ssh?: SSHClient;
  private logger: Logger;

  constructor(
    config: Required<WSLInstanceConfig>,
    logger: Logger = new Logger()
  ) {
    this.name = config.name;
    this.distribution = config.distribution;
    this.memory = config.memory;
    this.processors = config.processors;
    this.installPath = config.installPath;
    this.logger = logger;
  }

  async configure(): Promise<void> {
    this.logger.info(`Configuring ${this.name}...`);

    // Start instance
    await this.start();

    // Install SSH and basic tools
    this.logger.info('Installing SSH and tools...');
    const setupScript = `
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y openssh-server curl wget git vim net-tools iproute2

# Configure SSH
mkdir -p /run/sshd
systemctl enable ssh 2>/dev/null || true

# Set root password
echo 'root:tsdeploy' | chpasswd

# Allow root SSH login
sed -i 's/#PermitRootLogin prohibit-password/PermitRootLogin yes/' /etc/ssh/sshd_config
sed -i 's/PasswordAuthentication no/PasswordAuthentication yes/' /etc/ssh/sshd_config

# Start SSH
pkill sshd 2>/dev/null || true
/usr/sbin/sshd

echo 'Configuration complete'
`;

    await this.execute(setupScript);

    const ip = await this.getIP();
    this.logger.success(`${this.name} configured at ${ip}`);
  }

  async start(): Promise<void> {
    await execFileAsync('wsl', [
      '--distribution',
      this.name,
      '--',
      'echo',
      'started',
    ]);
  }

  async stop(): Promise<void> {
    try {
      await execFileAsync('wsl', ['--terminate', this.name]);
    } catch {
      // Already stopped
    }
  }

  async restart(): Promise<void> {
    await this.stop();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await this.start();
  }

  async execute(
    command: string,
    options: { sudo?: boolean; user?: string } = {}
  ): Promise<{ stdout: string; stderr: string }> {
    let cmd = command;

    if (options.sudo) {
      cmd = `sudo bash -c "${command.replace(/"/g, '\\"')}"`;
    }

    const args = ['--distribution', this.name, '--'];

    if (options.user) {
      args.push('--user', options.user);
    }

    args.push('bash', '-c', cmd);

    return execFileAsync('wsl', args);
  }

  async getIP(): Promise<string> {
    const { stdout } = await this.execute(
      "ip addr show eth0 | grep -oP 'inet \\K[0-9.]+'"
    );
    return stdout.trim();
  }

  async isRunning(): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync('wsl', ['--list', '--running']);
      return stdout.includes(this.name);
    } catch {
      return false;
    }
  }

  async exists(): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync('wsl', ['--list', '--quiet']);
      return stdout.includes(this.name);
    } catch {
      return false;
    }
  }

  async getSSHClient(): Promise<SSHClient> {
    if (!this.ssh) {
      const ip = await this.getIP();
      this.ssh = new SSHClient({
        host: ip,
        port: 22,
        username: 'root',
        password: 'tsdeploy',
      });
      await this.ssh.connect();
      this.logger.success(`SSH connected to ${this.name} at ${ip}`);
    }
    return this.ssh;
  }

  async uploadFile(localPath: string, remotePath: string): Promise<void> {
    const ssh = await this.getSSHClient();
    await ssh.uploadFile(localPath, remotePath);
  }

  async downloadFile(remotePath: string, localPath: string): Promise<void> {
    const ssh = await this.getSSHClient();
    await ssh.downloadFile(remotePath, localPath);
  }

  async installDocker(): Promise<void> {
    this.logger.info(`Installing Docker on ${this.name}...`);

    await this.execute(`
      curl -fsSL https://get.docker.com | sh
      systemctl enable docker
      systemctl start docker
    `);

    this.logger.success(`Docker installed on ${this.name}`);
  }

  async runDockerContainer(
    image: string,
    options: {
      name?: string;
      ports?: string[];
      env?: Record<string, string>;
      volumes?: string[];
      detach?: boolean;
      restart?: string;
    } = {}
  ): Promise<string> {
    const args: string[] = ['docker', 'run'];

    if (options.detach !== false) {
      args.push('-d');
    }

    if (options.name) {
      args.push('--name', options.name);
    }

    if (options.restart) {
      args.push('--restart', options.restart);
    }

    if (options.ports) {
      for (const port of options.ports) {
        args.push('-p', port);
      }
    }

    if (options.env) {
      for (const [key, value] of Object.entries(options.env)) {
        args.push('-e', `${key}=${value}`);
      }
    }

    if (options.volumes) {
      for (const volume of options.volumes) {
        args.push('-v', volume);
      }
    }

    args.push(image);

    const { stdout } = await this.execute(args.join(' '));
    return stdout.trim();
  }

  async disconnect(): Promise<void> {
    if (this.ssh) {
      await this.ssh.disconnect();
      this.ssh = undefined;
    }
  }
}

// Helper class to download Ubuntu rootfs
class WSLProviderHelper {
  static async downloadUbuntuRootfs(targetPath: string, logger: Logger): Promise<void> {
    const https = await import('https');
    const fs = await import('fs');
    
    // Use Ubuntu 24.04 (Noble) rootfs from Ubuntu CD Images
    const url = 'https://cdimages.ubuntu.com/ubuntu-wsl/noble/daily-live/current/noble-wsl-amd64.wsl';
    
    logger.info(`Downloading Ubuntu rootfs...`);
    
    return new Promise((resolve, reject) => {
      const handleResponse = (response: any) => {
        if (response.statusCode === 302 || response.statusCode === 301) {
          // Handle redirect
          const redirectUrl = response.headers.location;
          if (redirectUrl) {
            https.default.get(redirectUrl, handleResponse).on('error', reject);
          } else {
            reject(new Error('Redirect without location header'));
          }
          return;
        }
        
        if (response.statusCode !== 200) {
          reject(new Error(`Failed to download: HTTP ${response.statusCode}`));
          return;
        }
        
        const totalBytes = parseInt(response.headers['content-length'] || '0', 10);
        let downloadedBytes = 0;
        
        // Create progress bar
        const progressBar = new cliProgress.SingleBar({
          format: 'Download |{bar}| {percentage}% | {value}/{total} MB | ETA: {eta}s',
          barCompleteChar: '\u2588',
          barIncompleteChar: '\u2591',
          hideCursor: true,
        });
        
        if (totalBytes > 0) {
          progressBar.start(Math.round(totalBytes / 1024 / 1024), 0);
        }
        
        const fileStream = fs.default.createWriteStream(targetPath);
        
        response.on('data', (chunk: Buffer) => {
          downloadedBytes += chunk.length;
          if (totalBytes > 0) {
            progressBar.update(Math.round(downloadedBytes / 1024 / 1024));
          }
        });
        
        response.pipe(fileStream);
        
        fileStream.on('finish', () => {
          if (totalBytes > 0) {
            progressBar.stop();
          }
          fileStream.close();
          logger.success(`Downloaded ${Math.round(downloadedBytes / 1024 / 1024)} MB`);
          resolve();
        });
        
        fileStream.on('error', (err) => {
          if (totalBytes > 0) {
            progressBar.stop();
          }
          reject(err);
        });
      };
      
      https.default.get(url, handleResponse).on('error', reject);
    });
  }
}
