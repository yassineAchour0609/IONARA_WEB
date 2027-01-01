export type CurrencyCode = 'TND' | 'EUR' | 'USD';

export interface ProductPlan {
  id: string; 
  label: string; 
  prices: Record<CurrencyCode, number | null>;
  /** Normal prices, only while the product is on sale (`prices` is then the sale price). */
  compareAtPrices?: Record<CurrencyCode, number | null>;
  /** Region this amount is sold for; without it the amount is offered in every region. */
  region?: string;
}

export interface ProductRegion {
  id: string;
  label: string;
  flag?: string;
}

export interface ProductSale { percent: number; endsAt?: string }

/** Discount given by a code, as checked by the API. Bundle codes need `minQuantity` items. */
export interface Promo { code: string; percent: number; minQuantity?: number }

export interface PromoCode {
  code: string;
  percent: number;
  endsAt: string | null;
  maxUses: number | null;
  active: boolean;
  uses: number;
}

export interface ProductSpecs {
  os: string; 
  cpu: string; 
  ram: string; 
  gpu: string; 
  storage: string;
}

export interface Product {
  slug: string; 
  title: string; 
  image: string; 
  platform: string;
  category: string; 
  featured: boolean; 
  inStock: boolean; 
  keyGames: string[];
  /** Full game list (admin only; the shop gets libraryCount and loads the list on demand). */
  library?: string[];
  libraryCount?: number;
  prices: Record<CurrencyCode, number | null>;
  compareAtPrices?: Record<CurrencyCode, number | null>;
  /** Sale in progress. In the admin panel, `prices` stays the normal price and an ended sale is still listed. */
  sale?: ProductSale;
  plans?: ProductPlan[];
  defaultPlan?: string;
  regions?: ProductRegion[];
  defaultRegion?: string;
  soldCount?: number;
  confirmedSold?: number;
  rating?: number;
  reviewCount?: number;
  accountField?: string;
  /** Always delivered with a code from the stock (never by hand). */
  codeDelivery?: boolean;
  /** Warranty of each account sold, in days; without it the shop's default applies. */
  warrantyDays?: number;
  trailerUrl?: string;
  specs?: { min: ProductSpecs; rec: ProductSpecs };
  // Admin panel fields
  active?: boolean;
  position?: number;
  accountStock?: AccountStock;
  // Backwards compatibility
  id?: string;
  subtitle?: string;
  platformIcon?: string;
  badge?: string;
  tag?: string;
  priceTND?: number;
  oldPriceTND?: number;
  priceEUR?: number;
  oldPriceEUR?: number;
  priceUSD?: number;
  oldPriceUSD?: number;
  reviewsCount?: number;
  delivery?: string;
  guarantee?: string;
  description?: string;
  features?: string[];
  isFeatured?: boolean;
}

/** Presentation of a game, written from its publisher's page (lib/game-descriptions.json). */
export interface GameDescriptionText { tags: string[]; intro: string; features: { title: string; text: string }[]; outro: string }
export type GameDescription = Record<'fr' | 'en' | 'ar', GameDescriptionText>;

export interface ProductReview {
  id: string; 
  authorName: string; 
  rating: number; 
  comment: string;
  verifiedPurchase?: boolean; 
  createdAt?: string;
}

export interface CartItem { 
  slug: string; 
  planId?: string; 
  region?: string;
  quantity: number; 
  playerAccount?: string; 
  title?: string; 
  priceTND?: number; 
  priceEUR?: number; 
  priceUSD?: number; 
  image?: string; 
  platform?: string; 
}

export interface User {
  id: string; 
  username: string; 
  email: string; 
  role: string;
  loyaltyPoints?: number; 
  referralCode?: string; 
  referredBy?: string;
  phone?: string;
  provider?: 'local' | 'google' | 'discord';
  hasPassword?: boolean;
}

export interface Order {
  orderNumber: string; 
  currency: CurrencyCode; 
  total: number; 
  status: string; 
  paymentStatus: string;
  paymentMethod?: string; 
  confirmationChannel?: 'whatsapp' | 'instagram'; 
  notes?: string;
  playerAccount?: string; 
  paymentProof?: string;
  requestSent?: boolean;
  receipt?: { mime: string; name: string; uploadedAt: string } | null;
  isGift?: boolean; 
  giftRecipientName?: string; 
  giftMessage?: string;
  onlinePayment?: { provider?: string; status?: string };
  cryptoPayment?: { network: 'TRC20'; token: 'USDT'; address: string; amount: number; status: string; txHash?: string; paidAt?: string; startedAt?: string; expiresAt?: string };
  customer?: { name: string; email: string; phone: string };
  createdAt?: string;
  items: { productId: string; title: string; quantity: number; price: number }[];
  deliveredAccounts?: DeliveredAccount[];
  hiddenAccounts?: number;
  // Admin list only: products with units left to hand over. `manual` ones are sent by the admin, not from the stock.
  pendingDelivery?: { slug: string; planId?: string; region?: string; title: string; needed: number; available: number; manual: boolean }[];
  discount?: number;
  subtotal?: number;
  // Extra for paying with Ooredoo credit, already included in the total.
  paymentFee?: number;
}

/** `variants`: available codes per amount and region, keyed "amount:region". */
export interface AccountStock { available: number; delivered: number; variants?: Record<string, number> }

export interface DeliveredAccount { productSlug: string; planId?: string; region?: string; login: string; secret: string; email?: string; emailPassword?: string; notes: string; warranty?: Warranty | null }

export interface Warranty { days: number; endsAt: string }

export interface StockAccount {
  id: string;
  productSlug: string;
  planId: string;
  region: string;
  login: string;
  secret: string;
  email: string;
  emailPassword: string;
  // The admin list never carries passwords: these say whether there is one to reveal.
  hasSecret?: boolean;
  hasEmailPassword?: boolean;
  notes: string;
  status: 'available' | 'delivered';
  orderNumber: string | null;
  createdAt: string;
  deliveredAt: string | null;
  warranty: Warranty | null;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin';
  provider: string;
  loyaltyPoints: number;
  orderCount: number;
  createdAt: string;
}
