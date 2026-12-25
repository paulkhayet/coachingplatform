import * as React from 'react'
import { cn } from '@/lib/utils'
import { Input } from './input'
import { Label } from './label'

export function Hint({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('text-muted-foreground text-xs text-pretty', className)} {...props} />
}
export function FieldError({ className, ...props }: React.ComponentProps<'p'>) {
  return <p data-slot="field-error" className={cn('text-destructive text-xs', className)} {...props} />
}
export const Optional = ({ children = 'optional' }: { children?: React.ReactNode }) => <span className="text-muted-foreground font-normal">({children})</span>

/** A label, its field, and one line under it: what's wrong if something is, and otherwise the hint. */
export function Field({ id, label, error, hint, optional, className, children }: { id: string; label: React.ReactNode; error?: string; hint?: React.ReactNode; optional?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('grid min-w-0 content-start gap-1.5', className)}>
      <Label htmlFor={id}>{label}{optional && <> <Optional /></>}</Label>
      {children}
      {error ? <FieldError id={`${id}-note`}>{error}</FieldError> : hint && <Hint id={`${id}-note`}>{hint}</Hint>}
    </div>
  )
}

/** The usual case: a one-line field, named after its id unless told otherwise. */
export function TextField({ id, label, error, hint, optional, fieldClassName, name = id, ...props }: React.ComponentProps<typeof Input> & { id: string; label: React.ReactNode; error?: string; hint?: React.ReactNode; optional?: boolean; fieldClassName?: string }) {
  return (
    <Field id={id} label={label} error={error} hint={hint} optional={optional} className={fieldClassName}>
      <Input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-note` : undefined} {...props} />
    </Field>
  )
}
