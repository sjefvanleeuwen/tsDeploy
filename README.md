# tsDeploy - TypeScript Deployment Pipeline

A flexible, infrastructure-as-code deployment pipeline built with TypeScript for deploying applications to virtual machines with pluggable operating system support.

## Overview

tsDeploy is a deployment automation system that enables:
- **Infrastructure as Code (IaC)**: Define your infrastructure in TypeScript
- **Ubuntu Linux Support**: Focused implementation for Ubuntu 20.04/22.04 LTS
- **Virtual Network Configuration**: Setup and manage VM networks, interfaces, bridges
- **Secure Remote Execution**: Managed root/sudo access via SSH
- **Pipeline-Based Deployment**: Define stages, tasks, and dependencies
- **VirtualBox Testing**: Start with VirtualBox VMs for local testing before production deployment

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   tsDeploy Core                      │
│                                                       │
│  ├─ Pipeline Engine                                  │
│  ├─ Stage Manager                                    │
│  ├─ Task Executor                                    │
│  └─ Configuration Parser                             │
└─────────────────────────────────────────────────────┘
                          │
        ┌─────────────────┼─────────────────┬──────────────────┐
        │                 │                 │                  │
        ▼                 ▼                 ▼                  ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐
│ VM Manager   │  │Ubuntu Adapter│  │  SSH/Remote  │  │  Networking │
│              │  │              │  │   Execution  │  │             │
│ • VirtualBox │  │ • APT/DPKG   │  │              │  │ • Bridges   │
│ • Bare Metal │  │ • Systemd    │  │ • Key Mgmt   │  │ • NAT       │
│ • KVM/QEMU   │  │ • UFW        │  │ • Sudo Wrap  │  │ • Host-Only │
│ • Hyper-V    │  │ • Netplan    │  │ • Command    │  │ • Routing   │
└──────────────┘  └──────────────┘  └──────────────┘  └─────────────┘
```

## Key Features

### 1. Ubuntu Linux Support
- **Package Management**: APT/DPKG integration for software installation
- **Service Management**: Systemd service control (start, stop, restart, enable)
- **Firewall Configuration**: UFW (Uncomplicated Firewall) management
- **Network Configuration**: Netplan integration for network setup
- **Versions Supported**: Ubuntu 20.04 LTS, 22.04 LTS, 24.04 LTS

### 2. VM Network Configuration
- **Network Creation**: Create and manage VM networks (VirtualBox networks, bridges)
- **Network Modes**: NAT, Bridged, Host-Only, Internal networks
- **IP Management**: Static IP assignment and DHCP configuration
- **Port Forwarding**: Configure port forwarding rules for NAT networks
- **Network Interfaces**: Configure multiple NICs per VM
- **Host Networking**: Setup network bridges on the host machine for VM connectivity

### 3. Secure Root Access
- **Privilege Escalation**: Automatic sudo wrapping for commands requiring elevated privileges
- **SSH Key Management**: Secure key-based authentication
- **Command Sanitization**: Input validation to prevent injection attacks
- **Audit Logging**: Track all privileged operations

### 4. Pipeline Definition
Define deployments as code:
```typescript
const pipeline = new DeploymentPipeline({
  name: 'web-app-deployment',
  stages: [
    {
      name: 'network',
      tasks: [
        createHostOnlyNetwork({ name: 'app-network', cidr: '192.168.56.0/24' }),
        configureDHCP({ start: '192.168.56.100', end: '192.168.56.200' }),
        setupPortForwarding({ hostPort: 8080, guestPort: 80 })
      ]
    },
    {
      name: 'provision',
      tasks: [
        createVM({ name: 'web-server-1', memory: 2048, cpus: 2 }),
        attachNetworkAdapter({ network: 'app-network', type: 'hostonly' }),
        startVM()
      ]
    },
    {
      name: 'connect',
      tasks: [
        waitForSSH({ timeout: 120 }),
        setupFirewall()
      ]
    },
    {
      name: 'configure',
      tasks: [
        installDependencies(),
        configureServices(),
        setupMonitoring()
      ]
    },
    {
      name: 'deploy',
      tasks: [
        deployApplication(),
        runMigrations(),
        healthCheck()
      ]
    }
  ]
});
```

## Build Steps

### Prerequisites
- Node.js 18+ and npm/yarn/pnpm
- TypeScript 5.x
- SSH access to target VMs
- SSH keys configured for authentication

### 1. Project Setup

```bash
# Initialize project
npm init -y

