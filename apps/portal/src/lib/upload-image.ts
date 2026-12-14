import api from './api';

const MAX_SIDE = 1600;

/**
 * Upload a picture for a lesson or question and return its link. Phone photos are large, so anything bigger than
 * 1600px on a side is shrunk first: diagrams saved as PNG stay PNG (sharp lines), photos become JPEG.
 */
export async function uploadImage(file: File, folder = 'lesson-files'): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Choose a PNG, JPG, WebP or GIF picture');
  const fd = new FormData();
  fd.append('file', await shrink(file));
  const r = await api.post<{ url: string }>(`/files/upload?folder=${folder}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
  if (!r.data?.url) throw new Error('The upload didn’t return a link');
  return r.data.url;
}

async function shrink(file: File): Promise<File> {
  // GIFs may move; leave them as they are
  if (file.type === 'image/gif' || typeof createImageBitmap === 'undefined') return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1_500_000) { bmp.close(); return file; }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) { bmp.close(); return file; }
  const png = file.type === 'image/png';
  // JPEG has no transparency: give see-through areas a white ground instead of black
  if (!png) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const type = png ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.85));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], file.name.replace(/\.\w+$/, '') + (png ? '.png' : '.jpg'), { type });
}
