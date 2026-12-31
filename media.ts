import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { storage } from './firebase';

export interface PreparedImage {
  name: string;
  previewUrl: string;
  uploadBlob: Blob;
  compactDataUrl: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error('Empty image data'));
      }
    };
    reader.onerror = () => {
      reject(new Error(reader.error?.message || 'ছবিটি পড়া সম্ভব হয়নি'));
    };
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function renderCanvasVariants(
  srcUrl: string,
  maxUploadDim = 1400,
  maxCompactDim = 900,
  maxCompactBytes = 680000
): Promise<{ uploadBlob: Blob; compactDataUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const makeCanvas = (maxDim: number) => {
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          if (!w || !h) throw new Error('Invalid image dimensions');
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.max(1, Math.round((h * maxDim) / w));
              w = maxDim;
            } else {
              w = Math.max(1, Math.round((w * maxDim) / h));
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          return canvas;
        };

        const uploadDataUrl = makeCanvas(maxUploadDim).toDataURL('image/jpeg', 0.84);
        const uploadBlob = dataUrlToBlob(uploadDataUrl);

        let compactDataUrl = makeCanvas(maxCompactDim).toDataURL('image/jpeg', 0.72);
        if (compactDataUrl.length > maxCompactBytes) {
          compactDataUrl = makeCanvas(Math.min(maxCompactDim, 640)).toDataURL('image/jpeg', 0.56);
        }
        if (compactDataUrl.length > maxCompactBytes) {
          compactDataUrl = makeCanvas(Math.min(maxCompactDim, 420)).toDataURL('image/jpeg', 0.45);
        }

        resolve({ uploadBlob, compactDataUrl });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Canvas image processing failed'));
      }
    };
    img.onerror = () => reject(new Error('ছবিটি লোড করা যায়নি'));
    img.src = srcUrl;
  });
}

export async function prepareImageFile(
  file: File,
  maxUploadDim = 1400,
  maxCompactDim = 900,
  maxCompactBytes = 680000
): Promise<PreparedImage> {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') ||
    (!mime.startsWith('video/') &&
      !mime.startsWith('audio/') &&
      /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || ''));
  if (!isImage) {
    throw new Error('অনুগ্রহ করে একটি সঠিক ছবি (JPG, PNG, WebP) নির্বাচন করুন।');
  }

  let srcUrl = '';
  try {
    srcUrl = await readFileAsDataUrl(file);
  } catch {
    const buffer = await file.arrayBuffer();
    const memBlob = new Blob([buffer], { type: file.type || 'image/jpeg' });
    srcUrl = URL.createObjectURL(memBlob);
  }

  try {
    const variants = await renderCanvasVariants(
      srcUrl,
      maxUploadDim,
      maxCompactDim,
      maxCompactBytes
    );
    return {
      name: file.name || 'photo.jpg',
      previewUrl: srcUrl,
      uploadBlob: variants.uploadBlob,
      compactDataUrl: variants.compactDataUrl,
    };
  } catch {
    const fallbackBlob = srcUrl.startsWith('data:') ? dataUrlToBlob(srcUrl) : file;
    return {
      name: file.name || 'photo.jpg',
      previewUrl: srcUrl,
      uploadBlob: fallbackBlob,
      compactDataUrl:
        srcUrl.startsWith('data:') && srcUrl.length <= maxCompactBytes ? srcUrl : '',
    };
  }
}

