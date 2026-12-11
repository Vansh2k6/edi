/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_BENCH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
