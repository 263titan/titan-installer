// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Titan Installer â€” Electron Main Process
// Custom wizard: component selection, system check, silent install, license,
// device discovery, service setup.
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
import {
  app, BrowserWindow, ipcMain, session, shell, dialog,
  type IpcMainInvokeEvent,
} from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import { existsSync, statfsSync } from 'node:fs';
import { createLogger, TITAN_VERSION } from '@titan/common';

const log = createLogger('installer:main');

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function normalizeInstallDir(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 4096 || value.includes("\0")) {
    throw new TypeError("Install directory must be a valid absolute path");
  }
  if (!path.isAbsolute(value)) {
    throw new TypeError("Install directory must be an absolute path");
  }
  const normalized = path.resolve(value);
  if (normalized === path.parse(normalized).root) {
    throw new TypeError("A filesystem root cannot be used as the install directory");
  }
  return normalized;
}

function validateComponentSelection(value: unknown): Record<string, boolean> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("Component selection must be an object");
  }
  const selection = value as Record<string, unknown>;
  const optionalIds = new Set(AVAILABLE_COMPONENTS.filter((component) => !component.required).map((component) => component.id));
  const normalized: Record<string, boolean> = {};
  for (const [id, selected] of Object.entries(selection)) {
    if (!optionalIds.has(id) || typeof selected !== "boolean") {
      throw new TypeError("Component selection contains an unknown component or invalid value");
    }
    normalized[id] = selected;
  }
  return normalized;
}

/**
 * Restrict privileged IPC to the top-level renderer owned by this window.
 * File builds must originate from the packaged renderer entrypoint; dev builds
 * must match the configured renderer origin exactly.
 */
function handleTrustedIpc(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: any[]) => unknown,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) {
      throw new Error("Blocked IPC request from an untrusted frame");
    }

    let trusted = false;
    try {
      const senderUrl = new URL(event.senderFrame.url);
      if (senderUrl.protocol === "file:") {
        const expectedRenderer = path.resolve(path.join(__dirname, "../renderer/index.html"));
        trusted = path.resolve(fileURLToPath(senderUrl)) === expectedRenderer;
      } else if (process.env["ELECTRON_RENDERER_URL"]) {
        const configuredUrl = new URL(process.env["ELECTRON_RENDERER_URL"]);
        trusted = senderUrl.origin === configuredUrl.origin;
      }
    } catch {
      trusted = false;
    }

    if (!trusted) throw new Error("Blocked IPC request from an untrusted origin");
    return handler(event, ...args);
  });
}

// â”€â”€ Installable components â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export interface InstallComponent {
  id: string;
  name: string;
  description: string;
  version: string;
  sizeBytes: number;
  required: boolean;
  selected: boolean;
  category: 'core' | 'service' | 'tool' | 'mobile';
}

const AVAILABLE_COMPONENTS: InstallComponent[] = [
  {
    id: 'titan-launcher', name: 'Titan Launcher',
    description: 'Central hub for all Titan apps',
    version: TITAN_VERSION, sizeBytes: 85_000_000, required: true, selected: true, category: 'core',
  },
  {
    id: 'titan-plotsync', name: 'PlotSync',
    description: 'Vector design & contour cutting',
    version: TITAN_VERSION, sizeBytes: 120_000_000, required: false, selected: true, category: 'core',
  },
  {
    id: 'titan-printsync', name: 'PrintSync',
    description: 'Professional RIP & print management',
    version: TITAN_VERSION, sizeBytes: 150_000_000, required: false, selected: true, category: 'core',
  },
  {
    id: 'titan-fontsync', name: 'FontSync',
    description: 'Font library management & cloud sync',
    version: TITAN_VERSION, sizeBytes: 45_000_000, required: false, selected: false, category: 'tool',
  },
  {
    id: 'titan-production-manager', name: 'Production Manager',
    description: 'Enterprise workflow & job tracking',
    version: TITAN_VERSION, sizeBytes: 65_000_000, required: false, selected: false, category: 'tool',
  },
  {
    id: 'titandaemon', name: 'TitanDaemon',
    description: 'Background service for device polling, auto-updates',
    version: TITAN_VERSION, sizeBytes: 30_000_000, required: true, selected: true, category: 'service',
  },
  {
    id: 'titan-cloudsync', name: 'CloudSync',
    description: 'Cloud sync & remote job submission',
    version: TITAN_VERSION, sizeBytes: 25_000_000, required: false, selected: false, category: 'service',
  },
];

