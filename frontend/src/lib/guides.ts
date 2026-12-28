import type { Locale } from '@/i18n';
import type { Product } from '@/types';

export type GuideId = 'steam-account' | 'steam-code' | 'psn-account' | 'psn-code' | 'roblox-robux' | 'roblox-code' | 'free-fire-code';
type GuideText = { title: string; steps: string[]; notes: string[] };
type Guide = Record<Locale, GuideText> & { link?: string };

export const GUIDE_GROUPS: { name: string; icon: string; ids: GuideId[] }[] = [
  { name: 'Steam', icon: '/assets/platforms/steam.svg', ids: ['steam-account', 'steam-code'] },
  { name: 'PlayStation', icon: '/assets/platforms/playstation.svg', ids: ['psn-account', 'psn-code'] },
  { name: 'Roblox', icon: '/assets/platforms/roblox.svg', ids: ['roblox-robux', 'roblox-code'] },
  { name: 'Free Fire', icon: '/assets/platforms/diamond.svg', ids: ['free-fire-code'] },
];

// Menu names follow the official help pages of Steam, PlayStation and Roblox.
export const GUIDES: Record<GuideId, Guide> = {
  'steam-account': {
    link: 'https://store.steampowered.com/about/',
    fr: {
      title: 'Compte Steam (mode hors ligne)',
      steps: [
        'Installez Steam depuis le site officiel, puis déconnectez votre propre compte si besoin.',
        "Connectez-vous avec l'identifiant et le mot de passe affichés dans votre commande.",
        'Si Steam demande un code Steam Guard, écrivez-nous sur WhatsApp : nous vous le transmettons.',
        'Ouvrez la Bibliothèque, installez votre jeu et lancez-le une première fois en ligne.',
        'Fermez le jeu, puis dans le menu Steam en haut à gauche choisissez « Passer hors ligne » et confirmez.',
        'Lancez votre jeu depuis la Bibliothèque en restant hors ligne.',
      ],
      notes: ["Compte partagé : ne changez ni le mot de passe, ni l'e-mail, ni la sécurité du compte.", 'Pour installer un autre jeu, repassez en ligne le temps du téléchargement.'],
    },
    en: {
      title: 'Steam account (offline mode)',
      steps: [
        'Install Steam from the official website, then sign out of your own account if needed.',
        'Sign in with the login and password shown in your order.',
        'If Steam asks for a Steam Guard code, message us on WhatsApp and we will send it to you.',
        'Open the Library, install your game and launch it once while online.',
        'Close the game, then in the Steam menu at the top left choose "Go Offline" and confirm.',
        'Launch your game from the Library and stay offline.',
      ],
      notes: ['Shared account: do not change its password, e-mail or security settings.', 'To install another game, go back online while it downloads.'],
    },
    ar: {
      title: 'حساب Steam (وضع عدم الاتصال)',
      steps: [
        'ثبّت Steam من الموقع الرسمي، ثم سجّل الخروج من حسابك الشخصي عند الحاجة.',
        'سجّل الدخول باسم المستخدم وكلمة المرور الظاهرين في طلبك.',
        'إذا طلب Steam رمز Steam Guard، راسلنا على واتساب وسنرسله إليك.',
        'افتح المكتبة، ثبّت لعبتك وشغّلها مرة أولى وأنت متصل بالإنترنت.',
        'أغلق اللعبة، ثم من قائمة Steam في الأعلى اختر «Go Offline» وأكّد.',
        'شغّل لعبتك من المكتبة مع البقاء في وضع عدم الاتصال.',
      ],
      notes: ['حساب مشترك: لا تغيّر كلمة المرور ولا البريد الإلكتروني ولا إعدادات الأمان.', 'لتثبيت لعبة أخرى، عد إلى وضع الاتصال أثناء التحميل فقط.'],
    },
  },
  'steam-code': {
    link: 'https://store.steampowered.com/account/redeemwalletcode',
    fr: {
      title: 'Carte cadeau Steam',
      steps: [
        'Ouvrez la page officielle « Utiliser un code » de Steam.',
        'Connectez-vous à votre propre compte Steam.',
        'Copiez le code depuis votre commande, collez-le et validez.',
        'Le montant est ajouté à votre portefeuille Steam.',
      ],
      notes: ['Steam convertit le montant dans la devise de votre portefeuille.', "Un code ne sert qu'une fois : vérifiez le compte connecté avant de valider."],
    },
    en: {
      title: 'Steam gift card',
      steps: [
        'Open the official Steam page to redeem a code.',
        'Sign in to your own Steam account.',
        'Copy the code from your order, paste it and confirm.',
        'The amount is added to your Steam Wallet.',
      ],
      notes: ['Steam converts the amount to the currency of your wallet.', 'A code works only once: check which account is signed in before you confirm.'],
    },
    ar: {
      title: 'بطاقة هدايا Steam',
      steps: [
        'افتح صفحة Steam الرسمية لتفعيل الرمز.',
        'سجّل الدخول إلى حسابك الشخصي على Steam.',
        'انسخ الرمز من طلبك، ألصقه ثم أكّد.',
        'يُضاف المبلغ إلى محفظة Steam الخاصة بك.',
      ],
      notes: ['يحوّل Steam المبلغ إلى عملة محفظتك.', 'الرمز يُستعمل مرة واحدة: تحقق من الحساب المتصل قبل التأكيد.'],
    },
  },
  'psn-account': {
    link: 'https://www.playstation.com/support/account/ps5-console-sharing-offline-play/',
    fr: {
      title: 'Compte PlayStation (PS5)',
      steps: [
        "Sur la PS5, ouvrez l'écran de choix des utilisateurs et ajoutez un utilisateur.",
        "Connectez-vous avec l'e-mail et le mot de passe affichés dans votre commande.",
        'Si un code de vérification est demandé, écrivez-nous sur WhatsApp.',
        "Ouvrez Paramètres > Utilisateurs et comptes > Autre > Partage de console et jeu hors ligne, puis vérifiez que l'option est activée.",
        'Dans la Bibliothèque de jeux de ce compte, téléchargez votre jeu.',
        'Une fois le jeu installé, vous pouvez y jouer depuis votre propre profil sur cette console.',
      ],
      notes: ["Le partage de console n'est actif que sur une seule PS5 à la fois.", "Suivez les remarques affichées avec votre compte avant de modifier quoi que ce soit."],
    },
    en: {
      title: 'PlayStation account (PS5)',
      steps: [
        'On the PS5, open the user selection screen and add a user.',
        'Sign in with the e-mail and password shown in your order.',
        'If a verification code is requested, message us on WhatsApp.',
        'Open Settings > Users and Accounts > Other > Console Sharing and Offline Play, and check that it is enabled.',
        "Download your game from that account's Game Library.",
        'Once the game is installed, you can play it from your own profile on this console.',
      ],
      notes: ['Console Sharing is active on one PS5 at a time.', 'Follow the notes shown with your account before you change anything.'],
    },
    ar: {
      title: 'حساب PlayStation (PS5)',
      steps: [
        'على جهاز PS5، افتح شاشة اختيار المستخدمين وأضف مستخدمًا.',
        'سجّل الدخول بالبريد الإلكتروني وكلمة المرور الظاهرين في طلبك.',
        'إذا طُلب رمز تحقق، راسلنا على واتساب.',
        'افتح الإعدادات > المستخدمون والحسابات > أخرى > مشاركة الجهاز واللعب دون اتصال (Console Sharing and Offline Play) وتأكد من تفعيل الخيار.',
        'حمّل لعبتك من مكتبة الألعاب الخاصة بهذا الحساب.',
        'بعد تثبيت اللعبة، يمكنك اللعب من ملفك الشخصي على نفس الجهاز.',
      ],
      notes: ['مشاركة الجهاز تعمل على جهاز PS5 واحد فقط في كل مرة.', 'اتبع الملاحظات المرفقة بحسابك قبل تغيير أي شيء.'],
    },
  },
  'psn-code': {
    link: 'https://store.playstation.com/',
    fr: {
      title: 'Carte PSN',
      steps: [
        'Connectez-vous à votre propre compte PlayStation.',
        'Sur PS5 : PlayStation Store, touche triangle, puis … (Plus) > Utiliser un code.',
        'Sur PS4 : PlayStation Store, puis « Utiliser un code » en bas du menu de gauche.',
        'Sur le Web : store.playstation.com, cliquez sur votre profil, puis « Utiliser un code ».',
        'Saisissez les 12 caractères du code affiché dans votre commande et validez.',
      ],
      notes: ['La région de la carte doit être celle de votre compte : une carte France ne marche que sur un compte français.', "Un code ne sert qu'une fois."],
    },
    en: {
      title: 'PSN card',
      steps: [
        'Sign in to your own PlayStation account.',
        'On PS5: PlayStation Store, triangle button, then … (More) > Redeem Code.',
        'On PS4: PlayStation Store, then "Redeem Codes" at the bottom of the sidebar.',
        'On the web: store.playstation.com, select your profile, then "Redeem Code".',
        'Enter the 12-character code shown in your order and confirm.',
      ],
      notes: ['The card region must match your account region: a France card only works on a French account.', 'A code works only once.'],
    },
    ar: {
      title: 'بطاقة PSN',
      steps: [
        'سجّل الدخول إلى حسابك الشخصي على PlayStation.',
        'على PS5: افتح PlayStation Store، اضغط زر المثلث، ثم … (المزيد) > استرداد الرمز (Redeem Code).',
        'على PS4: افتح PlayStation Store ثم «Redeem Codes» أسفل القائمة الجانبية.',
        'على الويب: store.playstation.com، اختر ملفك الشخصي ثم «Redeem Code».',
        'أدخل الرمز المكوّن من 12 خانة الظاهر في طلبك وأكّد.',
      ],
      notes: ['يجب أن تطابق منطقة البطاقة منطقة حسابك: بطاقة فرنسا لا تعمل إلا على حساب فرنسي.', 'الرمز يُستعمل مرة واحدة.'],
    },
  },
  'roblox-robux': {
    fr: {
      title: 'Recharge de Robux',
      steps: [
        "Envoyez-nous votre nom d'utilisateur Roblox (celui qui commence par @) avec votre référence de commande.",
        'Attendez que votre commande passe à « Livrée ».',
        'Ouvrez Roblox, connectez-vous et vérifiez votre solde de Robux.',
      ],
      notes: ['Ne donnez jamais votre mot de passe Roblox.', 'Si votre commande contient un code, suivez plutôt le guide « Carte cadeau Roblox ».'],
    },
    en: {
      title: 'Robux top-up',
      steps: [
        'Send us your Roblox username (the one starting with @) with your order reference.',
        'Wait until your order shows as "Delivered".',
        'Open Roblox, sign in and check your Robux balance.',
      ],
      notes: ['Never share your Roblox password.', 'If your order contains a code, follow the "Roblox gift card" guide instead.'],
    },
    ar: {
      title: 'شحن Robux',
      steps: [
        'أرسل لنا اسم المستخدم على Roblox (الذي يبدأ بـ @) مع مرجع طلبك.',
        'انتظر حتى تصبح حالة طلبك «تم التسليم».',
        'افتح Roblox، سجّل الدخول وتحقق من رصيد Robux.',
      ],
      notes: ['لا تعطِ كلمة مرور Roblox لأي شخص.', 'إذا كان طلبك يحتوي على رمز، اتبع دليل «بطاقة هدايا Roblox».'],
    },
  },
  'roblox-code': {
    link: 'https://www.roblox.com/redeem',
    fr: {
      title: 'Carte cadeau Roblox',
      steps: [
        'Ouvrez roblox.com/redeem dans un navigateur.',
        'Connectez-vous à votre propre compte Roblox.',
        'Saisissez le code affiché dans votre commande.',
        "Validez : un message confirme l'ajout à votre compte.",
      ],
      notes: ["Passez par le navigateur : l'activation n'est pas proposée sur console ni dans la plupart des applications mobiles.", 'Code refusé ? Vérifiez les caractères proches : 0 et O, 1 et I, 5 et S, 8 et B.'],
    },
    en: {
      title: 'Roblox gift card',
      steps: [
        'Open roblox.com/redeem in a browser.',
        'Sign in to your own Roblox account.',
        'Enter the code shown in your order.',
        'Confirm: a message tells you it was added to your account.',
      ],
      notes: ['Use a browser: redeeming is not available on consoles or in most mobile apps.', 'Code refused? Check look-alike characters: 0 and O, 1 and I, 5 and S, 8 and B.'],
    },
    ar: {
      title: 'بطاقة هدايا Roblox',
      steps: [
        'افتح roblox.com/redeem في المتصفح.',
        'سجّل الدخول إلى حسابك الشخصي على Roblox.',
        'أدخل الرمز الظاهر في طلبك.',
        'أكّد: ستظهر رسالة تفيد بإضافته إلى حسابك.',
      ],
      notes: ['استعمل المتصفح: التفعيل غير متاح على أجهزة الألعاب ولا في أغلب تطبيقات الهاتف.', 'رُفض الرمز؟ تحقق من الأحرف المتشابهة: 0 وO، ‏1 وI، ‏5 وS، ‏8 وB.'],
    },
  },
  'free-fire-code': {
    link: 'https://shop.garena.sg/app',
    fr: {
      title: 'Code de diamants Free Fire',
      steps: [
        "Dans Free Fire, ouvrez votre profil et copiez votre ID de joueur (le numéro affiché sous votre pseudo).",
        'Ouvrez la boutique Garena avec le lien ci-dessous et choisissez Free Fire.',
        'Saisissez votre ID de joueur, puis vérifiez que le pseudo affiché est bien le vôtre.',
        'Choisissez le paiement par code Garena (« Garena Voucher » ou « Garena PPC »).',
        'Collez le code affiché dans votre commande et confirmez.',
        'Relancez le jeu : les diamants sont ajoutés à votre compte.',
      ],
      notes: ["Un code ne sert qu'une fois : vérifiez bien l'ID avant de confirmer.", "Un code ne marche que dans sa région. Si une autre adresse est indiquée avec votre code, utilisez celle-là.", "Seul l'ID est nécessaire : ne donnez jamais le mot de passe de votre compte."],
    },
    en: {
      title: 'Free Fire diamonds code',
      steps: [
        'In Free Fire, open your profile and copy your player ID (the number under your nickname).',
        'Open the Garena shop with the link below and choose Free Fire.',
        'Enter your player ID, then check that the nickname shown is yours.',
        'Choose to pay with a Garena code ("Garena Voucher" or "Garena PPC").',
        'Paste the code shown in your order and confirm.',
        'Restart the game: the diamonds are added to your account.',
      ],
      notes: ['A code works only once: check the ID before you confirm.', 'A code only works in its region. If another address is given with your code, use that one.', 'Only the ID is needed: never share your account password.'],
    },
    ar: {
      title: 'رمز جواهر Free Fire',
      steps: [
        'في Free Fire، افتح ملفك الشخصي وانسخ معرّف اللاعب ID (الرقم الظاهر تحت اسمك).',
        'افتح متجر Garena من الرابط أدناه واختر Free Fire.',
        'أدخل معرّف اللاعب، ثم تأكد أن الاسم الظاهر هو اسمك.',
        'اختر الدفع برمز Garena («Garena Voucher» أو «Garena PPC»).',
        'ألصق الرمز الظاهر في طلبك وأكّد.',
        'أعد تشغيل اللعبة: تُضاف الجواهر إلى حسابك.',
      ],
      notes: ['الرمز يُستعمل مرة واحدة: تحقق من المعرّف قبل التأكيد.', 'الرمز لا يعمل إلا في منطقته. إذا أُرفق عنوان آخر مع رمزك، فاستعمل ذلك العنوان.', 'المعرّف وحده يكفي: لا تعطِ كلمة مرور حسابك لأي شخص.'],
    },
  },
};

// The guide that fits a product, or null when none does (PC, Xbox, Riot…).
export function guideFor(product?: Product): GuideId | null {
  if (!product) return null;
  const code = ['giftcards', 'passes', 'currencies'].includes(product.category);
  if (code && /free ?fire|garena/i.test(product.title + ' ' + product.platform)) return 'free-fire-code';
  if (/steam/i.test(product.platform)) return code ? 'steam-code' : 'steam-account';
  if (/playstation|psn|ps5|ps4/i.test(product.platform)) return code ? 'psn-code' : 'psn-account';
  if (/roblox/i.test(product.platform)) return product.category === 'currencies' ? 'roblox-robux' : 'roblox-code';
  return null;
}
