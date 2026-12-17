const LABELS: Record<string, string> = {
  REQUESTED: "Requested", AWAITING_SECURITY_REVIEW: "Security item under review", AWAITING_PAYMENT: "Awaiting payment",
  PAID_CONFIRMED: "Confirmed", RETURNED: "Returned, being inspected", COMPLETED: "Completed", CANCELLED: "Cancelled",
  EXPIRED: "Expired (not paid in time)", PAYMENT_FAILED: "Payment failed",
  PENDING: "Awaiting payment", VERIFIED: "Available", REFUND_PENDING: "Refund requested", REFUNDED: "Refunded", RELEASED: "Released",
};
export const statusLabel = (status: string) => LABELS[status] ?? status.replaceAll("_", " ").toLowerCase();

/**
 * How urgent a status is, for colour: danger (failed or ended badly), warning (the customer or staff must act),
 * info (in progress, waiting on someone else), success (done or good to go), neutral (closed, nothing to do).
 */
export type Tone = "danger" | "warning" | "info" | "success" | "neutral";
const TONES: Record<string, Tone> = {
  AWAITING_PAYMENT: "warning", PENDING: "warning", REFUND_PENDING: "warning",
  REQUESTED: "info", AWAITING_SECURITY_REVIEW: "info", RETURNED: "info",
  PAID_CONFIRMED: "success", VERIFIED: "success", COMPLETED: "success", REFUNDED: "neutral", RELEASED: "neutral",
  EXPIRED: "danger", CANCELLED: "danger", PAYMENT_FAILED: "danger",
};
export const statusTone = (status: string): Tone => TONES[status] ?? "neutral";
