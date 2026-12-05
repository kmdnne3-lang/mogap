import { getToken, ApiError } from './api';

const CHUNK_SIZE = 80 * 1024 * 1024; // 80MB

export interface UploadProgress {
  chunk: number;
  totalChunks: number;
  bytesDone: number;
  totalBytes: number;
  etag?: string;
}

/**
 * Chunked multipart upload to R2 via admin endpoints.
 * 1. POST /v1/admin/upload/init {name,size,contentType,parts} -> {uploadId}
 * 2. PUT /v1/admin/upload/<uploadId>/<n> raw binary -> {etag}
 * 3. POST /v1/admin/upload/<uploadId>/complete {parts:[{n,etag}]} -> {key}
 */
export async function uploadToR2(
  file: File,
  onProgress: (p: UploadProgress) => void
): Promise<string> {
  const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));

  const initRes = await fetch('/v1/admin/upload/init', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
    },
    body: JSON.stringify({
      name: file.name,
      size: file.size,
      contentType: file.type || 'application/octet-stream',
      parts: totalChunks,
    }),
  });

  if (initRes.status === 401) {
    window.location.href = '/login';
    throw new ApiError(401, 'نشست منقضی شده است');
  }

  let initData: any = null;
  try {
    initData = await initRes.json();
  } catch {
    /* ignore */
  }

  if (!initRes.ok) {
    if (initRes.status === 400 || initData?.error === 'r2_disabled' || initData?.error === 'no_r2') {
      throw new ApiError(
        initRes.status,
        'آپلود R2 فعال نیست — لطفاً در تنظیمات Worker حافظه R2 را فعال کنید یا آدرس خارجی را به‌صورت دستی وارد کنید'
      );
    }
    throw new ApiError(initRes.status, 'شروع آپلود ناموفق بود (' + initRes.status + ')');
  }

  const uploadId: string = initData.uploadId;
  const parts: { n: number; etag: string }[] = [];
  let bytesDone = 0;

  for (let n = 1; n <= totalChunks; n++) {
    const start = (n - 1) * CHUNK_SIZE;
    const blob = file.slice(start, Math.min(start + CHUNK_SIZE, file.size));

    const etag = await putChunk(uploadId, n, blob);
    parts.push({ n, etag });
    bytesDone += blob.size;
    onProgress({
      chunk: n,
      totalChunks,
      bytesDone,
      totalBytes: file.size,
      etag,
    });
  }

  const completeRes = await fetch(`/v1/admin/upload/${uploadId}/complete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
    },
    body: JSON.stringify({ parts }),
  });

  if (completeRes.status === 401) {
    window.location.href = '/login';
    throw new ApiError(401, 'نشست منقضی شده است');
  }

  let completeData: any = null;
  try {
    completeData = await completeRes.json();
  } catch {
    /* ignore */
  }

  if (!completeRes.ok) {
    throw new ApiError(completeRes.status, 'اتمام آپلود ناموفق بود (' + completeRes.status + ')');
  }

  return completeData.key as string;
}

function putChunk(uploadId: string, n: number, blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', `/v1/admin/upload/${uploadId}/${n}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);
    xhr.onload = () => {
      if (xhr.status === 401) {
        window.location.href = '/login';
        reject(new ApiError(401, 'نشست منقضی شده است'));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(xhr.responseText);
          resolve(data.etag);
        } catch {
          reject(new ApiError(xhr.status, 'پاسخ نامعتبر از سرور در آپلود قطعه'));
        }
      } else {
        let msg = `آپلود قطعه ${n} ناموفق بود (${xhr.status})`;
        try {
          const data = JSON.parse(xhr.responseText);
          if (data?.error === 'r2_disabled' || data?.error === 'no_r2') {
            msg = 'آپلود R2 فعال نیست — لطفاً در تنظیمات Worker حافظه R2 را فعال کنید یا آدرس خارجی را دستی وارد کنید';
          }
        } catch {
          /* ignore */
        }
        reject(new ApiError(xhr.status, msg));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError(0, `خطای شبکه در آپلود قطعه ${n}؛ اتصال را بررسی کنید`));
    xhr.send(blob);
  });
}
