import { Stage } from './Stage';
import { Task, TaskContext } from './Task';
import { Logger } from '../utils/Logger';

export interface PipelineConfig {
  name: string;
  stages?: Stage[];
}

export class DeploymentPipeline {
  public name: string;
  public stages: Stage[] = [];
  private completedStages: Stage[] = [];
  private logger: Logger;
  private context: TaskContext;

  constructor(config: PipelineConfig) {
    this.name = config.name;
    this.logger = new Logger(`Pipeline: ${this.name}`);
    this.context = new TaskContext(this.logger);
    
    if (config.stages) {
      this.stages = config.stages;
    }
  }

  addStage(stage: Stage): void {
    this.stages.push(stage);
  }

  addTask(stageName: string, task: Task): void {
    let stage = this.stages.find(s => s.name === stageName);
    if (!stage) {
      stage = new Stage({ name: stageName, tasks: [] });
      this.stages.push(stage);
    }
    stage.tasks.push(task);
  }

  getContext(): TaskContext {
    return this.context;
  }

  async execute(): Promise<void> {
    this.logger.info(`Starting pipeline execution with ${this.stages.length} stage(s)`);
    const startTime = Date.now();

    try {
      for (const stage of this.stages) {
        await stage.run(this.context);
        this.completedStages.push(stage);
      }

      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      this.logger.success(`Pipeline completed successfully in ${duration}s`);
    } catch (error) {
      const duration = ((Date.now() - startTime) / 1000).toFixed(2);
      this.logger.error(`Pipeline failed after ${duration}s`, error as Error);
      
      // Attempt rollback
      await this.rollback();
      
      throw error;
    }
  }

  async rollback(): Promise<void> {
    this.logger.warn('Initiating pipeline rollback...');

    // Rollback stages in reverse order
    for (let i = this.completedStages.length - 1; i >= 0; i--) {
      try {
        await this.completedStages[i].rollback(this.context);
      } catch (error) {
        this.logger.error(`Failed to rollback stage: ${this.completedStages[i].name}`, error as Error);
      }
    }

    this.logger.info('Pipeline rollback completed');
  }
}
