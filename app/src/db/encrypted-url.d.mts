/** The database address, asking for an encrypted connection. See encrypted-url.mjs. */
export function encryptedUrl(url: string): string
/** What a deploy says in its build log about the connection. See encrypted-url.mjs. */
export function connectionReport(options: { port: number | number[]; ssl: unknown }): { summary: string; warnings: string[] }
