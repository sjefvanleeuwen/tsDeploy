import { WSLProvider } from '../packages/core/src/providers/WSLProvider';
import { Logger } from '../packages/core/src/utils/Logger';

/**
 * Example: Create a WSL cluster using imperative TypeScript code
 */
async function setupWSLCluster() {
  const logger = new Logger();
  
  logger.info('Starting WSL cluster setup...');

  // Initialize WSL provider
  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\tsdeploy',
    baseDistribution: 'Ubuntu-22.04',
    logger,
  });

  await wslProvider.initialize();

  // Create a 3-node cluster
  const nodes = await wslProvider.createCluster(3, 'web-node', {
    memory: 2048,
    processors: 2,
  });

  // Display cluster info
  logger.info('\nCluster Information:');
  const clusterInfo = await wslProvider.getClusterInfo();
  
  console.table(clusterInfo);

  // Configure each node (in parallel)
  logger.info('\nInstalling Docker on all nodes...');
  
  await Promise.all(
    nodes.map(async (node) => {
      await node.installDocker();
    })
  );

  logger.success('All nodes configured with Docker');

  // Test SSH connection
  logger.info('\nTesting SSH connections...');
  
  for (const node of nodes) {
    const ssh = await node.getSSHClient();
    const { stdout } = await ssh.execute('uname -a');
    logger.success(`${node.name}: ${stdout.trim()}`);
    await node.disconnect();
  }

  // Print final summary
  console.log('\n' + '='.repeat(60));
  logger.success('WSL Cluster Setup Complete!');
  console.log('='.repeat(60));
  
  logger.info('\nConnection details:');
  for (const info of clusterInfo) {
    console.log(`  ${info.name}: ssh root@${info.ip} (password: tsdeploy)`);
  }

  logger.info('\nManagement commands:');
  console.log('  List all:     wsl --list');
  console.log('  Stop all:     wsl --shutdown');
  console.log('  Delete node:  wsl --unregister web-node-1');

  return nodes;
}

// Run if executed directly
if (require.main === module) {
  setupWSLCluster()
    .then(() => {
      console.log('\n✓ Setup complete');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n✗ Setup failed:', error.message);
      process.exit(1);
    });
}

export { setupWSLCluster };
