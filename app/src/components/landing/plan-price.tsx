/** A plan's price on the home page, as big as its headlines. */
export function PlanPrice({ price, unit }: { price: string; unit?: string }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-[3.5625rem] leading-none font-semibold tracking-[-0.045em]"><span className="mr-0.5 align-[0.95em] text-[0.4em] leading-none tracking-normal">$</span>{price.replace('$', '')}</span>
      {unit && <span className="text-muted-foreground text-sm">{unit}</span>}
    </p>
  )
}
