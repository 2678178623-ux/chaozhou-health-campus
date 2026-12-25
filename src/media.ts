// Provided only by the standalone HTML bundle. The hosted site keeps lazy image loading.
declare const __CAMPUS_IMAGES__: Record<string, string>;
export function mediaUrl(path: string) {
  if (typeof __CAMPUS_IMAGES__ !== 'undefined') return __CAMPUS_IMAGES__[path] ?? path;
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path)) return path;
  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
  return `${base}${path.replace(/^\/+/, '')}`;
}
