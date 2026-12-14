const LABELS: Record<string, string> = {
  REQUESTED: "Requested", AWAITING_SECURITY_REVIEW: "Security item under review", AWAITING_PAYMENT: "Awaiting payment",
  PAID_CONFIRMED: "Confirmed", RETURNED: "Returned, being inspected", COMPLETED: "Completed", CANCELLED: "Cancelled",
  EXPIRED: "Expired (not paid in time)", PAYMENT_FAILED: "Payment failed",
  PENDING: "Awaiting payment", VERIFIED: "Available", REFUND_PENDING: "Refund requested", REFUNDED: "Refunded", RELEASED: "Released",
};
export const statusLabel = (status: string) => LABELS[status] ?? status.replaceAll("_", " ").toLowerCase();
