/**
 * NFC stub for web — NFC not available in browsers
 */

interface UseNFCParams {
  handler: (url: string) => Promise<boolean>;
  isScanning: boolean;
  setIsScanning: (value: boolean) => void;
}

interface UseNFCReturn {
  isSupported: boolean;
  error: string | null;
  startScanning: () => void;
  stopScanning: () => void;
}

export const useNFC = (_params: UseNFCParams): UseNFCReturn => ({
  isSupported: false,
  error: 'NFC not available on web',
  startScanning: () => {},
  stopScanning: () => {},
});

export type { UseNFCReturn, UseNFCParams };
