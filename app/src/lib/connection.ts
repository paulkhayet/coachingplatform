// When a page fails because the connection did, not because of anything in it (D-185).

/** In each browser's own words. */
const CUT = /(^|: )(network error|Error in input stream|The network connection was lost|Connection closed)\.?$/i
const UNREACHABLE = /(^|: )(Failed to fetch( \(.*\))?|Load failed( \(.*\))?|NetworkError when attempting to fetch resource|The Internet connection appears to be offline)\.?$/i

/** cut: the answer had started to arrive, so whatever was asked for has been done. unreachable: we may never have been asked. */
export const connectionProblem = (message: string): 'cut' | 'unreachable' | null => (CUT.test(message) ? 'cut' : UNREACHABLE.test(message) ? 'unreachable' : null)

// With what's after the question mark: many forms come back to their own page with ?saved=1.
const here = () => location.pathname + location.search
let sentFrom = ''
if (typeof document !== 'undefined') document.addEventListener('submit', () => { sentFrom = here() }, true)

/** Whether the page that's open is one they've sent a form from. Loading it again would show the form empty, as if nothing had happened. */
export const sentFromHere = () => sentFrom === here()
