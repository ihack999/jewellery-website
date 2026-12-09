// Node 22+; launches a disposable Chrome profile and a loopback-only static server.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFile, stat, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
// Named historical suites exercise the archived markup and its shared assets.
const suites = {
  '--legacy': 'journey_assertions', '--performance': 'measure_performance',
  '--mobile-site': 'mobile_site_assertions', '--accessibility': 'accessibility_assertions',
  '--screen-reader': 'screen_reader_assertions', '--experience': 'experience_assertions',
  '--photography': 'photography_assertions', '--studio-mobile': 'studio_mobile_assertions',
  '--metals': 'metal_assertions', '--side-settings': 'side_settings_assertions',
  '--ar-tracking': 'ar_tracking_assertions', '--ar-contact': 'ar_contact_assertions',
  '--ar-placement': 'ar_placement_assertions', '--ar-lighting': 'ar_lighting_assertions',
  '--ar-rendering': 'ar_render_assertions', '--ar-body-fit': 'ar_body_assertions'
};
const flag = process.argv[2];
const preview = flag === '--studio-preview';
const historical = Boolean(flag && !preview);
if (historical && !Object.hasOwn(suites, flag)) throw Error(`Unknown suite: ${flag}`);
const publicRoot = resolve(root, historical ? 'legacy-v1' : preview ? '.cache/studio-preview' : 'dist');
if (!historical) {
  const command = preview ? ['--studio-preview'] : [];
  const build = spawnSync(process.execPath, [resolve(root, 'src/build.mjs'), ...command], { stdio: 'inherit' });
  if (build.status !== 0) process.exit(1);
  const check = spawnSync('python3', [resolve(root, 'scripts/check_static.py'), publicRoot], { stdio: 'inherit' });
  if (check.status !== 0) process.exit(1);
  if (preview) {
    for (const suite of ["design_session","metals","side_settings","setting_reflections","ar_tracking","ar_contact","ar_placement","ar_lighting","ar_render","ar_body_fit"]) {
      const result = spawnSync(process.execPath, [resolve(root, "scripts/check_" + suite + ".mjs")], { encoding: "utf8" });
      if (result.status !== 0) { console.error(result.stderr || result.stdout); process.exit(1); }
      console.log("PASS: " + suite);
    }
  } else {
    const tests = spawnSync(process.execPath, ['--test', resolve(root, 'scripts/checkout.test.cjs'), resolve(root, 'scripts/integration.test.cjs')], {stdio:'inherit'});
    if (tests.status !== 0) process.exit(1);
  }
}
let nextRelease;
const mime = {'.mjs':'text/javascript','.wasm':'application/wasm','.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
const server = createServer(async (req, res) => {
  if (!['GET','HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let base = publicRoot;
    if (historical && pathname.startsWith('/assets/')) base = resolve(root, 'assets');
    if (historical && /^\/scripts\/ar_\w+_fixtures\.js$/.test(pathname)) base = resolve(root, 'scripts');
    const relative = base === publicRoot ? pathname : pathname.slice(pathname.indexOf('/', 1));
    if (nextRelease && req.headers['x-storefront-fixture'] === 'next') base = resolve(nextRelease, 'dist');
    let path = resolve(base, '.' + relative);
    if (path !== base && !path.startsWith(base + sep)) throw Error('Outside public files');
    if ((await stat(path)).isDirectory()) path = resolve(path, 'index.html');
    let data = await readFile(path);
    const compressed = (!historical || flag === '--performance') && ['.html','.js','.css','.json','.svg'].includes(extname(path)) && /gzip/.test(req.headers['accept-encoding'] || '');
    if (compressed) data = gzipSync(data);
    res.writeHead(200, {'Content-Type':mime[extname(path)] || 'application/octet-stream','Cache-Control':'no-store', ...(compressed ? {'Content-Encoding':'gzip', 'Vary':'Accept-Encoding'} : {})});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const profile = await mkdtemp(resolve(tmpdir(), 'tjc-regression-'));
let chrome;
try {
  if (!flag) {
    const { buildNextRelease } = await import('./release_fixture.mjs');
    nextRelease = await buildNextRelease(root);
  }
  const executable = process.env.CHROME_BIN || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
  chrome = spawn(executable, ['--headless=new','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--enable-unsafe-swiftshader','about:blank'], {stdio:'ignore'});
  let launchError;
  chrome.on('error', error => { launchError = error; });
  let port;
  for (let i = 0; i < 100; i++) {
    if (launchError) throw launchError;
    try { port = Number((await readFile(resolve(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]); break; } catch {}
    await new Promise(resolve => setTimeout(resolve,100));
  }
  if (!port) throw Error('Chrome did not start; set CHROME_BIN to a supported Chrome executable.');
  process.env.TJC_TEST_ORIGIN = `http://127.0.0.1:${server.address().port}`;
  process.env.TJC_TEST_CDP = `http://127.0.0.1:${port}`;
  await import(`./${preview ? 'studio_integration_assertions' : suites[flag] || 'storefront_assertions'}.mjs`);
  if (!flag) {
    await import('./storefront_release_assertions.mjs');
    await import('./storefront_accessibility_performance.mjs');
  }
} finally {
  if (chrome?.pid && chrome.exitCode === null) {
    const stopped = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await stopped;
  }
  if (nextRelease) await rm(nextRelease, { recursive: true, force: true });
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  await rm(profile, {recursive:true,force:true,maxRetries:5,retryDelay:100});
}
