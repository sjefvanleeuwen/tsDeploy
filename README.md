# tsDeploy - TypeScript Deployment System

High-level infrastructure-as-code deployment system for deploying TypeScript/JavaScript applications to WSL2 Ubuntu instances with cloud-provider-style abstractions.

## Overview

tsDeploy provides high-level deployment abstractions without containers:
- **WebService Abstraction**: Deploy APIs with simple declarative configuration
- **Service Discovery**: No hardcoded ports - services discover each other by name
- **Ingress Gateway**: Route external traffic to services via simple path-based routing
- **WSL2 Provider**: Automatic provisioning of Ubuntu instances on Windows
- **Multi-Runtime Support**: Bun, Node.js, and Deno runtime support
- **Multi-Service Deployments**: Run multiple services on shared infrastructure
- **Infrastructure as Code**: Define everything in TypeScript
- **Zero Scripts**: Pure imperative TypeScript API, no shell scripts or YAML

## Architecture

```mermaid
graph TB
    subgraph "High-Level Service Abstractions"
        WS[WebService]
        WS --> |Auto-installs runtime| RT[Bun/Node/Deno]
        WS --> |Deploys to /app| CODE[Application Code]
        WS --> |Creates systemd| SVC[Service Management]
        WS --> |Verifies| HC[Health Checks]
        WS --> |Manages| REP[Multiple Replicas]
    end
    
    subgraph "Pluggable Provider Layer"
        PROV[Provider Interface]
        WSL[WSLProvider<br/>Windows WSL2]
        VM[VirtualBoxProvider<br/>Future]
        CLOUD[CloudProvider<br/>Future]
        
        PROV --> WSL
        PROV -.-> VM
        PROV -.-> CLOUD
    end
    
    subgraph "WSL2 Provider Implementation"
        WSL --> DL[Auto-download Ubuntu rootfs<br/>with progress bar]
        WSL --> IMP[wsl --import<br/>Create instances]
        WSL --> SSH[Configure SSH<br/>& networking]
        WSL --> LC[Lifecycle management]
    end
    
    subgraph "Ubuntu Instances"
        INST1[Ubuntu 24.04 Instance]
        INST2[Ubuntu 24.04 Instance]
        INST3[Ubuntu 24.04 Instance]
        
        INST1 --> SVCS1[Multiple Services<br/>systemd units]
        INST2 --> SVCS2[Multiple Services<br/>systemd units]
        INST3 --> SVCS3[Multiple Services<br/>systemd units]
    end
    
    WS --> PROV
    WSL --> INST1
    WSL --> INST2
    WSL --> INST3
```

**Current Implementation**: WSL2 Provider for Windows  
**Pluggable Design**: Architecture supports future providers (VirtualBox, KVM, Docker, Cloud VMs)

## Key Features

### 1. WebService Abstraction
Deploy APIs with a simple, high-level abstraction:
```typescript
const webService = new WebService({
  name: 'my-api',
  runtime: 'bun',
  // No port specified - automatically assigned!
  sourceDir: './my-api',
  replicas: 2,
  serviceDiscovery: discovery,
  healthCheckPath: '/health',
});

await webService.deploy(wslProvider);
```

WebService automatically handles:
- **Port Assignment**: Ports auto-assigned (3000, 3001, 3002...) - no manual configuration
- **Service Registration**: Registers with service discovery for name-based routing
- **Runtime Installation**: Installs Bun, Node.js, or Deno with dependencies
- **Code Deployment**: Copies your source code to `/app` on each node
- **Systemd Services**: Creates and starts systemd service with auto-restart
- **Health Checks**: Verifies all replicas are healthy and updates discovery
- **Multiple Runtimes**: Switch between Bun, Node, or Deno via configuration

### 2. Service Discovery & Multi-Service Deployments
Services discover each other by name - no hardcoded IPs or ports:
```typescript
// Initialize service discovery
const discovery = new InMemoryServiceDiscovery();

// Create cluster nodes
const node1 = await wslProvider.createInstance({ name: 'node-1', memory: 4096 });
const node2 = await wslProvider.createInstance({ name: 'node-2', memory: 4096 });
const nodes = [node1, node2];

// Deploy services - ports auto-assigned, registered in discovery
await apiService.deploy(nodes);       // Auto: port 3000, registered as 'api-service'
await authService.deploy(nodes);      // Auto: port 3001, registered as 'auth-service'
await analyticsService.deploy(nodes); // Auto: port 3002, registered as 'analytics-service'

// Services communicate by name, not IP:port
// Example: GET http://auth-service/validate
//          GET http://analytics-service/metrics
```

