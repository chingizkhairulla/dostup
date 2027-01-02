// The mode of a seller profile, kept on its seller account (creator_accounts.account_type).
// «Преподаватель» is a seller profile like «Курсы и коучинг» (profiles.type = 'creator'); only
// the account's mode tells them apart. Pure helpers, no imports: shared with the web app.

export type SellerAccountType = 'course_creator' | 'online_school' | 'tutor'

/** The account type a new seller account gets: a school, a teacher, or courses by default. */
export function sellerAccountTypeFor(profileType: string, sellerMode?: unknown): SellerAccountType | null {
  if (profileType === 'school') return 'online_school'
  if (profileType !== 'creator') return null
  return sellerMode === 'tutor' ? 'tutor' : 'course_creator'
}

/** The account type a session reports; anything unknown reads as courses, as before. */
export function sessionAccountType(accountType: string | null | undefined): SellerAccountType | null {
  if (!accountType) return null
  if (accountType === 'online_school' || accountType === 'tutor') return accountType
  return 'course_creator'
}
