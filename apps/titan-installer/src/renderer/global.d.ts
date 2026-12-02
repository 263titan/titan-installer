import type { InstallerBridgeApi } from "../preload/index.js";

declare global {
  interface Window {
    installer: InstallerBridgeApi;
  }
}

export {};