// â”€â”€ System check â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export interface SystemCheck {
  platform: string;
  arch: string;
  osVersion: string;
  osRelease: string;
  totalMemoryGB: number;
  freeMemoryGB: number;
  cpuCores: number;
  cpuModel: string;
  diskSpaceGB: number | null;
  diskFreeGB: number | null;
  nodeVersion: string;
  electronVersion: string;
  passes: boolean;
  issues: string[];
  warnings: string[];
}

function getDefaultInstallDir(): string {
  if (process.platform === 'win32') {
    return path.join(process.env['PROGRAMFILES'] ?? 'C:\\Program Files', 'Titan Production Suite');
  }
  if (process.platform === 'darwin') return '/Applications/Titan Production Suite';
  return path.join(os.homedir(), '.titan');
}

function getDiskSpace(targetDir: string): { totalGB: number; freeGB: number } | null {
  let probePath = path.resolve(targetDir);
  while (!existsSync(probePath)) {
    const parent = path.dirname(probePath);
    if (parent === probePath) return null;
    probePath = parent;
  }

  try {
    const stats = statfsSync(probePath);
    const totalBytes = stats.blocks * stats.bsize;
    const freeBytes = stats.bavail * stats.bsize;
    if (!Number.isFinite(totalBytes) || !Number.isFinite(freeBytes) || totalBytes <= 0 || freeBytes < 0) return null;
    return {
      totalGB: Math.round(totalBytes / (1024 ** 3) * 10) / 10,
      freeGB: Math.round(freeBytes / (1024 ** 3) * 10) / 10,
    };
  } catch {
    return null;
  }
}

function performSystemCheck(installDir = getDefaultInstallDir()): SystemCheck {
  const issues: string[] = [];
  const warnings: string[] = [];

  const totalMemGB = Math.round(os.totalmem() / (1024 ** 3) * 10) / 10;
  const freeMemGB = Math.round(os.freemem() / (1024 ** 3) * 10) / 10;
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model ?? 'Unknown';

  // Check memory
  if (totalMemGB < 4) {
    issues.push(`Insufficient RAM: ${totalMemGB} GB (minimum 4 GB required)`);
  } else if (totalMemGB < 8) {
    warnings.push(`Low RAM: ${totalMemGB} GB (8+ GB recommended)`);
  }

  // Check CPU cores
  if (cpus.length < 2) {
    warnings.push(`Single-core CPU detected (${cpuModel}). Multi-core recommended.`);
  }

  // Platform checks
  const platform = process.platform;
  const osType = os.type();
  const osRelease = os.release();

  if (platform === 'win32') {
    const majorVersion = parseInt(osRelease.split('.')[0] ?? '0', 10);
    if (majorVersion < 10) {
      issues.push(`Windows ${osRelease} is not supported. Windows 10+ required.`);
    }
  } else if (platform === 'darwin') {
    const [major] = osRelease.split('.').map(Number);
    if (major && major < 20) {
      issues.push(`macOS ${osRelease} is not supported. macOS 11 (Big Sur) required.`);
    }
  }

  // Query the filesystem containing the target install directory. If the
  // directory does not exist yet, walk to its nearest existing parent.
  const diskSpace = getDiskSpace(installDir);
  const totalSizeBytes = AVAILABLE_COMPONENTS
    .filter(c => c.selected)
    .reduce((sum, c) => sum + c.sizeBytes, 0);
  const requiredGB = Math.ceil(totalSizeBytes / (1024 ** 3) * 10) / 10;

  if (diskSpace && diskSpace.freeGB < requiredGB) {
    issues.push(`Insufficient disk space: ${requiredGB} GB needed, ${diskSpace.freeGB} GB available`);
  } else if (!diskSpace) {
    warnings.push('Available disk space could not be verified for the installation directory.');
  }

  return {
    platform,
    arch: process.arch,
    osVersion: osType,
    osRelease,
    totalMemoryGB: totalMemGB,
    freeMemoryGB: freeMemGB,
    cpuCores: cpus.length,
    cpuModel,
    diskSpaceGB: diskSpace?.totalGB ?? null,
    diskFreeGB: diskSpace?.freeGB ?? null,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron,
    passes: issues.length === 0,
    issues,
    warnings,
  };
}

// â”€â”€ Installation logic â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export interface InstallProgress {
  componentId: string;
  componentName: string;
  phase: 'downloading' | 'extracting' | 'installing' | 'configuring' | 'done' | 'error';
  progressPercent: number;
  bytesDownloaded: number;
  totalBytes: number;
  error?: string;
}