export function formatStorageErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
      ? err.code
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();

  if (code === 'storage/bucket-not-found' || lower.includes('404') || lower.includes('not found')) {
    return 'Firebase Storage বাকেট চালু করা হয়নি (404)। Firebase Console → Build → Storage-এ গিয়ে Storage চালু করুন।';
  }
  if (code === 'storage/unauthorized') {
    return 'Firebase Storage-এ আপলোডের অনুমতি নেই (storage/unauthorized)। Firebase Console-এ Storage Rules পরীক্ষা করুন।';
  }
  if (code === 'storage/unauthenticated') {
    return 'আপলোড করতে লগইন করা প্রয়োজন (storage/unauthenticated)।';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage-এর কোটা/জায়গা শেষ হয়ে গেছে (storage/quota-exceeded)।';
  }
  if (code === 'storage/project-not-found') {
    return 'Firebase প্রজেক্ট পাওয়া যায়নি (storage/project-not-found)।';
  }
  if (code === 'storage/canceled') {
    return 'আপলোড বাতিল করা হয়েছে (storage/canceled)।';
  }
  if (code === 'storage/retry-limit-exceeded' || lower.includes('timeout')) {
    return 'ভিডিও আপলোডের সময় শেষ হয়ে গেছে (timeout/retry-limit)। নেটওয়ার্ক ধীরগতির হতে পারে অথবা Firebase Console-এ Storage চালু করা নাও থাকতে পারে।';
  }
  if (code === 'storage/unknown' || lower.includes('cors') || lower.includes('network')) {
    return 'Firebase Storage সার্ভারে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ ও Firebase Console-এ Storage চালু আছে কি না পরীক্ষা করুন।';
  }
  if (code) {
    return `Storage ত্রুটি (${code}): ${rawMessage || 'আপলোড সম্পন্ন হয়নি।'}`;
  }
  return rawMessage || 'ফাইল আপলোড করা যায়নি।';
}

export async function uploadBlobWithTimeout(
  folder: string,
  fileName: string,
  blob: Blob,
  contentType: string,
  onProgress?: (pct: number) => void,
  timeoutMs = 15000
): Promise<string> {
  const safeName = (fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let task: ReturnType<typeof uploadBytesResumable>;

    try {
      const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
      task = uploadBytesResumable(storageRef, blob, { contentType });
    } catch (initErr) {
      reject(new Error(formatStorageErrorMessage(initErr)));
      return;
    }

    timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          task.cancel();
        } catch {
          // ignore cancel errors
        }
        reject(new Error(formatStorageErrorMessage(new Error('Storage upload timeout'))));
      }
    }, timeoutMs);

    try {
      task.on(
        'state_changed',
        (snap) => {
          if (snap.totalBytes > 0 && onProgress) {
            onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
          }
        },
        (err) => {
          if (timer) clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(new Error(formatStorageErrorMessage(err)));
          }
        },
        async () => {
          if (timer) clearTimeout(timer);
          if (settled) return;
          settled = true;
          try {
            const url = await getDownloadURL(task.snapshot.ref);
            resolve(url);
          } catch (err) {
            reject(new Error(formatStorageErrorMessage(err)));
          }
        }
      );
    } catch (listenErr) {
      if (timer) clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(new Error(formatStorageErrorMessage(listenErr)));
      }
    }
  });
}

export async function uploadPreparedImage(
  folder: string,
  prepared: PreparedImage,
  onProgress?: (pct: number) => void
): Promise<string> {
  try {
    return await uploadBlobWithTimeout(
      folder,
      prepared.name,
      prepared.uploadBlob,
      prepared.uploadBlob.type || 'image/jpeg',
      onProgress,
      15000
    );
  } catch (err) {
    console.warn('Firebase Storage upload fallback:', err instanceof Error ? err.message : err);
    if (prepared.compactDataUrl) {
      return prepared.compactDataUrl;
    }
    throw new Error('ছবি আপলোড করা যায়নি।');
  }
}

const VIDEO_EXT_RE = /\.(mp4|m4v|webm|mov|3gp|3gpp|3g2|mkv|avi|ogg|ogv|flv|wmv|mpeg|mpg)$/i;

export interface PreparedVideo {
  name: string;
  size: number;
  mimeType: string;
  blob: Blob;
  previewUrl: string;
}

export function formatFileSizeMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function inferVideoMimeType(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw.startsWith('video/')) return raw;
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.3gp') || name.endsWith('.3gpp')) return 'video/3gpp';
  if (name.endsWith('.3g2')) return 'video/3gpp2';
  if (name.endsWith('.mkv')) return 'video/x-matroska';
  if (name.endsWith('.avi')) return 'video/x-msvideo';
  if (name.endsWith('.ogv') || name.endsWith('.ogg')) return 'video/ogg';
  if (name.endsWith('.m4v') || name.endsWith('.mp4')) return 'video/mp4';
  return 'video/mp4';
}

