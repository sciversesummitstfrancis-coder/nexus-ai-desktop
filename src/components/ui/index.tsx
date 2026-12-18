import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[3px] text-[13px] font-medium transition-colors duration-150 active:translate-y-px disabled:opacity-40 disabled:pointer-events-none",
  {
    variants: {
      variant: {
        primary: "border-b-2 border-[var(--primary)] bg-transparent text-[var(--primary)] hover:bg-[var(--primary-soft)]",
        secondary: "border border-[var(--line)] bg-[var(--surface-2)] text-[var(--ink)] hover:border-[var(--line-strong)] hover:bg-[var(--surface-3)]",
        ghost: "text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]",
        outline: "border border-[var(--line-strong)] bg-transparent text-[var(--ink)] hover:bg-[var(--surface-2)]",
        danger: "border border-[color-mix(in_srgb,var(--red)_38%,transparent)] text-[var(--red)] hover:bg-[color-mix(in_srgb,var(--red)_12%,transparent)]",
        subtle: "bg-[var(--primary-soft)] text-[var(--primary)] hover:bg-[color-mix(in_srgb,var(--primary)_22%,transparent)]",
      },
      size: {
        sm: "h-8 px-3 text-[12px]",
        md: "h-9 px-4",
        lg: "h-11 px-5 text-[14px]",
        icon: "h-9 w-9",
        "icon-sm": "h-7 w-7",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> { asChild?: boolean }

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
  },
);
Button.displayName = "Button";

export const IconButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(
  ({ label, title, className, children, ...props }, ref) => (
    <button
      ref={ref}
      aria-label={label}
      title={title ?? label}
      className={cn("inline-flex h-8 w-8 items-center justify-center rounded-[3px] text-[var(--muted)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--ink)]", className)}
      {...props}
    >
      {children}
    </button>
  ),
);
IconButton.displayName = "IconButton";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn("h-10 w-full rounded-[3px] border border-[var(--line)] bg-[var(--surface)] px-3 text-[13px] text-[var(--ink)] placeholder:text-[var(--faint)] transition-colors focus:border-[var(--primary-line)] focus:bg-[var(--surface-2)]", className)} {...props} />
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn("w-full resize-none rounded-[3px] border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-[13px] text-[var(--ink)] placeholder:text-[var(--faint)] transition-colors focus:border-[var(--primary-line)]", className)} {...props} />
  ),
);
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select ref={ref} className={cn("h-9 rounded-[3px] border border-[var(--line)] bg-[var(--surface-2)] px-2.5 text-[12.5px] text-[var(--ink)] transition-colors focus:border-[var(--primary-line)]", className)} {...props}>{children}</select>
  ),
);
Select.displayName = "Select";

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("region", className)} {...props}>{children}</div>;
}

export function Badge({ children, tone = "neutral", className, icon }: {
  children: React.ReactNode;
  tone?: "neutral" | "primary" | "success" | "warning" | "danger" | "cyan";
  className?: string;
  icon?: React.ReactNode;
}) {
  const tones = {
    neutral: "text-[var(--muted)]",
    primary: "text-[var(--primary)]",
    success: "text-[var(--green)]",
    warning: "text-[var(--amber)]",
    danger: "text-[var(--red)]",
    cyan: "text-[var(--cyan)]",
  };
  return <span className={cn("inline-flex items-center gap-1.5 font-mono text-[9.5px] font-medium uppercase tracking-[.1em] before:h-1 before:w-1 before:bg-current before:content-['']", tones[tone], className)}>{icon}{children}</span>;
}

export function StatusDot({ tone = "online", pulse = false }: { tone?: "online" | "offline" | "error" | "idle"; pulse?: boolean }) {
  return <span className={cn("status-dot", `status-${tone}`, pulse && "ping-dot")} />;
}

const avatarTones = ["#8172f4", "#4fc3d9", "#4ad39a", "#f2b869", "#ff7a72", "#a78bfa"];
export function Avatar({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  const idx = Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0) % avatarTones.length;
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-[3px] font-mono font-semibold text-[var(--on-primary)]", className)} style={{ width: size, height: size, fontSize: size * 0.36, background: avatarTones[idx] }}>
      {initials}
    </span>
  );
}

export function Progress({ value, tone = "primary", className }: { value: number; tone?: "primary" | "success" | "warning" | "danger"; className?: string }) {
  const colors = { primary: "var(--primary)", success: "var(--green)", warning: "var(--amber)", danger: "var(--red)" };
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]", className)}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: colors[tone] }} />
    </div>
  );
}

export function Switch({ checked, onCheckedChange, label }: { checked: boolean; onCheckedChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onCheckedChange(!checked)}
      className={cn("relative h-[22px] w-[38px] shrink-0 rounded-full border transition-colors", checked ? "border-transparent bg-[var(--primary)]" : "border-[var(--line-strong)] bg-[var(--surface-3)]")}>
      <span className={cn("absolute top-[3px] h-3.5 w-3.5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[19px]" : "translate-x-[3px]")} />
    </button>
  );
}

