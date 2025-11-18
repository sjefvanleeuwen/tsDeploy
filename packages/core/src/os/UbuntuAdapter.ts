import { SSHClient } from '../remote/SSHClient';

export interface UserConfig {
  username: string;
  password?: string;
  home?: string;
  shell?: string;
  groups?: string[];
}

export class UbuntuAdapter {
  constructor(private ssh: SSHClient) {}

  // Package Management
  async updatePackages(): Promise<void> {
    await this.ssh.execute('apt-get update', { sudo: true });
  }

  async upgradePackages(): Promise<void> {
    await this.ssh.execute('DEBIAN_FRONTEND=noninteractive apt-get upgrade -y', { sudo: true });
  }

  async installPackage(packageName: string): Promise<void> {
    await this.ssh.execute(`DEBIAN_FRONTEND=noninteractive apt-get install -y ${packageName}`, { sudo: true });
  }

  async installPackages(packageNames: string[]): Promise<void> {
    const packages = packageNames.join(' ');
    await this.ssh.execute(`DEBIAN_FRONTEND=noninteractive apt-get install -y ${packages}`, { sudo: true });
  }

  async removePackage(packageName: string): Promise<void> {
    await this.ssh.execute(`apt-get remove -y ${packageName}`, { sudo: true });
  }

  async isPackageInstalled(packageName: string): Promise<boolean> {
    const result = await this.ssh.execute(`dpkg -l | grep -q "^ii  ${packageName} " && echo "installed" || echo "notinstalled"`);
    return result.stdout.trim() === 'installed';
  }

  // Service Management (systemd)
  async startService(serviceName: string): Promise<void> {
    await this.ssh.execute(`systemctl start ${serviceName}`, { sudo: true });
  }

  async stopService(serviceName: string): Promise<void> {
    await this.ssh.execute(`systemctl stop ${serviceName}`, { sudo: true });
  }

  async restartService(serviceName: string): Promise<void> {
    await this.ssh.execute(`systemctl restart ${serviceName}`, { sudo: true });
  }

  async enableService(serviceName: string): Promise<void> {
    await this.ssh.execute(`systemctl enable ${serviceName}`, { sudo: true });
  }

  async disableService(serviceName: string): Promise<void> {
    await this.ssh.execute(`systemctl disable ${serviceName}`, { sudo: true });
  }

  async getServiceStatus(serviceName: string): Promise<string> {
    const result = await this.ssh.execute(`systemctl status ${serviceName}`, { sudo: true });
    return result.stdout;
  }

  async isServiceRunning(serviceName: string): Promise<boolean> {
    try {
      const result = await this.ssh.execute(`systemctl is-active ${serviceName}`, { sudo: true });
      return result.stdout.trim() === 'active';
    } catch {
      return false;
    }
  }

  // User Management
  async createUser(config: UserConfig): Promise<void> {
    const home = config.home || `/home/${config.username}`;
    const shell = config.shell || '/bin/bash';
    
    let command = `useradd -m -d ${home} -s ${shell}`;
    
    if (config.groups && config.groups.length > 0) {
      command += ` -G ${config.groups.join(',')}`;
    }
    
    command += ` ${config.username}`;
    
    await this.ssh.execute(command, { sudo: true });
    
    if (config.password) {
      await this.ssh.execute(`echo "${config.username}:${config.password}" | chpasswd`, { sudo: true });
    }
  }

  async deleteUser(username: string, removeHome: boolean = true): Promise<void> {
    const command = removeHome ? `userdel -r ${username}` : `userdel ${username}`;
    await this.ssh.execute(command, { sudo: true });
  }

  async userExists(username: string): Promise<boolean> {
    try {
      const result = await this.ssh.execute(`id -u ${username}`);
      return result.exitCode === 0;
    } catch {
      return false;
    }
  }

  // Firewall (UFW)
  async enableFirewall(): Promise<void> {
    await this.ssh.execute('ufw --force enable', { sudo: true });
  }

  async disableFirewall(): Promise<void> {
    await this.ssh.execute('ufw disable', { sudo: true });
  }

