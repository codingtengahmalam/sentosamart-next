import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// Sized and coloured after the design's buttons (docs/design: .nb-btn).
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-button border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:border-transparent disabled:bg-surface-muted disabled:text-content-tertiary aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** Primary: brand fill. */
        default: "bg-brand text-white hover:bg-brand-hover",
        /** Secondary: white with a stroke. */
        outline:
          "border-stroke bg-surface text-content hover:bg-page aria-expanded:bg-page",
        /** Brand-subtle fill, e.g. "+ Jadwal baru". */
        secondary: "bg-brand-subtle text-brand hover:bg-[#d3e8ec]",
        /** Tertiary: no fill until hover. */
        ghost: "text-content hover:bg-surface-muted aria-expanded:bg-surface-muted",
        /** Danger: solid red. */
        destructive: "bg-negative-solid text-white hover:bg-negative",
        /** Outlined with red text, e.g. "Cabut akses". */
        "destructive-outline":
          "border-stroke bg-surface text-negative hover:bg-negative-bg",
        link: "h-auto! px-0.5! text-brand underline underline-offset-3 hover:text-brand-hover",
      },
      size: {
        default: "h-10 gap-2 px-3",
        xs: "h-6 gap-1 rounded-sm px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 rounded-md px-2.5 text-[13px] leading-[18px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 gap-2 rounded-lg px-4 text-base",
        icon: "size-10",
        "icon-xs": "size-6 rounded-sm [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 rounded-md",
        "icon-lg": "size-11 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
