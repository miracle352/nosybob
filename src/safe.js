// Which apps we are willing to visit: public https sites only, never anything on our own network.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
const bad = new BlockList();
for (const [a, n] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
])
  bad.addSubnet(a, n);
for (const [a, n] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['64:ff9b::', 96],
])
  bad.addSubnet(a, n, 'ipv6');
export async function safeOrigin(text, find = h => lookup(h, { all: true })) {
  let u;
  try {
    u = new URL(/^\w+:\/\//.test(text) ? text : `https://${text}`);
  } catch {
    throw new Error('That is not a web address.');
  }
  if (u.protocol !== 'https:' || u.port || u.username) throw new Error('Use a normal https address.');
  if (
    isIP(u.hostname.replace(/[[\]]/g, '')) ||
    !u.hostname.includes('.') ||
    /\.(internal|local|localhost|test|arpa)$/i.test(u.hostname)
  )
    throw new Error('That address is not public.');
  const ips = await find(u.hostname).catch(() => {
    throw new Error('That address does not exist.');
  });
  if (!ips.length || ips.some(i => /^::ffff:/i.test(i.address) || bad.check(i.address, i.family === 6 ? 'ipv6' : 'ipv4')))
    throw new Error('That address is not public.');
  return u.origin;
}
