interface ElectronUpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'up-to-date'
    | 'available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | 'unsupported';
  currentVersion: string;
  version?: string;
  percent?: number;
  message?: string;
}

interface ElectronAppBridge {
  isElectron: true;
  platform: string;
  getUpdateStatus: () => Promise<ElectronUpdateStatus>;
  checkForUpdates: () => Promise<ElectronUpdateStatus>;
  installUpdate: () => Promise<boolean>;
  onUpdateStatus: (callback: (status: ElectronUpdateStatus) => void) => () => void;
}

interface Window {
  electronApp?: ElectronAppBridge;
}

declare const __APP_VERSION__: string;
