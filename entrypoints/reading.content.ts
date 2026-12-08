import { defineContentScript } from "wxt/utils/define-content-script";
import { installReading } from "../lib/reading";
import "../ui/marks.css";
export default defineContentScript({
  matches: ["http://*/*", "https://*/*", "file:///*"],
  excludeMatches: [
    "https://chromewebstore.google.com/*",
    "https://microsoftedge.microsoft.com/addons/*",
  ],
  runAt: "document_idle",
  cssInjectionMode: "manifest",
  main() {
    if (document.body)
      installReading(document.body, () => ({
        title: document.title,
        url: location.href,
      }));
  },
});
