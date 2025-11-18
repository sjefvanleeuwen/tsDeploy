import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DeploymentPipeline } from '../core/Pipeline';
import { Stage } from '../core/Stage';
import { Task } from '../core/Task';

describe('DeploymentPipeline', () => {
  let pipeline: DeploymentPipeline;

  beforeEach(() => {
    pipeline = new DeploymentPipeline({ name: 'test-pipeline' });
  });

  it('should create a pipeline with a name', () => {
    expect(pipeline.name).toBe('test-pipeline');
    expect(pipeline.stages).toEqual([]);
  });

  it('should add stages to the pipeline', () => {
    const stage = new Stage({ name: 'test-stage', tasks: [] });
    pipeline.addStage(stage);

    expect(pipeline.stages).toHaveLength(1);
    expect(pipeline.stages[0].name).toBe('test-stage');
  });

  it('should execute all stages in order', async () => {
    const executionOrder: string[] = [];

    pipeline.addStage(new Stage({
      name: 'stage1',
      tasks: [
        new Task({
          name: 'task1',
          execute: async () => {
            executionOrder.push('stage1');
          }
        })
      ]
    }));

    pipeline.addStage(new Stage({
      name: 'stage2',
      tasks: [
        new Task({
          name: 'task2',
          execute: async () => {
            executionOrder.push('stage2');
          }
        })
      ]
    }));

    await pipeline.execute();

    expect(executionOrder).toEqual(['stage1', 'stage2']);
  });

  it('should share context between stages', async () => {
    pipeline.addStage(new Stage({
      name: 'stage1',
      tasks: [
        new Task({
          name: 'task1',
          execute: async (ctx) => {
            ctx.store('testValue', 'hello');
          }
        })
      ]
    }));

    pipeline.addStage(new Stage({
      name: 'stage2',
      tasks: [
        new Task({
          name: 'task2',
          execute: async (ctx) => {
            const value = ctx.get('testValue');
            expect(value).toBe('hello');
          }
        })
      ]
    }));

    await pipeline.execute();
  });

  it('should rollback on failure', async () => {
    const rollbackCalls: string[] = [];

    pipeline.addStage(new Stage({
      name: 'stage1',
      tasks: [
        new Task({
          name: 'task1',
          execute: async () => {
            // Success
          },
          rollback: async () => {
            rollbackCalls.push('task1-rollback');
          }
        })
      ]
    }));

    pipeline.addStage(new Stage({
      name: 'stage2',
      tasks: [
        new Task({
          name: 'task2',
          execute: async () => {
            throw new Error('Task failed');
          },
          rollback: async () => {
            rollbackCalls.push('task2-rollback');
          }
        })
      ]
    }));

    await expect(pipeline.execute()).rejects.toThrow('Task failed');
    
    // Rollback should be called in reverse order
    expect(rollbackCalls).toContain('task1-rollback');
  });

  it('should get context from pipeline', () => {
    const ctx = pipeline.getContext();
    expect(ctx).toBeDefined();
    expect(ctx.logger).toBeDefined();
  });
});

describe('Stage', () => {
  it('should execute tasks sequentially by default', async () => {
    const executionOrder: number[] = [];

    const stage = new Stage({
      name: 'test-stage',
      tasks: [
        new Task({
          name: 'task1',
          execute: async () => {
            executionOrder.push(1);
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        }),
        new Task({
          name: 'task2',
          execute: async () => {
            executionOrder.push(2);
          }
        })
      ]
    });

    const ctx = new (await import('../core/Task')).TaskContext(
      new (await import('../utils/Logger')).Logger()
    );

    await stage.run(ctx);

    expect(executionOrder).toEqual([1, 2]);
  });

  it('should execute tasks in parallel when specified', async () => {
    const startTimes: Record<string, number> = {};
    const endTimes: Record<string, number> = {};

    const stage = new Stage({
      name: 'test-stage',
      parallel: true,
      tasks: [
        new Task({
          name: 'task1',
          execute: async () => {
            startTimes.task1 = Date.now();
            await new Promise(resolve => setTimeout(resolve, 50));
            endTimes.task1 = Date.now();
          }
        }),
        new Task({
          name: 'task2',
          execute: async () => {
            startTimes.task2 = Date.now();
            await new Promise(resolve => setTimeout(resolve, 50));
            endTimes.task2 = Date.now();
          }
        })
      ]
    });

    const ctx = new (await import('../core/Task')).TaskContext(
      new (await import('../utils/Logger')).Logger()
    );

    await stage.run(ctx);

    // Tasks should start at roughly the same time (within 20ms)
    const timeDiff = Math.abs(startTimes.task1 - startTimes.task2);
    expect(timeDiff).toBeLessThan(20);
  });
});

describe('Task', () => {
  it('should execute task function', async () => {
    let executed = false;

    const task = new Task({
      name: 'test-task',
      execute: async () => {
        executed = true;
      }
    });

    const ctx = new (await import('../core/Task')).TaskContext(
      new (await import('../utils/Logger')).Logger()
    );

    await task.run(ctx);

    expect(executed).toBe(true);
  });

  it('should provide context to task', async () => {
    const task = new Task({
      name: 'test-task',
      execute: async (ctx) => {
        ctx.store('testKey', 'testValue');
      }
    });

    const ctx = new (await import('../core/Task')).TaskContext(
      new (await import('../utils/Logger')).Logger()
    );

    await task.run(ctx);

    expect(ctx.get('testKey')).toBe('testValue');
  });

  it('should handle task errors', async () => {
    const task = new Task({
      name: 'test-task',
      execute: async () => {
        throw new Error('Task error');
      }
    });

    const ctx = new (await import('../core/Task')).TaskContext(
      new (await import('../utils/Logger')).Logger()
    );

    await expect(task.run(ctx)).rejects.toThrow('Task error');
  });

  it('should execute rollback when provided', async () => {
    let rollbackExecuted = false;

    const task = new Task({
      name: 'test-task',
      execute: async () => {},
      rollback: async () => {
        rollbackExecuted = true;
      }
    });

    const ctx = new (await import('../core/Task')).TaskContext(
      new (await import('../utils/Logger')).Logger()
    );

    await task.runRollback(ctx);

    expect(rollbackExecuted).toBe(true);
  });
});
