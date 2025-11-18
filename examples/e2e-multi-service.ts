/**
 * E2E Test: Deploy multiple services to shared nodes
 * 
 * Demonstrates Azure Container Apps-style deployment:
 * - Create a cluster of Ubuntu nodes
 * - Deploy multiple APIs to the same nodes
 * - Each service runs as its own systemd service with unique port
 */

import { WSLProvider } from '../packages/core/src/providers/WSLProvider';
import { WebService } from '../packages/core/src/services/WebService';
import { Logger } from '../packages/core/src/utils/Logger';
import { join } from 'path';

async function deployMultiService() {
  const logger = new Logger();
  logger.info('🚀 Starting Multi-Service E2E Test');

  // Step 1: Initialize WSL Provider
  logger.info('Initializing WSL provider...');
  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\tsdeploy-cluster',
    baseDistribution: 'Ubuntu-22.04',
  });
  
  await wslProvider.initialize();
  logger.success('WSL provider ready');

  // Step 2: Create a cluster of shared nodes
  logger.info('Creating cluster nodes...');
  
  const node1 = await wslProvider.createInstance({
    name: 'cluster-node-1',
    memory: 4096,
    processors: 2,
  });
  
  const node2 = await wslProvider.createInstance({
    name: 'cluster-node-2',
    memory: 4096,
    processors: 2,
  });
  
  const nodes = [node1, node2];
  
  logger.success(`Cluster created with ${nodes.length} nodes`);
  for (const node of nodes) {
    const ip = await node.getIP();
    logger.info(`  • ${node.name}: ${ip}`);
  }

  // Step 3: Deploy first API to both nodes
  logger.info('\n📦 Deploying hello-api service...');
  const helloApi = new WebService({
    name: 'hello-api',
    runtime: 'bun',
    port: 3000,
    sourceDir: join(__dirname, 'hello-api'),
    entrypoint: 'index.ts',
    environment: {
      NODE_ENV: 'production',
      SERVICE_NAME: 'hello-api',
    },
    healthCheckPath: '/health',
  });
  
  await helloApi.deploy(nodes);
  logger.success('hello-api deployed to all nodes');

  // Step 4: Deploy second API to same nodes (different port)
  logger.info('\n📦 Deploying analytics-api service...');
  const analyticsApi = new WebService({
    name: 'analytics-api',
    runtime: 'bun',
    port: 3001,
    sourceDir: join(__dirname, 'hello-api'), // Using same code for demo
    entrypoint: 'index.ts',
    environment: {
      NODE_ENV: 'production',
      SERVICE_NAME: 'analytics-api',
      PORT: '3001',
    },
    healthCheckPath: '/health',
  });
  
  await analyticsApi.deploy(nodes);
  logger.success('analytics-api deployed to all nodes');

  // Step 5: Deploy third API to same nodes (different port)
  logger.info('\n📦 Deploying auth-api service...');
  const authApi = new WebService({
    name: 'auth-api',
    runtime: 'bun',
    port: 3002,
    sourceDir: join(__dirname, 'hello-api'), // Using same code for demo
    entrypoint: 'index.ts',
    environment: {
      NODE_ENV: 'production',
      SERVICE_NAME: 'auth-api',
      PORT: '3002',
    },
    healthCheckPath: '/health',
  });
  
  await authApi.deploy(nodes);
  logger.success('auth-api deployed to all nodes');

  // Step 6: Verify all services
  logger.info('\n🔍 Verifying deployments...');
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  await helloApi.verify();
  await analyticsApi.verify();
  await authApi.verify();
  
  logger.success('All services healthy');

  // Step 7: Print summary
  const services = [
    { name: 'hello-api', service: helloApi },
    { name: 'analytics-api', service: analyticsApi },
    { name: 'auth-api', service: authApi },
  ];

  console.log('\n' + '='.repeat(70));
  logger.success('Multi-Service Deployment Complete!');
  console.log('='.repeat(70));
  
  console.log('\n📊 Cluster Status:');
  console.log(`  Nodes: ${nodes.length}`);
  console.log(`  Services: ${services.length}`);
  console.log(`  Total Instances: ${services.length * nodes.length}`);

  for (const { name, service } of services) {
    const info = await service.getInfo();
    
    console.log(`\n🌐 ${name}:`);
    for (const instance of info) {
      console.log(`  • ${instance.nodeName}:`);
      console.log(`    URL:    ${instance.url}`);
      console.log(`    Status: ${instance.status}`);
    }
  }

  console.log('\n📝 Test Commands:');
  for (const node of nodes) {
    const ip = await node.getIP();
    console.log(`\n  # ${node.name} (${ip}):`);
    console.log(`  curl http://${ip}:3000/health  # hello-api`);
    console.log(`  curl http://${ip}:3001/health  # analytics-api`);
    console.log(`  curl http://${ip}:3002/health  # auth-api`);
  }

  console.log('\n🧹 Cleanup:');
  for (const node of nodes) {
    console.log(`  wsl --terminate ${node.name}`);
    console.log(`  wsl --unregister ${node.name}`);
  }
  
  console.log('\n' + '='.repeat(70) + '\n');
}

if (require.main === module) {
  deployMultiService()
    .then(() => {
      console.log('✅ Multi-service deployment successful!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Deployment failed:', error.message);
      console.error(error.stack);
      process.exit(1);
    });
}

export { deployMultiService };
