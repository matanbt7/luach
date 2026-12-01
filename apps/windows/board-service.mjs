// Windows board service: keeps the device server and the full-screen board running.
//   node apps/windows/board-service.mjs            run (started at sign-in by the scheduled task)
//   node apps/windows/board-service.mjs --stop     stop the service, the server and the board window
//   --no-browser                                   server only (tests)
// - The device server restarts by itself if it stops (backoff 2 s .. 60 s).
// - The board opens in Edge kiosk mode with its own profile, and reopens if it closes, unless stopped.
// - Data: %LOCALAPPDATA%\Luach\data (settings, content, pairing). Logs: %LOCALAPPDATA%\Luach\service.log
import {spawn, execFileSync} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const home = join(process.env.LOCALAPPDATA ?? join(process.env.USERPROFILE ?? '.', 'AppData', 'Local'), 'Luach');
const dataDir = process.env.LUACH_DATA_DIR ?? join(home, 'data');
const port = process.env.LUACH_PORT ?? '8770';
const pidFile = join(home, 'service.pid');
const stopFile = join(home, 'stop');
const logFile = join(home, 'service.log');
const url = `http://127.0.0.1:${port}/board.html`;
mkdirSync(dataDir, {recursive: true});

const log = (m) => {
  const line = `${new Date().toISOString()} ${m}\n`;
  try { appendFileSync(logFile, line); } catch { /* ignore */ }
  process.stdout.write(line);
};
const killTree = (pid) => { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {stdio: 'ignore'}); } catch { /* gone */ } };

if (process.argv.includes('--stop')) {
  writeFileSync(stopFile, new Date().toISOString());
  if (existsSync(pidFile)) {
    const pids = JSON.parse(readFileSync(pidFile, 'utf8'));
    for (const pid of [pids.edge, pids.server, pids.service].filter(Boolean)) killTree(pid);
    rmSync(pidFile, {force: true});
  }
  log('stopped by --stop');
  process.exit(0);
}

rmSync(stopFile, {force: true});
const pids = {service: process.pid, server: 0, edge: 0};
const savePids = () => writeFileSync(pidFile, JSON.stringify(pids));
savePids();

// ---------------------------------------------------------------- device server
let backoff = 2000;
function startServer() {
  if (existsSync(stopFile)) return;
  const child = spawn(process.execPath, ['--import', 'tsx', join(root, 'packages', 'server-node', 'src', 'main.ts')], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    env: {...process.env, LUACH_PORT: port, LUACH_DATA_DIR: dataDir, LUACH_STATIC_DIR: join(root, 'apps', 'web', 'dist')},
  });
  pids.server = child.pid ?? 0; savePids();
  const started = Date.now();
  child.stdout.on('data', d => log(`server: ${String(d).trim()}`));
  child.stderr.on('data', d => log(`server error: ${String(d).trim()}`));
  child.on('exit', code => {
    log(`server exited (${code})`);
    if (existsSync(stopFile)) return;
    if (Date.now() - started > 60_000) backoff = 2000; // it ran fine for a while: restart quickly
    setTimeout(startServer, backoff);
    backoff = Math.min(60_000, backoff * 2);
  });
}

async function serverUp() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/info`); if (r.ok) return true; } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}

// ---------------------------------------------------------------- board window (Edge kiosk)
function edgePath() {
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  for (const base of pf) {
    const p = join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    if (existsSync(p)) return p;
  }
  return null;
}
function startBoard() {
  if (existsSync(stopFile) || process.argv.includes('--no-browser')) return;
  const edge = edgePath();
  if (!edge) { log('Microsoft Edge not found: open the board manually at ' + url); return; }
  const profile = join(home, 'edge-profile'); // its own profile: never touches the user's browsing
  const child = spawn(edge, [
    `--kiosk`, url, '--edge-kiosk-type=fullscreen', '--no-first-run', `--user-data-dir=${profile}`,
    '--disable-features=Translate', '--overscroll-history-navigation=0', '--autoplay-policy=no-user-gesture-required',
  ], {stdio: 'ignore', detached: false});
  pids.edge = child.pid ?? 0; savePids();
  log('board window opened');
  child.on('exit', () => {
    if (existsSync(stopFile)) return;
    log('board window closed: reopening in 30 s');
    setTimeout(startBoard, 30_000);
  });
}

log(`service start (root ${root}, data ${dataDir})`);
startServer();
if (await serverUp()) startBoard(); else log('server did not start in 60 s');

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { writeFileSync(stopFile, 'signal'); killTree(pids.edge); killTree(pids.server); process.exit(0); });
}
