import { CatalogPage } from '@/components/ShopPages';
export default async function Page({ searchParams }: { searchParams: Promise<{category?:string;platform?:string;q?:string}> }) {
  const params=await searchParams;
  const platform=typeof params.platform==='string'&&params.platform.length<=80?params.platform:undefined;
  const q=typeof params.q==='string'?params.q.slice(0,80):'';
  return <CatalogPage key={(params.category||'all')+'|'+(platform||'all')+'|'+q} initialCategory={params.category} initialPlatform={platform} initialSearch={q}/>;
}
