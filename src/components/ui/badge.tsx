import { cn } from "@/lib/utils";

const variants = {
  default: "bg-panel-2 text-muted border-border",
  accent: "bg-accent/15 text-accent border-accent/30",
  success: "bg-success/15 text-success border-success/30",
  warning: "bg-warning/15 text-warning border-warning/30",
  danger: "bg-danger/15 text-danger border-danger/30",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: keyof typeof variants }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export function statusVariant(status: string): keyof typeof variants {
  switch (status) {
    case "succeeded":
    case "published":
    case "active":
    case "success":
      return "success";
    case "failed":
    case "error":
    case "canceled":
    case "revoked":
      return "danger";
    case "queued":
    case "running":
    case "uploading":
    case "pending":
    case "awaiting_approval":
      return "warning";
    default:
      return "default";
  }
}
