import { execFile } from 'node:child_process';
import { access, readFile, statfs } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { cpus, freemem, platform, release, totalmem, type as osType } from 'node:os';

const execFileAsync = promisify(execFile);
async function optionalCommand(command, args, timeout = 1200) {
  if (!command.startsWith('/') && !/^[A-Za-z]:[\\/]/u.test(command)) return undefined;
  try {
    const { stdout } = await execFileAsync(command, args, { timeout, maxBuffer: 64 * 1024, windowsHide: true });
    return stdout.trim();
  } catch { return undefined; }
}

async function firstExecutable(candidates) {
  for (const candidate of candidates) {
    try { await access(candidate, fsConstants.X_OK); return candidate; } catch { /* try the next fixed system path */ }
  }
  return undefined;
}

function parseCpuInfo(text) {
  const ids = new Set();
  let physical;
  let core;
  for (const line of text.split(/\r?\n/u)) {
    const match = /^(physical id|core id)\s*:\s*(.+)$/u.exec(line);
    if (!match) {
      if (line.trim() === '' && core !== undefined) { ids.add(`${physical ?? 'socket-0'}:${core}`); physical = undefined; core = undefined; }
      continue;
    }
    if (match[1] === 'physical id') physical = match[2];
    else core = match[2];
  }
  if (core !== undefined) ids.add(`${physical ?? 'socket-0'}:${core}`);
  return ids.size || undefined;
}

async function physicalCoreCount(logical) {
  if (platform() === 'linux') {
    try { return parseCpuInfo(await readFile('/proc/cpuinfo', 'utf8')) ?? undefined; } catch { return undefined; }
  }
  if (platform() === 'darwin') {
    const command = await firstExecutable(['/usr/sbin/sysctl']);
    if (!command) return undefined;
    const value = await optionalCommand(command, ['-n', 'hw.physicalcpu']);
    const count = Number(value);
    return Number.isInteger(count) && count > 0 && count <= logical ? count : undefined;
  }
  if (platform() === 'win32') {
    const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
    const command = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const value = await optionalCommand(command, ['-NoProfile', '-NonInteractive', '-Command', '(Get-CimInstance Win32_Processor | Measure-Object -Property NumberOfCores -Sum).Sum']);
    const count = Number(value);
    return Number.isInteger(count) && count > 0 && count <= logical ? count : undefined;
  }
  return undefined;
}

async function memoryAvailableBytes() {
  if (platform() === 'linux') {
    try {
      const text = await readFile('/proc/meminfo', 'utf8');
      const match = /^MemAvailable:\s+(\d+)\s+kB$/mu.exec(text);
      if (match) return Number(match[1]) * 1024;
    } catch { /* use portable OS fallback */ }
  }
  return freemem();
}

async function linuxMemoryValues() {
  if (platform() !== 'linux') return undefined;
  try {
    const text = await readFile('/proc/meminfo', 'utf8');
    const value = (key) => { const match = new RegExp(`^${key}:\\s+(\\d+)\\s+kB$`, 'mu').exec(text); return match ? Number(match[1]) * 1024 : undefined; };
    return { usableBytes: value('MemTotal'), freeBytes: value('MemFree'), availableBytes: value('MemAvailable') };
  } catch { return undefined; }
}

async function storageOverview(workspaceRoots, cwd) {
  const candidates = [...new Set([...workspaceRoots, cwd])];
  for (const candidate of candidates) {
    try {
      const info = await statfs(candidate);
      const blockSize = Number(info.bsize);
      const totalBytes = blockSize * Number(info.blocks);
      const freeBytes = blockSize * Number(info.bfree);
      const availableBytes = blockSize * Number(info.bavail);
      return { available: true, scope: workspaceRoots.includes(candidate) ? 'configured workspace volume' : 'current working volume', totalBytes, usedBytes: Math.max(0, totalBytes - freeBytes), freeBytes, availableBytes };
    } catch { /* A missing workspace falls through to another configured path or cwd. */ }
  }
  return { available: false, reason: 'filesystem capacity probe unavailable' };
}

async function gpuInventory() {
  const command = await firstExecutable(['/usr/bin/nvidia-smi', '/usr/local/bin/nvidia-smi']);
  if (!command) return { available: false, reason: 'supported NVIDIA telemetry not found' };
  const output = await optionalCommand(command, ['--query-gpu=name,memory.total,memory.used', '--format=csv,noheader,nounits']);
  if (!output) return { available: false, reason: 'supported NVIDIA telemetry not found' };
  const devices = output.split(/\r?\n/u).map((line) => {
    const match = /^\s*(.+?),\s*(\d+)\s*,\s*(\d+)\s*$/u.exec(line);
    if (!match) return undefined;
    return { model: match[1].trim().slice(0, 120), totalVramMiB: Number(match[2]), usedVramMiB: Number(match[3]) };
  }).filter(Boolean).slice(0, 8);
  return devices.length ? { available: true, source: 'nvidia-smi', devices } : { available: false, reason: 'NVIDIA telemetry returned no parseable devices' };
}

async function operatingSystem() {
  if (platform() === 'linux') {
    try {
      const releaseText = await readFile('/etc/os-release', 'utf8');
      const match = /^PRETTY_NAME="?([^"\r\n]+)"?$/mu.exec(releaseText);
      return { distribution: match?.[1] ?? 'Linux', kernel: release() };
    } catch { return { distribution: 'Linux', kernel: release() }; }
  }
  return { distribution: osType(), kernel: release() };
}

export async function readHardwareOverview({ workspaceRoots = [], cwd = process.cwd() } = {}) {
  const processors = cpus();
  const totalMemory = totalmem();
  const linuxMemory = await linuxMemoryValues();
  const availableMemory = Math.min(totalMemory, linuxMemory?.availableBytes ?? await memoryAvailableBytes());
  const freeMemory = Math.min(totalMemory, linuxMemory?.freeBytes ?? freemem());
  const storage = await storageOverview(workspaceRoots, cwd);
  const [physicalCores, gpu, os] = await Promise.all([physicalCoreCount(processors.length), gpuInventory(), operatingSystem()]);
  let cpuModel = processors[0]?.model?.trim();
  if (platform() === 'darwin') {
    const command = await firstExecutable(['/usr/sbin/sysctl']);
    if (command) cpuModel = (await optionalCommand(command, ['-n', 'machdep.cpu.brand_string'])) || cpuModel;
  }
  return Object.freeze({
    cpu: { model: cpuModel || 'unavailable', physicalCores: physicalCores ?? null, logicalProcessors: processors.length },
    memory: { installedBytes: null, usableBytes: linuxMemory?.usableBytes ?? totalMemory, freeBytes: freeMemory, usedBytes: totalMemory - availableMemory, availableBytes: availableMemory, source: linuxMemory ? '/proc/meminfo' : 'OS memory API; installed capacity not separately reported' },
    gpu,
    storage,
    os,
  });
}