export function Tabs({ items, value, onChange, className }: { items: { id: string; label: string; icon?: React.ReactNode }[]; value: string; onChange: (id: string) => void; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1 border-b border-[var(--line)]", className)}>
      {items.map((item) => (
        <button key={item.id} onClick={() => onChange(item.id)} className={cn("relative flex items-center gap-2 px-3.5 py-2.5 text-[12.5px] font-medium transition-colors", value === item.id ? "text-[var(--ink)]" : "text-[var(--muted)] hover:text-[var(--ink)]")}>
          {item.icon}{item.label}
          {value === item.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[var(--primary)]" />}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="anim-up mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="t-micro mb-2.5 flex items-center gap-2"><span className="inline-block h-1.5 w-1.5 rotate-45 bg-[var(--primary)]" />{eyebrow}</p>}
        <h1 className="t-h1">{title}</h1>
        {description && <p className="t-caption mt-2 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>{eyebrow && <p className="t-micro mb-1">{eyebrow}</p>}<h2 className="t-h2">{title}</h2></div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = "primary" }: { label: string; value: string | number; hint?: string; icon?: React.ReactNode; tone?: "primary" | "cyan" | "green" | "amber" }) {
  const tones = { primary: "var(--primary)", cyan: "var(--cyan)", green: "var(--green)", amber: "var(--amber)" };
  return (
    <div className="border-t border-[var(--line)] pt-3.5">
      <div className="flex items-start justify-between">
        <p className="t-micro">{label}</p>
        {icon && <span style={{ color: tones[tone] }}>{icon}</span>}
      </div>
      <p className="t-num mt-2.5 text-[30px] leading-none">{value}</p>
      {hint && <p className="t-caption mt-1.5 text-[11px]">{hint}</p>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 border-t border-[var(--line)] px-6 py-12 text-center">
      {icon && <div className="text-[var(--primary)]">{icon}</div>}
      <div><p className="t-h3">{title}</p>{description && <p className="t-caption mx-auto mt-1 max-w-sm">{description}</p>}</div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-[2px]", className)} />;
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <span className="spin inline-block rounded-full border-2 border-current border-t-transparent" style={{ width: size, height: size }} aria-label="Loading" />;
}

export const TooltipProvider = ({ children }: { children: React.ReactNode }) => (
  <TooltipPrimitive.Provider delayDuration={350}>{children}</TooltipPrimitive.Provider>
);

export const Tooltip = ({ content, children }: { content: React.ReactNode; children: React.ReactNode }) => (
  <TooltipPrimitive.Root>
    <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content sideOffset={6} className="anim-scale z-50 rounded-[3px] border border-[var(--line-strong)] bg-[var(--sidebar)] px-2.5 py-1.5 text-[11px] text-[var(--ink)]">{content}</TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  </TooltipPrimitive.Root>
);

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export function DialogContent({ title, description, children, className }: { title: string; description?: string; children: React.ReactNode; className?: string }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="anim-fade fixed inset-0 z-40 bg-black/75" />
      <DialogPrimitive.Content className={cn("anim-scale fixed left-1/2 top-1/2 z-50 w-[min(540px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-[4px] border border-[var(--line-strong)] bg-[var(--sidebar)] p-6", className)}>
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-[var(--line-soft)] pb-4">
          <div><DialogPrimitive.Title className="t-h2">{title}</DialogPrimitive.Title>{description && <DialogPrimitive.Description className="t-caption mt-1.5">{description}</DialogPrimitive.Description>}</div>
          <DialogPrimitive.Close className="rounded-[3px] p-1.5 text-[var(--muted)] hover:bg-[var(--surface-3)] hover:text-[var(--ink)]" aria-label="Close"><X size={16} /></DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
export function DropdownMenuContent({ children, align = "end", className }: { children: React.ReactNode; align?: "start" | "end" | "center"; className?: string }) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content align={align} sideOffset={6} className={cn("anim-scale z-50 min-w-48 rounded-[3px] border border-[var(--line-strong)] bg-[var(--sidebar)] p-1", className)}>{children}</DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}
export function DropdownMenuItem({ children, onSelect, className, disabled }: { children: React.ReactNode; onSelect?: () => void; className?: string; disabled?: boolean }) {
  return <DropdownMenuPrimitive.Item disabled={disabled} onSelect={onSelect} className={cn("flex cursor-pointer select-none items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-[12.5px] text-[var(--ink-2)] outline-none data-[highlighted]:bg-[var(--surface-2)] data-[highlighted]:text-[var(--ink)] data-[disabled]:opacity-40", className)}>{children}</DropdownMenuPrimitive.Item>;
}
export function DropdownMenuSeparator() { return <DropdownMenuPrimitive.Separator className="my-1 h-px bg-[var(--line)]" />; }
