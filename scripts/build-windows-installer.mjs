// Builds dist/LuachSetup.exe: ONE file the user double-clicks. Nothing else to install (Node is inside).
//   npm run build:windows
// Steps: board build -> bundle the device server + service (esbuild) -> luach.exe (Node single executable
// application) -> payload (luach.exe, www.zip, luach-tv.apk, install/uninstall scripts) -> IExpress
// (built into Windows) self-extracting setup that runs install.ps1.
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'build', 'win');
const payload = join(out, 'payload');
const dist = join(root, 'dist');
const win = process.platform === 'win32';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, {stdio: 'inherit', cwd: root, shell: win && cmd === 'npm', ...opts});
const mb = (f) => `${(statSync(f).size / 1048576).toFixed(1)} MB`;

rmSync(out, {recursive: true, force: true});
mkdirSync(payload, {recursive: true});
mkdirSync(dist, {recursive: true});

console.log('1/6 board + phone admin');
run('npm', ['run', 'build', '-w', '@luach/web']);

console.log('2/6 one JavaScript file: device server + Windows service');
await build({
  entryPoints: [join(root, 'apps', 'windows', 'service.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  outfile: join(out, 'luach.cjs'), legalComments: 'none', logLevel: 'warning',
});

console.log('3/6 luach.exe (Node.js built in)');
writeFileSync(join(out, 'sea-config.json'), JSON.stringify({
  main: join(out, 'luach.cjs'), output: join(out, 'sea.blob'), disableExperimentalSEAWarning: true, useCodeCache: false,
}));
run(process.execPath, ['--experimental-sea-config', join(out, 'sea-config.json')]);
const exe = join(payload, 'luach.exe');
copyFileSync(process.execPath, exe);
run(process.execPath, [join(root, 'node_modules', 'postject', 'dist', 'cli.js'), exe, 'NODE_SEA_BLOB', join(out, 'sea.blob'),
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--overwrite']);
console.log(`   luach.exe ${mb(exe)}`);

console.log('4/6 board files (www.zip) and the TV app');
run('powershell.exe', ['-NoProfile', '-Command',
  `Compress-Archive -Path '${join(root, 'apps', 'web', 'dist')}\\*' -DestinationPath '${join(payload, 'www.zip')}' -Force`]);
const apk = join(dist, 'luach-tv-0.1.0.apk');
if (existsSync(apk)) copyFileSync(apk, join(payload, 'luach-tv.apk'));
else console.warn('   (no dist/luach-tv-0.1.0.apk: the PC will not offer the TV app; build apps/android first)');
for (const f of ['install.ps1', 'uninstall.ps1', 'setup.cmd']) copyFileSync(join(root, 'apps', 'windows', 'setup', f), join(payload, f));

console.log('5/6 self-extracting setup (IExpress)');
const files = ['luach.exe', 'www.zip', 'install.ps1', 'uninstall.ps1', 'setup.cmd', ...(existsSync(join(payload, 'luach-tv.apk')) ? ['luach-tv.apk'] : [])];
const target = join(dist, 'LuachSetup.exe');
rmSync(target, {force: true});
const sed = [
  '[Version]', 'Class=IEXPRESS', 'SEDVersion=3',
  '[Options]', 'PackagePurpose=InstallApp', 'ShowInstallProgramWindow=0', 'HideExtractAnimation=1', 'UseLongFileName=1',
  'InsideCompressed=0', 'CAB_FixedSize=0', 'CAB_ResvCodeSigning=0', 'RebootMode=N',
  'InstallPrompt=%InstallPrompt%', 'DisplayLicense=%DisplayLicense%', 'FinishMessage=%FinishMessage%', 'TargetName=%TargetName%',
  'FriendlyName=%FriendlyName%', 'AppLaunched=%AppLaunched%', 'PostInstallCmd=%PostInstallCmd%',
  'AdminQuietInstCmd=%AdminQuietInstCmd%', 'UserQuietInstCmd=%UserQuietInstCmd%', 'SourceFiles=SourceFiles',
  '[Strings]', 'InstallPrompt=', 'DisplayLicense=', 'FinishMessage=', `TargetName=${target}`, 'FriendlyName=Luach - shul board',
  'AppLaunched=cmd /c setup.cmd', 'PostInstallCmd=<None>', 'AdminQuietInstCmd=', 'UserQuietInstCmd=',
  ...files.map((f, i) => `FILE${i}="${f}"`),
  '[SourceFiles]', `SourceFiles0=${payload}\\`,
  '[SourceFiles0]', ...files.map((_, i) => `%FILE${i}%=`),
].join('\r\n');
const sedFile = join(out, 'luach.sed');
writeFileSync(sedFile, sed, 'latin1');
execFileSync('iexpress.exe', ['/N', '/Q', sedFile], {stdio: 'inherit'});
if (!existsSync(target)) throw new Error('IExpress did not produce LuachSetup.exe');

console.log(`6/6 done: ${target} (${mb(target)})`);
