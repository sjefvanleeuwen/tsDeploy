import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UbuntuAdapter } from '../os/UbuntuAdapter';
import { SSHClient } from '../remote/SSHClient';

// Mock SSHClient
vi.mock('../remote/SSHClient');

describe('UbuntuAdapter', () => {
  let ubuntuAdapter: UbuntuAdapter;
  let mockSSH: any;

  beforeEach(() => {
    mockSSH = {
      execute: vi.fn().mockResolvedValue({ stdout: '', stderr: '', exitCode: 0 })
    };
    ubuntuAdapter = new UbuntuAdapter(mockSSH as unknown as SSHClient);
  });

  describe('Package Management', () => {
    it('should update packages', async () => {
      await ubuntuAdapter.updatePackages();

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'apt-get update',
        { sudo: true }
      );
    });

    it('should upgrade packages', async () => {
      await ubuntuAdapter.upgradePackages();

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'DEBIAN_FRONTEND=noninteractive apt-get upgrade -y',
        { sudo: true }
      );
    });

    it('should install a single package', async () => {
      await ubuntuAdapter.installPackage('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'DEBIAN_FRONTEND=noninteractive apt-get install -y nginx',
        { sudo: true }
      );
    });

    it('should install multiple packages', async () => {
      await ubuntuAdapter.installPackages(['nginx', 'git', 'curl']);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'DEBIAN_FRONTEND=noninteractive apt-get install -y nginx git curl',
        { sudo: true }
      );
    });

    it('should remove a package', async () => {
      await ubuntuAdapter.removePackage('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'apt-get remove -y nginx',
        { sudo: true }
      );
    });

    it('should check if package is installed', async () => {
      mockSSH.execute.mockResolvedValue({ stdout: 'installed', stderr: '', exitCode: 0 });

      const isInstalled = await ubuntuAdapter.isPackageInstalled('nginx');

      expect(isInstalled).toBe(true);
      expect(mockSSH.execute).toHaveBeenCalled();
    });

    it('should return false if package is not installed', async () => {
      mockSSH.execute.mockResolvedValue({ stdout: 'notinstalled', stderr: '', exitCode: 0 });

      const isInstalled = await ubuntuAdapter.isPackageInstalled('nginx');

      expect(isInstalled).toBe(false);
    });
  });

  describe('Service Management', () => {
    it('should start a service', async () => {
      await ubuntuAdapter.startService('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'systemctl start nginx',
        { sudo: true }
      );
    });

    it('should stop a service', async () => {
      await ubuntuAdapter.stopService('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'systemctl stop nginx',
        { sudo: true }
      );
    });

    it('should restart a service', async () => {
      await ubuntuAdapter.restartService('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'systemctl restart nginx',
        { sudo: true }
      );
    });

    it('should enable a service', async () => {
      await ubuntuAdapter.enableService('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'systemctl enable nginx',
        { sudo: true }
      );
    });

    it('should disable a service', async () => {
      await ubuntuAdapter.disableService('nginx');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'systemctl disable nginx',
        { sudo: true }
      );
    });

    it('should check if service is running', async () => {
      mockSSH.execute.mockResolvedValue({ stdout: 'active', stderr: '', exitCode: 0 });

      const isRunning = await ubuntuAdapter.isServiceRunning('nginx');

      expect(isRunning).toBe(true);
    });

    it('should return false if service is not running', async () => {
      mockSSH.execute.mockResolvedValue({ stdout: 'inactive', stderr: '', exitCode: 0 });

      const isRunning = await ubuntuAdapter.isServiceRunning('nginx');

      expect(isRunning).toBe(false);
    });
  });

  describe('User Management', () => {
    it('should create a user with basic config', async () => {
      await ubuntuAdapter.createUser({
        username: 'testuser',
        password: 'testpass'
      });

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'useradd -m -d /home/testuser -s /bin/bash testuser',
        { sudo: true }
      );
      expect(mockSSH.execute).toHaveBeenCalledWith(
        'echo "testuser:testpass" | chpasswd',
        { sudo: true }
      );
    });

    it('should create a user with custom home and shell', async () => {
      await ubuntuAdapter.createUser({
        username: 'testuser',
        home: '/custom/home',
        shell: '/bin/zsh'
      });

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'useradd -m -d /custom/home -s /bin/zsh testuser',
        { sudo: true }
      );
    });

    it('should create a user with groups', async () => {
      await ubuntuAdapter.createUser({
        username: 'testuser',
        groups: ['sudo', 'www-data']
      });

      expect(mockSSH.execute).toHaveBeenCalledWith(
        expect.stringContaining('-G sudo,www-data'),
        { sudo: true }
      );
    });

    it('should delete a user with home directory', async () => {
      await ubuntuAdapter.deleteUser('testuser', true);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'userdel -r testuser',
        { sudo: true }
      );
    });

    it('should delete a user without home directory', async () => {
      await ubuntuAdapter.deleteUser('testuser', false);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'userdel testuser',
        { sudo: true }
      );
    });

    it('should check if user exists', async () => {
      mockSSH.execute.mockResolvedValue({ stdout: '1000', stderr: '', exitCode: 0 });

      const exists = await ubuntuAdapter.userExists('testuser');

      expect(exists).toBe(true);
    });
  });

  describe('Firewall Management', () => {
    it('should enable firewall', async () => {
      await ubuntuAdapter.enableFirewall();

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'ufw --force enable',
        { sudo: true }
      );
    });

    it('should disable firewall', async () => {
      await ubuntuAdapter.disableFirewall();

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'ufw disable',
        { sudo: true }
      );
    });

    it('should allow a port', async () => {
      await ubuntuAdapter.allowPort(80, 'tcp', 'HTTP traffic');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'ufw allow 80/tcp comment "HTTP traffic"',
        { sudo: true }
      );
    });

    it('should allow a port without comment', async () => {
      await ubuntuAdapter.allowPort(22, 'tcp');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'ufw allow 22/tcp',
        { sudo: true }
      );
    });

    it('should deny a port', async () => {
      await ubuntuAdapter.denyPort(23, 'tcp');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'ufw deny 23/tcp',
        { sudo: true }
      );
    });

    it('should delete a firewall rule', async () => {
      await ubuntuAdapter.deleteFirewallRule(80, 'tcp');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'ufw delete allow 80/tcp',
        { sudo: true }
      );
    });
  });

  describe('File System Operations', () => {
    it('should create a directory recursively', async () => {
      await ubuntuAdapter.createDirectory('/var/www/app', true);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'mkdir -p /var/www/app',
        { sudo: true }
      );
    });

    it('should change owner', async () => {
      await ubuntuAdapter.changeOwner('/var/www', 'www-data', 'www-data', true);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'chown -R www-data:www-data /var/www',
        { sudo: true }
      );
    });

    it('should change permissions', async () => {
      await ubuntuAdapter.changePermissions('/var/www', '755', true);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'chmod -R 755 /var/www',
        { sudo: true }
      );
    });

    it('should write file content', async () => {
      await ubuntuAdapter.writeFile('/etc/config', 'content here');

      expect(mockSSH.execute).toHaveBeenCalled();
    });

    it('should read file content', async () => {
      mockSSH.execute.mockResolvedValue({ stdout: 'file content', stderr: '', exitCode: 0 });

      const content = await ubuntuAdapter.readFile('/etc/config');

      expect(content).toBe('file content');
    });

    it('should delete a file', async () => {
      await ubuntuAdapter.deleteFile('/tmp/test.txt');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'rm -f /tmp/test.txt',
        { sudo: true }
      );
    });

    it('should delete a directory recursively', async () => {
      await ubuntuAdapter.deleteDirectory('/tmp/test', true);

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'rm -rf /tmp/test',
        { sudo: true }
      );
    });
  });

  describe('System Information', () => {
    it('should get OS version', async () => {
      mockSSH.execute.mockResolvedValue({
        stdout: 'Description: Ubuntu 22.04.3 LTS',
        stderr: '',
        exitCode: 0
      });

      const version = await ubuntuAdapter.getOSVersion();

      expect(version).toBe('Description: Ubuntu 22.04.3 LTS');
    });

    it('should get kernel version', async () => {
      mockSSH.execute.mockResolvedValue({
        stdout: '5.15.0-87-generic',
        stderr: '',
        exitCode: 0
      });

      const kernel = await ubuntuAdapter.getKernelVersion();

      expect(kernel).toBe('5.15.0-87-generic');
    });

    it('should get hostname', async () => {
      mockSSH.execute.mockResolvedValue({
        stdout: 'my-server',
        stderr: '',
        exitCode: 0
      });

      const hostname = await ubuntuAdapter.getHostname();

      expect(hostname).toBe('my-server');
    });

    it('should set hostname', async () => {
      await ubuntuAdapter.setHostname('new-hostname');

      expect(mockSSH.execute).toHaveBeenCalledWith(
        'hostnamectl set-hostname new-hostname',
        { sudo: true }
      );
    });
  });
});
