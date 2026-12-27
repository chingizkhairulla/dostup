import { currentLanguage, tri } from './tri';
import { MAX_MATERIAL_PROXY_BYTES } from "../../supabase/functions/_shared/materialUploadPolicy";
export { MAX_MATERIAL_PROXY_BYTES };
export class MaterialNetworkError extends Error {}

interface UploadOptions {
  endpoint: string;
  publicKey: string;
  credentials: Record<string, unknown>;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  putFile?: typeof putMaterialFile;
}

function sendMaterialBody(
  url: string,
  method: 'PUT' | 'POST',
  body: File | FormData,
  headers: Record<string, string>,
  onProgress?: (progress: number) => void,
  signal?: AbortSignal,
): Promise<XMLHttpRequest> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const xhr = new XMLHttpRequest();
    xhr.upload.addEventListener('progress', event => {
      if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(99, Math.floor(event.loaded * 100 / event.total)));
    });
    xhr.addEventListener('load', () => resolve(xhr));
    xhr.addEventListener('error', () => reject(new MaterialNetworkError(tri(currentLanguage(), 'Не удалось подключиться к хранилищу', 'Қоймаға қосылу мүмкін болмады', 'Could not connect to storage'))));
    xhr.addEventListener('timeout', () => reject(new MaterialNetworkError(tri(currentLanguage(), 'Хранилище не ответило вовремя', 'Қойма уақытында жауап бермеді', 'Storage did not respond in time'))));
    xhr.addEventListener('abort', () => reject(new Error(tri(currentLanguage(), 'Загрузка файла прервана', 'Файлды жүктеу үзілді', 'File upload was interrupted'))));
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    const abort = () => xhr.abort();
    signal?.addEventListener('abort', abort, { once: true });
    xhr.addEventListener('loadend', () => signal?.removeEventListener('abort', abort));
    xhr.send(body);
  });
}

export async function putMaterialFile(url: string, file: File, onProgress?: (progress: number) => void, signal?: AbortSignal): Promise<void> {
  const xhr = await sendMaterialBody(url, 'PUT', file, { 'Content-Type': file.type || 'application/octet-stream' }, onProgress, signal);
  if (xhr.status < 200 || xhr.status >= 300) {
    throw new Error(tri(currentLanguage(), `Хранилище отклонило загрузку (код ${xhr.status}). Попробуйте ещё раз.`, `Қойма жүктеуді қабылдамады (код ${xhr.status}). Қайталап көріңіз.`, `Storage rejected the upload (code ${xhr.status}). Please try again.`));
  }
}

async function readUploadResponse(response: Response): Promise<{ uploadUrl?: string; storagePath: string }> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const detail = typeof data.error === 'string' ? data.error : '';
    if (detail === 'Server misconfiguration') throw new Error(tri(currentLanguage(), 'Хранилище не настроено на сервере. Сообщите администратору.', 'Серверде қойма бапталмаған. Әкімшіге хабарлаңыз.', 'Storage is not set up on the server. Tell the administrator.'));
    throw new Error(detail || tri(currentLanguage(), `Ошибка сервера при загрузке (код ${response.status})`, `Жүктеу кезінде сервер қатесі (код ${response.status})`, `Server error during upload (code ${response.status})`));
  }
  if (typeof data.storagePath !== 'string' || !data.storagePath.startsWith('s3://')) throw new Error(tri(currentLanguage(), 'Сервер не вернул путь загруженного файла', 'Сервер жүктелген файлдың жолын қайтармады', 'The server did not return the uploaded file path'));
  return data;
}

/** Direct S3 upload; a bounded server relay handles browser/CORS network failures. */
export async function uploadMaterialObject(file: File, options: UploadOptions): Promise<string> {
  const fetcher = options.fetcher ?? fetch;
  const headers = { Authorization: `Bearer ${options.publicKey}`, apikey: options.publicKey };
  const body = { ...options.credentials, fileName: file.name, fileType: file.type || 'application/octet-stream' };
  const signed = await readUploadResponse(await fetcher(options.endpoint, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: options.signal,
  }));
  if (typeof signed.uploadUrl !== 'string' || !signed.uploadUrl.startsWith('https://')) throw new Error(tri(currentLanguage(), 'Сервер не вернул адрес загрузки', 'Сервер жүктеу мекенжайын қайтармады', 'The server did not return an upload address'));
  try {
    await (options.putFile ?? putMaterialFile)(signed.uploadUrl, file, options.onProgress, options.signal);
    options.onProgress?.(100);
    return signed.storagePath;
  } catch (error) {
    if (!(error instanceof MaterialNetworkError)) throw error;
    if (file.size > MAX_MATERIAL_PROXY_BYTES) {
      throw new Error(tri(currentLanguage(), 'Браузер не смог подключиться к хранилищу. Для этого файла проверьте соединение и настройки CORS хранилища.', 'Браузер қоймаға қосыла алмады. Бұл файл үшін байланысты және қойманың CORS баптауларын тексеріңіз.', 'The browser could not connect to storage. For this file, check the connection and the storage CORS settings.'));
    }
    const form = new FormData();
    for (const [key, value] of Object.entries(body)) if (value !== undefined && value !== null) form.append(key, String(value));
    form.append('storagePath', signed.storagePath);
    form.append('file', file);
    options.onProgress?.(0);
    let response: Response;
    if (options.onProgress && !options.fetcher) {
      const xhr = await sendMaterialBody(options.endpoint, 'POST', form, headers, options.onProgress, options.signal);
      response = new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status });
    } else {
      response = await fetcher(options.endpoint, { method: 'POST', headers, body: form, signal: options.signal });
    }
    const saved = await readUploadResponse(response);
    options.onProgress?.(100);
    return saved.storagePath;
  }
}
