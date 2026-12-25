import * as React from 'react'
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const alertVariants = cva('grid w-full grid-cols-[1rem_1fr] items-start gap-x-2.5 gap-y-0.5 rounded-lg px-3.5 py-3 text-sm [&>svg]:size-4 [&>svg]:translate-y-0.5', {
  variants: {
    variant: {
      info: 'bg-accent [&>svg]:text-primary',
      warning: 'bg-warning/12 [&>svg]:text-warning',
      destructive: 'bg-destructive/8 dark:bg-destructive/12 [&>svg]:text-destructive',
      success: 'bg-success/10 [&>svg]:text-success',
    },
  },
  defaultVariants: { variant: 'info' },
})
const icons = { info: Info, warning: TriangleAlert, destructive: CircleAlert, success: CircleCheck }

/** Something to know about this page or form. The icon says what kind it is, so color isn't the only sign. */
export function Alert({ className, variant, children, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  const Icon = icons[variant ?? 'info']
  return <div role={variant === 'destructive' || variant === 'warning' ? 'alert' : 'status'} className={cn(alertVariants({ variant }), className)} {...props}><Icon aria-hidden="true" />{children}</div>
}
export function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('col-start-2 font-medium', className)} {...props} />
}
export function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('col-start-2 grid min-w-0 justify-items-start gap-1 break-words [&_p]:leading-relaxed', className)} {...props} />
}

/** What happened when a form was sent, for next to its button: a quiet "Saved", or a message if it didn't work. */
export function FormMessage({ state, className }: { state: { ok?: boolean; message?: string }; className?: string }) {
  if (!state.message) return null
  if (!state.ok) return <Alert variant="destructive" className={className}><AlertDescription>{state.message}</AlertDescription></Alert>
  return <p role="status" className={cn('text-success animate-in fade-in flex items-start gap-1.5 text-sm', className)}><CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {state.message}</p>
}
