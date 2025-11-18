import { DeploymentPipeline, Stage, Task, VirtualBoxManager, SSHClient, UbuntuAdapter } from '../src';

/**
 * Simple example: Deploy to a single VirtualBox VM
 * 
 * Prerequisites:
 * 1. VirtualBox installed with VBoxManage in PATH
 * 2. Ubuntu 22.04 ISO downloaded (update isoPath below)
 * 3. SSH key pair generated (~/.ssh/id_rsa)
 */

async function main() {
  const pipeline = new DeploymentPipeline({
    name: 'simple-vm-deployment'
  });

  const vmConfig = {
    name: 'test-ubuntu-vm',
    sshPort: 2222,
    httpPort: 8080
  };

  // Get context for sharing data between tasks
  const ctx = pipeline.getContext();

  // Stage 1: Create VM
  pipeline.addStage(new Stage({
    name: 'create-vm',
    tasks: [
      new Task({
        name: 'initialize-virtualbox',
        execute: async (ctx) => {
          ctx.logger.info('Initializing VirtualBox manager...');
          ctx.vm = new VirtualBoxManager();
          ctx.logger.success('VirtualBox manager initialized');
        }
      }),

      new Task({
        name: 'create-vm',
        execute: async (ctx) => {
          ctx.logger.info(`Creating VM: ${vmConfig.name}...`);
          
          const vm = await ctx.vm!.createVM({
            name: vmConfig.name,
            osType: 'Ubuntu_64',
            memory: 2048,
            cpus: 2,
            disk: {
              size: 20480,  // 20GB
              type: 'VDI'
            }
          });

          ctx.store('vmName', vm.name);
          ctx.logger.success(`VM created: ${vm.name}`);
        },
        rollback: async (ctx) => {
          const vmName = ctx.get('vmName');
          if (vmName) {
            await ctx.vm!.deleteVM(vmName, true);
          }
        }
      }),

      new Task({
        name: 'configure-network',
        execute: async (ctx) => {
          ctx.logger.info('Configuring network adapters...');
          
          // NAT adapter for internet access
          await ctx.vm!.configureNetworkAdapter(vmConfig.name, {
            adapter: 1,
            type: 'nat',
            enabled: true
          });

          // Setup port forwarding for SSH
          await ctx.vm!.addPortForward(vmConfig.name, {
            name: 'ssh',
            protocol: 'tcp',
            hostPort: vmConfig.sshPort,
            guestPort: 22
          });

          // Setup port forwarding for HTTP
          await ctx.vm!.addPortForward(vmConfig.name, {
            name: 'http',
            protocol: 'tcp',
            hostPort: vmConfig.httpPort,
            guestPort: 80
          });

          ctx.logger.success('Network configured');
        }
      })
    ]
  }));

  // Stage 2: Wait for SSH (manual step - user needs to install Ubuntu)
  pipeline.addStage(new Stage({
    name: 'wait-for-os',
    tasks: [
      new Task({
        name: 'manual-os-install',
        execute: async (ctx) => {
          ctx.logger.warn('═══════════════════════════════════════════════════════');
          ctx.logger.warn('MANUAL STEP REQUIRED:');
          ctx.logger.warn('1. Start the VM in VirtualBox GUI');
          ctx.logger.warn('2. Install Ubuntu 22.04 from ISO');
          ctx.logger.warn('3. During installation:');
          ctx.logger.warn('   - Username: ubuntu');
          ctx.logger.warn('   - Password: ubuntu');
          ctx.logger.warn('   - Install OpenSSH server');
          ctx.logger.warn('4. After installation, shutdown the VM');
          ctx.logger.warn('5. Press Enter to continue...');
          ctx.logger.warn('═══════════════════════════════════════════════════════');
          
          // Wait for user input (in real scenario)
          // For automation, we'll just wait
          ctx.logger.info('Waiting 10 seconds before continuing...');
          await ctx.sleep(10000);
        }
      }),

      new Task({
        name: 'start-vm',
        execute: async (ctx) => {
          ctx.logger.info('Starting VM in headless mode...');
          await ctx.vm!.startVM(vmConfig.name, { type: 'headless' });
          ctx.logger.success('VM started');
          
          // Wait for boot
          ctx.logger.info('Waiting for VM to boot (30 seconds)...');
          await ctx.sleep(30000);
        }
      }),

      new Task({
        name: 'connect-ssh',
        execute: async (ctx) => {
          ctx.logger.info('Connecting to VM via SSH...');
          
          ctx.ssh = new SSHClient({
            host: 'localhost',
            port: vmConfig.sshPort,
            username: 'ubuntu',
            password: 'ubuntu',
            readyTimeout: 60000
          });

          let attempts = 0;
          const maxAttempts = 10;

          while (attempts < maxAttempts) {
            try {
              await ctx.ssh.connect();
              ctx.logger.success('SSH connected!');
              break;
            } catch (error) {
              attempts++;
              if (attempts >= maxAttempts) {
                throw new Error(`Failed to connect after ${maxAttempts} attempts`);
              }
              ctx.logger.warn(`SSH connection attempt ${attempts}/${maxAttempts} failed, retrying...`);
              await ctx.sleep(5000);
            }
          }

          // Initialize Ubuntu adapter
          ctx.os = new UbuntuAdapter(ctx.ssh);
        }
      })
    ]
  }));

  // Stage 3: Configure System
  pipeline.addStage(new Stage({
    name: 'configure-system',
    tasks: [
      new Task({
        name: 'update-system',
        execute: async (ctx) => {
          ctx.logger.info('Updating system packages...');
          await ctx.os!.updatePackages();
          await ctx.os!.upgradePackages();
          ctx.logger.success('System updated');
        }
      }),

      new Task({
        name: 'install-nginx',
        execute: async (ctx) => {
          ctx.logger.info('Installing nginx...');
          await ctx.os!.installPackage('nginx');
          await ctx.os!.enableService('nginx');
          await ctx.os!.startService('nginx');
          ctx.logger.success('Nginx installed and started');
        }
      }),

      new Task({
        name: 'configure-firewall',
        execute: async (ctx) => {
          ctx.logger.info('Configuring firewall...');
          await ctx.os!.enableFirewall();
          await ctx.os!.allowPort(22, 'tcp', 'SSH');
          await ctx.os!.allowPort(80, 'tcp', 'HTTP');
          ctx.logger.success('Firewall configured');
        }
      }),

      new Task({
        name: 'create-test-page',
        execute: async (ctx) => {
          ctx.logger.info('Creating test web page...');
          
          const htmlContent = `<!DOCTYPE html>
<html>
<head>
    <title>tsDeploy Test</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            max-width: 800px;
            margin: 50px auto;
            padding: 20px;
            background: #f5f5f5;
        }
        .container {
            background: white;
            padding: 30px;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        h1 { color: #2c3e50; }
        .success { color: #27ae60; }
        .info { color: #3498db; }
    </style>
</head>
<body>
    <div class="container">
        <h1>🚀 tsDeploy Success!</h1>
        <p class="success">✓ VM created and configured</p>
        <p class="success">✓ Ubuntu installed and updated</p>
        <p class="success">✓ Nginx running</p>
        <p class="success">✓ Firewall configured</p>
        <hr>
        <p class="info">Deployed with tsDeploy - TypeScript Infrastructure as Code</p>
    </div>
</body>
</html>`;

          await ctx.os!.writeFile('/var/www/html/index.html', htmlContent);
          ctx.logger.success('Test page created');
        }
      })
    ]
  }));

  // Stage 4: Verify Deployment
  pipeline.addStage(new Stage({
    name: 'verify',
    tasks: [
      new Task({
        name: 'check-nginx',
        execute: async (ctx) => {
          ctx.logger.info('Verifying nginx is running...');
          const isRunning = await ctx.os!.isServiceRunning('nginx');
          if (!isRunning) {
            throw new Error('Nginx is not running');
          }
          ctx.logger.success('Nginx is running');
        }
      }),

      new Task({
        name: 'get-system-info',
        execute: async (ctx) => {
          ctx.logger.info('Gathering system information...');
          const osVersion = await ctx.os!.getOSVersion();
          const hostname = await ctx.os!.getHostname();
          const uptime = await ctx.os!.getUptime();
          
          ctx.logger.info(`OS: ${osVersion}`);
          ctx.logger.info(`Hostname: ${hostname}`);
          ctx.logger.info(`Uptime: ${uptime}`);
        }
      })
    ]
  }));

  // Execute the pipeline
  try {
    await pipeline.execute();
    
    console.log('\n' + '='.repeat(60));
    console.log('✅ Deployment completed successfully!');
    console.log('='.repeat(60));
    console.log(`\n📦 VM Name: ${vmConfig.name}`);
    console.log(`🔗 SSH: ssh -p ${vmConfig.sshPort} ubuntu@localhost`);
    console.log(`🌐 Web: http://localhost:${vmConfig.httpPort}`);
    console.log('\nTo stop the VM:');
    console.log(`  VBoxManage controlvm ${vmConfig.name} poweroff`);
    console.log('\nTo delete the VM:');
    console.log(`  VBoxManage unregistervm ${vmConfig.name} --delete`);
    console.log('='.repeat(60) + '\n');
    
  } catch (error) {
    console.error('\n❌ Deployment failed:', error);
    process.exit(1);
  } finally {
    // Cleanup: disconnect SSH
    if (ctx.ssh?.isConnected()) {
      await ctx.ssh.disconnect();
    }
  }
}

// Run the deployment
main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