# Install dependencies
npm install typescript ts-node @types/node --save-dev
npm install ssh2 yaml chalk commander inquirer zod

# Install testing dependencies
npm install jest @types/jest ts-jest --save-dev

# Initialize TypeScript
npx tsc --init
```

### 2. Configure TypeScript

Edit `tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "**/*.test.ts"]
}
```

### 3. Project Structure

```
tsDeploy/
├── src/
│   ├── core/
│   │   ├── Pipeline.ts              # Main pipeline engine
│   │   ├── Stage.ts                 # Stage management
│   │   ├── Task.ts                  # Task execution
│   │   └── Config.ts                # Configuration handling
│   ├── os/
│   │   ├── UbuntuAdapter.ts         # Ubuntu implementation
│   │   ├── AptPackageManager.ts     # APT package management
│   │   ├── SystemdService.ts        # Systemd service control
│   │   ├── UFWFirewall.ts           # UFW firewall management
│   │   └── NetplanConfig.ts         # Netplan network config
│   ├── network/
│   │   ├── VNETManager.ts           # Virtual network management
│   │   ├── SubnetManager.ts         # Subnet creation/management
│   │   ├── SecurityGroupManager.ts  # Security group rules
│   │   ├── RouteTableManager.ts     # Route table configuration
│   │   └── NetworkInterface.ts      # NIC attachment/config
│   ├── remote/
│   │   ├── SSHClient.ts             # SSH connection management
│   │   ├── CommandExecutor.ts      # Remote command execution
│   │   ├── SudoWrapper.ts          # Privilege escalation
│   │   └── FileTransfer.ts         # SCP/SFTP operations
│   ├── vm/
│   │   ├── VMManager.ts             # VM management interface
│   │   ├── VirtualBoxManager.ts     # VirtualBox VM control
│   │   ├── BareMetalManager.ts      # Direct VM connection
│   │   ├── KVMManager.ts            # KVM/QEMU support
│   │   └── VMConfig.ts              # VM configuration
│   ├── tasks/
│   │   ├── ProvisionTask.ts         # VM provisioning
│   │   ├── ConfigureTask.ts         # System configuration
│   │   ├── DeployTask.ts            # Application deployment
│   │   └── HealthCheckTask.ts      # Post-deployment validation
│   ├── utils/
│   │   ├── Logger.ts                # Logging utilities
│   │   ├── Validator.ts             # Input validation
│   │   └── Retry.ts                 # Retry logic
│   ├── cli.ts                       # CLI interface
│   └── index.ts                     # Main entry point
├── examples/
│   ├── simple-deployment.ts         # Basic example
│   ├── multi-stage-deployment.ts   # Complex pipeline
│   └── custom-os-adapter.ts        # Custom adapter example
├── tests/
│   ├── unit/
│   └── integration/
├── docs/
│   ├── getting-started.md
│   ├── os-adapters.md
│   └── security.md
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

### 4. Implement Core Components

#### a. Ubuntu Adapter
Implements Ubuntu-specific operations:
- **Package Management**: APT commands (apt-get, apt-cache, dpkg)
- **Service Management**: Systemd control (systemctl commands)
- **User Management**: useradd, usermod, userdel with proper sudo
- **File System Operations**: File permissions, ownership, directory creation
- **Firewall Configuration**: UFW rules (allow, deny, enable, disable)
- **Network Configuration**: Netplan YAML generation and application