Each node runs all services with isolated systemd services and auto-assigned unique ports.

### 3. Ingress Gateway
Single entry point for external traffic with path-based routing to services:
```typescript
const ingress = new IngressGateway(
  {
    port: 8080,
    routes: [
      { path: '/api', service: 'api-service', stripPrefix: true },
      { path: '/auth', service: 'auth-service', stripPrefix: true },
      { path: '/analytics', service: 'analytics-service', stripPrefix: true },
    ],
  },
  discovery
);

await ingress.start();

// Access services via gateway:
// http://localhost:8080/api/users       → api-service
// http://localhost:8080/auth/login      → auth-service
// http://localhost:8080/analytics/stats → analytics-service
```

**Features**:
- Path-based routing to services by name
- Load balancing across healthy instances
- No need to know internal IPs or ports
- Automatic service discovery integration
- Prefix stripping and path rewriting

### 4. Pluggable Provider System
Current implementation uses WSL2 Provider, but architecture is designed for multiple providers:

**WSL2 Provider** (Current):
- **Auto-Download**: Downloads Ubuntu 24.04 rootfs with progress bar (369 MB)
- **Instance Creation**: Creates WSL2 instances via `wsl --import`
- **SSH Configuration**: Configures SSH server and networking automatically
- **Cluster Management**: Create and manage clusters of Ubuntu instances
- **No Manual Setup**: Everything automated in TypeScript

**Future Providers**:
- VirtualBox/VMware for cross-platform VMs
- Docker/Podman for containerized deployments
- Cloud VMs for production deployments
- KVM/QEMU for Linux hosts
- Hyper-V for Windows Server

### 5. Pure TypeScript API
No shell scripts, no YAML - just TypeScript:
```typescript
// Initialize service discovery
const discovery = new InMemoryServiceDiscovery();
discovery.startHealthChecks();

// Initialize provider
const wslProvider = new WSLProvider({
  clusterDir: 'C:\\WSL\\my-cluster',
});

await wslProvider.initialize();

// Deploy service (port auto-assigned!)
const webService = new WebService({
  name: 'hello-api',
  runtime: 'bun',
  // No port needed - automatically assigned
  sourceDir: './hello-api',
  replicas: 3,
  serviceDiscovery: discovery,
});

const result = await webService.deploy(wslProvider);
await webService.verify();

// Access by name, not IP:port
const instance = await discovery.getInstance('hello-api');
```

## Quick Start

### Prerequisites
- Windows 11 with WSL2 enabled
- Node.js 18+
- TypeScript 5.x

### Installation

```bash
# Clone repository
git clone https://github.com/sjefvanleeuwen/tsDeploy
cd tsDeploy

# Install dependencies
npm install

# Build
npm run build

# Run tests
npm test
```

### Project Structure

```
tsDeploy/
├── packages/core/
│   └── src/
│       ├── providers/
│       │   └── WSLProvider.ts       # WSL2 instance management
│       ├── services/
│       │   └── WebService.ts        # High-level service abstraction
│       ├── remote/
│       │   └── SSHClient.ts         # SSH execution
│       ├── os/
│       │   └── UbuntuAdapter.ts     # Ubuntu operations
│       └── utils/
│           └── Logger.ts            # Logging utilities
├── examples/
│   ├── hello-api/                   # Sample Bun API
│   ├── e2e-api-deployment.ts       # Single API deployment
│   └── e2e-multi-service.ts        # Multi-service deployment
└── tests/
    └── unit/
```

## Usage Examples

### Example 1: Deploy Single API with Service Discovery

```typescript
import { 
  WSLProvider, 
  WebService, 
  InMemoryServiceDiscovery,
  IngressGateway 
} from '@tsdeploy/core';
import { join } from 'path';

async function deployAPI() {
  // Initialize service discovery
  const discovery = new InMemoryServiceDiscovery();
  discovery.startHealthChecks();

  // Initialize WSL Provider
  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\my-cluster',
  });
  
  await wslProvider.initialize();

  // Define and deploy WebService (no port needed!)
  const webService = new WebService({
    name: 'hello-api',
    runtime: 'bun',
    // Port automatically assigned (e.g., 3000)
    sourceDir: join(__dirname, 'hello-api'),
    entrypoint: 'index.ts',
    replicas: 2,
    serviceDiscovery: discovery,
    environment: {
      NODE_ENV: 'production',
    },
    healthCheckPath: '/health',
    autoRestart: true,
  });
  
  // Deploy creates nodes, installs runtime, deploys code, registers in discovery
  const result = await webService.deploy(wslProvider);
  
  console.log(`Deployed ${result.service} to ${result.nodes.length} nodes`);
  
  // Verify health
  await webService.verify();
  
  // Access via service discovery (no hardcoded IPs!)
  const instance = await discovery.getInstance('hello-api');
  console.log(`Service available at: ${instance.endpoint.ip}:${instance.endpoint.port}`);
  
  // Optional: Create ingress gateway for external access
  const ingress = new IngressGateway(
    {
      port: 8080,
      routes: [{ path: '/api', service: 'hello-api', stripPrefix: true }],
    },
    discovery
  );
  
  await ingress.start();
  console.log('Access via: http://localhost:8080/api');
}

deployAPI();
```

