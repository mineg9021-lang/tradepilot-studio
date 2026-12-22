/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DERIV_APP_ID: string;
  readonly VITE_DERIV_ENV: "demo" | "live";
  readonly VITE_DERIV_REDIRECT_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}