/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_LLM_API_KEY?: string;
  /** Override the ELM327 BLE service UUID (default 0xFFF0). Example: 0x18F0 adapters. */
  readonly VITE_OBD_SERVICE_UUID?: string;
  /** Override the notify characteristic UUID (default 0xFFF1). */
  readonly VITE_OBD_NOTIFY_UUID?: string;
  /** Override the write characteristic UUID (default 0xFFF2). */
  readonly VITE_OBD_WRITE_UUID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
