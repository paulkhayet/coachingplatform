'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { useFormStatus } from 'react-dom'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/field'
import { SiteCard } from '@/components/site-frame'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { requestPasswordReset, resendConfirmation, saveNewPassword, sendSignInLink, signIn, signInWithGoogle, signUp, type FormState } from './actions'

function GoogleLogo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.57-5.17 3.57-8.83Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.88-3.01c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95H1.26v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.57.38-2.29V6.6H1.26a12 12 0 0 0 0 10.8l4.01-3.11Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.26 6.6l4.01 3.11C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  )
}

function GoogleSubmit() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="outline" className="w-full" disabled={pending}>
      <GoogleLogo />
      {pending ? 'Opening Google…' : 'Continue with Google'}
    </Button>
  )
}

/** Google sign-in, then an "or" divider. A separate form because forms can't be nested. */
function GoogleSignIn({ next }: { next: string }) {
  return (
    <>
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next} />
        <GoogleSubmit />
      </form>
      <div className="text-muted-foreground flex items-center gap-3 text-xs">
        <span className="bg-border h-px flex-1" />or<span className="bg-border h-px flex-1" />
      </div>
    </>
  )
}

export function SignInForm({ next, notice, done }: { next?: string; notice?: string; done?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {})
  const [linkState, linkAction, linkPending] = useActionState<FormState, FormData>(sendSignInLink, {})
  const [mode, setMode] = useState<'password' | 'link'>('password')
  const [resendState, resendAction, resending] = useActionState<FormState, FormData>(resendConfirmation, {})
  const shown = mode === 'password' ? state : linkState
  // Carry the typed email across when switching between password and email link.
  const [email, setEmail] = useState(state.values?.email ?? '')
  return (
    <SiteCard title="Sign in" description="Welcome back.">
      {notice && <Alert variant="destructive"><AlertDescription>{notice}</AlertDescription></Alert>}
      {done && <Alert variant="success"><AlertDescription>{done}</AlertDescription></Alert>}
      <GoogleSignIn next={next ?? ''} />
      <form action={mode === 'password' ? action : linkAction} className="grid grid-cols-1 gap-4" noValidate>
        {shown.message && (
          <Alert variant="destructive">
            <AlertDescription>
              {resendState.message ?? shown.message}
              {shown.unconfirmed && <Button type="submit" variant="outline" size="sm" className="mt-1.5" formAction={resendAction} disabled={resending}>{resending ? 'Sending…' : 'Send a new link'}</Button>}
            </AlertDescription>
          </Alert>
        )}
        <input type="hidden" name="next" value={next ?? ''} />
        <TextField id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={shown.errors?.email} />
        {mode === 'password' ? (
          <>
            <div className="grid gap-1.5">
              <TextField id="password" label="Password" type="password" autoComplete="current-password" error={state.errors?.password} />
              <Link href="/forgot-password" className="text-muted-foreground hover:text-foreground justify-self-end text-xs underline-offset-4 hover:underline">Forgot your password?</Link>
            </div>
            <Button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
            <Button type="button" variant="ghost" onClick={() => setMode('link')}>Email me a sign-in link instead</Button>
          </>
        ) : (
          <>
            <p className="text-muted-foreground text-sm">We’ll email you a link that signs you in. No password needed.</p>
            <Button type="submit" disabled={linkPending}>{linkPending ? 'Sending…' : 'Email me a sign-in link'}</Button>
            <Button type="button" variant="ghost" onClick={() => setMode('password')}>Use my password instead</Button>
          </>
        )}
        <p className="text-muted-foreground text-center text-sm">New to schedulefa.st? <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : '/sign-up'} className="text-primary font-medium hover:underline">Create an account</Link></p>
      </form>
    </SiteCard>
  )
}

