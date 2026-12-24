---
"@aqmoney/web": patch
---

Return 404 without caching for missing static assets, prevent the service worker from caching HTML as an asset, and reload automatically if a lazy route chunk fails to load after an update.
