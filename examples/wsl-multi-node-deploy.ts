import { DeploymentPipeline } from '../packages/core/src/core/Pipeline';
import { Stage } from '../packages/core/src/core/Stage';
import { Task, TaskContext } from '../packages/core/src/core/Task';
import { WSLProvider } from '../packages/core/src/providers/WSLProvider';
import { UbuntuAdapter } from '../packages/core/src/os/UbuntuAdapter';
import { Logger } from '../packages/core/src/utils/Logger';

/**
 * Example: Full deployment pipeline to WSL cluster
 * Provisions nodes, installs Docker, deploys web app + database
 */
async function deployToWSLCluster() {
  const logger = new Logger();
  const pipeline = new DeploymentPipeline({ name: 'wsl-cluster-deployment' });
  const ctx = pipeline.getContext();

  // Stage 1: Provision WSL Nodes
  pipeline.addStage(
    new Stage({
      name: 'provision-nodes',
      tasks: [
        new Task({
          name: 'initialize-wsl-provider',
          execute: async (ctx: TaskContext) => {
            const wslProvider = new WSLProvider({
              clusterDir: 'C:\\WSL\\tsdeploy',
              logger: ctx.logger,
            });
            await wslProvider.initialize();
            ctx.store('wslProvider', wslProvider);
            ctx.logger.success('WSL provider initialized');
          },
        }),
        new Task({
          name: 'create-web-nodes',
          execute: async (ctx: TaskContext) => {
            const wslProvider = ctx.get('wslProvider');
            
            // Create 2 web nodes
            const webNode1 = await wslProvider.createInstance({
              name: 'web-node-1',
              memory: 2048,
              processors: 2,
            });
            
            const webNode2 = await wslProvider.createInstance({
              name: 'web-node-2',
              memory: 2048,
              processors: 2,
            });

            ctx.store('webNode1', webNode1);
            ctx.store('webNode2', webNode2);
            ctx.logger.success('Web nodes created');
          },
        }),
        new Task({
          name: 'create-db-node',
          execute: async (ctx: TaskContext) => {
            const wslProvider = ctx.get('wslProvider');
            
            const dbNode = await wslProvider.createInstance({
              name: 'db-node-1',
              memory: 4096,
              processors: 4,
            });

            ctx.store('dbNode', dbNode);
            ctx.logger.success('Database node created');
          },
        }),
      ],
    })
  );

  // Stage 2: Configure all nodes (parallel)
  pipeline.addStage(
    new Stage({
      name: 'configure-nodes',
      parallel: true,
      tasks: [
        new Task({
          name: 'configure-web-node-1',
          execute: async (ctx: TaskContext) => {
            const node = ctx.get('webNode1');
            await node.installDocker();
            
            const ssh = await node.getSSHClient();
            const os = new UbuntuAdapter(ssh);
            await os.updatePackages();
            
            ctx.logger.success('web-node-1 configured');
          },
        }),
        new Task({
          name: 'configure-web-node-2',
          execute: async (ctx: TaskContext) => {
            const node = ctx.get('webNode2');
            await node.installDocker();
            
            const ssh = await node.getSSHClient();
            const os = new UbuntuAdapter(ssh);
            await os.updatePackages();
            
            ctx.logger.success('web-node-2 configured');
          },
        }),
        new Task({
          name: 'configure-db-node',
          execute: async (ctx: TaskContext) => {
            const node = ctx.get('dbNode');
            await node.installDocker();
            
            const ssh = await node.getSSHClient();
            const os = new UbuntuAdapter(ssh);
            await os.updatePackages();
            
            ctx.logger.success('db-node-1 configured');
          },
        }),
      ],
    })
  );

  // Stage 3: Deploy applications
  pipeline.addStage(
    new Stage({
      name: 'deploy-applications',
      tasks: [
        new Task({
          name: 'deploy-database',
          execute: async (ctx: TaskContext) => {
            const dbNode = ctx.get('dbNode');
            
            const containerId = await dbNode.runDockerContainer('postgres:15-alpine', {
              name: 'postgres',
              restart: 'always',
              ports: ['5432:5432'],
              env: {
                POSTGRES_PASSWORD: 'mysecretpassword',
                POSTGRES_DB: 'myapp',
              },
              volumes: ['/var/lib/postgresql/data:/var/lib/postgresql/data'],
            });

            ctx.store('dbContainerId', containerId);
            const dbIP = await dbNode.getIP();
            ctx.store('dbIP', dbIP);
            
            ctx.logger.success(`PostgreSQL deployed: ${containerId.substring(0, 12)}`);
          },
        }),
        new Task({
          name: 'deploy-web-apps',
          execute: async (ctx: TaskContext) => {
            const dbIP = ctx.get('dbIP');
            const webNode1 = ctx.get('webNode1');
            const webNode2 = ctx.get('webNode2');

            // Deploy Nginx on both web nodes
            for (const [name, node] of [['web-node-1', webNode1], ['web-node-2', webNode2]]) {
              const containerId = await node.runDockerContainer('nginx:alpine', {
                name: 'nginx',
                restart: 'always',
                ports: ['80:80', '443:443'],
              });

              ctx.logger.success(`${name} deployed: ${containerId.substring(0, 12)}`);
            }
          },
        }),
      ],
    })
  );

  // Stage 4: Verify deployment
  pipeline.addStage(
    new Stage({
      name: 'verify-deployment',
      tasks: [
        new Task({
          name: 'check-services',
          execute: async (ctx: TaskContext) => {
            const nodes = [
              ctx.get('webNode1'),
              ctx.get('webNode2'),
              ctx.get('dbNode'),
            ];

            for (const node of nodes) {
              const { stdout } = await node.execute('docker ps --format "{{.Names}}: {{.Status}}"');
              ctx.logger.info(`${node.name}:\n${stdout}`);
            }

            ctx.logger.success('All services verified');
          },
        }),
      ],
    })
  );

  // Execute pipeline
  await pipeline.execute();

  // Print deployment summary
  console.log('\n' + '='.repeat(60));
  logger.success('Deployment Complete!');
  console.log('='.repeat(60));

  const wslProvider = ctx.get('wslProvider');
  const clusterInfo = await wslProvider.getClusterInfo();

  console.log('\nDeployed Services:');
  console.table(clusterInfo);

  console.log('\nAccess URLs:');
  for (const info of clusterInfo) {
    if (info.name.startsWith('web')) {
      console.log(`  Web: http://${info.ip}`);
    } else if (info.name.startsWith('db')) {
      console.log(`  Database: postgresql://postgres:mysecretpassword@${info.ip}:5432/myapp`);
    }
  }

  console.log('\n' + '='.repeat(60) + '\n');
}

// Run if executed directly
if (require.main === module) {
  deployToWSLCluster()
    .then(() => {
      console.log('✓ Deployment successful');
      process.exit(0);
    })
    .catch((error) => {
      console.error('✗ Deployment failed:', error.message);
      console.error(error.stack);
      process.exit(1);
    });
}

export { deployToWSLCluster };
