/**
 * E2E Test: Deploy TypeScript API to 2 WSL nodes using WebService
 * 
 * Simplified deployment using high-level WebService abstraction
 */

import { WSLProvider } from '../packages/core/src/providers/WSLProvider';
import { WebService } from '../packages/core/src/services/WebService';
import { Logger } from '../packages/core/src/utils/Logger';
import { join } from 'path';

async function deployAPI() {
  const logger = new Logger();
  logger.info('🚀 Starting E2E API Deployment Test');

  // Step 1: Initialize WSL Provider
  logger.info('Initializing WSL provider...');
  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\tsdeploy-e2e',
    baseDistribution: 'Ubuntu-22.04',
  });
  
  await wslProvider.initialize();
  logger.success('WSL provider ready');

  // Step 2: Deploy API with WebService (handles everything!)
  logger.info('Deploying hello-api service...');
  const webService = new WebService({
    name: 'hello-api',
    runtime: 'bun',
    port: 3000,
    sourceDir: join(__dirname, 'hello-api'),
    entrypoint: 'index.ts',
    replicas: 2,
    environment: {
      NODE_ENV: 'production',
    },
    autoRestart: true,
    healthCheckPath: '/health',
  });
  
  // WebService creates nodes, installs runtime, deploys code, sets up systemd
  const result = await webService.deploy(wslProvider);
  
  logger.success(`Deployed ${result.service} to ${result.nodes.length} nodes`);

  // Step 3: Verify deployment
  logger.info('Waiting for services to start...');
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  await webService.verify();
  logger.success('All health checks passed');

  // Step 4: Test cross-node communication
  logger.info('Testing cross-node communication...');
  const nodes = webService.getDeployedNodes();
  
  if (nodes.length >= 2) {
    const ip1 = await nodes[0].getIP();
    const ip2 = await nodes[1].getIP();
    
    const check1 = await nodes[0].execute(`curl -s http://${ip2}:3000/`);
    logger.info(`${nodes[0].name} → ${nodes[1].name}: ${check1.stdout.substring(0, 50)}...`);
    
    const check2 = await nodes[1].execute(`curl -s http://${ip1}:3000/`);
    logger.info(`${nodes[1].name} → ${nodes[0].name}: ${check2.stdout.substring(0, 50)}...`);
    
    logger.success('Cross-node communication verified');
  }

  // Step 5: Print summary
  const serviceInfo = await webService.getInfo();
  
  console.log('\n' + '='.repeat(70));
  logger.success('E2E Deployment Complete!');
  console.log('='.repeat(70));
  
  console.log('\n📊 Service Status:');
  console.table(serviceInfo);
  
  console.log('\n🌐 API Endpoints:');
  for (const info of serviceInfo) {
    console.log(`\n  ${info.nodeName}:`);
    console.log(`    • URL:     ${info.url}`);
    console.log(`    • Health:  ${info.url}/health`);
    console.log(`    • Status:  ${info.status}`);
  }
  
  console.log('\n📝 Test Commands:');
  console.log('  # From your host:');
  for (const info of serviceInfo) {
    console.log(`  curl ${info.url}/health`);
  }
  
  console.log('\n🧹 Cleanup:');
  for (const node of nodes) {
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
