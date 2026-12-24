// Plain JavaScript because the deploy-time migration script uses it too.

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The database address, asking for an encrypted connection (D-081). The driver doesn't ask by itself, so
 * passwords and customer details would otherwise cross the internet readable. With `require` it refuses to
 * connect rather than carry on without encryption. A database on this computer doesn't need it, and an
 * address that already says how to connect is left alone.
 *
 * @param {string} url
 * @returns {string}
 */
export function encryptedUrl(url) {
  if (!url || /[?&](sslmode|ssl)=/.test(url) || (URL.canParse(url) && LOCAL.has(new URL(url).hostname))) return url
  return `${url}${url.includes('?') ? '&' : '?'}sslmode=require`
}

/**
 * What a deploy says in its build log about the app's database connection, so it can be checked while the
 * address stays secret. Takes the port and encryption the driver settled on, never the address. Other ports
 * aren't named: with an unescaped "/" in the password, the start of the password is read as the port.
 *
 * @param {{ port: number | number[], ssl: unknown }} options the driver's own, from `postgres(url).options`
 * @returns {{ summary: string, warnings: string[] }}
 */
export function connectionReport({ port, ssl }) {
  const [first] = [port].flat()
  const shared = first === 6543
  const encryption = !ssl ? 'not encrypted' : ssl === 'prefer' ? 'encrypted only if the server offers it' : 'encryption required'
  return {
    summary: `${shared || first === 5432 ? `port ${first}` : 'not port 6543 or 5432'}, ${encryption}`,
    warnings: [
      ...(shared ? [] : ['Use the transaction pooler (port 6543). On any other port, visitors who arrive together wait for each other.']),
      ...(encryption === 'encryption required' ? [] : ['Remove sslmode from the address, so the app can require encryption.']),
    ],
  }
}
