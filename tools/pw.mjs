import { chromium } from 'playwright';
import fs from 'node:fs';

/* The browser path is resolved, not hard-coded. This used to name a revision
   (chromium-1194) and it broke the moment the container was rebuilt with
   chromium-1243 — every capture tool in this folder died at once, on a
   difference that has nothing to do with any of them. Take the first path that
   exists, newest revision first, and let CHROME= override for a local run. */
function findChrome() {
  const envPath = process.env.CHROME || process.env.CHROME_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;

  const roots = ['/opt/pw-browsers', `${process.env.HOME || ''}/.cache/ms-playwright`];
  const found = [];
  for (const root of roots) {
    let names = [];
    try { names = fs.readdirSync(root); } catch { continue; }
    for (const n of names) {
      if (!/^chromium(-\d+)?$/.test(n)) continue;
      for (const leaf of ['chrome-linux/chrome', 'chrome-linux64/chrome']) {
        const p = `${root}/${n}/${leaf}`;
        if (fs.existsSync(p)) found.push([Number((n.match(/\d+/) || [0])[0]), p]);
      }
    }
  }
  if (found.length) return found.sort((a, b) => b[0] - a[0])[0][1];

  // Playwright's own resolver, if it has a browser registered.
  try { return chromium.executablePath(); } catch { return undefined; }
}

export const CHROME = findChrome();
export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
// The egress proxy resets jumbo post-quantum TLS1.3 ClientHellos from chromium.
// Capping at tls1.2 + disabling PQ/ECH shrinks the hello to ~440B and it goes through.
export const NET_ARGS = [
  '--no-sandbox', '--disable-dev-shm-usage',
  '--disable-features=PostQuantumKyber,EncryptedClientHello,UseMLKEM',
  '--ssl-version-max=tls1.2',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--enable-webgl', '--enable-gpu-rasterization', '--ignore-gpu-blocklist',
];
/**
 * `local: true` launches with no proxy at all. The egress proxy answers plain
 * requests to 127.0.0.1 with 405, and its bypass list does not reliably keep
 * loopback out, so screenshotting the dev server needs the proxy gone rather
 * than merely bypassed. External captures still need it.
 */
export async function launch(extraArgs = [], opts = {}) {
  const { local = false, ...rest } = opts;
  return chromium.launch({
    executablePath: CHROME,
    args: [...NET_ARGS, ...extraArgs],
    ...(local ? {} : { proxy: { server: process.env.HTTPS_PROXY || 'http://127.0.0.1:36275' } }),
    ...rest,
  });
}
export const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
export const MOBILE  = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
export async function ctx(b, o = {}) {
  return b.newContext({ userAgent: UA, locale: 'en-US', ...o });
}

export const STEALTH = () => {
  Object.defineProperty(navigator,'webdriver',{get:()=>undefined});
  Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>10});
  Object.defineProperty(navigator,'deviceMemory',{get:()=>8});
  window.chrome = { runtime:{} };
  const spoof = (proto) => {
    if (!proto) return;
    const gp = proto.getParameter;
    proto.getParameter = function(p){
      if (p === 37445) return 'Apple';
      if (p === 37446) return 'Apple M2 Pro';
      if (p === 7936)  return 'WebKit';
      if (p === 7937)  return 'WebKit WebGL';
      return gp.apply(this, arguments);
    };
  };
  spoof(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
  spoof(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);
};