### Example 2: Deploy Multiple Services with Ingress Gateway

```typescript
import { 
  WSLProvider, 
  WebService, 
  InMemoryServiceDiscovery,
  IngressGateway 
} from '@tsdeploy/core';
import { join } from 'path';

async function deployMultiService() {
  // Initialize service discovery
  const discovery = new InMemoryServiceDiscovery();
  discovery.startHealthChecks();

  const wslProvider = new WSLProvider({
    clusterDir: 'C:\\WSL\\tsdeploy-cluster',
  });
  
  await wslProvider.initialize();

  // Create cluster nodes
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

  // Deploy services - ports auto-assigned!
  const helloApi = new WebService({
    name: 'hello-api',
    runtime: 'bun',
    sourceDir: join(__dirname, 'hello-api'),
    serviceDiscovery: discovery,
    healthCheckPath: '/health',
  });
  
  await helloApi.deploy(nodes);

  const analyticsApi = new WebService({
    name: 'analytics-api',
    runtime: 'bun',
    sourceDir: join(__dirname, 'analytics-api'),
    serviceDiscovery: discovery,
    healthCheckPath: '/health',
  });
  
  await analyticsApi.deploy(nodes);

  const authApi = new WebService({
    name: 'auth-api',
    runtime: 'bun',
    sourceDir: join(__dirname, 'auth-api'),
    serviceDiscovery: discovery,
    healthCheckPath: '/health',
  });
  
  await authApi.deploy(nodes);

  // Verify all services
  await helloApi.verify();
  await analyticsApi.verify();
  await authApi.verify();

  // Create ingress gateway
  const ingress = new IngressGateway(
    {
      port: 8080,
      routes: [
        { path: '/api', service: 'hello-api', stripPrefix: true },
        { path: '/analytics', service: 'analytics-api', stripPrefix: true },
        { path: '/auth', service: 'auth-api', stripPrefix: true },
      ],
    },
    discovery
  );
  
  await ingress.start();

  console.log('All services deployed successfully!');
  console.log(`Cluster: ${nodes.length} nodes`);
  console.log(`Services: 3`);
  console.log(`Total instances: ${3 * nodes.length}`);
  console.log('\nAccess via ingress gateway:');
  console.log('  http://localhost:8080/api');
  console.log('  http://localhost:8080/analytics');
  console.log('  http://localhost:8080/auth');
}

deployMultiService();
```

### Example 3: Creating Your API

Create a simple Bun API:

```typescript
// hello-api/index.ts
const PORT = process.env.PORT || 3000;
const NODE_NAME = process.env.NODE_NAME || 'unknown';
const SERVICE_NAME = process.env.SERVICE_NAME || 'api';

const server = Bun.serve({
  port: PORT,
  fetch(req) {
    const url = new URL(req.url);

    // Health check endpoint
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({
        status: 'healthy',
        timestamp: new Date().toISOString(),
      }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // Info endpoint
    if (url.pathname === '/') {
      return new Response(JSON.stringify({
        service: SERVICE_NAME,
        node: NODE_NAME,
        version: '1.0.0',
        uptime: process.uptime(),
        memory: process.memoryUsage(),
      }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('Not Found', { status: 404 });
  },
});

console.log(`${SERVICE_NAME} listening on http://localhost:${PORT}`);
```

```json
// hello-api/package.json
{
  "name": "hello-api",
  "version": "1.0.0",
  "type": "module",
  "dependencies": {}
}
```

## WebService API

### Configuration Options

```typescript
interface WebServiceConfig {
  name: string;              // Service name (used for systemd service)
  runtime: 'bun' | 'node' | 'deno';  // Runtime to use
  port?: number;             // Port (optional - auto-assigned if not specified)
  sourceDir: string;         // Local directory with your code
  entrypoint?: string;       // Entry file (default: 'index.ts')
  replicas?: number;         // Number of new nodes to create (default: 1)
  nodes?: WSLInstance[];     // Deploy to existing nodes instead
  serviceDiscovery?: IServiceDiscovery;  // Register with service discovery
  environment?: Record<string, string>;  // Environment variables
  healthCheckPath?: string;  // Health check endpoint (default: '/health')
  autoRestart?: boolean;     // Auto-restart on failure (default: true)
}
```

### Methods

```typescript
// Deploy service
const result = await webService.deploy(wslProvider);
// or
const result = await webService.deploy([node1, node2]);

