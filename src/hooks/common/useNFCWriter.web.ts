/**
 * NFC Writer stub for web — NFC not available in browsers
 */

interface UseNFCWriterReturn {
  isWriting: boolean;
  writeProfileUrl: (url: string) => Promise<boolean>;
  cancelWrite: () => Promise<void>;
}

export const useNFCWriter = (): UseNFCWriterReturn => ({
  isWriting: false,
  writeProfileUrl: async () => false,
  cancelWrite: async () => {},
});