#### b. VM Network Manager
Manages VM network infrastructure:
- **Network Creation**: Create VirtualBox networks (NAT, Host-Only, Bridged)
- **IP Configuration**: Static IP assignment via Netplan on guest VMs
- **Port Forwarding**: Configure NAT port forwarding rules
- **Network Bridges**: Setup Linux bridges on host for VM connectivity
- **DHCP Configuration**: Configure DHCP server for Host-Only networks
- **Network Isolation**: Create isolated networks for multi-VM setups
- **VirtualBox API**: Use VBoxManage CLI for network management

#### c. SSH/Remote Execution
- Establish SSH connections using key-based auth
- Execute commands with proper error handling
- Handle sudo/root access transparently
- Stream output for real-time feedback

#### c. Pipeline Engine
- Parse deployment configuration
- Execute stages in order
- Handle dependencies between tasks
- Rollback on failure
- Parallel task execution where possible

### 5. Build Commands

```bash
# Development build
npm run build

# Watch mode for development
npm run dev

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Lint code
npm run lint

# Type check
npm run type-check
```

### 6. Package Scripts

Add to `package.json`:
```json
{
  "scripts": {
    "build": "tsc",
    "dev": "ts-node src/cli.ts",
    "start": "node dist/cli.js",
    "test": "jest",
    "test:coverage": "jest --coverage",
    "test:watch": "jest --watch",
    "lint": "eslint src --ext .ts",
    "type-check": "tsc --noEmit",
    "clean": "rm -rf dist",
    "prepublishOnly": "npm run clean && npm run build"
  }
}
```

## Usage

### Basic Deployment with VirtualBox

```typescript
import { DeploymentPipeline, UbuntuAdapter, VirtualBoxManager } from 'tsdeploy';

const vmManager = new VirtualBoxManager();

const pipeline = new DeploymentPipeline({
  name: 'my-app-deployment',
  vmManager,
  stages: [
    {
      name: 'network-setup',
      tasks: [
        {
          name: 'create-hostonly-network',
          execute: async (ctx) => {
            const network = await ctx.vm.createHostOnlyNetwork({
              name: 'vboxnet0',
              cidr: '192.168.56.1/24',
              dhcp: {
                enabled: true,
                lowerIp: '192.168.56.100',
                upperIp: '192.168.56.200'
              }
            });
            ctx.store('networkName', network.name);
          }
        },
        {
          name: 'configure-nat-forwarding',
          execute: async (ctx) => {
            // Port forwarding will be added after VM creation
            ctx.store('portForwardRules', [
              { name: 'ssh', protocol: 'tcp', hostPort: 2222, guestPort: 22 },
              { name: 'http', protocol: 'tcp', hostPort: 8080, guestPort: 80 },
              { name: 'https', protocol: 'tcp', hostPort: 8443, guestPort: 443 }
            ]);
          }
        }
      ]
    },
    {
      name: 'create-vm',
      tasks: [
        {
          name: 'create-ubuntu-vm',
          execute: async (ctx) => {
            const vm = await ctx.vm.createVM({
              name: 'web-server-1',
              osType: 'Ubuntu_64',
              memory: 2048,  // MB
              cpus: 2,
              disk: {
                size: 20480,  // MB (20GB)
                type: 'VDI'
              },
              iso: './ubuntu-22.04-server-amd64.iso'
            });
            ctx.store('vmName', vm.name);
          }
        },
        {
          name: 'configure-network-adapters',
          execute: async (ctx) => {
            const vmName = ctx.get('vmName');
            
            // Adapter 1: NAT for internet access
            await ctx.vm.configureNetworkAdapter(vmName, {
              adapter: 1,
              type: 'nat',
              enabled: true
            });
            
            // Adapter 2: Host-Only for host access
            await ctx.vm.configureNetworkAdapter(vmName, {
              adapter: 2,
              type: 'hostonly',
              network: ctx.get('networkName'),
              enabled: true
            });
          }
        },
        {
          name: 'setup-port-forwarding',
          execute: async (ctx) => {
            const vmName = ctx.get('vmName');
            const rules = ctx.get('portForwardRules');
            
            for (const rule of rules) {
              await ctx.vm.addPortForward(vmName, rule);
            }
          }
        },
        {
          name: 'start-vm',
          execute: async (ctx) => {
            const vmName = ctx.get('vmName');
            await ctx.vm.startVM(vmName, { type: 'headless' });
            ctx.logger.info('Waiting for VM to boot...');
            await ctx.sleep(30000); // Wait 30s for boot
          }
        }
      ]
    },
    {
      name: 'configure-system',
      target: {
        ssh: {
          host: 'localhost',
          port: 2222,  // NAT forwarded SSH port
          username: 'ubuntu',
          password: 'ubuntu',  // Or use SSH key after initial setup
          readyTimeout: 120000
        },
        os: new UbuntuAdapter()
      },
      tasks: [
        {
          name: 'update-system',
          execute: async (ctx) => {
            await ctx.os.updatePackages();
            await ctx.os.upgradePackages();
          }
        },
        {
          name: 'install-nginx',
          execute: async (ctx) => {
            await ctx.os.installPackage('nginx');
            await ctx.os.enableService('nginx');
            await ctx.os.startService('nginx');
          }
        },
        {
          name: 'configure-firewall',
          execute: async (ctx) => {
            await ctx.os.enableFirewall();
            await ctx.os.allowPort(22, 'tcp');
            await ctx.os.allowPort(80, 'tcp');
            await ctx.os.allowPort(443, 'tcp');
          }
        }
      ]
    },
    {
      name: 'deploy',
      tasks: [
        {
          name: 'copy-files',
          execute: async (ctx) => {
            await ctx.transfer.uploadDirectory('./dist', '/var/www/html');
          }
        },
        {
          name: 'restart-service',
          execute: async (ctx) => {
            await ctx.os.restartService('nginx');
          }
        }
      ]
    }
  ]
});

await pipeline.execute();
```