// Verify health checks
await webService.verify();

// Get service info
const info = await webService.getInfo();
// Returns: Array<{ nodeName: string, ip: string, url: string, status: string }>

// Stop service on all nodes
await webService.stop();

// Restart service on all nodes
await webService.restart();

// Get logs from all nodes
const logs = await webService.getLogs(50);  // Last 50 lines

// Get deployed nodes
const nodes = webService.getDeployedNodes();
```

## WSLProvider API

### Configuration Options

```typescript
interface WSLProviderConfig {
  clusterDir?: string;       // Directory for WSL instances (default: 'C:\\WSL\\cluster')
  baseDistribution?: string; // Ubuntu version (default: 'Ubuntu-22.04')
  logger?: Logger;           // Custom logger instance
}
```

### Methods

```typescript
// Initialize provider (downloads Ubuntu if needed)
await wslProvider.initialize();

// Create single instance
const instance = await wslProvider.createInstance({
  name: 'my-node',
  memory: 2048,      // MB
  processors: 2,
});

// Create cluster
const cluster = await wslProvider.createCluster({
  name: 'my-cluster',
  nodeCount: 3,
  memory: 4096,
  processors: 2,
});

// List instances
const instances = await wslProvider.listInstances();

// Get instance by name
const instance = await wslProvider.getInstance('my-node');

// Execute command on instance
const result = await instance.execute('ls -la /app');

// Get instance IP
const ip = await instance.getIP();
```

## Running Examples

### E2E Single API Deployment

```bash
npx tsx examples/e2e-api-deployment.ts
```

This creates 2 Ubuntu nodes and deploys a Bun API to each with auto-assigned ports.

### E2E Multi-Service Deployment

```bash
npx tsx examples/e2e-multi-service.ts
```

This creates 2 Ubuntu nodes and deploys 3 different services to each node (6 total service instances) with auto-assigned ports.

### E2E Service Discovery & Ingress Gateway

```bash
npx tsx examples/e2e-service-discovery.ts
```

This demonstrates:
- 3 services deployed to 2 nodes (6 instances)
- Services register with in-memory service discovery
- Ingress gateway routes traffic by path:
  - `http://localhost:8080/api` → hello-api
  - `http://localhost:8080/analytics` → analytics-api
  - `http://localhost:8080/auth` → auth-api
- No hardcoded IPs or ports - everything discovered dynamically
- Automated health checking and load balancing

## Testing

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Watch mode
npm run test:watch
```

Test suite includes:
- 76 passing unit tests
- WSLProvider tests
- UbuntuAdapter tests
- Pipeline/Stage/Task tests
- SSHClient tests

## Cleanup

To remove WSL instances:

```bash
# List WSL instances
wsl --list --verbose

# Terminate instance
wsl --terminate <instance-name>

# Unregister (delete) instance
wsl --unregister <instance-name>
```

Or use PowerShell:

```powershell
# Terminate and unregister
wsl --terminate hello-api-1
wsl --unregister hello-api-1
```

## Roadmap

### Current Features
- ✅ WSL2 Provider with auto-provisioning
- ✅ WebService abstraction for APIs
- ✅ Service discovery with pluggable backends
- ✅ Ingress gateway with path-based routing
- ✅ Auto-assigned ports (no manual configuration)
- ✅ Health checks and automated monitoring
- ✅ Round-robin load balancing
- ✅ Bun/Node/Deno runtime support
- ✅ Multi-service deployments
- ✅ Progress bars for downloads
- ✅ Pure TypeScript API (no scripts)

### Planned Features
- 🔄 Additional service discovery backends (Consul, etcd)
- 🔄 Container support (Docker/Podman)
- 🔄 Auto-scaling based on metrics
- 🔄 Blue-green deployments
- 🔄 Database service abstractions
- 🔄 Secrets management
- 🔄 Monitoring and metrics dashboard
- 🔄 CLI tool for deployments
- 🔄 TLS/HTTPS support in ingress

## Contributing

Contributions welcome! Please read our contributing guidelines and submit pull requests.

## License

MIT License - see LICENSE file for details

## Acknowledgments

- Built with TypeScript 5.x
- Uses Turborepo for monorepo management
- Powered by WSL2 for Linux instances on Windows
- Designed for cloud-native deployment patterns
