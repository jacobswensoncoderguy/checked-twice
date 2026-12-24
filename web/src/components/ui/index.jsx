/* shadcn/ui components (Radix + Tailwind + cva), trimmed to what the app uses. */
import * as React from 'react'
import { cva } from 'class-variance-authority'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import * as SwitchP from '@radix-ui/react-switch'
import * as DialogP from '@radix-ui/react-dialog'
import * as PopoverP from '@radix-ui/react-popover'
import { X } from '../../icons'

export const cn = (...a) => twMerge(clsx(a))

const bv = cva('inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-gold focus-visible:outline-offset-2 disabled:opacity-50 cursor-pointer', {
  variants: {
    variant: { default: 'bg-pine text-white hover:brightness-110', ghost: 'border border-line bg-transparent text-ink hover:border-pine', danger: 'bg-bad text-white', link: 'text-pine underline underline-offset-2 px-0 min-h-0' },
    size: { default: 'min-h-11 px-4 text-[15px]', sm: 'min-h-9 px-3 text-sm', icon: 'size-10' }
  }, defaultVariants: { variant: 'default', size: 'default' }
})
export const Button = ({ className, variant, size, ...p }) => <button type="button" className={cn(bv({ variant, size }), className)} {...p} />

/* The Bought switch (Jake, Dec 11): grey off, green on, label beside it. */
export const Switch = ({ label, className, ...p }) => (
  <label className={cn('inline-flex min-h-9 cursor-pointer items-center gap-2 text-sm font-bold text-mute has-[[data-state=checked]]:text-pine', className)}>
    <SwitchP.Root className="relative h-6 w-[42px] shrink-0 rounded-full bg-[#b8bcc1] transition-colors data-[state=checked]:bg-[#2f9e5b] focus-visible:outline-2 focus-visible:outline-pine focus-visible:outline-offset-2" {...p}>
      <SwitchP.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[20px]" />
    </SwitchP.Root>{label}
  </label>)

/* ct.js reloads for a new build only while #ov is hidden, so #ov tracks whether any dialog is open. */
let OPEN = 0; const ov = d => { OPEN += d; const e = document.getElementById('ov'); if (e) e.hidden = OPEN <= 0 }
export const Dialog = ({ open, onOpenChange, title, children, desc, wide, icon, sheet }) => { React.useEffect(() => { if (!open) return; ov(1); return () => ov(-1) }, [open]); return (
  <DialogP.Root open={open} onOpenChange={onOpenChange}>
    <DialogP.Portal>
      <DialogP.Overlay className="fixed inset-0 z-[75] bg-black/45 data-[state=open]:animate-in" />
      <DialogP.Content {...(desc ? {} : { 'aria-describedby': undefined })} className={sheet /* a panel up from the bottom (Who can see it, Dec 23) */ ? 'fixed bottom-0 left-1/2 z-[76] max-h-[92vh] w-[min(480px,100vw)] -translate-x-1/2 overflow-y-auto rounded-t-3xl border border-line bg-bg p-5 pb-[calc(20px+env(safe-area-inset-bottom))] text-ink shadow-xl'
        : `fixed left-1/2 top-1/2 z-[76] max-h-[88vh] ${wide ? 'w-[min(680px,calc(100vw-24px))]' : 'w-[min(440px,calc(100vw-24px))]'} -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-bg p-5 text-ink shadow-xl`}>
        {icon ? /* a question with an icon over it, all centered (Jake's pick for Delete for good, option 1) */
          <div className="mb-2 flex flex-col items-center gap-3 text-center"><span className="grid size-14 place-items-center rounded-2xl bg-cran/15 text-cran" aria-hidden="true">{icon}</span>
            <DialogP.Title className="font-display text-xl font-extrabold text-ink">{title}</DialogP.Title></div>
          : <div className="mb-3 flex items-start justify-between gap-3">
          <DialogP.Title className="font-display text-xl font-extrabold text-head">{title}</DialogP.Title>
          <DialogP.Close className="-m-2 grid size-10 place-items-center rounded-lg text-mute hover:text-ink" aria-label="Close"><X size={20} /></DialogP.Close>
        </div>}
        {desc ? <DialogP.Description className={`mb-4 text-[15px] text-mute${icon ? ' text-center' : ''}`}>{desc}</DialogP.Description> : null /* no hidden copy of the title: it read twice (Dec 13) */}
        {children}
      </DialogP.Content>
    </DialogP.Portal>
  </DialogP.Root>) }

export const Popover = PopoverP.Root, PopoverTrigger = PopoverP.Trigger
export const PopoverContent = ({ className, ...p }) => <PopoverP.Portal><PopoverP.Content align="end" sideOffset={6} className={cn('z-50 w-64 rounded-xl border border-line bg-bg p-2 text-ink shadow-xl', className)} {...p} /></PopoverP.Portal>

export const Field = ({ label, hint, className, children }) => <label className={cn('flex flex-col gap-1 text-sm font-semibold', className)}>{label}{children}{hint && <span className="text-xs font-normal text-mute">{hint}</span>}</label>
export const Input = ({ className, ...p }) => <input className={cn('min-h-11 w-full rounded-lg border border-line bg-bg px-3 text-base font-normal text-ink placeholder:text-mute focus-visible:outline-2 focus-visible:outline-gold', className)} {...p} />
