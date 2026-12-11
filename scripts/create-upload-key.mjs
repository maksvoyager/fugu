import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

// Однократная генерация upload key. Секреты не попадают в аргументы процессов/логи/Git.
const directory = join(homedir(), '.bloop-signing');
const keystore = join(directory, 'bloop-upload.jks');
const properties = join(directory, 'signing.properties');
if (existsSync(directory)) throw new Error('Signing directory already exists. Existing keys will not be overwritten.');
const javaHome = process.env.JAVA_HOME;
if (!javaHome) throw new Error('Set JAVA_HOME to JDK 21 first.');
const keytool = join(javaHome, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');
if (!existsSync(keytool)) throw new Error('keytool not found in JAVA_HOME.');
mkdirSync(directory, { mode: 0o700 });
if (process.platform === 'win32') {
  const userSid = execFileSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' })
    .match(/S-1-5-[\d-]+/)?.[0];
  if (!userSid) throw new Error('Unable to determine current user SID.');
  execFileSync('icacls.exe', [directory, '/inheritance:r', '/grant:r',
    `*${userSid}:(OI)(CI)F`, '*S-1-5-18:(OI)(CI)F'], { stdio: 'ignore' });
}
const password = randomBytes(32).toString('base64url');
const env = { ...process.env, BLOOP_KEY_PASSWORD: password };
const result = spawnSync(keytool, ['-genkeypair', '-keystore', keystore,
  '-storetype', 'JKS', '-alias', 'bloop-upload', '-keyalg', 'RSA', '-keysize', '3072',
  '-sigalg', 'SHA256withRSA', '-validity', '10000', '-dname', 'CN=BLOOP Upload',
  '-storepass:env', 'BLOOP_KEY_PASSWORD', '-keypass:env', 'BLOOP_KEY_PASSWORD'],
{ env, encoding: 'utf8' });
if (result.status !== 0) throw new Error('Upload key generation failed; inspect local keytool setup. No secrets printed.');
writeFileSync(properties, [
  '# PRIVATE: backup with the keystore; do not share or commit.',
  `storeFile=${keystore.replaceAll('\\', '/')}`,
  `storePassword=${password}`, 'keyAlias=bloop-upload', `keyPassword=${password}`, '',
].join('\n'), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
// Публичный сертификат нужен для регистрации/сброса upload key; приватный ключ не экспортируем.
const certificate = join(directory, 'bloop-upload-cert.pem');
const exported = spawnSync(keytool, ['-exportcert', '-rfc', '-alias', 'bloop-upload',
  '-keystore', keystore, '-storepass:env', 'BLOOP_KEY_PASSWORD', '-file', certificate],
{ env, encoding: 'utf8' });
if (exported.status !== 0) throw new Error('Key created, but certificate export failed. Do not generate a second key.');
console.log(`Upload key created in ${directory}. Passwords stored only in signing.properties. Back up this folder privately.`);
