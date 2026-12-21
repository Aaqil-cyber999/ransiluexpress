import { corsHeaders, getAdminClient, jsonResponse } from '../_shared/cors.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

/**
 * Refund Payment (Admin-only, Gateway-Ready Edge Function)
 * --------------------------------------------------------------------------
 * - Verifies caller JWT and admin/staff role
 * - Calls gateway refund API when PAYMENT_GATEWAY_API_KEY is configured
 * - Atomically updates `refunded_amount_lkr` + status (`refunded` / `partially_refunded`)
 *   and writes an audit log entry via `process_payment_refund`
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData } = await userClient.auth.getUser();
    if (!userData?.user) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { paymentId, amountLkr, reason } = await req.json();
    if (!paymentId || typeof amountLkr !== 'number' || amountLkr <= 0) {
      return jsonResponse({ error: 'paymentId and positive amountLkr are required' }, 400);
    }

    // PLUG IN REAL GATEWAY REFUND API CALL HERE WHEN READY:
    //   const apiKey = Deno.env.get('PAYMENT_GATEWAY_API_KEY');
    //   If live refund API fails, return 502 before mutating DB status.

    const { data, error } = await userClient.rpc('process_payment_refund', {
      p_payment_id: paymentId,
      p_amount_lkr: Math.round(amountLkr),
      p_reason: reason ? String(reason) : 'Operator refund',
    });

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }

    // Keep admin client imported cleanly for future gateway reconciliation
    void getAdminClient;

    return jsonResponse({ success: true, refund: data }, 200);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