### CLI Usage

```bash
# Deploy using configuration file
tsdeploy deploy --config deploy.yaml

# Deploy to specific environment
tsdeploy deploy --env production

# Dry run (validate without executing)
tsdeploy deploy --dry-run --config deploy.yaml

# List available OS adapters
tsdeploy os list

# Validate configuration
tsdeploy validate --config deploy.yaml
```

### Configuration File (deploy.yaml)

```yaml
pipeline:
  name: web-app-deployment

vmManager:
  type: virtualbox
  vboxmanage: /usr/bin/VBoxManage  # Path to VBoxManage CLI

network:
  hostonly:
    - name: vboxnet0
      cidr: 192.168.56.1/24
      dhcp:
        enabled: true
        lowerIp: 192.168.56.100
        upperIp: 192.168.56.200
        
  portForwarding:
    - vmName: web-server-1
      adapter: 1
      rules:
        - name: ssh-1
          protocol: tcp
          hostIp: 127.0.0.1
          hostPort: 2222
          guestPort: 22
          
        - name: http-1
          protocol: tcp
          hostIp: 127.0.0.1
          hostPort: 8080
          guestPort: 80
          
        - name: https-1
          protocol: tcp
          hostIp: 127.0.0.1
          hostPort: 8443
          guestPort: 443
          
    - vmName: web-server-2
      adapter: 1
      rules:
        - name: ssh-2
          protocol: tcp
          hostIp: 127.0.0.1
          hostPort: 2223
          guestPort: 22
          
        - name: http-2
          protocol: tcp
          hostIp: 127.0.0.1
          hostPort: 8081
          guestPort: 80

vms:
  - name: web-server-1
    osType: Ubuntu_64
    memory: 2048
    cpus: 2
    disk:
      size: 20480  # MB
      type: VDI
    iso: ./ubuntu-22.04-server-amd64.iso
    
    network:
      adapter1:
        type: nat
        enabled: true
      adapter2:
        type: hostonly
        network: vboxnet0
        enabled: true
        
    ssh:
      host: localhost
      port: 2222
      username: ubuntu
      password: ubuntu
      
  - name: web-server-2
    osType: Ubuntu_64
    memory: 2048
    cpus: 2
    disk:
      size: 20480
      type: VDI
    iso: ./ubuntu-22.04-server-amd64.iso
    
    network:
      adapter1:
        type: nat
        enabled: true
      adapter2:
        type: hostonly
        network: vboxnet0
        enabled: true
        
    ssh:
      host: localhost
      port: 2223
      username: ubuntu
      password: ubuntu

stages:
  - name: network-setup
    parallel: false
    tasks:
      - name: create-hostonly-network
        type: vm.createHostOnlyNetwork
        
      - name: configure-dhcp
        type: vm.configureDHCP
  
  - name: provision-vms
    parallel: false
    tasks:
      - name: create-vms
        type: vm.createVMs
        
      - name: configure-network-adapters
        type: vm.configureNetworkAdapters
        
      - name: setup-port-forwarding
        type: vm.setupPortForwarding
        
      - name: start-vms
        type: vm.startVMs
        waitForBoot: true
        timeout: 120
        
  - name: configure-ubuntu
    parallel: true
    dependsOn: provision-vms
    tasks:
      - name: update-system
        command: apt-get update && apt-get upgrade -y
        sudo: true
        retries: 3
        
      - name: install-docker
        command: |
          curl -fsSL https://get.docker.com -o get-docker.sh
          sh get-docker.sh
          usermod -aG docker ubuntu
        sudo: true
        
      - name: configure-ufw
        command: |
          ufw --force enable
          ufw allow 22/tcp
          ufw allow 80/tcp
          ufw allow 443/tcp
        sudo: true
        
  - name: deploy
    parallel: true
    dependsOn: configure-ubuntu
    tasks:
      - name: pull-image
        command: docker pull myapp:latest
        sudo: true
        
      - name: start-container
        command: |
          docker stop myapp || true
          docker rm myapp || true
          docker run -d --name myapp -p 80:3000 myapp:latest
        sudo: true
        
      - name: health-check
        command: |
          sleep 5
          curl -f http://localhost:80/health || exit 1
        retries: 5
        retryDelay: 3
```

