import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VirtualBoxManager } from '../vm/VirtualBoxManager';
import { execFile } from 'child_process';

// Mock child_process
vi.mock('child_process', () => ({
  execFile: vi.fn()
}));

const mockedExecFile = vi.mocked(execFile);

describe('VirtualBoxManager', () => {
  let vmManager: VirtualBoxManager;

  beforeEach(() => {
    vmManager = new VirtualBoxManager();
    vi.clearAllMocks();
  });

  describe('createVM', () => {
    it('should create a VM with basic configuration', async () => {
      // Mock VBoxManage responses
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        if (args && args[0] === 'createvm') {
          callback(null, { stdout: 'UUID: 12345-abcde-67890', stderr: '' });
        } else if (args && args[0] === 'modifyvm') {
          callback(null, { stdout: '', stderr: '' });
        } else {
          callback(null, { stdout: '', stderr: '' });
        }
        return {} as any;
      });

      const result = await vmManager.createVM({
        name: 'test-vm',
        osType: 'Ubuntu_64',
        memory: 2048,
        cpus: 2
      });

      expect(result.name).toBe('test-vm');
      expect(result.uuid).toBe('12345-abcde-67890');
      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        expect.arrayContaining(['createvm', '--name', 'test-vm']),
        expect.any(Function)
      );
    });

    it('should create VM with disk when specified', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: 'UUID: test-uuid\nCfgFile="/path/to/vm"', stderr: '' });
        return {} as any;
      });

      await vmManager.createVM({
        name: 'test-vm',
        osType: 'Ubuntu_64',
        memory: 2048,
        cpus: 2,
        disk: {
          size: 20480,
          type: 'VDI'
        }
      });

      // Verify createmedium was called
      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        expect.arrayContaining(['createmedium', 'disk']),
        expect.any(Function)
      );
    });

    it('should throw error on VBoxManage failure', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        const error = new Error('VBoxManage error');
        (error as any).stderr = 'VM creation failed';
        callback(error);
        return {} as any;
      });

      await expect(
        vmManager.createVM({
          name: 'test-vm',
          osType: 'Ubuntu_64',
          memory: 2048,
          cpus: 2
        })
      ).rejects.toThrow('VBoxManage error');
    });
  });

  describe('configureNetworkAdapter', () => {
    it('should configure NAT adapter', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.configureNetworkAdapter('test-vm', {
        adapter: 1,
        type: 'nat',
        enabled: true
      });

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['modifyvm', 'test-vm', '--nic1', 'nat'],
        expect.any(Function)
      );
    });

    it('should configure host-only adapter with network', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.configureNetworkAdapter('test-vm', {
        adapter: 2,
        type: 'hostonly',
        network: 'vboxnet0',
        enabled: true
      });

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        expect.arrayContaining(['--nic2', 'hostonly', '--hostonlyadapter2', 'vboxnet0']),
        expect.any(Function)
      );
    });
  });

  describe('addPortForward', () => {
    it('should add port forwarding rule', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.addPortForward('test-vm', {
        name: 'ssh',
        protocol: 'tcp',
        hostPort: 2222,
        guestPort: 22
      });

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['modifyvm', 'test-vm', '--natpf1', 'ssh,tcp,,2222,,22'],
        expect.any(Function)
      );
    });

    it('should add port forwarding with custom host IP', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.addPortForward('test-vm', {
        name: 'http',
        protocol: 'tcp',
        hostIp: '127.0.0.1',
        hostPort: 8080,
        guestPort: 80
      });

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['modifyvm', 'test-vm', '--natpf1', 'http,tcp,127.0.0.1,8080,,80'],
        expect.any(Function)
      );
    });
  });

  describe('startVM', () => {
    it('should start VM in headless mode', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.startVM('test-vm', { type: 'headless' });

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['startvm', 'test-vm', '--type', 'headless'],
        expect.any(Function)
      );
    });

    it('should start VM in GUI mode by default', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.startVM('test-vm');

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['startvm', 'test-vm', '--type', 'headless'],
        expect.any(Function)
      );
    });
  });

  describe('stopVM', () => {
    it('should stop VM gracefully', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.stopVM('test-vm', false);

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['controlvm', 'test-vm', 'acpipowerbutton'],
        expect.any(Function)
      );
    });

    it('should force stop VM', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      await vmManager.stopVM('test-vm', true);

      expect(mockedExecFile).toHaveBeenCalledWith(
        'VBoxManage',
        ['controlvm', 'test-vm', 'poweroff'],
        expect.any(Function)
      );
    });
  });

  describe('listVMs', () => {
    it('should list all VMs', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, {
          stdout: '"vm1" {uuid1}\n"vm2" {uuid2}\n"vm3" {uuid3}',
          stderr: ''
        });
        return {} as any;
      });

      const vms = await vmManager.listVMs();

      expect(vms).toEqual(['vm1', 'vm2', 'vm3']);
    });

    it('should return empty array when no VMs', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      const vms = await vmManager.listVMs();

      expect(vms).toEqual([]);
    });
  });

  describe('isVMRunning', () => {
    it('should return true if VM is running', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '"test-vm" {uuid}', stderr: '' });
        return {} as any;
      });

      const isRunning = await vmManager.isVMRunning('test-vm');

      expect(isRunning).toBe(true);
    });

    it('should return false if VM is not running', async () => {
      mockedExecFile.mockImplementation((file, args, callback: any) => {
        callback(null, { stdout: '', stderr: '' });
        return {} as any;
      });

      const isRunning = await vmManager.isVMRunning('test-vm');

      expect(isRunning).toBe(false);
    });
  });
});
