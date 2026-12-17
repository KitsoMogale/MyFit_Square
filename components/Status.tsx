import { statusLabel, statusTone, type Tone } from "@/lib/booking/labels";

/** A coloured status label: red = problem, amber = needs action, blue = in progress, green = done. */
export function StatusPill({ status }: { status: string }) {
  return <span className={`pill tone-${statusTone(status)}`}>{statusLabel(status)}</span>;
}

/** A coloured message box. Use danger for failures, warning for "you need to act", success for confirmations. */
export function Notice({ tone = "info", children }: { tone?: Tone; children: React.ReactNode }) {
  return <div className={`notice tone-${tone}`} role={tone === "danger" ? "alert" : "status"}>{children}</div>;
}
