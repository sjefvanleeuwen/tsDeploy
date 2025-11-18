/**
 * In-Memory Service Discovery Implementation
 * 
 * Simple service discovery that stores everything in memory.
 * Good for development and single-node deployments.
 */

import { 
  IServiceDiscovery, 
  ServiceEndpoint, 
  ServiceInstance, 
  ServiceDiscoveryConfig 
} from './ServiceDiscovery';
import { Logger } from '../utils/Logger';
import crypto from 'crypto';

export class InMemoryServiceDiscovery implements IServiceDiscovery {
  private instances: Map<string, ServiceInstance> = new Map();
  private serviceIndex: Map<string, Set<string>> = new Map();
  private roundRobinIndex: Map<string, number> = new Map();
  private logger: Logger;
  private healthCheckInterval?: NodeJS.Timeout;
  private config: Required<ServiceDiscoveryConfig>;

  constructor(config: ServiceDiscoveryConfig = {}) {
    this.config = {
      healthCheckInterval: config.healthCheckInterval || 30000, // 30s
      healthCheckTimeout: config.healthCheckTimeout || 5000, // 5s
    };
    this.logger = new Logger('ServiceDiscovery');
  }

  async register(endpoint: ServiceEndpoint): Promise<string> {
    const instanceId = crypto.randomUUID();
    
    const instance: ServiceInstance = {
      id: instanceId,
      endpoint,
      status: 'unknown',
    };

    this.instances.set(instanceId, instance);
    
    // Update service index
    if (!this.serviceIndex.has(endpoint.serviceName)) {
      this.serviceIndex.set(endpoint.serviceName, new Set());
    }
    this.serviceIndex.get(endpoint.serviceName)!.add(instanceId);
    
    this.logger.success(`Registered ${endpoint.serviceName} on ${endpoint.nodeName} (${endpoint.ip}:${endpoint.port})`);
    
    return instanceId;
  }

  async unregister(instanceId: string): Promise<void> {
    const instance = this.instances.get(instanceId);
    if (!instance) {
      return;
    }

    const serviceName = instance.endpoint.serviceName;
    
    this.instances.delete(instanceId);
    
    // Update service index
    const serviceInstances = this.serviceIndex.get(serviceName);
    if (serviceInstances) {
      serviceInstances.delete(instanceId);
      if (serviceInstances.size === 0) {
        this.serviceIndex.delete(serviceName);
      }
    }
    
    this.logger.info(`Unregistered ${serviceName} instance ${instanceId}`);
  }

  async discover(serviceName: string): Promise<ServiceInstance[]> {
    const instanceIds = this.serviceIndex.get(serviceName);
    if (!instanceIds || instanceIds.size === 0) {
      return [];
    }

    const instances: ServiceInstance[] = [];
    for (const id of instanceIds) {
      const instance = this.instances.get(id);
      if (instance) {
        instances.push(instance);
      }
    }

    return instances;
  }

  async getInstance(serviceName: string): Promise<ServiceInstance | null> {
    const instances = await this.discover(serviceName);
    
    // Filter to only healthy instances
    const healthyInstances = instances.filter(i => i.status === 'healthy');
    
    if (healthyInstances.length === 0) {
      // Fallback to unknown status if no healthy instances
      const unknownInstances = instances.filter(i => i.status === 'unknown');
      if (unknownInstances.length === 0) {
        return null;
      }
      return unknownInstances[0];
    }

    // Round-robin load balancing
    const currentIndex = this.roundRobinIndex.get(serviceName) || 0;
    const nextIndex = (currentIndex + 1) % healthyInstances.length;
    this.roundRobinIndex.set(serviceName, nextIndex);
    
    return healthyInstances[currentIndex];
  }

  async listServices(): Promise<string[]> {
    return Array.from(this.serviceIndex.keys());
  }

  async listAllInstances(): Promise<ServiceInstance[]> {
    return Array.from(this.instances.values());
  }

  async updateHealth(instanceId: string, status: 'healthy' | 'unhealthy'): Promise<void> {
    const instance = this.instances.get(instanceId);
    if (instance) {
      instance.status = status;
      instance.lastHealthCheck = new Date();
    }
  }

  startHealthChecks(): void {
    if (this.healthCheckInterval) {
      return; // Already running
    }

    this.logger.info('Starting health checks...');
    
    this.healthCheckInterval = setInterval(async () => {
      await this.performHealthChecks();
    }, this.config.healthCheckInterval);
  }

  stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = undefined;
      this.logger.info('Stopped health checks');
    }
  }

  private async performHealthChecks(): Promise<void> {
    for (const [instanceId, instance] of this.instances.entries()) {
      if (!instance.endpoint.healthCheckPath) {
        continue;
      }

      try {
        const url = `${instance.endpoint.protocol}://${instance.endpoint.ip}:${instance.endpoint.port}${instance.endpoint.healthCheckPath}`;
        
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.config.healthCheckTimeout);
        
        const response = await fetch(url, { 
          signal: controller.signal,
          method: 'GET',
        });
        
        clearTimeout(timeout);
        
        if (response.ok) {
          await this.updateHealth(instanceId, 'healthy');
        } else {
          this.logger.error(`Health check failed for ${instance.endpoint.nodeName} at ${url}: HTTP ${response.status}`);
          await this.updateHealth(instanceId, 'unhealthy');
        }
      } catch (error) {
        this.logger.error(`Health check failed for ${instance.endpoint.nodeName} at ${instance.endpoint.protocol}://${instance.endpoint.ip}:${instance.endpoint.port}${instance.endpoint.healthCheckPath}: ${error instanceof Error ? error.message : String(error)}`);
        await this.updateHealth(instanceId, 'unhealthy');
      }
    }
  }

  // Utility method to get service URL (for gateway)
  async getServiceUrl(serviceName: string): Promise<string | null> {
    const instance = await this.getInstance(serviceName);
    if (!instance) {
      return null;
    }
    
    return `${instance.endpoint.protocol}://${instance.endpoint.ip}:${instance.endpoint.port}`;
  }
}
