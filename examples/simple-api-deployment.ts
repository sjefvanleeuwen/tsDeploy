/**
 * E2E Test: Simplified API Deployment using WebService
 * 
 * Deploy a TypeScript API to multiple nodes with just a few lines
 */

import { WSLProvider } from '../packages/core/src/providers/WSLProvider';
import { WebService } from '../packages/core/src/services/WebService';
import { Logger } from '../packages/core/src/utils/Logger';

async function deployAPI() {
  const logger = new Logger();
  logger.info('🚀 Starting Simplified E2E API Deployment');

  // 1. Initialize infrastructure provider
  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\tsdeploy-e2e',
    baseDistribution: 'Ubuntu-22.04',
    autoInstallDistribution: true,
    logger,
  });

  await wslProvider.initialize();

  // 2. Define the web service
  const apiService = new WebService({
    name: 'hello-api',
    runtime: 'bun',
    port: 3000,
    sourceDir: './examples/hello-api',
    entrypoint: 'index.ts',
    replicas: 2,
    environment: {
      LOG_LEVEL: 'info',
    },
    healthCheckPath: '/health',
    autoRestart: true,
  });

  // 3. Deploy!
  const result = await apiService.deploy(wslProvider);

  // 4. Verify deployment
  logger.info('Running health checks...');
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  const healthChecks = await apiService.healthCheck();
  
  for (const check of healthChecks) {
    if (check.healthy) {
      logger.success(`${check.node}: ${check.response}`);
    } else {
      logger.error(`${check.node}: Health check failed`);
    }
  }

  // 5. Test cross-node communication
  logger.info('Testing cross-node communication...');
  
  const nodes = apiService.getDeployedNodes();
  if (nodes.length >= 2) {
    const node1 = nodes[0];
    const node2 = nodes[1];
    const ip2 = await node2.getIP();
    
    const { stdout } = await node1.execute(`curl -s http://${ip2}:3000/`);
    logger.info(`Node 1 → Node 2: ${stdout}`);
  }

  // 6. Print summary
  console.log('\n' + '='.repeat(70));
  logger.success('Deployment Complete!');
  console.log('='.repeat(70));
  
  console.log('\n📊 Deployment Summary:');
  console.table(result.nodes);
  
  console.log('\n🌐 Service Endpoints:');
  for (const node of result.nodes) {
    console.log(`\n  ${node.name}:`);
    console.log(`    • API:     http://${node.ip}:3000/`);
    console.log(`    • Health:  http://${node.ip}:3000/health`);
    console.log(`    • Info:    http://${node.ip}:3000/info`);
  }
  
  console.log('\n📝 Management Commands:');
  console.log('  # View logs');
  console.log('  const logs = await apiService.getLogs();');
  console.log('  \n  # Restart service');
  console.log('  await apiService.restart();');
  console.log('  \n  # Stop service');
  console.log('  await apiService.stop();');
  
  console.log('\n🧹 Cleanup:');
  for (const node of result.nodes) {
    console.log(`  wsl --terminate ${node.name}`);
    console.log(`  wsl --unregister ${node.name}`);
  }
  
  console.log('\n' + '='.repeat(70) + '\n');
}

// Run deployment
if (require.main === module) {
  deployAPI()
    .then(() => {
      console.log('✅ Deployment successful!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Deployment failed:', error.message);
      console.error(error.stack);
      process.exit(1);
    });
}

export { deployAPI };
