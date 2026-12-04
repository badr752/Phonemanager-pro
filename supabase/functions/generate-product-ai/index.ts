// Supabase Edge Function: generate-product-ai
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fr-MA,fr;q=0.9,en;q=0.8',
};

const ACCESSORY_RE = /(coque|pochette|etui|étui|verre|trempé|film|chargeur|câble|cable|ecouteur|écouteur|support|batterie externe|powerbank|antichoc|magsafe|glass)/i;

async function fetchAvitoUsedPrices(query: string): Promise<{ prices: number[]; sources: Array<{ title: string; url: string }> }> {
  try {
    const res = await fetch(`https://www.avito.ma/fr/maroc/telephones?q=${encodeURIComponent(query)}`, { headers: BROWSER_HEADERS });
    if (!res.ok) return { prices: [], sources: [] };
    const html = await res.text();
    const prices: number[] = [];
    const sources: Array<{ title: string; url: string }> = [];

    // Try __NEXT_DATA__ JSON first
    const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (nextMatch) {
      try {
        const data = JSON.parse(nextMatch[1]);
        const str = JSON.stringify(data);
        const ads = [...str.matchAll(/"subject":"([^"]+)","listId":\d+[^}]*?"price":\{"value":(\d+)/g)];
        for (const a of ads) {
          const title = a[1];
          const val = parseInt(a[2], 10);
          if (!ACCESSORY_RE.test(title) && val >= 400 && val <= 30000) {
            prices.push(val);
            if (sources.length < 3) sources.push({ title: `${title} (${val} DH)`, url: `https://www.avito.ma/fr/maroc/telephones?q=${encodeURIComponent(query)}` });
          }
        }
      } catch {
        // fallback regex below
      }
    }

    if (!prices.length) {
      const matches = [...html.matchAll(/(\d{1,2}[\s\u00a0]?\d{3}|\d{3,5})\s*(?:DH|DHS)/gi)];
      for (const m of matches) {
        const val = parseInt(m[1].replace(/[\s\u00a0]/g, ''), 10);
        if (val >= 400 && val <= 30000) prices.push(val);
      }
    }
    return { prices: prices.sort((a, b) => a - b), sources };
  } catch {
    return { prices: [], sources: [] };
  }
}

