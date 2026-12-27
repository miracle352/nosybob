// Fly's network lock re-signs HTTPS traffic with a certificate the Sprite trusts. Browsers keep their own list,
// so give this one the extra authorities its computer already has. Checking stays on.
import tls from 'node:tls';
import { X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const PLACES = ['/etc/ssl/certs/ca-certificates.crt', '/usr/local/share/ca-certificates'];
export function extras(places = [process.env.NODE_EXTRA_CA_CERTS, process.env.SSL_CERT_FILE, ...PLACES]) {
  const read = p => {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      try {
        return readdirSync(p, { recursive: true })
          .map(f => read(join(p, f)))
          .join('\n');
      } catch {
        return '';
      }
    }
  };
  const known = new Set(tls.rootCertificates.map(c => new X509Certificate(c).fingerprint256)),
    out = new Map();
  for (const pem of places
    .filter(Boolean)
    .map(read)
    .join('\n')
    .match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g) ?? [])
    try {
      const c = new X509Certificate(pem);
      if (c.ca && !known.has(c.fingerprint256)) out.set(c.fingerprint256, pem);
    } catch {}
  return [...out.values()];
}
export function trust(certs = extras(), home = homedir()) {
  if (!certs.length) return 0;
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...certs]);
  for (const dir of ['.pki/nssdb', '.local/share/pki/nssdb'].map(d => join(home, d))) {
    mkdirSync(dir, { recursive: true });
    const db = `sql:${dir}`,
      run = (...a) => execFileSync('certutil', ['-d', db, ...a], { stdio: 'pipe' });
    try {
      run('-L');
    } catch {
      run('-N', '--empty-password');
    }
    certs.forEach((pem, i) => {
      const f = join(dir, 'add.pem');
      writeFileSync(f, pem);
      run('-A', '-t', 'C,,', '-n', `sprite-${i}`, '-i', f);
    });
  }
  return certs.length;
}
