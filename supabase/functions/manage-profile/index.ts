import { json, optionsResponse } from '../_shared/http.ts'
import {
  PROFILE_COLUMNS,
  escapeIlike,
  isBlockedSeller,
  isDisplayNameTaken,
  issueAppSession,
  listProfiles,
  pickUsableProfile,
  publicProfiles,
  resolveSessionProfileId,
  type ProfileRow,
} from '../_shared/profiles.ts'
import { parseNamePart, saveBuyerName } from '../_shared/buyerName.ts'
import { activeBuyerIds } from '../_shared/productBuyers.ts'
import { releaseSeats } from '../_shared/trial.ts'
import { serviceClient } from '../_shared/session.ts'
import { getPublicKey } from '../_shared/keys.ts'
import { serve } from '../_shared/serve.ts'
import {
  buyerDeleteStatus,
  isTeacherProfile,
  notifySellersBuyerDeleted,
  type DeletedBuyerSeller,
  type DeletedBuyerSnapshot,
} from './buyerDelete.ts'

const HANDLE_RE = /^[a-z0-9-]{3,30}$/

function parseDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().slice(0, 100)
  return trimmed.length >= 2 ? trimmed : null
}

async function sellerProductsForProfile(
  supabase: ReturnType<typeof serviceClient>,
  profileId: string,
): Promise<{ account: { id: string } | null; products: { id: string; sales_closed: boolean | null }[] }> {
  const { data: account } = await supabase
    .from('creator_accounts')
    .select('id')
    .eq('profile_id', profileId)
    .maybeSingle()
  if (!account) return { account: null, products: [] }
  const { data: products, error } = await supabase
    .from('products')
    .select('id, sales_closed')
    .eq('creator_account_id', account.id)
    .is('archived_at', null)
  if (error) throw error
  return {
    account: account as { id: string },
    products: (products ?? []) as { id: string; sales_closed: boolean | null }[],
  }
}

async function activeBuyersForProducts(
  supabase: ReturnType<typeof serviceClient>,
  productIds: string[],
): Promise<number> {
  if (!productIds.length) return 0
  const lists = await Promise.all(productIds.map((id) => activeBuyerIds(supabase, id)))
  const unique = new Set<string>()
  for (const list of lists) {
    for (const id of list) unique.add(id)
  }
  return unique.size
}

/**
 * Resolve auth_user_id from:
 *  1) JWT in Authorization header (supabase.auth.getUser)
 *  2) session token in body or x-creator-token header (creator_sessions lookup)
 */