async function fetchJumiaNewPrices(query: string): Promise<{ prices: number[]; sources: Array<{ title: string; url: string }> }> {
  try {
    const res = await fetch(`https://www.jumia.ma/catalog/?q=${encodeURIComponent(query)}`, { headers: BROWSER_HEADERS });
    if (!res.ok) return { prices: [], sources: [] };
    const html = await res.text();
    const prices: number[] = [];
    const sources: Array<{ title: string; url: string }> = [];

    const cards = [...html.matchAll(/<a[^>]*class="core"[^>]*href="([^"]+)"[^>]*>[\s\S]*?<h3[^>]*class="name"[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<div[^>]*class="prc"[^>]*>([\s\S]*?)<\/div>/gi)];
    for (const c of cards) {
      const href = c[1].startsWith('http') ? c[1] : `https://www.jumia.ma${c[1]}`;
      const title = c[2].replace(/<[^>]+>/g, '').trim();
      const rawP = c[3].replace(/<[^>]+>/g, '').replace(/[^\d]/g, '');
      const val = parseInt(rawP, 10);
      if (!ACCESSORY_RE.test(title) && val >= 500 && val <= 35000) {
        prices.push(val);
        if (sources.length < 3) sources.push({ title: `${title} (${val} Dhs)`, url: href });
      }
    }
    return { prices: prices.sort((a, b) => a - b), sources };
  } catch {
    return { prices: [], sources: [] };
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action, name, brand, model, storage_capacity, battery_health, condition } = body;
    const geminiKey = Deno.env.get('GEMINI_API_KEY');
    const openaiKey = Deno.env.get('OPENAI_API_KEY');

    if (action === 'market_price_check') {
      const queryDevice = [brand, model, storage_capacity].filter(Boolean).join(' ').trim();
      if (!queryDevice) {
        return new Response(JSON.stringify({ error: 'Brand and model are required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const encodedQ = encodeURIComponent(queryDevice);
      const avitoUrl = `https://www.avito.ma/fr/maroc/telephones?q=${encodedQ}`;
      const jumiaUrl = `https://www.jumia.ma/catalog/?q=${encodedQ}`;

      const [avitoRes, jumiaRes] = await Promise.all([
        fetchAvitoUsedPrices(queryDevice),
        fetchJumiaNewPrices(queryDevice),
      ]);

      const pickBand = (arr: number[]) => {
        if (!arr.length) return null;
        const q1 = arr[Math.floor(arr.length * 0.25)];
        const q3 = arr[Math.floor(arr.length * 0.75)];
        return { min: q1, max: Math.max(q3, q1), med: arr[Math.floor(arr.length * 0.5)] };
      };

      const usedBand = pickBand(avitoRes.prices);
      const newBand = pickBand(jumiaRes.prices);

      if (!usedBand && !newBand) {
        return new Response(
          JSON.stringify({
            device: queryDevice,
            new_price_mad: null,
            used_min_mad: 0,
            used_max_mad: 0,
            recommended_buy_min_mad: 0,
            recommended_buy_max_mad: 0,
            summary_ar: `تعذر سحب أسعار تلقائية لـ ${queryDevice} حالياً. اضغط على أزرار Avito.ma و Jumia.ma أسفله للاطلاع على العروض المباشرة فوراً.`,
            sources: [],
            avito_search_url: avitoUrl,
            jumia_search_url: jumiaUrl,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const usedMin = usedBand ? usedBand.min : Math.round(newBand!.med * 0.55);
      const usedMax = usedBand ? usedBand.max : Math.round(newBand!.med * 0.72);
      const bat = Number(battery_health ?? 85);
      const condFactor = String(condition || '').includes('ممتاز') ? 0.82 : String(condition || '').includes('متوسط') ? 0.68 : 0.75;
      const batFactor = bat < 80 ? 0.90 : bat < 85 ? 0.95 : 1.0;

      const recMin = Math.round((usedMin * condFactor * batFactor) / 50) * 50;
      const recMax = Math.round((usedMax * condFactor * batFactor) / 50) * 50;

      return new Response(
        JSON.stringify({
          device: queryDevice,
          new_price_mad: newBand ? newBand.med : null,
          used_min_mad: usedMin,
          used_max_mad: usedMax,
          recommended_buy_min_mad: recMin,
          recommended_buy_max_mad: Math.max(recMax, recMin),
          summary_ar: `تم فحص ${avitoRes.prices.length} عرض مستعمل في Avito.ma و ${jumiaRes.prices.length} عرض جديد في Jumia.ma. السعر المقترح يراعي البطارية (${bat}%) وحالة الجهاز (${condition || 'جيد'}) مع هامش ربح للمحل.`,
          sources: [...avitoRes.sources, ...jumiaRes.sources].slice(0, 5),
          avito_search_url: avitoUrl,
          jumia_search_url: jumiaUrl,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!geminiKey && !openaiKey) {
      return new Response(JSON.stringify({ error: 'AI API key not configured.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let description = '';
    let image_url = '';
    if (geminiKey) {
      const prompt = `اكتب وصفاً تسويقياً قصيراً ومقنعاً باللغة العربية (سطران فقط) لمنتج في محل هواتف بالمغرب: ${name} (${brand} ${model}).`;
      const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      if (gRes.ok) {
        const gData = await gRes.json();
        description = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      }
    }
    if (openaiKey) {
      const imgPrompt = `Clean studio product photo on a pure white background of ${brand} ${model} ${name}, commercial e-commerce photography, sharp focus, no text.`;
      const oRes = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-image-1', prompt: imgPrompt, size: '1024x1024', n: 1 }),
      });
      if (oRes.ok) {
        const oData = await oRes.json();
        const b64 = oData?.data?.[0]?.b64_json;
        if (b64) {
          const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const filePath = `ai/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
          const { error: upErr } = await adminClient.storage.from('product-images').upload(filePath, bytes, { contentType: 'image/png', upsert: true });
          if (!upErr) image_url = adminClient.storage.from('product-images').getPublicUrl(filePath).data.publicUrl;
        }
      }
    }

    return new Response(JSON.stringify({ description, image_url }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