async function installComponents(
  components: InstallComponent[],
  _installDir: string,
  onProgress: (p: InstallProgress) => void,
): Promise<{ success: boolean; installedCount: number; errors: string[] }> {
  const selected = components.filter((component) => component.selected);
  const message = 'Installation is unavailable: no signed release artifact source is configured. No files were installed.';
  const errors: string[] = [];

  // Fail closed rather than reporting simulated downloads and writing manifests
  // that make an uninstalled component appear to be present.
  for (const component of selected) {
    errors.push(`${component.name}: ${message}`);
    onProgress({
      componentId: component.id,
      componentName: component.name,
      phase: 'error',
      progressPercent: 0,
      bytesDownloaded: 0,
      totalBytes: component.sizeBytes,
      error: message,
    });
    log.error('Component installation blocked: release artifacts are not configured', new Error(component.id));
  }

  return { success: false, installedCount: 0, errors };
}

async function activateLicense(licenseKey: string): Promise<{
  valid: boolean; licenseId: string; type: string; expiresAt: string; seats: number; error?: string;
}> {
  if (!/^TITAN-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(licenseKey)) {
    return { valid: false, licenseId: '', type: '', expiresAt: '', seats: 0,
      error: 'Invalid license key format. Expected: TITAN-XXXX-XXXX-XXXX' };
  }
  return { valid: false, licenseId: '', type: '', expiresAt: '', seats: 0,
    error: 'License activation is unavailable because no trusted license service is configured.' };
}

export interface DiscoveredDevice {
  id: string;
  name: string;
  vendor: string;
  model: string;
  type: 'printer' | 'cutter' | 'print-and-cut' | 'spectrophotometer';
  protocol: 'usb' | 'ethernet' | 'wifi';
  address: string;
  status: 'online' | 'offline' | 'unknown';
}

async function discoverDevices(): Promise<DiscoveredDevice[]> {
  log.warn('Device discovery unavailable: no hardware adapters are configured');
  return [];
}

// ── Service setup ──────────────────────────────────────────────────────────
async function setupDaemon(_installDir: string): Promise<{
  success: boolean; serviceInstalled: boolean; serviceRunning: boolean; error?: string;
}> {
  return {
    success: false,
    serviceInstalled: false,
    serviceRunning: false,
    error: 'Service registration is unavailable because no platform service installer is configured.',
  };
}

// ── Window creation ────────────────────────────────────────────────────────
let mainWindow: BrowserWindow | null = null;

async function createWindow(): Promise<BrowserWindow> {
  const win = new BrowserWindow({
    width: 780,
    height: 620,
    minWidth: 700,
    minHeight: 560,
    title: 'Titan Production Suite â€” Installer',
    backgroundColor: '#0D0D1A',
    frame: process.platform !== 'darwin',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 14 },
    show: false,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Enforce Content Security Policy
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.titan-suite.com wss://api.titan-suite.com",
        ],
      },
    });
  });

  win.once('ready-to-show', () => win.show());

  if (process.env['ELECTRON_RENDERER_URL']) {
    await win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

// â”€â”€ IPC handlers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function registerIpcHandlers(): void {
  // â”€â”€ Components â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:get-components', () => {
    return { components: AVAILABLE_COMPONENTS };
  });

  handleTrustedIpc('installer:set-components', (_event, selected: unknown) => {
    const validatedSelection = validateComponentSelection(selected);
    for (const comp of AVAILABLE_COMPONENTS) {
      if (!comp.required && comp.id in validatedSelection) {
        comp.selected = validatedSelection[comp.id]!;
      }
    }
    return { components: AVAILABLE_COMPONENTS };
  });

  // â”€â”€ System check â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:system-check', (_event, targetDir?: unknown) => {
    return performSystemCheck(targetDir === undefined ? getDefaultInstallDir() : normalizeInstallDir(targetDir));
  });

  // â”€â”€ Installation â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:get-install-dir', () => getDefaultInstallDir());

  handleTrustedIpc('installer:set-install-dir', (_event, dir: unknown) => {
    return { installDir: normalizeInstallDir(dir) };
  });

  handleTrustedIpc('installer:choose-directory', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose Installation Directory',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled) return { cancelled: true };
    return { path: result.filePaths[0] };
  });

  handleTrustedIpc('installer:install', async (_event, options: { installDir: unknown }) => {
    const installDir = normalizeInstallDir(options?.installDir);
    const components = AVAILABLE_COMPONENTS.filter(c => c.selected);

    const result = await installComponents(components, installDir, (progress) => {
      mainWindow?.webContents.send('installer:progress', progress);
    });

    return result;
  });

  // â”€â”€ License â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:activate-license', async (_event, { licenseKey }: { licenseKey: string }) => {
    const result = await activateLicense(licenseKey);
    if (result.valid) {
      log.info('License activated', { licenseId: result.licenseId, type: result.type });
    }
    return result;
  });

  handleTrustedIpc('installer:skip-license', () => ({
    valid: false, type: '', licenseId: '', expiresAt: '', seats: 0,
    error: 'Trial activation is unavailable until a trusted licensing service is configured.',
  }));

  // â”€â”€ Device discovery â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:discover-devices', async () => {
    const devices = await discoverDevices();
    return { devices };
  });

  handleTrustedIpc('installer:configure-device', async (_event, { deviceId }: { deviceId: string; settings: Record<string, unknown> }) => {
    log.warn('Device configuration unavailable: no hardware adapter is configured', { deviceId });
    return { success: false, error: 'No supported hardware adapter is configured.' };
  });

  // â”€â”€ Service setup â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:setup-service', async (_event, options: { installDir: unknown }) => {
    return setupDaemon(normalizeInstallDir(options?.installDir));
  });

  // â”€â”€ CLI flags â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('installer:get-cli-flags', () => {
    const args = process.argv.slice(2);
    const silent = args.includes('--silent') || args.includes('-s');
    const installDir = args.find(a => a.startsWith('--dir='))?.split('=')[1];
    const licenseKey = args.find(a => a.startsWith('--license='))?.split('=')[1];
    const noServices = args.includes('--no-services');
    const components = args.find(a => a.startsWith('--components='))?.split('=')[1]?.split(',');

    return {
      silent,
      installDir: installDir ?? null,
      licenseKey: licenseKey ?? null,
      noServices,
      components: components ?? null,
      isElevated: process.env['ELEVATED'] === 'true',
    };
  });

  // â”€â”€ System â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('system:get-info', () => ({
    version: TITAN_VERSION,
    platform: process.platform,
    arch: process.arch,
  }));

  handleTrustedIpc('system:open-external', async (_event, value: unknown) => {
    if (typeof value !== 'string' || value.length > 2048) return;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) {
        await shell.openExternal(url.toString());
      }
    } catch {
      log.warn('Blocked malformed external URL');
    }
  });

  // â”€â”€ Window â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  handleTrustedIpc('window:close', () => mainWindow?.close());
}

