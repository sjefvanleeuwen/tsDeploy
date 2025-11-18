/**
 * E2E Test: Service Discovery and Ingress Gateway
 * 
 * Demonstrates:
 * - Services register themselves with service discovery
 * - No hardcoded ports needed for service-to-service communication
 * - Ingress gateway routes external traffic to services by name
 * - Auto-assigned ports with service discovery abstraction
 */

import { WSLProvider } from '../packages/core/src/providers/WSLProvider';
import { WebService } from '../packages/core/src/services/WebService';
import { InMemoryServiceDiscovery } from '../packages/core/src/discovery/InMemoryServiceDiscovery';
import { IngressGateway } from '../packages/core/src/discovery/IngressGateway';
import { Logger } from '../packages/core/src/utils/Logger';
import { join } from 'path';

async function deployWithServiceDiscovery() {
  const logger = new Logger();
  logger.info('🚀 Starting Service Discovery E2E Test');

  // Step 1: Create service discovery
  const discovery = new InMemoryServiceDiscovery({
    healthCheckInterval: 15000, // 15s
  });
  
  logger.success('Service discovery initialized');

  // Step 2: Initialize WSL Provider
  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\tsdeploy-discovery',
  });
  
  await wslProvider.initialize();

  // Step 3: Create cluster nodes
  logger.info('Creating cluster nodes...');
  
  const node1 = await wslProvider.createInstance({
    name: 'discovery-node-1',
    memory: 4096,
    processors: 2,
  });
  
  const node2 = await wslProvider.createInstance({
    name: 'discovery-node-2',
    memory: 4096,
    processors: 2,
  });
  
  const nodes = [node1, node2];
  logger.success(`Cluster created with ${nodes.length} nodes`);

  // Step 4: Deploy services (ports auto-assigned!)
  // IMPORTANT: Pass nodes in config so port reservation works correctly for shared-IP providers
  logger.info('\n📦 Deploying hello-api service...');
  const helloApi = new WebService({
    name: 'hello-api',
    runtime: 'bun',
    // No port specified - auto-assigned based on node count
    sourceDir: join(__dirname, 'hello-api'),
    nodes: nodes, // Pass nodes so constructor can reserve ports for all instances
    serviceDiscovery: discovery,
    healthCheckPath: '/health',
  });
  
  await helloApi.deploy(nodes);
  logger.success('hello-api deployed');

  logger.info('\n📦 Deploying analytics-api service...');
  const analyticsApi = new WebService({
    name: 'analytics-api',
    runtime: 'bun',
    // No port specified - auto-assigned based on node count
    sourceDir: join(__dirname, 'hello-api'),
    nodes: nodes, // Pass nodes so constructor can reserve ports for all instances
    environment: {
      SERVICE_NAME: 'analytics-api',
    },
    serviceDiscovery: discovery,
    healthCheckPath: '/health',
  });
  
  await analyticsApi.deploy(nodes);
  logger.success('analytics-api deployed');

  logger.info('\n📦 Deploying auth-api service...');
  const authApi = new WebService({
    name: 'auth-api',
    runtime: 'bun',
    // No port specified - auto-assigned based on node count
    sourceDir: join(__dirname, 'hello-api'),
    nodes: nodes, // Pass nodes so constructor can reserve ports for all instances
    environment: {
      SERVICE_NAME: 'auth-api',
    },
    serviceDiscovery: discovery,
    healthCheckPath: '/health',
  });
  
  await authApi.deploy(nodes);
  logger.success('auth-api deployed');

  // Step 5: Verify all services
  logger.info('\n🔍 Verifying deployments...');
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  await helloApi.verify();
  await analyticsApi.verify();
  await authApi.verify();
  
  logger.success('All services healthy');

  // Step 6: Start health checking
  discovery.startHealthChecks();
  logger.info('Started automated health checking');

  // Step 7: Create ingress gateway
  logger.info('\n🌐 Starting ingress gateway...');
  const ingress = new IngressGateway(
    {
      port: 8080,
      routes: [
        {
          path: '/api',
          service: 'hello-api',
          stripPrefix: true,
        },
        {
          path: '/analytics',
          service: 'analytics-api',
          stripPrefix: true,
        },
        {
          path: '/auth',
          service: 'auth-api',
          stripPrefix: true,
        },
      ],
    },
    discovery
  );
  
  await ingress.start();

  // Step 8: Print summary
  const services = await discovery.listServices();
  const allInstances = await discovery.listAllInstances();

  console.log('\n' + '='.repeat(70));
  logger.success('Service Discovery Deployment Complete!');
  console.log('='.repeat(70));
  
  console.log('\n📊 Cluster Status:');
  console.log(`  Nodes: ${nodes.length}`);
  console.log(`  Services: ${services.length}`);
  console.log(`  Total Instances: ${allInstances.length}`);
  
  console.log('\n📋 Registered Services:');
  for (const serviceName of services) {
    const instances = await discovery.discover(serviceName);
    console.log(`\n  ${serviceName}:`);
    for (const instance of instances) {
      console.log(`    • ${instance.endpoint.nodeName}: ${instance.endpoint.ip}:${instance.endpoint.port} [${instance.status}]`);
    }
  }

  console.log('\n🌐 Ingress Gateway:');
  console.log('  http://localhost:8080');
  console.log('\n  Routes:');
  console.log('    /api       → hello-api');
  console.log('    /analytics → analytics-api');
  console.log('    /auth      → auth-api');

  console.log('\n📝 Test Commands:');
  console.log('  # Via ingress gateway (service discovery):');
  console.log('  curl http://localhost:8080/api/health');
  console.log('  curl http://localhost:8080/analytics/health');
  console.log('  curl http://localhost:8080/auth/health');
  console.log('');
  console.log('  # Direct access (if you know the IPs):');
  for (const serviceName of services) {
    const instance = await discovery.getInstance(serviceName);
    if (instance) {
      console.log(`  curl http://${instance.endpoint.ip}:${instance.endpoint.port}/health  # ${serviceName}`);
    }
  }

  console.log('\n🧹 Cleanup:');
  console.log('  # Stop ingress gateway');
  console.log('  # Unregister services');
  console.log('  # Terminate nodes:');
  for (const node of nodes) {
    console.log(`  wsl --terminate ${node.name}`);
    console.log(`  wsl --unregister ${node.name}`);
  }
  
  console.log('\n' + '='.repeat(70) + '\n');

  // Keep running to test gateway
  console.log('Press any key to stop...\n');
  
  // Wait for keypress
  await new Promise<void>((resolve) => {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.once('data', () => {
      process.stdin.setRawMode(false);
      resolve();
    });
  });
  
  logger.info('\n\nShutting down...');
  
  discovery.stopHealthChecks();
  await ingress.stop();
  
  await helloApi.unregister();
  await analyticsApi.unregister();
  await authApi.unregister();
  
  logger.success('Cleanup complete');
}

if (require.main === module) {
  deployWithServiceDiscovery()
    .catch((error) => {
      console.error('❌ Deployment failed:', error.message);
      console.error(error.stack);
      process.exit(1);
    });
}

export { deployWithServiceDiscovery };
