import { defineConfig } from "wxt";
import { cp } from "node:fs/promises";
import { join } from "node:path";

export default defineConfig({
  manifest: {
    name: "__MSG_extensionName__",
    description: "__MSG_extensionDescription__",
    default_locale: "en",
    minimum_chrome_version: "134",
    permissions: ["storage", "unlimitedStorage", "activeTab"],
    host_permissions: ["https://api.mymemory.translated.net/*"],
    optional_host_permissions: ["https://*/*", "http://*/*"],
    content_security_policy: {
      extension_pages:
        "script-src 'self' 'wasm-unsafe-eval'; object-src 'none'",
    },
  },
  hooks: {
    "build:manifestGenerated": (_wxt, manifest) => {
      if (manifest.action) manifest.action.default_title = "__MSG_actionTitle__";
    },
    "build:done": async (wxt) => {
      for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
        await cp(
          join("node_modules/pdfjs-dist", dir),
          join(wxt.config.outDir, "pdf-assets", dir),
          { recursive: true },
        );
      }
    },
  },
});
