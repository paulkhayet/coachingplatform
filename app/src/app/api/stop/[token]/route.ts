import { stopEmails } from '@/lib/booking/server'

/** Where mail apps post when someone presses their own “Unsubscribe” (RFC 8058, D-158). Opening it as a link goes to the page that asks first. */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return new Response(null, { status: (await stopEmails((await params).token)) ? 200 : 404 })
}

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return Response.redirect(new URL(`/s/${(await params).token}`, request.url), 303)
}