async function resolveAuthUserId(
  supabase: ReturnType<typeof serviceClient>,
  req: Request,
  token: string,
): Promise<string | null> {
  // 1. JWT from Authorization header
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || ''
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  const anonKey = getPublicKey()
  if (jwt && jwt !== anonKey) {
    try {
      const { data: { user }, error: userErr } = await supabase.auth.getUser(jwt)
      if (user?.id && !userErr) return user.id
    } catch {
      // JWT invalid or expired
    }
  }

  // 2. Session token from body or x-creator-token header
  const headerToken = req.headers.get('x-creator-token')?.trim() || ''
  const effectiveToken = token || headerToken

  if (effectiveToken) {
    const { data: session } = await supabase
      .from('creator_sessions')
      .select('token, creator_name, profile_id, expires_at')
      .eq('token', effectiveToken)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()

    if (session) {
      // 2a. Direct profile_id
      if (session.profile_id) {
        const { data: sp } = await supabase
          .from('profiles')
          .select('auth_user_id')
          .eq('id', session.profile_id)
          .maybeSingle()
        if (sp?.auth_user_id) return sp.auth_user_id
      }

      // 2c. creator_accounts login
      if (session.creator_name) {
        const { data: acc } = await supabase
          .from('creator_accounts')
          .select('auth_user_id, profile_id')
          .ilike('login', escapeIlike(session.creator_name))
          .maybeSingle()
        if (acc?.auth_user_id) return acc.auth_user_id
        if (acc?.profile_id) {
          const { data: sp } = await supabase
            .from('profiles')
            .select('auth_user_id')
            .eq('id', acc.profile_id)
            .maybeSingle()
          if (sp?.auth_user_id) return sp.auth_user_id
        }
      }
    }
  }

  // A bare profileId is not proof of ownership, so there is no fallback here.
  return null
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return optionsResponse()

  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const action = typeof body.action === 'string' ? body.action : 'get_handle'

    const hintProfileId = typeof body.profileId === 'string' && body.profileId.trim().length > 0
      ? body.profileId.trim()
      : typeof body.profile_id === 'string' && body.profile_id.trim().length > 0
        ? body.profile_id.trim()
        : null

    const supabase = serviceClient()

    // --- AUTH ---
    const authUserId = await resolveAuthUserId(supabase, req, token)
    if (!authUserId) return json({ error: 'Unauthorized' }, 401)

    // --- Resolve target profile ---
    let row: ProfileRow | null = null

    if (hintProfileId) {
      const { data } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', hintProfileId)
        .eq('auth_user_id', authUserId)
        .maybeSingle()
      row = data as ProfileRow | null
    }

    // Fallback: find the user's first profile (buyer preferred)
    if (!row) {
      const { data: allProfiles } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('auth_user_id', authUserId)
        .order('created_at', { ascending: true })

      if (allProfiles && allProfiles.length > 0) {
        const buyer = allProfiles.find((p: any) => p.type === 'buyer')
        row = (buyer || allProfiles[0]) as ProfileRow
      }
    }

    if (!row) return json({ error: 'Profile not found' }, 404)
    if (await isBlockedSeller(supabase, row)) return json({ error: 'Account blocked' }, 403)

    // ---- ACTIONS ----

    if (action === 'get_handle') {
      const { data: nick } = await supabase
        .from('nicknames')
        .select('nickname')
        .eq('auth_user_id', authUserId)
        .maybeSingle()
      const { data: names } = row.type === 'buyer'
        ? await supabase.from('profiles').select('first_name, last_name').eq('id', row.id).maybeSingle()
        : { data: null }
      return json({
        nickname: nick?.nickname ?? null,
        displayName: row.display_name ?? null,
        firstName: (names?.first_name as string | null) ?? null,
        lastName: (names?.last_name as string | null) ?? null,
        handle: row.handle ?? null,
        avatarUrl: row.avatar_url ?? null,
        bio: row.bio ?? null,
        createdAt: row.created_at ?? null,
        type: row.type,
      })
    }

    // One nickname per person, shared by all their profiles; the DB enforces format + uniqueness.
    if (action === 'set_nickname') {
      const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : ''
      const { error } = await supabase
        .from('nicknames')
        .upsert({ auth_user_id: authUserId, nickname, updated_at: new Date().toISOString() })
      if (error?.code === '23505') return json({ error: 'nickname_taken' }, 409)
      if (error?.code === '23514' || error?.code === '23502') return json({ error: 'nickname_invalid' }, 400)
      if (error) {
        console.error('set_nickname error:', error)
        return json({ error: 'Failed' }, 500)
      }
      return json({ ok: true, nickname })
    }

    if (action === 'set_display_name') {
      const displayName = parseDisplayName(body.displayName)
      if (!displayName) return json({ error: 'invalid_display_name' }, 400)

      // Check display_name uniqueness (exclude current profile) only for sellers
      if (row.type === 'creator' || row.type === 'school') {
        const taken = await isDisplayNameTaken(supabase, displayName, row.id)
        if (taken) {
          return json({ error: 'name_taken', message: 'Это название уже используется. Выберите другое.' }, 409)
        }
      }

      const { data: updated, error } = await supabase
        .from('profiles')
        .update({ display_name: displayName })
        .eq('id', row.id)
        .select('display_name, handle')
        .single()

      if (error || !updated) {
        console.error('set_display_name error:', error)
        return json({ error: 'Failed to save display name' }, 500)
      }

      if (row.type === 'creator' || row.type === 'school') {
        await supabase
          .from('creator_accounts')
          .update({ display_name: displayName })
          .eq('profile_id', row.id)
      }

      return json({
        ok: true,
        displayName: updated.display_name,
        handle: updated.handle ?? null,
      })
    }

    // The buyer's first and last name (both may be left empty in settings).
    if (action === 'set_buyer_name') {
      if (row.type !== 'buyer') return json({ error: 'Only a buyer profile has a first and last name' }, 400)
      const saved = await saveBuyerName(supabase, row.id, parseNamePart(body.firstName), parseNamePart(body.lastName))
      if ('error' in saved) {
        console.error('set_buyer_name error:', saved.error)
        return json({ error: 'Failed to save the name' }, 500)
      }
      return json({ ok: true, displayName: saved.displayName })
    }

    if (action === 'set_avatar') {
      const avatarUrl = typeof body.avatarUrl === 'string' && body.avatarUrl.trim().length > 0
        ? body.avatarUrl.trim()
        : null
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('id', row.id)
      if (error) {
        console.error('set_avatar error:', error)
        return json({ error: 'Failed to save avatar' }, 500)
      }
      return json({ ok: true, avatarUrl })
    }

    if (action === 'clear_avatar') {
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', row.id)
      if (error) {
        console.error('clear_avatar error:', error)
        return json({ error: 'Failed to remove avatar' }, 500)
      }
      return json({ ok: true, avatarUrl: null })
    }

    if (action === 'set_bio') {
      const raw = typeof body.bio === 'string' ? body.bio.trim() : ''
      if (raw.length > 500) return json({ error: 'bio_too_long' }, 400)
      const bio = raw.length > 0 ? raw : null

      const { error } = await supabase
        .from('profiles')
        .update({ bio })
        .eq('id', row.id)

      if (error) {
        console.error('set_bio error:', error)
        return json({ error: 'Failed to save description' }, 500)
      }
      return json({ ok: true, bio })
    }

    if (action === 'delete_profile_status') {
      if (!hintProfileId || row.id !== hintProfileId) {
        return json({ error: 'Profile not found' }, 404)
      }
      if (row.type === 'buyer') {
        return json(await buyerDeleteStatus(supabase, row.id))
      }
      if (row.type !== 'creator' && row.type !== 'school') {
        return json({ error: 'buyer_profile_permanent' }, 409)
      }
      const { products } = await sellerProductsForProfile(supabase, row.id)
      const activeBuyers = await activeBuyersForProducts(supabase, products.map((p) => p.id))
      const salesClosed = products.length > 0 && products.every((p) => Boolean(p.sales_closed))
      return json({ activeBuyers, salesClosed })
    }

    if (action === 'set_profile_sales_closed') {
      if (!hintProfileId || row.id !== hintProfileId) {
        return json({ error: 'Profile not found' }, 404)
      }
      if (row.type !== 'creator' && row.type !== 'school') {
        return json({ error: 'Forbidden' }, 403)
      }
      if (typeof body.closed !== 'boolean') {
        return json({ error: 'Bad input' }, 400)
      }
      const { products } = await sellerProductsForProfile(supabase, row.id)
      if (products.length > 0) {
        const prodIds = products.map((p) => p.id)
        const { error } = await supabase
          .from('products')
          .update({ sales_closed: body.closed })
          .in('id', prodIds)
          .is('archived_at', null)
        if (error) {
          console.error('set_profile_sales_closed error:', error)
          return json({ error: error.message }, 500)
        }
      }
      return json({ ok: true, salesClosed: body.closed })
    }

    if (action === 'delete_profile') {
      if (!hintProfileId || row.id !== hintProfileId) {
        return json({ error: 'Profile not found' }, 404)
      }

      if (row.type === 'buyer') {
        if (await isTeacherProfile(supabase, row.id)) {
          return json({ error: 'Профиль учителя нельзя удалить, пока он привязан к продуктам', code: 'teacher_profile' }, 409)
        }

        const allProfiles = await listProfiles(supabase, authUserId)
        const effectiveToken = token || req.headers.get('x-creator-token')?.trim() || ''
        let activeProfileId: string | null = null
        if (effectiveToken) {
          const { data: callerSession } = await supabase
            .from('creator_sessions')
            .select('token, creator_name, profile_id')
            .eq('token', effectiveToken)
            .maybeSingle()
          if (callerSession) {
            activeProfileId = await resolveSessionProfileId(supabase, callerSession)
          }
        }
        const deletingActive = !activeProfileId || activeProfileId === row.id

        let nextSession: Record<string, unknown> | null = null
        if (deletingActive && allProfiles.some((p) => p.id !== row.id)) {
          const { data: userData } = await supabase.auth.admin.getUserById(authUserId)
          const email = userData?.user?.email?.trim().toLowerCase() ?? ''
          const next = await pickUsableProfile(supabase, {
            authUserId,
            email,
            profiles: allProfiles,
            excludeProfileId: row.id,
          })
          if (next) {
            const issued = await issueAppSession(supabase, next)
            if (!issued.ok) return issued.response
            nextSession = { ...issued.session, createdAt: next.profile.created_at }
          }
        }

        const { data: deletedResult, error: rpcErr } = await supabase.rpc('delete_buyer_profile', {
          p_profile_id: row.id,
        })

        if (rpcErr) {
          if (nextSession && typeof nextSession.token === 'string') {
            await supabase.from('creator_sessions').delete().eq('token', nextSession.token)
          }
          if (rpcErr.message.includes('teacher_profile')) {
            return json({ error: 'Профиль учителя нельзя удалить, пока он привязан к продуктам', code: 'teacher_profile' }, 409)
          }
          if (rpcErr.message.includes('profile_not_found')) {
            return json({ error: 'Profile not found' }, 404)
          }
          console.error('delete_buyer_profile error:', rpcErr)
          return json({ error: 'Failed to delete profile: ' + rpcErr.message }, 500)
        }

        const rawSellers = (deletedResult as { sellers?: unknown } | null)?.sellers
        const sellers = Array.isArray(rawSellers)
          ? rawSellers.filter((item): item is DeletedBuyerSeller =>
            Boolean(item && typeof item === 'object' && typeof (item as DeletedBuyerSeller).creator_account_id === 'string' && (item as DeletedBuyerSeller).creator_account_id.length > 0)
          )
          : []
        const rawBuyer = (deletedResult as { buyer?: unknown } | null)?.buyer
        const buyer: DeletedBuyerSnapshot = rawBuyer && typeof rawBuyer === 'object'
          ? rawBuyer as DeletedBuyerSnapshot
          : {}
        try {
          await notifySellersBuyerDeleted(supabase, sellers, buyer)
        } catch (err) {
          console.error('notifySellersBuyerDeleted error:', err)
        }

        const rawProductIds = (deletedResult as { product_ids?: unknown } | null)?.product_ids
        const productIds = Array.isArray(rawProductIds)
          ? [...new Set(rawProductIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
          : []

        for (const productId of productIds) {
          try {
            await releaseSeats(supabase, productId)
          } catch (err) {
            console.error('releaseSeats error:', err)
          }
        }

        const remaining = publicProfiles(await listProfiles(supabase, authUserId))
        if (nextSession) nextSession.profiles = remaining

        return json({
          ok: true,
          deletedProfileId: row.id,
          session: nextSession,
          profiles: remaining,
        })
      }

      if (row.type !== 'creator' && row.type !== 'school') {
        return json({ error: 'buyer_profile_permanent' }, 409)
      }

      const allProfiles = await listProfiles(supabase, authUserId)
      if (allProfiles.length <= 1) {
        return json({ error: 'last_profile' }, 409)
      }

      const { products: sellerProducts } = await sellerProductsForProfile(supabase, row.id)
      const activeBuyers = await activeBuyersForProducts(supabase, sellerProducts.map((p) => p.id))
      if (activeBuyers > 0) {
        return json({ error: 'Удалить профиль нельзя, пока есть активные покупатели', code: 'active_buyers' }, 409)
      }

      // Which profile does the calling session currently use?
      const effectiveToken = token || req.headers.get('x-creator-token')?.trim() || ''
      let activeProfileId: string | null = null
      if (effectiveToken) {
        const { data: callerSession } = await supabase
          .from('creator_sessions')
          .select('token, creator_name, profile_id')
          .eq('token', effectiveToken)
          .maybeSingle()
        if (callerSession) {
          activeProfileId = await resolveSessionProfileId(supabase, callerSession)
        }
      }
      const deletingActive = !activeProfileId || activeProfileId === row.id

      // Pick the next profile before deleting anything, so a failure leaves data intact.
      let nextSession: Record<string, unknown> | null = null
      if (deletingActive) {
        const { data: userData } = await supabase.auth.admin.getUserById(authUserId)
        const email = userData?.user?.email?.trim().toLowerCase() ?? ''
        const next = await pickUsableProfile(supabase, {
          authUserId,
          email,
          profiles: allProfiles,
          excludeProfileId: row.id,
        })
        if (!next) {
          return json({ error: 'no_available_profile' }, 409)
        }
        const issued = await issueAppSession(supabase, next)
        if (!issued.ok) return issued.response
        nextSession = { ...issued.session, createdAt: next.profile.created_at }
      }

      // 1. Seller data (unchanged behaviour: products and their content are removed)
      if (row.type === 'creator' || row.type === 'school') {
        const { data: creatorAcc } = await supabase
          .from('creator_accounts')
          .select('id, login')
          .eq('profile_id', row.id)
          .maybeSingle()

        if (creatorAcc) {
          const { data: prods } = await supabase
            .from('products')
            .select('id')
            .eq('creator_account_id', creatorAcc.id)

          if (prods && prods.length > 0) {
            const prodIds = prods.map((p: { id: string }) => p.id)
            await supabase.from('signup_tokens').delete().in('product_id', prodIds)
            await supabase.from('materials').delete().in('product_id', prodIds)
            await supabase.from('product_prices').delete().in('product_id', prodIds)
            await supabase.from('product_purchases').delete().in('product_id', prodIds)
            await supabase.from('products').delete().in('id', prodIds)
          }

          if (creatorAcc.login) {
            await supabase.from('announcements').delete().eq('creator_id', creatorAcc.login)
            await supabase.from('bookings').delete().eq('creator_id', creatorAcc.login)
            await supabase.from('lesson_schedule').delete().eq('creator_id', creatorAcc.login)
          }
          await supabase.from('creator_members').delete().eq('creator_account_id', creatorAcc.id)
          await supabase.from('creator_account_links').delete().eq('creator_account_id', creatorAcc.id)
          await supabase.from('creator_accounts').delete().eq('id', creatorAcc.id)
        }
      }

      // 2. Sessions still pointing at this profile (other devices) end here.
      await supabase.from('creator_sessions').delete().eq('profile_id', row.id)

      // 3. The profile row. Buyer purchases/bookings keep their rows (FK SET NULL);
      //    subscriptions and reviews of this buyer are removed by FK cascade.
      const { error: delErr } = await supabase
        .from('profiles')
        .delete()
        .eq('id', row.id)

      if (delErr) {
        console.error('delete_profile error:', delErr)
        return json({ error: 'Failed to delete profile: ' + delErr.message }, 500)
      }

      const remaining = publicProfiles(await listProfiles(supabase, authUserId))
      if (nextSession) nextSession.profiles = remaining

      return json({
        ok: true,
        deletedProfileId: row.id,
        session: nextSession,
        profiles: remaining,
      })
    }

    if (action === 'get_catalog_prefs') {
      const { data: prefs } = await supabase
        .from('user_catalog_preferences')
        .select('last_category_slug, product_format, sort_mode, last_interest, updated_at')
        .eq('auth_user_id', authUserId)
        .maybeSingle()
      return json({
        prefs: prefs
          ? {
            lastCategorySlug: prefs.last_category_slug ?? null,
            format: prefs.product_format === 'online' || prefs.product_format === 'offline' ? prefs.product_format : 'any',
            sort: prefs.sort_mode === 'budget' ? 'budget' : 'best',
            lastInterest: prefs.last_interest && typeof prefs.last_interest === 'object' ? prefs.last_interest : null,
          }
          : null,
      })
    }

    if (action === 'save_catalog_prefs') {
      const patch: Record<string, unknown> = {
        auth_user_id: authUserId,
        updated_at: new Date().toISOString(),
      }
      if ('lastCategorySlug' in body) {
        patch.last_category_slug =
          typeof body.lastCategorySlug === 'string' && body.lastCategorySlug.trim()
            ? body.lastCategorySlug.trim().slice(0, 64)
            : null
      }
      if ('format' in body) {
        const fmt = body.format
        patch.product_format = fmt === 'online' || fmt === 'offline' ? fmt : 'any'
      }
      if ('sort' in body) {
        patch.sort_mode = body.sort === 'budget' ? 'budget' : 'best'
      }
      if ('lastInterest' in body) {
        const rawInterest = body.lastInterest
        if (rawInterest && typeof rawInterest === 'object' && !Array.isArray(rawInterest)) {
          const item = rawInterest as Record<string, unknown>
          patch.last_interest = {
            categorySlug: typeof item.categorySlug === 'string' && item.categorySlug.trim() ? item.categorySlug.trim().slice(0, 64) : null,
            subcategorySlug: typeof item.subcategorySlug === 'string' && item.subcategorySlug.trim() ? item.subcategorySlug.trim().slice(0, 64) : null,
            topic: typeof item.topic === 'string' && item.topic.trim() ? item.topic.trim().slice(0, 80) : null,
          }
        } else {
          patch.last_interest = null
        }
      }
      const { error } = await supabase
        .from('user_catalog_preferences')
        .upsert(patch, { onConflict: 'auth_user_id' })
      if (error) {
        console.error('save_catalog_prefs error:', error)
        return json({ error: 'Failed to save catalog preferences' }, 500)
      }
      return json({ ok: true })
    }

    if (row.type !== 'creator' && row.type !== 'school') {
      return json({ error: 'Forbidden' }, 403)
    }

    const raw = typeof body.handle === 'string' ? body.handle.trim().toLowerCase() : ''
    if (!HANDLE_RE.test(raw)) {
      return json({ error: 'invalid_handle', available: false }, 400)
    }

    const { data: available, error: checkError } = await supabase.rpc('handle_is_available', {
      p_handle: raw,
      p_except_id: row.id,
    })
    if (checkError) {
      console.error('handle_is_available error:', checkError)
      return json({ error: 'Failed' }, 500)
    }

    if (action === 'check_handle') {
      return json({ available: available === true, handle: raw })
    }

    if (action === 'set_handle') {
      if (!available) return json({ error: 'handle_taken' }, 409)

      const { data: updated, error } = await supabase
        .from('profiles')
        .update({ handle: raw })
        .eq('id', row.id)
        .select('display_name, handle')
        .single()

      if (error || !updated) {
        console.error('set_handle error:', error)
        return json({ error: 'Failed' }, 500)
      }

      return json({
        ok: true,
        displayName: updated.display_name,
        handle: updated.handle,
      })
    }

    return json({ error: 'unknown_action' }, 400)
  } catch (err) {
    console.error('manage-profile error:', err)
    return json({ error: 'Internal error' }, 500)
  }
}, 'session')
