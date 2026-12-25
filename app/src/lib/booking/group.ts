// Group events (D-102): several guests at the same time, up to a limit. Safe to use in the browser.

export const MIN_PLACES = 2
export const MAX_PLACES = 50

/** "3 places left", or "1 place left". */
export const placesLeft = (n: number) => `${n} ${n === 1 ? 'place' : 'places'} left`

/** "3 of 10 places taken" */
export const placesTaken = (taken: number, places: number) => `${taken} of ${places} places taken`