## Security Considerations

### Sudo/Root Access Encapsulation

The `SudoWrapper` class handles privilege escalation:

1. **Automatic Detection**: Determines which commands need sudo
2. **Password Caching**: Securely cache sudo password if needed
3. **Command Validation**: Sanitize inputs to prevent injection
4. **Timeout Handling**: Automatic timeout for hanging commands
5. **Audit Trail**: Log all privileged operations

```typescript
class SudoWrapper {
  async execute(command: string, options: ExecuteOptions): Promise<Result> {
    // Validate and sanitize command
    const sanitized = this.sanitize(command);
    
    // Check if sudo is needed
    if (this.requiresElevation(sanitized)) {
      // Wrap with sudo, handle password if needed
      return this.executeSudo(sanitized, options);
    }
    
    return this.executeNormal(sanitized, options);
  }
}
```

### Best Practices

1. **Use SSH Keys**: Never store passwords in configuration
2. **Principle of Least Privilege**: Only elevate when necessary
3. **Command Whitelisting**: Optional command whitelist for production
4. **Secrets Management**: Integrate with vault solutions (HashiCorp Vault, AWS Secrets Manager)
5. **Audit Logging**: All operations logged with timestamps and user context

## Extending tsDeploy

### Creating Multi-VM Test Environment