  async allowPort(port: number, protocol: 'tcp' | 'udp' = 'tcp', comment?: string): Promise<void> {
    let command = `ufw allow ${port}/${protocol}`;
    if (comment) {
      command += ` comment "${comment}"`;
    }
    await this.ssh.execute(command, { sudo: true });
  }

  async denyPort(port: number, protocol: 'tcp' | 'udp' = 'tcp'): Promise<void> {
    await this.ssh.execute(`ufw deny ${port}/${protocol}`, { sudo: true });
  }

  async deleteFirewallRule(port: number, protocol: 'tcp' | 'udp' = 'tcp'): Promise<void> {
    await this.ssh.execute(`ufw delete allow ${port}/${protocol}`, { sudo: true });
  }

  async getFirewallStatus(): Promise<string> {
    const result = await this.ssh.execute('ufw status numbered', { sudo: true });
    return result.stdout;
  }

  // File System Operations
  async createDirectory(path: string, recursive: boolean = true): Promise<void> {
    const command = recursive ? `mkdir -p ${path}` : `mkdir ${path}`;
    await this.ssh.execute(command, { sudo: true });
  }

  async changeOwner(path: string, owner: string, group?: string, recursive: boolean = false): Promise<void> {
    const ownerStr = group ? `${owner}:${group}` : owner;
    const command = recursive ? `chown -R ${ownerStr} ${path}` : `chown ${ownerStr} ${path}`;
    await this.ssh.execute(command, { sudo: true });
  }

  async changePermissions(path: string, mode: string, recursive: boolean = false): Promise<void> {
    const command = recursive ? `chmod -R ${mode} ${path}` : `chmod ${mode} ${path}`;
    await this.ssh.execute(command, { sudo: true });
  }

  async writeFile(path: string, content: string): Promise<void> {
    await this.ssh.execute(`cat > ${path} << 'EOF'\n${content}\nEOF`, { sudo: true });
  }

  async readFile(path: string): Promise<string> {
    const result = await this.ssh.execute(`cat ${path}`, { sudo: true });
    return result.stdout;
  }

  async deleteFile(path: string): Promise<void> {
    await this.ssh.execute(`rm -f ${path}`, { sudo: true });
  }

  async deleteDirectory(path: string, recursive: boolean = false): Promise<void> {
    const command = recursive ? `rm -rf ${path}` : `rmdir ${path}`;
    await this.ssh.execute(command, { sudo: true });
  }

  // Network Configuration (Netplan)
  async applyNetplan(): Promise<void> {
    await this.ssh.execute('netplan apply', { sudo: true });
  }

  async getNetplanConfig(): Promise<string> {
    const result = await this.ssh.execute('cat /etc/netplan/*.yaml', { sudo: true });
    return result.stdout;
  }

  async writeNetplanConfig(filename: string, config: string): Promise<void> {
    const path = `/etc/netplan/${filename}`;
    await this.writeFile(path, config);
    await this.changePermissions(path, '600');
  }

  // System Information
  async getOSVersion(): Promise<string> {
    const result = await this.ssh.execute('lsb_release -d');
    return result.stdout.trim();
  }

  async getKernelVersion(): Promise<string> {
    const result = await this.ssh.execute('uname -r');
    return result.stdout.trim();
  }

  async getHostname(): Promise<string> {
    const result = await this.ssh.execute('hostname');
    return result.stdout.trim();
  }

  async setHostname(hostname: string): Promise<void> {
    await this.ssh.execute(`hostnamectl set-hostname ${hostname}`, { sudo: true });
  }

  async getUptime(): Promise<string> {
    const result = await this.ssh.execute('uptime -p');
    return result.stdout.trim();
  }

  async getFreeMemory(): Promise<string> {
    const result = await this.ssh.execute('free -h');
    return result.stdout;
  }

  async getDiskSpace(): Promise<string> {
    const result = await this.ssh.execute('df -h');
    return result.stdout;
  }

  // Utilities
  async reboot(): Promise<void> {
    await this.ssh.execute('reboot', { sudo: true });
  }

  async shutdown(): Promise<void> {
    await this.ssh.execute('shutdown -h now', { sudo: true });
  }

  async runCommand(command: string, sudo: boolean = false): Promise<string> {
    const result = await this.ssh.execute(command, { sudo });
    return result.stdout;
  }
}
