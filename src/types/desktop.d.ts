export interface DesktopFilePayload {
  name: string;
  sizeBytes: number;
  data: Uint8Array;
}

export interface FolioDesktopBridge {
  isDesktop: boolean;
  consumePendingFiles: () => Promise<DesktopFilePayload[]>;
  onOpenFile: (callback: (payload: DesktopFilePayload) => void) => () => void;
}

declare global {
  interface Window {
    folioDesktop?: FolioDesktopBridge;
  }
}
