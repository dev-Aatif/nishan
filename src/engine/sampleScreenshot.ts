import { injectPngTextChunks } from './metadata';

export interface SampleScreenshotResult {
  image: HTMLImageElement;
  buffer: ArrayBuffer;
  filename: string;
}

function decodeImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = url;
  });
}

function drawReceiptRow(
  ctx: CanvasRenderingContext2D,
  y: number,
  label: string,
  value: string,
  mono = false
) {
  ctx.fillStyle = '#5c667a';
  ctx.font = '500 17px system-ui, -apple-system, sans-serif';
  ctx.fillText(label, 210, y);

  ctx.fillStyle = '#111827';
  ctx.font = mono
    ? '600 19px ui-monospace, SFMono-Regular, Menlo, monospace'
    : '600 19px system-ui, -apple-system, sans-serif';
  ctx.fillText(value, 450, y);
}

/**
 * Generates an everyday light-mode order & delivery receipt PNG in memory
 * containing realistic PII and embedded PNG tEXt metadata for demoing Nishan.
 */
export async function generateSampleReceipt(): Promise<SampleScreenshotResult> {
  const width = 1280;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas.');
  }

  // Desk surface backdrop
  ctx.fillStyle = '#e8ecf2';
  ctx.fillRect(0, 0, width, height);

  // Subtle card shadow + paper card
  ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.beginPath();
  ctx.roundRect(156, 54, 968, 696, 16);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(152, 48, 968, 696, 16);
  ctx.fill();
  ctx.strokeStyle = '#d4dbe6';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Header band
  ctx.fillStyle = '#f6f8fb';
  ctx.beginPath();
  ctx.roundRect(153, 49, 966, 114, [15, 15, 0, 0]);
  ctx.fill();

  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(153, 163);
  ctx.lineTo(1119, 163);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Northstar Goods', 210, 102);

  ctx.fillStyle = '#526075';
  ctx.font = '500 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('Order Receipt #NS-88412  ·  Dec 19, 2026', 210, 134);

  // Paid pill
  ctx.fillStyle = '#dcfce7';
  ctx.beginPath();
  ctx.roundRect(942, 84, 120, 36, 18);
  ctx.fill();
  ctx.fillStyle = '#166534';
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('PAID IN FULL', 959, 108);

  // Customer & Contact Details
  ctx.fillStyle = '#2e6be6';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('CUSTOMER & DELIVERY DETAILS', 210, 208);

  drawReceiptRow(ctx, 250, 'Recipient', 'Sara Khan');
  drawReceiptRow(ctx, 294, 'Email', 'sara.khan@gmail.com', true);
  drawReceiptRow(ctx, 338, 'Phone', '+1 (415) 555-0194', true);
  drawReceiptRow(ctx, 382, 'Account ID', 'cus_94812_sk', true);

  ctx.strokeStyle = '#e5e9f0';
  ctx.beginPath();
  ctx.moveTo(210, 412);
  ctx.lineTo(1062, 412);
  ctx.stroke();

  // Payment & Session
  ctx.fillStyle = '#2e6be6';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('PAYMENT & VERIFICATION', 210, 450);

  drawReceiptRow(ctx, 492, 'Card Number', '4532-8810-4421-9012', true);
  drawReceiptRow(ctx, 536, 'Checkout IP', '198.51.100.44', true);
  drawReceiptRow(ctx, 580, 'Ship To', '240 Market St, Apt 4B, San Francisco, CA');

  ctx.strokeStyle = '#e5e9f0';
  ctx.beginPath();
  ctx.moveTo(210, 610);
  ctx.lineTo(1062, 610);
  ctx.stroke();

  // Summary Footer
  ctx.fillStyle = '#475569';
  ctx.font = '500 17px system-ui, -apple-system, sans-serif';
  ctx.fillText('Studio Desk Lamp + USB-C Kit (2 items)', 210, 660);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('Total  $166.50', 890, 662);

  ctx.fillStyle = '#64748b';
  ctx.font = '400 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Keep this receipt for warranty support. Support reference: order-88412.',
    210,
    704
  );

  const baseBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode sample receipt PNG.'))),
      'image/png'
    );
  });

  const rawBytes = new Uint8Array(await baseBlob.arrayBuffer());
  const withMeta = injectPngTextChunks(rawBytes, [
    ['Software', 'iOS Screenshot 18.2'],
    ['Author', 'Sara Khan'],
    ['Comment', 'Order receipt capture'],
  ]);

  const buffer = new ArrayBuffer(withMeta.byteLength);
  new Uint8Array(buffer).set(withMeta);
  const metaBlob = new Blob([buffer], { type: 'image/png' });
  const url = URL.createObjectURL(metaBlob);

  try {
    const image = await decodeImageUrl(url);
    return {
      image,
      buffer,
      filename: 'northstar-order-receipt.png',
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Loads the bundled real CC0 JPEG photo from /public/sample-photo.jpg
 * with intact camera EXIF & GPS metadata for inspecting and scrubbing.
 */
export async function loadRealSamplePhoto(): Promise<SampleScreenshotResult> {
  const response = await fetch('/sample-photo.jpg');
  if (!response.ok) {
    throw new Error('Could not load bundled sample photo.');
  }
  const buffer = await response.arrayBuffer();
  const blob = new Blob([buffer], { type: 'image/jpeg' });
  const url = URL.createObjectURL(blob);

  try {
    const image = await decodeImageUrl(url);
    return {
      image,
      buffer,
      filename: 'sample-photo.jpg',
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
