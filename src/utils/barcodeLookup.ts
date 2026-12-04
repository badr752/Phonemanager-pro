export interface ExternalBarcodeInfo {
  found: boolean;
  source?: string;
  name?: string;
  brand?: string;
  model?: string;
  description?: string;
  image_url?: string;
}

/**
 * Looks up a retail barcode (EAN-13, UPC-A, etc.) from a public external catalog.
 * Never invents data: returns { found: false } if unavailable or not matched.
 */
export async function lookupExternalBarcode(code: string): Promise<ExternalBarcodeInfo> {
  const cleaned = code.trim();
  if (!/^\d{8,14}$/.test(cleaned)) {
    return { found: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(cleaned)}`, {
      signal: controller.signal,
    });
    if (!res.ok) return { found: false };
    const data = await res.json();
    const item = data?.items?.[0];
    if (!item || !item.title) return { found: false };

    return {
      found: true,
      source: 'UPCitemdb',
      name: String(item.title),
      brand: item.brand ? String(item.brand) : '',
      model: item.model ? String(item.model) : '',
      description: item.description ? String(item.description).slice(0, 240) : '',
      image_url: Array.isArray(item.images) && item.images[0] ? String(item.images[0]) : '',
    };
  } catch {
    return { found: false };
  } finally {
    clearTimeout(timeout);
  }
}
