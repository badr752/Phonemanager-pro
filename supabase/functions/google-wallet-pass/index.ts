// Supabase Edge Function: google-wallet-pass
// Signs a Google Wallet LoyaltyObject JWT using Google Service Account credentials stored in Supabase Secrets.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { SignJWT, importPKCS8 } from 'https://esm.sh/jose@5.2.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const { full_name, phone, loyalty_points } = await req.json();
    const issuerId = Deno.env.get('GOOGLE_WALLET_ISSUER_ID');
    const clientEmail = Deno.env.get('GOOGLE_WALLET_CLIENT_EMAIL');
    const privateKeyPem = Deno.env.get('GOOGLE_WALLET_PRIVATE_KEY')?.replace(/\\n/g, '\n');

    if (!issuerId || !clientEmail || !privateKeyPem) {
      return new Response(
        JSON.stringify({
          error: 'Google Wallet secrets not configured (GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_CLIENT_EMAIL, GOOGLE_WALLET_PRIVATE_KEY).',
        }),
        { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } }
      );
    }

    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const classId = `${issuerId}.myphone_loyalty_class`;
    const objectId = `${issuerId}.member_${cleanPhone}`;

    const claims = {
      iss: clientEmail,
      aud: 'google',
      typ: 'savetowallet',
      origins: [],
      payload: {
        loyaltyClasses: [
          {
            id: classId,
            issuerName: 'MyPhone واد أمليل',
            programName: 'برنامج الولاء — MyPhone',
            reviewStatus: 'UNDER_REVIEW',
          },
        ],
        loyaltyObjects: [
          {
            id: objectId,
            classId,
            state: 'ACTIVE',
            accountId: cleanPhone,
            accountName: full_name || 'Customer',
            loyaltyPoints: {
              label: 'النقاط',
              balance: { int: Number(loyalty_points || 0) },
            },
            barcode: {
              type: 'QR_CODE',
              value: `PMP-LOYALTY:${cleanPhone}`,
            },
          },
        ],
      },
    };

    const pk = await importPKCS8(privateKeyPem, 'RS256');
    const token = await new SignJWT(claims).setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuedAt().sign(pk);

    return new Response(JSON.stringify({ saveUrl: `https://pay.google.com/gp/v/save/${token}` }), {
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
