import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

// Низкопамятный fallback: только уже упакованный release bundle после Gradle/lint.
const input = resolve('android/app/build/intermediates/intermediary_bundle/release/packageReleaseBundle/intermediary-bundle.aab');
const output = resolve('BLOOP-release.aab');
const propertiesFile = process.env.BLOOP_SIGNING_PROPERTIES || join(homedir(), '.bloop-signing/signing.properties');
if (!process.env.JAVA_HOME || !existsSync(input)) throw new Error('JDK or packaged release bundle missing.');
if (existsSync(output)) throw new Error('BLOOP-release.aab already exists; will not overwrite it.');
const properties = Object.fromEntries(readFileSync(propertiesFile, 'utf8').split(/\r?\n/)
  .filter(line => line && !line.startsWith('#')).map(line => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator), line.slice(separator + 1)];
  }));
for (const name of ['storeFile', 'storePassword', 'keyAlias', 'keyPassword']) {
  if (!properties[name]) throw new Error(`Missing signing property: ${name}`);
}
const signer = join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'jarsigner.exe' : 'jarsigner');
const result = spawnSync(signer, ['-J-Xmx128m', '-J-XX:+UseSerialGC',
  '-keystore', properties.storeFile, '-storepass:env', 'BLOOP_STORE_PASSWORD',
  '-keypass:env', 'BLOOP_KEY_PASSWORD', '-sigalg', 'SHA256withRSA', '-digestalg', 'SHA-256',
  '-signedjar', output, input, properties.keyAlias], {
  env: { ...process.env, BLOOP_STORE_PASSWORD: properties.storePassword, BLOOP_KEY_PASSWORD: properties.keyPassword },
  encoding: 'utf8',
});
if (result.status !== 0) throw new Error('Signing failed. No credentials printed; do not distribute the output.');
console.log(`Release bundle signed: ${output}. Run verify-release-bundle.mjs with this path before uploading.`);
