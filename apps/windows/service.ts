// luach.exe: the whole Windows board in one program (Node is built in; see scripts/build-windows-installer.mjs).
//   luach.exe              run: device server on port 8770 + the board full screen in Edge
//   luach.exe --stop       stop the running board (desktop shortcut "עצירה")
//   luach.exe --no-browser server only
// Files next to the exe: www\ (board, phone admin, tv.apk). Data and log: %LOCALAPPDATA%\Luach.
// If anything crashes the process exits, and the Task Scheduler entry starts it again within a minute.
import {execFileSync, spawn} from 'node:child_process';
import {appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {createServer} from '@luach/server-node';

const exeDir = dirname(process.execPath);
const home = join(process.env.LOCALAPPDATA ?? join(process.env.USERPROFILE ?? '.', 'AppData', 'Local'), 'Luach');
const dataDir = process.env.LUACH_DATA_DIR ?? join(home, 'data');
const port = Number(process.env.LUACH_PORT ?? 8770);
const pidFile = join(home, 'service.pid');
const stopFile = join(home, 'stop');
const logFile = join(home, 'service.log');
const url = `http://127.0.0.1:${port}/board.html`;
mkdirSync(dataDir, {recursive: true});

const log = (m: string): void => {
  const line = `${new Date().toISOString()} ${m}\n`;
  try { appendFileSync(logFile, line); } catch { /* ignore */ }
  process.stdout.write(line);
};
const killTree = (pid: number): void => { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {stdio: 'ignore'}); } catch { /* gone */ } };

if (process.argv.includes('--stop')) {
  writeFileSync(stopFile, new Date().toISOString());
  if (existsSync(pidFile)) {
    const pids = JSON.parse(readFileSync(pidFile, 'utf8')) as {service?: number; edge?: number};
    for (const pid of [pids.edge, pids.service]) if (pid && pid !== process.pid) killTree(pid);
    rmSync(pidFile, {force: true});
  }
  log('stopped by --stop');
  process.exit(0);
}

rmSync(stopFile, {force: true});
const pids = {service: process.pid, edge: 0};
const savePids = (): void => writeFileSync(pidFile, JSON.stringify(pids));
savePids();
process.on('uncaughtException', e => { log(`crash: ${e.stack ?? e}`); process.exit(1); });
process.on('unhandledRejection', e => { log(`crash: ${String(e)}`); process.exit(1); });

function edgePath(): string | null {
  for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
    if (!base) continue;
    const p = join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe');
    if (existsSync(p)) return p;
  }
  return null;
}

function startBoard(): void {
  if (existsSync(stopFile) || process.argv.includes('--no-browser')) return;
  const edge = edgePath();
  if (!edge) { log(`Microsoft Edge not found: open ${url} manually`); return; }
  const child = spawn(edge, ['--kiosk', url, '--edge-kiosk-type=fullscreen', '--no-first-run', `--user-data-dir=${join(home, 'edge-profile')}`,
    '--disable-features=Translate', '--overscroll-history-navigation=0'], {stdio: 'ignore'});
  pids.edge = child.pid ?? 0;
  savePids();
  log('board window opened');
  child.on('exit', () => {
    if (existsSync(stopFile)) return;
    log('board window closed: reopening in 30 s');
    setTimeout(startBoard, 30_000);
  });
}

const server = createServer({dataDir, staticDir: join(exeDir, 'www'), platform: 'windows', log});
log(`start (exe ${process.execPath}, data ${dataDir})`);
server.listen(port, '0.0.0.0').then(({port: p}) => {
  log(`board: http://127.0.0.1:${p}/board.html`);
  startBoard();
}).catch(e => { log(`cannot listen on ${port}: ${String(e)}`); process.exit(1); });

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => { writeFileSync(stopFile, 'signal'); if (pids.edge) killTree(pids.edge); process.exit(0); });
}
