export interface DesktopFilePayload {
  name: string;
  sizeBytes: number;
  data: Uint8Array;
}

export interface DesktopCachedDocument {
  id: string;
  name: string;
  format: string;
  sizeBytes: number;
  addedAt: string;
  numPages?: number;
  data: Uint8Array;
}

export interface ReadMyFileDesktopBridge {
  isDesktop: boolean;
  consumePendingFiles: () => Promise<DesktopFilePayload[]>;
  onOpenFile: (callback: (payload: DesktopFilePayload) => void) => () => void;
  cacheLoadAll: () => Promise<DesktopCachedDocument[]>;
  cacheSave: (item: DesktopCachedDocument) => Promise<boolean>;
  cacheDelete: (id: string) => Promise<boolean>;
  cacheClear: () => Promise<boolean>;
}

declare global {
  interface Window {
    readMyFileDesktop?: ReadMyFileDesktopBridge;
  }
}
