// One command for the Windows demo: build the board, start the device server, open the board.
//   npm run demo            (opens Edge in app mode, full screen)
//   npm run demo -- --no-open
import {spawn, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = process.env.LUACH_PORT ?? '8770';
const url = `http://127.0.0.1:${port}/board.html`;
const win = process.platform === 'win32';

console.log('בונה את הלוח...');
const b = spawnSync('npm', ['run', 'build', '-w', '@luach/web'], {cwd: root, stdio: 'inherit', shell: win});
if (b.status !== 0) { console.error('הבנייה נכשלה'); process.exit(1); }

const server = spawn('npx', ['tsx', 'packages/server-node/src/main.ts'], {
  cwd: root, stdio: 'inherit', shell: win,
  env: {...process.env, LUACH_PORT: port, LUACH_STATIC_DIR: join(root, 'apps', 'web', 'dist')},
});

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/info`); if (r.ok) return true; } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 500));
  }
  return false;
}

if (!process.argv.includes('--no-open') && await waitUp()) {
  console.log(`הלוח פתוח: ${url}`);
  console.log('יציאה ממסך מלא: F11 או Alt+F4. עצירת השרת: Ctrl+C בחלון הזה.');
  if (win) {
    const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
    if (edge) spawn(edge, [`--app=${url}`, '--start-fullscreen', '--no-first-run'], {detached: true, stdio: 'ignore'}).unref();
    else spawn('cmd', ['/c', 'start', '', url], {detached: true, stdio: 'ignore'}).unref();
  } else {
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], {detached: true, stdio: 'ignore'}).unref();
  }
}

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.kill(); process.exit(0); });
server.on('exit', code => process.exit(code ?? 0));
