import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface VMConfig {
  name: string;
  osType: string;
  memory: number;
  cpus: number;
  disk?: {
    size: number;
    type: 'VDI' | 'VMDK' | 'VHD';
  };
}

export interface NetworkAdapterConfig {
  adapter: number;
  type: 'nat' | 'bridged' | 'intnet' | 'hostonly';
  network?: string;
  enabled: boolean;
}

export interface PortForwardRule {
  name: string;
  protocol: 'tcp' | 'udp';
  hostIp?: string;
  hostPort: number;
  guestPort: number;
}

export interface HostOnlyNetworkConfig {
  name: string;
  cidr: string;
  dhcp?: {
    enabled: boolean;
    lowerIp: string;
    upperIp: string;
  };
}

export interface VMStartOptions {
  type?: 'headless' | 'gui';
}

export class VirtualBoxManager {
  private vboxManagePath: string;

  constructor(vboxManagePath?: string) {
    this.vboxManagePath = vboxManagePath || 'VBoxManage';
  }

  private async execute(args: string[]): Promise<{ stdout: string; stderr: string }> {
    try {
      const { stdout, stderr } = await execFileAsync(this.vboxManagePath, args);
      return { stdout, stderr };
    } catch (error: any) {
      throw new Error(`VBoxManage error: ${error.message}\nStderr: ${error.stderr}`);
    }
  }

  async createVM(config: VMConfig): Promise<{ name: string; uuid: string }> {
    // Create VM
    const { stdout: createOutput } = await this.execute([
      'createvm',
      '--name', config.name,
      '--ostype', config.osType,
      '--register'
    ]);

    // Extract UUID from output
    const uuidMatch = createOutput.match(/UUID:\s+([a-f0-9-]+)/i);
    const uuid = uuidMatch ? uuidMatch[1] : '';

    // Configure memory and CPUs
    await this.execute([
      'modifyvm', config.name,
      '--memory', config.memory.toString(),
      '--cpus', config.cpus.toString(),
      '--boot1', 'disk',
      '--boot2', 'dvd',
      '--boot3', 'none',
      '--boot4', 'none',
      '--acpi', 'on',
      '--ioapic', 'on',
      '--rtcuseutc', 'on'
    ]);

    // Create disk if specified
    if (config.disk) {
      const diskPath = await this.getVMFolder(config.name);
      const diskFile = `${diskPath}/${config.name}.${config.disk.type.toLowerCase()}`;

      await this.execute([
        'createmedium',
        'disk',
        '--filename', diskFile,
        '--size', config.disk.size.toString(),
        '--format', config.disk.type
      ]);

      // Add SATA controller
      await this.execute([
        'storagectl', config.name,
        '--name', 'SATA',
        '--add', 'sata',
        '--controller', 'IntelAhci',
        '--portcount', '1',
        '--bootable', 'on'
      ]);

      // Attach disk
      await this.execute([
        'storageattach', config.name,
        '--storagectl', 'SATA',
        '--port', '0',
        '--device', '0',
        '--type', 'hdd',
        '--medium', diskFile
      ]);
    }

    return { name: config.name, uuid };
  }

  async configureNetworkAdapter(vmName: string, config: NetworkAdapterConfig): Promise<void> {
    const args = [
      'modifyvm', vmName,
      `--nic${config.adapter}`, config.type
    ];

    if (config.type === 'hostonly' && config.network) {
      args.push(`--hostonlyadapter${config.adapter}`, config.network);
    } else if (config.type === 'bridged' && config.network) {
      args.push(`--bridgeadapter${config.adapter}`, config.network);
    } else if (config.type === 'intnet' && config.network) {
      args.push(`--intnet${config.adapter}`, config.network);
    }

    if (!config.enabled) {
      args.push(`--cableconnected${config.adapter}`, 'off');
    }

    await this.execute(args);
  }