```typescript
import { VirtualBoxManager, NetworkConfig } from 'tsdeploy';

class MultiTierVMSetup {
  async configure(vmManager: VirtualBoxManager): Promise<void> {
    // Create isolated host-only network for internal communication
    const internalNet = await vmManager.createHostOnlyNetwork({
      name: 'vboxnet1',
      cidr: '192.168.57.1/24',
      dhcp: { enabled: false }  // We'll use static IPs
    });
    
    // Web tier VM
    const webVM = await vmManager.createVM({
      name: 'web-tier',
      osType: 'Ubuntu_64',
      memory: 2048,
      cpus: 2,
      disk: { size: 20480, type: 'VDI' }
    });
    
    // NAT for internet + Host-only for internal
    await vmManager.configureNetworkAdapter('web-tier', {
      adapter: 1,
      type: 'nat',
      enabled: true
    });
    await vmManager.configureNetworkAdapter('web-tier', {
      adapter: 2,
      type: 'hostonly',
      network: 'vboxnet1',
      enabled: true
    });
    
    // Port forwarding for web access
    await vmManager.addPortForward('web-tier', {
      name: 'ssh',
      protocol: 'tcp',
      hostPort: 2222,
      guestPort: 22
    });
    await vmManager.addPortForward('web-tier', {
      name: 'http',
      protocol: 'tcp',
      hostPort: 8080,
      guestPort: 80
    });
    
    // App tier VM
    const appVM = await vmManager.createVM({
      name: 'app-tier',
      osType: 'Ubuntu_64',
      memory: 4096,
      cpus: 4,
      disk: { size: 40960, type: 'VDI' }
    });
    
    // Internal network only
    await vmManager.configureNetworkAdapter('app-tier', {
      adapter: 1,
      type: 'intnet',
      network: 'app-internal',
      enabled: true
    });
    await vmManager.configureNetworkAdapter('app-tier', {
      adapter: 2,
      type: 'hostonly',
      network: 'vboxnet1',
      enabled: true
    });
    
    // DB tier VM
    const dbVM = await vmManager.createVM({
      name: 'db-tier',
      osType: 'Ubuntu_64',
      memory: 4096,
      cpus: 2,
      disk: { size: 51200, type: 'VDI' }  // 50GB for database
    });
    
    // Internal network only (most isolated)
    await vmManager.configureNetworkAdapter('db-tier', {
      adapter: 1,
      type: 'intnet',
      network: 'db-internal',
      enabled: true
    });
    await vmManager.configureNetworkAdapter('db-tier', {
      adapter: 2,
      type: 'hostonly',
      network: 'vboxnet1',
      enabled: true
    });
    
    // Start all VMs
    await vmManager.startVM('web-tier', { type: 'headless' });
    await vmManager.startVM('app-tier', { type: 'headless' });
    await vmManager.startVM('db-tier', { type: 'headless' });
  }
}
```

### Creating Custom Tasks

```typescript
import { Task, TaskContext } from 'tsdeploy';

class CustomDeployTask extends Task {
  async execute(ctx: TaskContext): Promise<void> {
    ctx.logger.info('Starting custom deployment...');
    
    // Your custom logic here
    await ctx.remote.execute('custom-deploy-script.sh');
    
    ctx.logger.success('Deployment complete!');
  }
  
  async rollback(ctx: TaskContext): Promise<void> {
    // Rollback logic
    await ctx.remote.execute('custom-rollback-script.sh');
  }
}
```

## Roadmap

### Phase 1 - Core Features (Current)
- [x] Core pipeline engine
- [x] Ubuntu 22.04 LTS support
- [x] VNET/VPC creation and management
- [x] Subnet and security group configuration
- [x] SSH remote execution with sudo
- [x] APT package management
- [x] Systemd service control

### Phase 2 - Enhanced Networking
- [ ] Load balancer integration (ALB, NLB)
- [ ] NAT Gateway configuration
- [ ] VPN and peering connections
- [ ] Private DNS zones
- [ ] Network ACLs
- [ ] Flow logs and monitoring

### Phase 3 - Advanced Deployment
- [ ] Docker integration
- [ ] Docker Compose orchestration
- [ ] Multi-region deployments
- [ ] Blue-green deployments
- [ ] Canary releases
- [ ] Automated rollback

### Phase 4 - Integration & Tooling
- [ ] Terraform state import/export
- [ ] Ansible playbook execution
- [ ] Web UI dashboard
- [ ] Deployment history and audit logs
- [ ] Cost estimation
- [ ] Resource tagging and management

### Future Considerations
- [ ] Kubernetes deployment support
- [ ] Additional OS support (Debian, RHEL)
- [ ] Container registry integration
- [ ] CI/CD platform plugins

## Contributing

Contributions welcome! Please read our contributing guidelines and submit pull requests to our repository.

## License

MIT License - see LICENSE file for details
