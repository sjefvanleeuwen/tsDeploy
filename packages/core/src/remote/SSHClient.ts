import { Client, ClientChannel, ConnectConfig } from 'ssh2';
import { EventEmitter } from 'events';

export interface SSHConfig {
  host: string;
  port?: number;
  username: string;
  password?: string;
  privateKey?: Buffer | string;
  privateKeyPath?: string;
  readyTimeout?: number;
}

export interface ExecuteOptions {
  sudo?: boolean;
  user?: string;
  cwd?: string;
  env?: Record<string, string>;
  timeout?: number;
}

export interface ExecuteResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  signal?: string;
}

export class SSHClient extends EventEmitter {
  private client: Client;
  private config: SSHConfig;
  private connected: boolean = false;

  constructor(config: SSHConfig) {
    super();
    this.config = {
      port: 22,
      readyTimeout: 30000,
      ...config
    };
    this.client = new Client();
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const connectConfig: ConnectConfig = {
        host: this.config.host,
        port: this.config.port,
        username: this.config.username,
        readyTimeout: this.config.readyTimeout
      };

      if (this.config.password) {
        connectConfig.password = this.config.password;
      } else if (this.config.privateKey) {
        connectConfig.privateKey = this.config.privateKey;
      }

      this.client.on('ready', () => {
        this.connected = true;
        this.emit('connected');
        resolve();
      });

      this.client.on('error', (err) => {
        this.connected = false;
        this.emit('error', err);
        reject(err);
      });

      this.client.on('close', () => {
        this.connected = false;
        this.emit('disconnected');
      });

      this.client.connect(connectConfig);
    });
  }

  async disconnect(): Promise<void> {
    if (this.connected) {
      this.client.end();
      this.connected = false;
    }
  }

  async execute(command: string, options: ExecuteOptions = {}): Promise<ExecuteResult> {
    if (!this.connected) {
      throw new Error('SSH client not connected');
    }

    let finalCommand = command;

    // Change directory if specified
    if (options.cwd) {
      finalCommand = `cd ${options.cwd} && ${finalCommand}`;
    }

    // Set environment variables if specified
    if (options.env) {
      const envVars = Object.entries(options.env)
        .map(([key, value]) => `${key}="${value}"`)
        .join(' ');
      finalCommand = `${envVars} ${finalCommand}`;
    }

    // Run as different user if specified
    if (options.user && options.user !== this.config.username) {
      finalCommand = `sudo -u ${options.user} bash -c '${finalCommand.replace(/'/g, "'\\''")}'`;
    } else if (options.sudo) {
      // Use sudo if requested
      finalCommand = `sudo bash -c '${finalCommand.replace(/'/g, "'\\''")}'`;
    }

    return new Promise((resolve, reject) => {
      this.client.exec(finalCommand, (err, stream: ClientChannel) => {
        if (err) {
          reject(err);
          return;
        }

        let stdout = '';
        let stderr = '';
        let exitCode = 0;
        let signal: string | undefined;

        const timeout = options.timeout
          ? setTimeout(() => {
              stream.close();
              reject(new Error(`Command timeout after ${options.timeout}ms`));
            }, options.timeout)
          : null;

        stream.on('data', (data: Buffer) => {
          stdout += data.toString();
        });

        stream.stderr.on('data', (data: Buffer) => {
          stderr += data.toString();
        });

        stream.on('close', (code: number, sig?: string) => {
          if (timeout) clearTimeout(timeout);
          exitCode = code;
          signal = sig;
          resolve({ stdout, stderr, exitCode, signal });
        });

        stream.on('error', (error: Error) => {
          if (timeout) clearTimeout(timeout);
          reject(error);
        });
      });
    });
  }

  async executeInteractive(command: string, responses: Record<string, string> = {}): Promise<ExecuteResult> {
    if (!this.connected) {
      throw new Error('SSH client not connected');
    }

    return new Promise((resolve, reject) => {
      this.client.exec(command, (err, stream: ClientChannel) => {
        if (err) {
          reject(err);
          return;
        }

        let stdout = '';
        let stderr = '';
        let exitCode = 0;

        stream.on('data', (data: Buffer) => {
          const output = data.toString();
          stdout += output;

          // Check for prompts and send responses
          for (const [prompt, response] of Object.entries(responses)) {
            if (output.includes(prompt)) {
              stream.write(`${response}\n`);
            }
          }
        });

        stream.stderr.on('data', (data: Buffer) => {
          stderr += data.toString();
        });

        stream.on('close', (code: number) => {
          exitCode = code;
          resolve({ stdout, stderr, exitCode });
        });

        stream.on('error', (error: Error) => {
          reject(error);
        });
      });
    });
  }

  async uploadFile(localPath: string, remotePath: string): Promise<void> {
    if (!this.connected) {
      throw new Error('SSH client not connected');
    }

    return new Promise((resolve, reject) => {
      this.client.sftp((err, sftp) => {
        if (err) {
          reject(err);
          return;
        }

        sftp.fastPut(localPath, remotePath, (error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    });
  }

  async downloadFile(remotePath: string, localPath: string): Promise<void> {
    if (!this.connected) {
      throw new Error('SSH client not connected');
    }

    return new Promise((resolve, reject) => {
      this.client.sftp((err, sftp) => {
        if (err) {
          reject(err);
          return;
        }

        sftp.fastGet(remotePath, localPath, (error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    });
  }

  async fileExists(remotePath: string): Promise<boolean> {
    try {
      const result = await this.execute(`test -e ${remotePath} && echo "exists" || echo "notfound"`);
      return result.stdout.trim() === 'exists';
    } catch {
      return false;
    }
  }

  async directoryExists(remotePath: string): Promise<boolean> {
    try {
      const result = await this.execute(`test -d ${remotePath} && echo "exists" || echo "notfound"`);
      return result.stdout.trim() === 'exists';
    } catch {
      return false;
    }
  }

  isConnected(): boolean {
    return this.connected;
  }
}
