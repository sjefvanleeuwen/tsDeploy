# WSL2 Multi-Node Deployment with tsDeploy

## Overview

Yes! You can deploy to **multiple WSL2 instances** as lightweight "nodes" instead of VirtualBox VMs. This is **faster, lighter, and fully automated** through tsDeploy.

## Architecture

```
Windows Host
├── WSL2 Instance 1 (web-node-1)    - Ubuntu 22.04
├── WSL2 Instance 2 (web-node-2)    - Ubuntu 22.04
├── WSL2 Instance 3 (db-node-1)     - Ubuntu 22.04
└── WSL2 Instance N (app-node-N)    - Ubuntu 22.04

Each instance:
- Isolated filesystem
- Own IP address
- SSH accessible
- Full Ubuntu environment
- Managed by tsDeploy
```

## Why WSL2 Over VirtualBox?

| Feature | WSL2 | VirtualBox |
|---------|------|------------|
| **Boot time** | 1-2 seconds | 30-60 seconds |
| **Memory overhead** | ~20MB | ~500MB+ |
| **Disk space** | Sparse, grows as needed | Pre-allocated |
| **Performance** | Near-native | Virtualized |
| **Networking** | Automatic | Manual setup |
| **Management** | `wsl` command | VBoxManage |
| **Ideal for** | Dev/Test clusters | Production simulation |

## Setup: Automated WSL Provider

### 1. WSL Provider Implementation

The complete `WSLProvider` implementation is in `packages/core/src/providers/WSLProvider.ts`.

**Key Features:**
- Automated WSL instance creation and management
- Cluster provisioning (multiple nodes)
- SSH connection management
- Docker installation and container deployment
- Full imperative TypeScript API

### 2. Usage Example: Simple Cluster Setup

**File: `examples/wsl-cluster-setup.ts`**

```typescript
import { WSLProvider } from '@tsdeploy/core';
import { promisify } from 'util';
import { SSHClient } from '../remote/SSHClient';

const execFileAsync = promisify(execFile);

export interface WSLInstanceConfig {
  name: string;
  distribution?: string; // Default: Ubuntu-22.04
  memory?: number; // MB
  processors?: number;
}

export class WSLProvider {
  private instances: Map<string, WSLInstance> = new Map();

  async createInstance(config: WSLInstanceConfig): Promise<WSLInstance> {
    const instance = new WSLInstance({
      name: config.name,
      distribution: config.distribution || 'Ubuntu-22.04',
      memory: config.memory || 2048,
      processors: config.processors || 2
    });

    await instance.create();
    this.instances.set(config.name, instance);
    
    return instance;
  }

  async deleteInstance(name: string): Promise<void> {
    const instance = this.instances.get(name);
    if (instance) {
      await instance.delete();
      this.instances.delete(name);
    }
  }

  async listInstances(): Promise<string[]> {
    const { stdout } = await execFileAsync('wsl', ['--list', '--quiet']);
    return stdout
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0);
  }

  async getInstance(name: string): Promise<WSLInstance | undefined> {
    return this.instances.get(name);
  }

  async stopAll(): Promise<void> {
    await execFileAsync('wsl', ['--shutdown']);
  }
}

export class WSLInstance {
  public name: string;
  public distribution: string;
  public memory: number;
  public processors: number;
  private ssh?: SSHClient;

  constructor(config: WSLInstanceConfig & { distribution: string }) {
    this.name = config.name;
    this.distribution = config.distribution;
    this.memory = config.memory || 2048;
    this.processors = config.processors || 2;
  }

  async create(): Promise<void> {
    // Check if already exists
    const exists = await this.exists();
    if (exists) {
      throw new Error(`WSL instance ${this.name} already exists`);
    }

    // Import base Ubuntu image
    const baseDistro = 'Ubuntu-22.04';
    const installPath = `C:\\WSL\\${this.name}`;

    // Export base image and import as new instance
    const tempExport = `C:\\WSL\\temp-${Date.now()}.tar`;
    
    try {
      await execFileAsync('wsl', ['--export', baseDistro, tempExport]);
      await execFileAsync('wsl', ['--import', this.name, installPath, tempExport]);
      
      // Configure instance
      await this.configure();
    } finally {
      // Cleanup temp file
      try {
        const fs = await import('fs/promises');
        await fs.unlink(tempExport);
      } catch {}
    }
  }

  private async configure(): Promise<void> {
    // Set memory and CPU limits
    const wslConfigPath = `C:\\WSL\\${this.name}\\.wslconfig`;
    const config = `
