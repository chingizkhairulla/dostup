import { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { getSubscription, onPurchaseCompleted } from './subscription.ts'
import { afterPaidPurchase } from './trial.ts'
import { applyAccessPeriod } from './accessPeriod.ts'

export type CompletePurchaseResult =
  | { ok: true; already: boolean }
  | { ok: false; error: string }

export async function completePurchase(
  supabase: SupabaseClient,
  purchaseId: string,
): Promise<CompletePurchaseResult> {
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('simple_purchases')
    .update({ status: 'completed', confirmed_at: now })
    .eq('id', purchaseId)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: error.message }
  if (data) {
    const { data: purchase } = await supabase
      .from('simple_purchases')
      .select('product_id, buyer_profile_id, simple_user_id, amount, is_trial, pricing_option_id, pricing_payment_type, pricing_interval, pricing_days')
      .eq('id', purchaseId)
      .maybeSingle()
    if (purchase) {
      await onPurchaseCompleted(supabase, purchase)
      if (!purchase.is_trial) await afterPaidPurchase(supabase, { id: purchaseId, ...purchase })
    }
    await applyAccessPeriod(supabase, purchaseId)
    return { ok: true, already: false }
  }

  const { data: existing } = await supabase
    .from('simple_purchases')
    .select('status, product_id, buyer_profile_id, simple_user_id, amount, is_trial, pricing_option_id, pricing_payment_type, pricing_interval, pricing_days')
    .eq('id', purchaseId)
    .maybeSingle()

  if (existing?.status === 'completed') {
    const activated = existing.is_trial || !existing.buyer_profile_id
      || await getSubscription(supabase, existing.buyer_profile_id, existing.product_id)
    if (!activated) await onPurchaseCompleted(supabase, existing)
    return { ok: true, already: true }
  }
  return { ok: false, error: 'Purchase is not pending' }
}

export async function rejectPendingPurchase(
  supabase: SupabaseClient,
  productId: string,
  buyerProfileId: string,
  actor: string,
): Promise<{ ok: boolean; error?: string }> {
  const { data: purchases, error } = await supabase
    .from('simple_purchases')
    .update({ status: 'rejected', seller_notified_at: null })
    .eq('product_id', productId)
    .eq('buyer_profile_id', buyerProfileId)
    .eq('status', 'pending')
    .select('id')
  if (error) return { ok: false, error: error.message }

  const purchaseIds = (purchases ?? []).map((purchase: { id: string }) => purchase.id)
  if (!purchaseIds.length) return { ok: false }

  const { data: submissions, error: submissionError } = await supabase
    .from('payment_submissions')
    .update({
      verification_status: 'rejected',
      rejection_reason: 'creator_rejected',
      decided_at: new Date().toISOString(),
      decided_by: actor,
    })
    .in('purchase_id', purchaseIds)
    .in('verification_status', ['manual_review', 'pending'])
    .select('id, purchase_id')
  if (submissionError) console.error('receipt status update failed', submissionError)

  for (const submission of (submissions ?? []) as { id: string; purchase_id: string }[]) {
    await recordVerificationEvent(supabase, {
      submissionId: submission.id,
      purchaseId: submission.purchase_id,
      actor,
      decision: 'rejected',
      checks: { source: 'creator_manual_review' },
      notes: 'creator_rejected',
    })
  }
  return { ok: true }
}

export async function recordVerificationEvent(
  supabase: SupabaseClient,
  input: {
    submissionId: string
    purchaseId: string
    actor: string
    decision: string
    checks: Record<string, unknown>
    notes?: string | null
  },
): Promise<void> {
  const { error } = await supabase.from('payment_verification_events').insert({
    submission_id: input.submissionId,
    purchase_id: input.purchaseId,
    actor: input.actor,
    decision: input.decision,
    checks: input.checks,
    notes: input.notes ?? null,
  })
  if (error) console.error('audit insert failed', error)
}

export const SUBMISSION_PUBLIC_COLUMNS =
  'id, purchase_id, verification_status, rejection_reason, detected_amount, detected_currency, transaction_id, receipt_type, receipt_mime_type, receipt_name, decided_at, created_at'

export type LatestSubmission = {
  id: string
  purchase_id: string
  verification_status: string
  rejection_reason: string | null
  detected_amount: number | null
  detected_currency: string | null
  transaction_id: string | null
  receipt_type: string
  receipt_mime_type: string
  receipt_name: string | null
  decided_at: string | null
  created_at: string
}

export async function latestSubmissionForPurchase(
  supabase: SupabaseClient,
  purchaseId: string,
): Promise<LatestSubmission | null> {
  const { data } = await supabase
    .from('payment_submissions')
    .select(SUBMISSION_PUBLIC_COLUMNS)
    .eq('purchase_id', purchaseId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return (data as LatestSubmission | null) ?? null
}

export async function latestSubmissionsForPurchases(
  supabase: SupabaseClient,
  purchaseIds: string[],
): Promise<Map<string, LatestSubmission>> {
  const map = new Map<string, LatestSubmission>()
  if (!purchaseIds.length) return map
  const { data } = await supabase
    .from('payment_submissions')
    .select(SUBMISSION_PUBLIC_COLUMNS)
    .in('purchase_id', purchaseIds)
    .order('created_at', { ascending: false })
  for (const row of (data ?? []) as LatestSubmission[]) {
    if (!map.has(row.purchase_id)) map.set(row.purchase_id, row)
  }
  return map
}