// â”€â”€ App lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
app.whenReady().then(async () => {
  registerIpcHandlers();
  mainWindow = await createWindow();

  // Handle silent install mode
  const args = process.argv.slice(2);
  if (args.includes('--silent') || args.includes('-s')) {
    log.info('Silent install mode detected');
    let installDir: string;
    try {
      const requestedDir = args.find(a => a.startsWith('--dir='))?.slice('--dir='.length);
      installDir = normalizeInstallDir(
        requestedDir ?? path.join(process.env['PROGRAMFILES'] ?? 'C:\\Program Files', 'Titan Production Suite'),
      );
    } catch (error) {
      process.exitCode = 1;
      log.error('Silent install rejected an invalid destination directory', error instanceof Error ? error : new Error(String(error)));
      app.quit();
      return;
    }
    const components = AVAILABLE_COMPONENTS.filter(c => c.selected);

    const result = await installComponents(components, installDir, (progress) => {
      log.info('Silent install progress', { component: progress.componentId, phase: progress.phase, pct: progress.progressPercent });
    });

    if (!result.success) {
      process.exitCode = 1;
      log.error('Silent install failed', new Error(result.errors.join('; ')));
    } else {
      log.info('Silent install complete');
    }
    app.quit();
  }
}).catch((e: unknown) => {
  log.error('Installer failed to start', e instanceof Error ? e : new Error(String(e)));
  app.quit();
});

app.on('window-all-closed', () => {
  app.quit();
});

// Prevent navigation to external URLs
app.on('web-contents-created', (_event, contents) => {
  const configuredDevOrigin = process.env['ELECTRON_RENDERER_URL']
    ? (() => {
        try { return new URL(process.env['ELECTRON_RENDERER_URL']!).origin; }
        catch { return null; }
      })()
    : null;

  contents.on('will-navigate', (event, url) => {
    let allowed = false;
    try {
      const target = new URL(url);
      if (target.protocol === 'file:') {
        const expectedRenderer = path.resolve(path.join(__dirname, '../renderer/index.html'));
        allowed = path.resolve(fileURLToPath(target)) === expectedRenderer;
      } else {
        allowed = configuredDevOrigin !== null && target.origin === configuredDevOrigin;
      }
    } catch {
      allowed = false;
    }
    if (!allowed) event.preventDefault();
  });

  contents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (target.protocol === 'https:' && !target.username && !target.password) {
        void shell.openExternal(target.toString());
      }
    } catch {
      log.warn('Blocked malformed external navigation URL');
    }
    return { action: 'deny' };
  });
});

