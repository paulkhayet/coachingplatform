export { default, generateMetadata } from '../../b/[business]/[page]/page'

// Next reads this from each route's own file, so it can't be re-exported.
export const dynamic = 'force-dynamic'