  async addPortForward(vmName: string, rule: PortForwardRule): Promise<void> {
    const hostIp = rule.hostIp || '';
    
    await this.execute([
      'modifyvm', vmName,
      '--natpf1',
      `${rule.name},${rule.protocol},${hostIp},${rule.hostPort},,${rule.guestPort}`
    ]);
  }

  async createHostOnlyNetwork(config: HostOnlyNetworkConfig): Promise<{ name: string }> {
    // Check if network already exists
    try {
      const { stdout } = await this.execute(['list', 'hostonlyifs']);
      if (stdout.includes(config.name)) {
        console.log(`Host-only network ${config.name} already exists`);
        return { name: config.name };
      }
    } catch {
      // Network doesn't exist, create it
    }

    // Create host-only interface
    const { stdout } = await this.execute(['hostonlyif', 'create']);
    const interfaceMatch = stdout.match(/Interface '([^']+)'/);
    const interfaceName = interfaceMatch ? interfaceMatch[1] : config.name;

    // Configure IP
    const [ip, cidr] = config.cidr.split('/');
    const netmask = this.cidrToNetmask(parseInt(cidr));

    await this.execute([
      'hostonlyif', 'ipconfig', interfaceName,
      '--ip', ip,
      '--netmask', netmask
    ]);

    // Configure DHCP if enabled
    if (config.dhcp?.enabled) {
      await this.execute([
        'dhcpserver', 'add',
        '--ifname', interfaceName,
        '--ip', ip,
        '--netmask', netmask,
        '--lowerip', config.dhcp.lowerIp,
        '--upperip', config.dhcp.upperIp,
        '--enable'
      ]);
    }

    return { name: interfaceName };
  }

  async startVM(vmName: string, options: VMStartOptions = {}): Promise<void> {
    const type = options.type || 'headless';
    await this.execute(['startvm', vmName, '--type', type]);
  }

  async stopVM(vmName: string, force: boolean = false): Promise<void> {
    const method = force ? 'poweroff' : 'acpipowerbutton';
    await this.execute(['controlvm', vmName, method]);
  }

  async deleteVM(vmName: string, deleteFiles: boolean = true): Promise<void> {
    try {
      await this.stopVM(vmName, true);
      // Wait a bit for VM to stop
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch {
      // VM might already be stopped
    }

    const args = ['unregistervm', vmName];
    if (deleteFiles) {
      args.push('--delete');
    }

    await this.execute(args);
  }

  async getVMInfo(vmName: string): Promise<Record<string, string>> {
    const { stdout } = await this.execute(['showvminfo', vmName, '--machinereadable']);
    
    const info: Record<string, string> = {};
    for (const line of stdout.split('\n')) {
      const match = line.match(/^([^=]+)="?([^"]*)"?$/);
      if (match) {
        info[match[1]] = match[2];
      }
    }
    
    return info;
  }

  async listVMs(): Promise<string[]> {
    const { stdout } = await this.execute(['list', 'vms']);
    const vms: string[] = [];
    
    for (const line of stdout.split('\n')) {
      const match = line.match(/^"([^"]+)"/);
      if (match) {
        vms.push(match[1]);
      }
    }
    
    return vms;
  }

  async isVMRunning(vmName: string): Promise<boolean> {
    try {
      const { stdout } = await this.execute(['list', 'runningvms']);
      return stdout.includes(`"${vmName}"`);
    } catch {
      return false;
    }
  }

  private async getVMFolder(vmName: string): Promise<string> {
    const { stdout } = await this.execute(['showvminfo', vmName, '--machinereadable']);
    const match = stdout.match(/CfgFile="([^"]+)"/);
    if (match) {
      const cfgPath = match[1];
      return cfgPath.substring(0, cfgPath.lastIndexOf('/'));
    }
    throw new Error(`Could not determine VM folder for ${vmName}`);
  }

  private cidrToNetmask(cidr: number): string {
    const mask = ~(2 ** (32 - cidr) - 1);
    return [
      (mask >>> 24) & 0xff,
      (mask >>> 16) & 0xff,
      (mask >>> 8) & 0xff,
      mask & 0xff
    ].join('.');
  }
}
