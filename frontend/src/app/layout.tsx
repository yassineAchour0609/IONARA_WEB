import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Chakra_Petch, Outfit, IBM_Plex_Sans_Arabic } from 'next/font/google';
import './globals.css';
import { ShopProvider } from '@/context/ShopContext';
import ShopShell from '@/components/ShopShell';
import SiteLoader from '@/components/SiteLoader';
import { dictionaries, validLocale } from '@/i18n';
import { fetchCatalog } from '@/lib/server-api';

const display = Chakra_Petch({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-display', display: 'swap' });
const body = Outfit({ subsets: ['latin'], variable: '--font-body', display: 'swap' });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' });

export const viewport: Viewport = { themeColor: '#07080f', colorScheme: 'dark' };
export async function generateMetadata(): Promise<Metadata> {
  const locale=validLocale((await cookies()).get('ionara_locale')?.value);
  return { title:'IONARA | '+dictionaries[locale].brandTag, description:dictionaries[locale].heroText };
}
export default async function RootLayout({children}:{children:React.ReactNode}) {
  const locale=validLocale((await cookies()).get('ionara_locale')?.value);
  const catalog=await fetchCatalog();
  return <html lang={locale} dir={locale==='ar'?'rtl':'ltr'} data-scroll-behavior="smooth">
    <body className={`${display.variable} ${body.variable} ${arabic.variable}`}>
      <SiteLoader />
      <div className="backdrop" aria-hidden="true"><span className="orb orb-a" /><span className="orb orb-b" /><span className="orb orb-c" /><span className="grid-lines" /><span className="noise" /></div>
      <ShopProvider locale={locale} initialCatalog={catalog}><ShopShell>{children}</ShopShell></ShopProvider>
    </body>
  </html>;
}