[wsl2]
memory=${this.memory}MB
processors=${this.processors}
`;
    
    const fs = await import('fs/promises');
    await fs.writeFile(wslConfigPath, config);

    // Start instance and configure SSH
    await this.start();
    
    // Install and configure SSH inside WSL
    await this.execute(`
      apt-get update
      apt-get install -y openssh-server
      systemctl enable ssh
      systemctl start ssh
      
      # Allow password auth for initial setup
      sed -i 's/PasswordAuthentication no/PasswordAuthentication yes/' /etc/ssh/sshd_config
      systemctl restart ssh
    `, { sudo: true });
  }

  async start(): Promise<void> {
    await execFileAsync('wsl', ['--distribution', this.name, '--', 'echo', 'started']);
  }

  async stop(): Promise<void> {
    await execFileAsync('wsl', ['--terminate', this.name]);
  }

  async delete(): Promise<void> {
    await execFileAsync('wsl', ['--unregister', this.name]);
  }

  async exists(): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync('wsl', ['--list', '--quiet']);
      return stdout.includes(this.name);
    } catch {
      return false;
    }
  }

  async execute(command: string, options: { sudo?: boolean } = {}): Promise<{ stdout: string; stderr: string }> {
    const cmd = options.sudo ? `sudo bash -c "${command}"` : command;
    return execFileAsync('wsl', ['--distribution', this.name, '--', 'bash', '-c', cmd]);
  }

  async getIP(): Promise<string> {
    const { stdout } = await this.execute("ip addr show eth0 | grep 'inet ' | awk '{print $2}' | cut -d/ -f1");
    return stdout.trim();
  }

  async getSSHClient(): Promise<SSHClient> {
    if (!this.ssh) {
      const ip = await this.getIP();
      this.ssh = new SSHClient({
        host: ip,
        port: 22,
        username: 'root',
        password: 'root' // Change in production
      });
      await this.ssh.connect();
    }
    return this.ssh;
  }

  async isRunning(): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync('wsl', ['--list', '--running']);
      return stdout.includes(this.name);
    } catch {
      return false;
    }
  }
}
```

### 3. Advanced Example: Full Deployment Pipeline

**File: `examples/wsl-multi-node-deploy.ts`**

See the complete example that shows:
- Creating web nodes + database node
- Installing Docker on all nodes
- Deploying Nginx web servers
- Deploying PostgreSQL database
- Service verification

### 4. PowerShell Helper (Optional)

For users who prefer scripts, there's also `provisioning/setup-wsl-cluster.ps1`:

