/**
 * Service Discovery Abstraction
 * 
 * Enables service-to-service communication without hardcoded ports.
 * Services register themselves and can be discovered by name.
 */

export interface ServiceEndpoint {
  serviceName: string;
  nodeName: string;
  ip: string;
  port: number;
  protocol: 'http' | 'https';
  healthCheckPath?: string;
  metadata?: Record<string, string>;
}

export interface ServiceInstance {
  id: string;
  endpoint: ServiceEndpoint;
  status: 'healthy' | 'unhealthy' | 'unknown';
  lastHealthCheck?: Date;
}

export interface ServiceDiscoveryConfig {
  healthCheckInterval?: number; // ms
  healthCheckTimeout?: number; // ms
}

/**
 * Service Discovery Interface
 * 
 * Implement this interface for different service discovery backends:
 * - InMemoryServiceDiscovery (current)
 * - ConsulServiceDiscovery (future)
 * - EtcdServiceDiscovery (future)
 * - KubernetesServiceDiscovery (future)
 */
export interface IServiceDiscovery {
  /**
   * Register a service endpoint
   */
  register(endpoint: ServiceEndpoint): Promise<string>;
  
  /**
   * Unregister a service endpoint
   */
  unregister(instanceId: string): Promise<void>;
  
  /**
   * Discover all instances of a service by name
   */
  discover(serviceName: string): Promise<ServiceInstance[]>;
  
  /**
   * Get a single healthy instance (load balancing)
   */
  getInstance(serviceName: string): Promise<ServiceInstance | null>;
  
  /**
   * List all registered services
   */
  listServices(): Promise<string[]>;
  
  /**
   * Get all instances across all services
   */
  listAllInstances(): Promise<ServiceInstance[]>;
  
  /**
   * Update health status
   */
  updateHealth(instanceId: string, status: 'healthy' | 'unhealthy'): Promise<void>;
  
  /**
   * Start health checking (if supported)
   */
  startHealthChecks?(): void;
  
  /**
   * Stop health checking
   */
  stopHealthChecks?(): void;
}