export function isLikelyVideoFile(file: File): boolean {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw.startsWith('video/')) return true;
  if (VIDEO_EXT_RE.test(file.name || '')) return true;
  if (raw.startsWith('image/') || raw.startsWith('audio/') || raw.startsWith('text/')) {
    return false;
  }
  // Many Android/iOS/WebView gallery pickers return empty MIME type or octet-stream
  if (!raw || raw === 'application/octet-stream' || raw === 'application/mp4') {
    return true;
  }
  return false;
}

export async function prepareVideoFile(
  file: File,
  maxSizeBytes = 100 * 1024 * 1024
): Promise<PreparedVideo> {
  if (!file || typeof file.size !== 'number') {
    throw new Error('ভিডিও ফাইলটি পাওয়া যায়নি। অনুগ্রহ করে আবার নির্বাচন করুন।');
  }
  if (file.size === 0) {
    throw new Error('নির্বাচিত ভিডিও ফাইলটি খালি (0 KB)। অন্য একটি ভিডিও নির্বাচন করুন।');
  }
  if (!isLikelyVideoFile(file)) {
    throw new Error(
      `নির্বাচিত ফাইলটি সঠিক ভিডিও ফরম্যাট নয় (${file.type || file.name || 'অজানা ধরন'})। MP4, MOV, WebM বা 3GP ভিডিও নির্বাচন করুন।`
    );
  }
  if (file.size > maxSizeBytes) {
    const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
    throw new Error(
      `ভিডিও ফাইলটি অনেক বড় (${formatFileSizeMb(file.size)} MB)। সর্বোচ্চ ${maxMb} MB পর্যন্ত ভিডিও নির্বাচন করা যাবে।`
    );
  }

  const mimeType = inferVideoMimeType(file);
  let stableBlob: Blob = file;

  // Buffer only small videos into memory so clearing the file input on mobile
  // browsers/WebViews never invalidates the selected gallery content URI without
  // spiking RAM and crashing the mobile tab on larger clips.
  if (file.size <= 8 * 1024 * 1024) {
    try {
      const buffer = await file.arrayBuffer();
      if (buffer.byteLength > 0) {
        stableBlob = new Blob([buffer], { type: mimeType });
      }
    } catch {
      try {
        stableBlob = file.type ? file : file.slice(0, file.size, mimeType);
      } catch {
        throw new Error('মোবাইল গ্যালারি থেকে ভিডিওটি পড়া যায়নি। অনুগ্রহ করে অন্য ভিডিও চেষ্টা করুন।');
      }
    }
  } else if (!file.type) {
    stableBlob = file.slice(0, file.size, mimeType);
  }

  let previewUrl = '';
  try {
    previewUrl = URL.createObjectURL(stableBlob);
  } catch (err) {
    throw new Error(
      `ভিডিও প্রিভিউ তৈরি করা যায়নি (${err instanceof Error ? err.message : 'অজানা ত্রুটি'})।`
    );
  }

  return {
    name: file.name || `video_${Date.now()}.mp4`,
    size: file.size,
    mimeType,
    blob: stableBlob,
    previewUrl,
  };
}

export async function uploadVideoFile(
  input: File | PreparedVideo,
  onProgress?: (pct: number) => void
): Promise<string> {
  const isPrepared = 'blob' in input && 'mimeType' in input;
  const blob = isPrepared ? input.blob : input;
  const size = input.size;
  const name = input.name || 'video.mp4';
  const contentType = isPrepared ? input.mimeType : inferVideoMimeType(input);

  if (!isPrepared && !isLikelyVideoFile(input)) {
    throw new Error('অনুগ্রহ করে একটি সঠিক ভিডিও ফাইল নির্বাচন করুন।');
  }
  if (size > 100 * 1024 * 1024) {
    throw new Error('ভিডিও ফাইল ১০০ এমবি-র কম হতে হবে।');
  }
  return uploadBlobWithTimeout(
    'videos',
    name,
    blob,
    contentType || 'video/mp4',
    onProgress,
    60000
  );
}
