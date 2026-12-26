import { getServiceKey } from "../_shared/keys.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buyerCanOpenMaterial, materialForStoragePath } from "../_shared/material-access.ts";
import { extractProductId } from "../_shared/s3.ts";
import { creatorOwnsProduct, resolveCreator, resolveUser } from "../_shared/session.ts";
import { serve } from "../_shared/serve.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GENERIC_ERROR = 'Access denied';

function deny(): Response {
  return new Response(
    JSON.stringify({ error: GENERIC_ERROR }),
    { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const path = typeof body?.path === 'string' ? body.path : '';
    const creatorToken = typeof body?.creatorToken === 'string' ? body.creatorToken : '';
    const creatorName = typeof body?.creatorName === 'string' ? body.creatorName.trim() : '';
    const sessionToken = typeof body?.sessionToken === 'string' ? body.sessionToken : '';

    const productId = extractProductId(path);
    if (!path || !productId) {
      return deny();
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = getServiceKey();
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    let authorized = false;

    if (creatorToken && creatorName) {
      const creator = await resolveCreator(supabase, creatorToken, creatorName);
      authorized = !!creator && await creatorOwnsProduct(supabase, creator.accountId, productId);
    } else if (sessionToken) {
      const user = await resolveUser(supabase, sessionToken);
      const material = user ? await materialForStoragePath(supabase, path, productId) : null;
      if (user && material) {
        authorized = await buyerCanOpenMaterial(supabase, user.userId, material);
      }
    }

    if (!authorized) {
      return deny();
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { error: insertError } = await supabase
      .from('material_access_tokens')
      .insert({
        token,
        file_path: path,
        expires_at: expiresAt,
        used: false,
      });

    if (insertError) {
      console.error('Error creating token:', insertError);
      return new Response(
        JSON.stringify({ error: 'Internal server error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({ token }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    console.error('Error in create-material-token:', error);
    return deny();
  }
});
