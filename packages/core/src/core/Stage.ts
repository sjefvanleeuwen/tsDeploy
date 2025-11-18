import { Task, TaskContext } from './Task';
import { Logger } from '../utils/Logger';

export interface StageConfig {
  name: string;
  tasks: Task[];
  parallel?: boolean;
}

export class Stage {
  public name: string;
  public tasks: Task[];
  public parallel: boolean;
  private completedTasks: Task[] = [];

  constructor(config: StageConfig) {
    this.name = config.name;
    this.tasks = config.tasks;
    this.parallel = config.parallel || false;
  }

  async run(ctx: TaskContext): Promise<void> {
    const logger = new Logger(`Stage: ${this.name}`);
    logger.info(`Starting stage with ${this.tasks.length} task(s)`);

    try {
      if (this.parallel) {
        // Run all tasks in parallel
        await Promise.all(
          this.tasks.map(async (task) => {
            await task.run(ctx);
            this.completedTasks.push(task);
          })
        );
      } else {
        // Run tasks sequentially
        for (const task of this.tasks) {
          await task.run(ctx);
          this.completedTasks.push(task);
        }
      }
      logger.success(`Stage completed: ${this.name}`);
    } catch (error) {
      logger.error(`Stage failed: ${this.name}`, error as Error);
      throw error;
    }
  }

  async rollback(ctx: TaskContext): Promise<void> {
    const logger = new Logger(`Stage: ${this.name}`);
    logger.info(`Rolling back stage: ${this.name}`);

    // Rollback in reverse order
    for (let i = this.completedTasks.length - 1; i >= 0; i--) {
      await this.completedTasks[i].runRollback(ctx);
    }

    logger.success(`Stage rollback completed: ${this.name}`);
  }
}
