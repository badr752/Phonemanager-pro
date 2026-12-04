import { supabase } from '../lib/supabase';
import { lookupExternalBarcode } from './barcodeLookup';

function renderProductCardPNG(name: string, brand: string, categorySlug: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(null);

    // Clean studio gradient background
    const grad = ctx.createLinearGradient(0, 0, 600, 600);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 600, 600);

    // Brand badge
    const brandColor =
      brand.toLowerCase().includes('apple')
        ? '#0f172a'
        : brand.toLowerCase().includes('samsung')
        ? '#1d4ed8'
        : brand.toLowerCase().includes('xiaomi')
        ? '#ea580c'
        : brand.toLowerCase().includes('oppo')
        ? '#059669'
        : '#4f46e5';

    ctx.fillStyle = brandColor;
    ctx.beginPath();
    ctx.roundRect(180, 70, 240, 44, 22);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((brand || 'MyPhone').toUpperCase().slice(0, 14), 300, 99);

    // Stylized device silhouette in center
    if (categorySlug === 'chargers') {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(225, 165, 150, 175, 22);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(260, 140, 18, 25);
      ctx.fillRect(322, 140, 18, 25);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('⚡ FAST', 300, 265);
    } else if (categorySlug === 'phone-cases') {
      ctx.strokeStyle = brandColor;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.roundRect(215, 150, 170, 260, 30);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.roundRect(235, 170, 56, 68, 14);
      ctx.fill();
    } else {
      // Smartphone silhouette
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(210, 145, 180, 285, 28);
      ctx.fill();
      const screenGrad = ctx.createLinearGradient(220, 155, 380, 420);
      screenGrad.addColorStop(0, '#4f46e5');
      screenGrad.addColorStop(1, '#0ea5e9');
      ctx.fillStyle = screenGrad;
      ctx.beginPath();
      ctx.roundRect(220, 155, 160, 265, 20);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(275, 165, 50, 12, 6);
      ctx.fill();
    }

    // Product title
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px sans-serif';
    const title = name.length > 28 ? name.slice(0, 28) + '…' : name;
    ctx.fillText(title, 300, 485);

    ctx.fillStyle = '#64748b';
    ctx.font = '16px sans-serif';
    ctx.fillText('MyPhone واد أمليل', 300, 525);

    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function generateAndUploadProductImage(params: {
  name: string;
  brand: string;
  model: string;
  barcode?: string;
  categorySlug?: string;
}): Promise<string | null> {
  // 1. Try real external barcode image if barcode exists
  if (params.barcode) {
    const ext = await lookupExternalBarcode(params.barcode);
    if (ext.found && ext.image_url) return ext.image_url;
  }

  // 2. Try AI Edge Function if OPENAI_API_KEY is configured
  try {
    const { data, error } = await supabase.functions.invoke('generate-product-ai', {
      body: { name: params.name, brand: params.brand, model: params.model },
    });
    if (!error && data?.image_url) return data.image_url as string;
  } catch {
    // Fallback to local studio card
  }

  // 3. Render studio PNG locally and upload to Supabase Storage
  const blob = await renderProductCardPNG(params.name, params.brand, params.categorySlug || 'smartphones');
  if (!blob) return null;

  const path = `auto/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
  const { error: upErr } = await supabase.storage
    .from('product-images')
    .upload(path, blob, { contentType: 'image/png', upsert: true });

  if (upErr) return null;
  return supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl;
}
