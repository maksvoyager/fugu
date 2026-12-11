import { X509Certificate } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';

// AAB подписывается как JAR. Проверяем подпись и совпадение с upload-сертификатом.
const bundle = resolve(process.argv[2] || 'android/app/build/outputs/bundle/release/app-release.aab');
const certificate = resolve(process.argv[3] || join(homedir(), '.bloop-signing/bloop-upload-cert.pem'));
if (!process.env.JAVA_HOME) throw new Error('Set JAVA_HOME to JDK 21 first.');
if (!existsSync(bundle) || !existsSync(certificate)) throw new Error('Bundle or upload certificate not found.');
const executable = name => join(process.env.JAVA_HOME, 'bin', `${name}${process.platform === 'win32' ? '.exe' : ''}`);
const verification = execFileSync(executable('jarsigner'), ['-J-Xmx128m', '-J-XX:+UseSerialGC', '-J-Duser.language=en', '-verify', bundle], { encoding: 'utf8' });
if (!verification.includes('jar verified.') || verification.includes('unsigned entries')) {
  throw new Error('Bundle signature verification failed or unsigned entries detected.');
}
const publicCertificate = execFileSync(executable('keytool'), ['-J-Xmx64m', '-printcert', '-jarfile', bundle, '-rfc'], { encoding: 'utf8' });
const pem = publicCertificate.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/)?.[0];
if (!pem) throw new Error('Signed bundle has no certificate.');
const actual = new X509Certificate(pem);
const expected = new X509Certificate(readFileSync(certificate));
if (actual.fingerprint256 !== expected.fingerprint256) throw new Error('Bundle signed with a different key.');
console.log(`[Release] Signature verified; matches BLOOP upload certificate. SHA-256: ${actual.fingerprint256}`);
console.log(`[Release] AAB: ${bundle}`);
