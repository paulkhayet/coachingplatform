import type { Instrumentation } from 'next'

/** Next.js calls this for every failure on the server that nothing else caught (D-143). */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { reportUncaught } = await import('@/lib/report')
  // Only the kind of page. The address and headers can hold keys and cookies.
  await reportUncaught(error, context)
}
