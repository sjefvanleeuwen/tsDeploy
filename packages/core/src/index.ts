// Core
export { DeploymentPipeline } from './core/Pipeline';
export { DeploymentPipeline as Pipeline } from './core/Pipeline';
export { Stage } from './core/Stage';
export { Task, TaskContext } from './core/Task';
export type { PipelineConfig } from './core/Pipeline';
export type { StageConfig } from './core/Stage';
export type { TaskConfig } from './core/Task';

// Providers
export { WSLProvider, WSLInstance } from './providers/WSLProvider';
export type { WSLInstanceConfig, WSLProviderConfig } from './providers/WSLProvider';

// VM Management
export { VirtualBoxManager } from './vm/VirtualBoxManager';
export type {
  VMConfig,
  NetworkAdapterConfig,
  PortForwardRule,
  HostOnlyNetworkConfig,
  VMStartOptions
} from './vm/VirtualBoxManager';

// Remote Execution
export { SSHClient } from './remote/SSHClient';
export type {
  SSHConfig,
  ExecuteOptions,
  ExecuteResult
} from './remote/SSHClient';

// OS Adapters
export { UbuntuAdapter } from './os/UbuntuAdapter';
export type { UserConfig } from './os/UbuntuAdapter';

// Services
export { WebService } from './services/WebService';
export type { WebServiceConfig, Runtime, DeploymentResult } from './services/WebService';

// Service Discovery
export type { 
  IServiceDiscovery, 
  ServiceEndpoint, 
  ServiceInstance, 
  ServiceDiscoveryConfig 
} from './discovery/ServiceDiscovery';
export { InMemoryServiceDiscovery } from './discovery/InMemoryServiceDiscovery';
export { IngressGateway } from './discovery/IngressGateway';
export type { IngressConfig, IngressRoute } from './discovery/IngressGateway';

// Utilities
export { Logger } from './utils/Logger';
