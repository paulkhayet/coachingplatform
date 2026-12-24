/** Connections each server may open when it goes through the shared pooler. */
const SHARED_POOL = 5

/**
 * How many database connections one server opens (D-080). It handles several visitors at once, and with
 * one connection they queue behind each other.
 *
 * Supabase's transaction pooler (port 6543) lends its connections out per query, so a few each is fine, and
 * they're closed soon after a busy moment. Any other address holds a real connection for as long as we do,
 * and there are only about 15, so those stay at one: production should use port 6543.
 *
 * That pooler can also mix up answers if a second query is sent before the first is answered. postgres.js
 * does that only after a query with no values in it, and has no working way to turn it off (max_pipeline: 0
 * breaks transactions), so give every query outside a transaction at least one value.
 */
export function poolOptions(url: string) {
  const shared = /:6543(?=[/?]|$)/.test(url)
  // prepare: false because the transaction pooler doesn't support prepared statements.
  return { prepare: false, ...(shared ? { max: SHARED_POOL, idle_timeout: 20 } : { max: 1 }) }
}
