export type SubmissionStatus = {
  id?: string
  verification_status: string
} | null | undefined

export function needsCreatorReview(purchase: {
  status: string
  latest_submission?: SubmissionStatus
  payment_issue?: boolean
}) {
  if (purchase.status !== 'pending') return false
  // Every open payment request stays in "Waiting" until the seller confirms it or reports a problem.
  return !purchase.payment_issue
}

export function allowsReceiptRetry(status: string | null | undefined) {
  return (
    !status ||
    status === 'rejected' ||
    status === 'payment_qr_or_invoice' ||
    status === 'unreadable' ||
    status === 'pending'
  )
}
