import { Logger } from '../utils/Logger';
import { VirtualBoxManager } from '../vm/VirtualBoxManager';
import { SSHClient } from '../remote/SSHClient';
import { UbuntuAdapter } from '../os/UbuntuAdapter';

export class TaskContext {
  private storage: Map<string, any> = new Map();
  public logger: Logger;
  public vm?: VirtualBoxManager;
  public ssh?: SSHClient;
  public os?: UbuntuAdapter;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  store(key: string, value: any): void {
    this.storage.set(key, value);
  }

  get<T = any>(key: string): T {
    return this.storage.get(key);
  }

  has(key: string): boolean {
    return this.storage.has(key);
  }

  async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export interface TaskConfig {
  name: string;
  execute: (ctx: TaskContext) => Promise<void>;
  rollback?: (ctx: TaskContext) => Promise<void>;
}

export class Task {
  public name: string;
  private execute: (ctx: TaskContext) => Promise<void>;
  private rollback?: (ctx: TaskContext) => Promise<void>;

  constructor(config: TaskConfig) {
    this.name = config.name;
    this.execute = config.execute;
    this.rollback = config.rollback;
  }

  async run(ctx: TaskContext): Promise<void> {
    ctx.logger.info(`Running task: ${this.name}`);
    try {
      await this.execute(ctx);
      ctx.logger.success(`Task completed: ${this.name}`);
    } catch (error) {
      ctx.logger.error(`Task failed: ${this.name}`, error as Error);
      throw error;
    }
  }

  async runRollback(ctx: TaskContext): Promise<void> {
    if (this.rollback) {
      ctx.logger.info(`Rolling back task: ${this.name}`);
      try {
        await this.rollback(ctx);
        ctx.logger.success(`Rollback completed: ${this.name}`);
      } catch (error) {
        ctx.logger.error(`Rollback failed: ${this.name}`, error as Error);
      }
    }
  }
}
