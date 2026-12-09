import type { Product } from '@/types';

// Server-side reads from the Express API so pages render with the live database catalog.
const API = (process.env.API_URL || 'http://127.0.0.1:5000') + '/api';

export async function fetchCatalog(): Promise<Product[]> {
  try {
    const res = await fetch(API + '/products', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const body = await res.json();
    return Array.isArray(body.data) ? body.data : [];
  } catch { return []; }
}

export async function fetchProduct(slug: string): Promise<Product | null | undefined> {
  try {
    const res = await fetch(API + '/products/' + encodeURIComponent(slug), { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    return (await res.json()).data ?? null;
  } catch { return undefined; }
}
