import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { Rubik, Nunito_Sans, IBM_Plex_Sans_Arabic, Chakra_Petch } from 'next/font/google';
import './globals.css';
import '../styles/shell.css';
import '../styles/store.css';
import '../styles/checkout.css';
import '../styles/account.css';
import '../styles/admin.css';
import '../styles/experience.css';
import '../styles/art.css';
import '../styles/nav.css';
import '../styles/select.css';
import '../styles/transition.css';
import '../styles/mobile.css';
import { ShopProvider } from '@/context/ShopContext';
import ShopShell from '@/components/ShopShell';
import SiteLoader, { INTRO_SCRIPT } from '@/components/SiteLoader';
import PageTransition from '@/components/PageTransition';
import { dictionaries, validLocale } from '@/i18n';
import { fetchCatalog } from '@/lib/server-api';

// Rubik sets headings, prices and interface labels; Nunito Sans sets the text.
// Arabic pages use IBM Plex Sans Arabic for both.
const heading = Rubik({ subsets: ['latin'], variable: '--font-rubik', display: 'swap' });
const body = Nunito_Sans({ subsets: ['latin'], variable: '--font-nunito', display: 'swap' });
// Chakra Petch is the angular display face of the big titles (Latin pages only).
const display = Chakra_Petch({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-chakra', display: 'swap' });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' });

export const viewport: Viewport = { themeColor: '#07070d', colorScheme: 'dark', viewportFit: 'cover' };
export async function generateMetadata(): Promise<Metadata> {
  const locale = validLocale((await cookies()).get('ionara_locale')?.value);
  return { title: 'IONARA | ' + dictionaries[locale].brandTag, description: dictionaries[locale].heroText };
}
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = validLocale((await cookies()).get('ionara_locale')?.value);
  const catalog = await fetchCatalog();
  // Nonce of the page's Content Security Policy (src/proxy.ts): without it the browser refuses this inline script.
  const nonce = (await headers()).get('x-nonce') || undefined;
  // The intro script runs before the page paints and hides the opening screen after the first visit
  // of the session; it sets a class on <html>, hence suppressHydrationWarning there.
  return <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} data-scroll-behavior="smooth" className={`${heading.variable} ${body.variable} ${display.variable} ${arabic.variable}`} suppressHydrationWarning>
    <body>
      {/* First in <body>, not in a <head> of our own: while React waited for the code of <SiteLoader> it could resume
          inside that <head>, not recognise the page and draw all of it again. */}
      <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      <SiteLoader />
      <ShopProvider locale={locale} initialCatalog={catalog}><ShopShell>{children}</ShopShell></ShopProvider>
      <PageTransition />
    </body>
  </html>;
}
