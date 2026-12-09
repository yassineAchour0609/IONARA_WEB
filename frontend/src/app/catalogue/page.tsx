import { CatalogPage } from '@/components/ShopPages';
export default async function Page({ searchParams }: { searchParams: Promise<{category?:string;platform?:string}> }) {
  const params=await searchParams;
  const platform=typeof params.platform==='string'&&params.platform.length<=80?params.platform:undefined;
  return <CatalogPage key={(params.category||'all')+'|'+(platform||'all')} initialCategory={params.category} initialPlatform={platform}/>;
}