```powershell
param(
    [int]$NodeCount = 3,
    [string]$NodePrefix = "node",
    [int]$Memory = 2048,
    [int]$CPUs = 2
)

Write-Host "Setting up WSL2 cluster with $NodeCount nodes..." -ForegroundColor Green

# Ensure WSL2 is installed
$wslVersion = wsl --version 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "Installing WSL2..." -ForegroundColor Yellow
    wsl --install --no-distribution
    Write-Host "Please restart your computer and run this script again." -ForegroundColor Red
    exit
}

# Install Ubuntu 22.04 as base if not exists
$distributions = wsl --list --quiet
if ($distributions -notmatch "Ubuntu-22.04") {
    Write-Host "Installing Ubuntu 22.04 as base distribution..." -ForegroundColor Yellow
    wsl --install Ubuntu-22.04
}

# Create cluster directory
$clusterDir = "C:\WSL\cluster"
New-Item -ItemType Directory -Force -Path $clusterDir | Out-Null

# Export base Ubuntu
$baseExport = "$clusterDir\ubuntu-base.tar"
if (-not (Test-Path $baseExport)) {
    Write-Host "Exporting base Ubuntu image..." -ForegroundColor Yellow
    wsl --export Ubuntu-22.04 $baseExport
}

# Create nodes
for ($i = 1; $i -le $NodeCount; $i++) {
    $nodeName = "$NodePrefix-$i"
    $nodePath = "$clusterDir\$nodeName"
    
    Write-Host "Creating $nodeName..." -ForegroundColor Cyan
    
    # Check if exists
    if ($distributions -match $nodeName) {
        Write-Host "  → $nodeName already exists, skipping..." -ForegroundColor Yellow
        continue
    }
    
    # Import as new instance
    wsl --import $nodeName $nodePath $baseExport
    
    # Configure node
    Write-Host "  → Configuring $nodeName..." -ForegroundColor Cyan
    
    # Create .wslconfig for this instance
    $wslConfig = @"
[wsl2]
memory=${Memory}MB
processors=${CPUs}
swap=0
localhostForwarding=true
"@
    
    # Install SSH and basic tools
    wsl --distribution $nodeName -- bash -c @"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y openssh-server curl wget git vim net-tools iproute2
systemctl enable ssh
mkdir -p /run/sshd
/usr/sbin/sshd

# Set root password
echo 'root:tsdeploy' | chpasswd

# Allow root SSH login
sed -i 's/#PermitRootLogin prohibit-password/PermitRootLogin yes/' /etc/ssh/sshd_config
sed -i 's/PasswordAuthentication no/PasswordAuthentication yes/' /etc/ssh/sshd_config

# Restart SSH
pkill sshd
/usr/sbin/sshd

echo 'Node $nodeName configured'
"@
    
    Write-Host "  ✓ $nodeName ready" -ForegroundColor Green
}

# Get node IPs
Write-Host "`nCluster Information:" -ForegroundColor Green
Write-Host "===================" -ForegroundColor Green

for ($i = 1; $i -le $NodeCount; $i++) {
    $nodeName = "$NodePrefix-$i"
    $ip = wsl --distribution $nodeName -- hostname -I | ForEach-Object { $_.Trim() }
    Write-Host "$nodeName : $ip (ssh root@$ip)" -ForegroundColor Cyan
}

Write-Host @"

✓ Cluster ready with $NodeCount nodes
✓ SSH access: root@<node-ip> (password: tsdeploy)
✓ Memory per node: ${Memory}MB
✓ CPUs per node: ${CPUs}

Management commands:
  List nodes:    wsl --list
  Stop all:      wsl --shutdown
  Delete node:   wsl --unregister $NodePrefix-1
  
Next: Deploy with tsDeploy
"@ -ForegroundColor Green
```



## Usage

### Quick Start: Imperative TypeScript

```bash
# 1. Build the project
npm run build

# 2. Setup WSL cluster (TypeScript)
node dist/examples/wsl-cluster-setup.js

# 3. Or full deployment pipeline
node dist/examples/wsl-multi-node-deploy.js
```

### Alternative: PowerShell Script

```powershell
.\provisioning\setup-wsl-cluster.ps1 -NodeCount 5 -Memory 2048 -CPUs 2
```

### Advantages

✅ **Instant provisioning** - No ISO, no PXE boot, WSL boots in seconds  
✅ **Lightweight** - Run 10+ nodes on 16GB RAM  
✅ **Networking included** - Automatic IP assignment  
✅ **SSH built-in** - Direct SSH access to each node  
✅ **Docker ready** - Perfect for container workloads  
✅ **Snapshots/Cloning** - Export/import instances easily  
✅ **Windows integration** - Access from PowerShell/VS Code

### Limitations

⚠️ **Not real VMs** - Shared kernel with host  
⚠️ **Network isolation** - All nodes share Windows network stack  
⚠️ **No PXE boot** - Can't test bare-metal workflows  
⚠️ **Windows only** - Requires WSL2 on Windows 10/11

## When to Use What?

| Use Case | Use WSL2 | Use VirtualBox + PXE |
|----------|----------|----------------------|
| Local dev/test | ✅ | ❌ |
| Multi-node testing | ✅ | ⚠️ |
| Learning clusters | ✅ | ❌ |
| Bare-metal simulation | ❌ | ✅ |
| Production testing | ❌ | ✅ |
| CI/CD pipelines | ✅ | ❌ |

## Result

**You get BOTH options:**
- **WSL2 Provider** - Fast, lightweight, perfect for dev/test
- **PXE Boot** - Real bare-metal provisioning, production-ready

tsDeploy can orchestrate either or both! 🚀
