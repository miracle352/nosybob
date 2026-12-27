// The connectors this Sprite may use, as { provider: address }. The gateway holds the keys, this Sprite never sees one.
export const connectors = (gateway = process.env.GATEWAY ?? 'http://sprite.internal/v1/gateway') =>
  fetch(gateway + '/list', { signal: AbortSignal.timeout(10_000) })
    .then(r => r.json())
    .then(l => Object.fromEntries(l.connections.map(c => [c.provider, `${gateway}/${c.provider}/${c.id}`])))
    .catch(e => (console.error('no connectors:', e.message), {}));
