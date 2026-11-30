// What the dashboard says about the public and media URLs: whether one is
// plain http that viewers will reach, and the sslip.io names to try HTTPS
// on a server reached by its public IPv4 address.

/** Whether a host is this machine, as the server's loopback rule has it (D023). */
export function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h === '::1' ||
    h === '0.0.0.0' ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
  )
}

/**
 * Whether viewers would reach url over plain http, which HTTPS pages and
 * mobile players refuse to play. Loopback is left alone: it's for trying
 * things out on this machine.
 */
export function isPlainHttp(url: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  return u.protocol === 'http:' && !isLoopbackHost(u.hostname)
}

/** The four octets of a public IPv4 address, or null for any other host. */
export function publicIPv4(host: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!m) return null
  const o = m.slice(1).map(Number)
  if (o.some((n) => n > 255)) return null
  const [a = 0, b = 0] = o
  const notPublic =
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b < 128) || // shared (CGNAT)
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168)
  return notPublic ? null : o
}

/**
 * The sslip.io names for a dashboard opened at http://<public IPv4> on the
 * default port, where Caddy can answer Let's Encrypt; null anywhere else.
 */
export function sslipURLs(at: { protocol: string; hostname: string; port: string }): {
  public_url: string
  media_url: string
} | null {
  const ip = publicIPv4(at.hostname)
  if (at.protocol !== 'http:' || (at.port !== '' && at.port !== '80') || !ip) return null
  const dashed = ip.join('-')
  return { public_url: `https://${dashed}.sslip.io`, media_url: `https://media-${dashed}.sslip.io` }
}

/** The origin a URL names, or '' for one that doesn't parse. */
export function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}