/** `invite` is set when someone arrives from an invitation link: they join that business instead of creating one. `link` is the one they typed on the home page. `buying` is what the plan they chose there costs (D-190). */
export function SignUpForm({ next, invite, link, buying }: { next?: string; invite?: { businessName: string; email: string }; link?: string; buying?: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, {})
  return (
    <SiteCard title="Create your account" description={invite ? `Then you’ll join ${invite.businessName}. Free for you.` : buying ? `${buying} Create your account first, then pay by card on Stripe’s page.` : link ? <>Then set up <span className="text-foreground font-medium">schedulefa.st/{link}</span> and share it. Free to start.</> : 'Then pick your booking link and share it. Free to start.'}>
      <GoogleSignIn next={next ?? '/onboarding'} />
      <form action={action} className="grid grid-cols-1 gap-4" noValidate>
        {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
        <input type="hidden" name="next" value={next ?? ''} />
        <TextField id="fullName" label="Full name" autoComplete="name" defaultValue={state.values?.fullName} error={state.errors?.fullName} />
        <TextField id="email" label="Email" type="email" autoComplete="email" defaultValue={state.values?.email ?? invite?.email} error={state.errors?.email} />
        <TextField id="password" label="Password" type="password" autoComplete="new-password" error={state.errors?.password} hint="At least 8 characters." />
        <Button type="submit" disabled={pending}>{pending ? 'Creating account…' : 'Create account'}</Button>
        <p className="text-muted-foreground text-center text-xs">
          By creating an account you agree to the <Link href="/terms" className="hover:text-foreground underline">Terms of Service</Link> and{' '}
          <Link href="/privacy" className="hover:text-foreground underline">Privacy Policy</Link>.
        </p>
        <p className="text-muted-foreground text-center text-sm">Already have an account? <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in'} className="text-primary font-medium hover:underline">Sign in</Link></p>
      </form>
    </SiteCard>
  )
}

/** For someone whose confirmation email hasn't come. */
export function ResendForm({ email, next }: { email: string; next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(resendConfirmation, {})
  return (
    <form action={action} className="grid grid-cols-1 gap-4" noValidate>
      {(state.message ?? state.errors?.email) && <Alert variant="destructive"><AlertDescription>{state.message ?? state.errors?.email}</AlertDescription></Alert>}
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <Button type="submit" variant="outline" className="justify-self-center" disabled={pending}>{pending ? 'Sending…' : 'Send it again'}</Button>
    </form>
  )
}

export function ForgotPasswordForm({ email, notice }: { email?: string; notice?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestPasswordReset, {})
  return (
    <SiteCard title="Reset your password" description="We’ll email you a link to choose a new one.">
      <form action={action} className="grid grid-cols-1 gap-4" noValidate>
        {(state.message ?? notice) && <Alert variant="destructive"><AlertDescription>{state.message ?? notice}</AlertDescription></Alert>}
        <TextField id="email" label="Email" type="email" autoComplete="email" defaultValue={state.values?.email ?? email} error={state.errors?.email} />
        <Button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Email me a link'}</Button>
        <p className="text-muted-foreground text-center text-sm"><Link href="/sign-in" className="text-primary font-medium hover:underline">Back to sign in</Link></p>
      </form>
    </SiteCard>
  )
}

export function NewPasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveNewPassword, {})
  return (
    <SiteCard title={state.ok ? 'Password saved' : 'Choose a new password'} description={state.ok ? 'Use it next time you sign in. You’re now signed out on your other devices.' : `For ${email}`}>
      {state.ok ? <Button asChild className="w-full"><Link href="/app">Continue</Link></Button> : (
        <form action={action} className="grid grid-cols-1 gap-4" noValidate>
          {state.message && <Alert variant="destructive"><AlertDescription>{state.message}</AlertDescription></Alert>}
          {/* Lets password managers file the new password under the right account. */}
          <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
          <TextField id="password" label="New password" type="password" autoComplete="new-password" error={state.errors?.password} hint="At least 8 characters." autoFocus />
          <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save password'}</Button>
        </form>
      )}
    </SiteCard>
  )
}
