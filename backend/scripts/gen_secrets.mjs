// Generate MoGap server secrets: ECDH P-256 keypair + random secrets + admin hash
import { webcrypto as crypto } from 'node:crypto';

const enc = new TextEncoder();

async function main() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const priv = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const jwk = { kid: 'k1', d: priv.d, x: priv.x, y: priv.y };

  const rand = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)))
    .map(b => b.toString(16).padStart(2, '0')).join('');

  // Admin password (strong, shown once to the owner)
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  let pass = '';
  const rnd = crypto.getRandomValues(new Uint32Array(16));
  for (let i = 0; i < 16; i++) pass += chars[rnd[i] % chars.length];

  // PBKDF2 hash identical to the Worker implementation
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, base, 256));
  const b64 = (b) => Buffer.from(b).toString('base64');
  const hash = `pbkdf2$100000$${b64(salt)}$${b64(bits)}`;

  process.stdout.write(JSON.stringify({
    ecdh: JSON.stringify(jwk),
    jwtSecret: rand(48),
    streamSecret: rand(48),
    adminUser: 'admin',
    adminPass: pass,
    adminHash: hash
  }));
}
main();
