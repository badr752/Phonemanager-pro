import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { formatMAD } from './currency';

export async function printProductLabel(params: {
  name: string;
  internalCode: string;
  barcode?: string;
  qrCode: string;
  sellingPrice: number;
  copies?: number;
}) {
  const qrDataUrl = await QRCode.toDataURL(params.qrCode, { width: 120, margin: 1 });
  let barcodeSvg = '';
  if (params.barcode) {
    const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    try {
      JsBarcode(svgEl, params.barcode, { format: 'CODE128', width: 1.4, height: 32, displayValue: true, fontSize: 10 });
      barcodeSvg = svgEl.outerHTML;
    } catch {
      barcodeSvg = `<div style="font-size:10px;font-family:monospace">${params.barcode}</div>`;
    }
  }

  const copies = Math.max(1, params.copies || 1);
  const labelHtml = `
    <div style="border:1px dashed #cbd5e1;padding:8px;width:240px;display:inline-flex;align-items:center;gap:8px;margin:6px;page-break-inside:avoid;font-family:sans-serif;">
      <img src="${qrDataUrl}" style="width:72px;height:72px;" />
      <div style="flex:1;min-width:0;">
        <div style="display:flex;align-items:center;gap:4px;margin-bottom:2px;"><img src="/logo.jpg" style="width:16px;height:16px;border-radius:50%;object-fit:cover;" /><span style="font-size:9px;font-weight:700;color:#4f46e5;">MyPhone واد أمليل</span></div>
        <div style="font-weight:700;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${params.name}</div>
        <div style="font-size:10px;color:#475569;font-family:monospace;">${params.internalCode}</div>
        <div style="font-weight:800;font-size:13px;color:#0f172a;margin:2px 0;">${formatMAD(params.sellingPrice)}</div>
        ${barcodeSvg}
      </div>
    </div>
  `;

  const win = window.open('', '_blank', 'width=800,height=600');
  if (!win) return;
  win.document.write(`
    <html>
      <head><title>Print Labels — ${params.internalCode}</title></head>
      <body style="margin:12px;">
        ${Array.from({ length: copies }).map(() => labelHtml).join('')}
        <script>window.onload = () => { window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
}
