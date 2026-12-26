const nodemailer = require('nodemailer');
const settings = require('./settings');

async function smtpConfig() {
  const [host, port, user, pass, from] = await Promise.all(['smtpHost', 'smtpPort', 'smtpUser', 'smtpPass', 'smtpFrom'].map(n => settings.get(n)));
  return { host, port: Number(port) || 587, user, pass, from };
}

// E-mail is available once a server and a sender address are configured.
async function enabled() {
  const c = await smtpConfig();
  return Boolean(c.host && c.from);
}

let testTransport = null;
// Tests replace the SMTP transport with an in-memory one.
function setTestTransport(transport) { testTransport = transport; }

async function send({ to, subject, text, html }) {
  const c = await smtpConfig();
  if (!c.host || !c.from) throw new Error('EMAIL_NOT_CONFIGURED');
  const transport = testTransport || nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.port === 465,
    ...(c.user ? { auth: { user: c.user, pass: c.pass } } : {}),
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  await transport.sendMail({ from: c.from, to, subject, text, html });
}

const escape = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const RESET_TEXT = {
  fr: { subject: 'Réinitialisez votre mot de passe IONARA', hello: 'Bonjour', body: 'Vous avez demandé à réinitialiser le mot de passe de votre compte IONARA. Cliquez sur le bouton ci-dessous pour en choisir un nouveau. Ce lien est valable 1 heure et ne fonctionne qu’une fois.', button: 'Choisir un nouveau mot de passe', ignore: 'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.' },
  en: { subject: 'Reset your IONARA password', hello: 'Hello', body: 'You asked to reset the password of your IONARA account. Click the button below to choose a new one. This link is valid for 1 hour and works only once.', button: 'Choose a new password', ignore: 'If you did not ask for this, ignore this email: your password does not change.' },
  ar: { subject: 'إعادة تعيين كلمة مرور IONARA', hello: 'مرحبًا', body: 'طلبت إعادة تعيين كلمة مرور حسابك في IONARA. اضغط على الزر أدناه لاختيار كلمة مرور جديدة. هذا الرابط صالح لمدة ساعة واحدة ويعمل مرة واحدة فقط.', button: 'اختيار كلمة مرور جديدة', ignore: 'إذا لم تطلب ذلك، تجاهل هذا البريد: كلمة مرورك لن تتغير.' },
};

function resetEmail({ locale, username, link }) {
  const t = RESET_TEXT[locale] || RESET_TEXT.fr;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const text = `${t.hello} ${username},\n\n${t.body}\n\n${link}\n\n${t.ignore}\n\nIONARA Tunisia`;
  const html = `<!doctype html><html dir="${dir}"><body style="margin:0;background:#07080f;font-family:Segoe UI,Tahoma,Arial,sans-serif;color:#f6f4fb">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#10131d;border:1px solid #2a2d3d;border-radius:18px;padding:32px" dir="${dir}">
<tr><td style="font-size:22px;font-weight:800;letter-spacing:-.5px;padding-bottom:20px">IONARA<span style="color:#dca2f2">.</span></td></tr>
<tr><td style="font-size:16px;font-weight:700;padding-bottom:10px">${escape(t.hello)} ${escape(username)},</td></tr>
<tr><td style="font-size:14px;line-height:1.7;color:#c3c5d3;padding-bottom:24px">${escape(t.body)}</td></tr>
<tr><td style="padding-bottom:24px"><a href="${escape(link)}" style="display:inline-block;background:#d39cf3;color:#1d0d2a;font-weight:700;font-size:14px;text-decoration:none;padding:13px 22px;border-radius:10px">${escape(t.button)}</a></td></tr>
<tr><td style="font-size:12px;line-height:1.6;color:#8a8fa3;word-break:break-all;padding-bottom:16px" dir="ltr">${escape(link)}</td></tr>
<tr><td style="font-size:12px;line-height:1.6;color:#8a8fa3;border-top:1px solid #2a2d3d;padding-top:16px">${escape(t.ignore)}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: t.subject, text, html };
}

const DELIVERED_TEXT = {
  fr: { subject: 'Votre commande IONARA est prête', hello: 'Bonjour', body: 'Bonne nouvelle : votre commande est livrée. Vos identifiants (compte, mot de passe ou code) vous attendent dans votre espace client. Pour votre sécurité, ils ne sont jamais envoyés par e-mail.', button: 'Voir mes comptes', ref: 'Référence' },
  en: { subject: 'Your IONARA order is ready', hello: 'Hello', body: 'Good news: your order has been delivered. Your credentials (account, password or code) are waiting in your customer area. For your safety, they are never sent by email.', button: 'See my accounts', ref: 'Reference' },
  ar: { subject: 'طلبك من IONARA جاهز', hello: 'مرحبًا', body: 'خبر سار: تم تسليم طلبك. بيانات الدخول (الحساب، كلمة المرور أو الرمز) في انتظارك في فضاء العميل. حفاظًا على أمانك، لا نرسلها أبدًا عبر البريد الإلكتروني.', button: 'عرض حساباتي', ref: 'المرجع' },
};

// Tells the customer the order is delivered and links to the order page. Credentials stay on the site.
function deliveredEmail({ locale, username, link, orderNumber }) {
  const t = DELIVERED_TEXT[locale] || DELIVERED_TEXT.fr;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const text = `${t.hello} ${username},\n\n${t.body}\n\n${t.ref}: ${orderNumber}\n${link}\n\nIONARA Tunisia`;
  const html = `<!doctype html><html dir="${dir}"><body style="margin:0;background:#07080f;font-family:Segoe UI,Tahoma,Arial,sans-serif;color:#f6f4fb">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#10131d;border:1px solid #2a2d3d;border-radius:18px;padding:32px" dir="${dir}">
<tr><td style="font-size:22px;font-weight:800;letter-spacing:-.5px;padding-bottom:20px">IONARA<span style="color:#dca2f2">.</span></td></tr>
<tr><td style="font-size:16px;font-weight:700;padding-bottom:10px">${escape(t.hello)} ${escape(username)},</td></tr>
<tr><td style="font-size:14px;line-height:1.7;color:#c3c5d3;padding-bottom:16px">${escape(t.body)}</td></tr>
<tr><td style="font-size:12px;color:#8a8fa3;padding-bottom:24px">${escape(t.ref)}: <span dir="ltr">${escape(orderNumber)}</span></td></tr>
<tr><td style="padding-bottom:8px"><a href="${escape(link)}" style="display:inline-block;background:#d39cf3;color:#1d0d2a;font-weight:700;font-size:14px;text-decoration:none;padding:13px 22px;border-radius:10px">${escape(t.button)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: t.subject, text, html };
}

const REVIEW_TEXT = {
  fr: { subject: 'Votre avis sur votre commande IONARA', hello: 'Bonjour', body: 'Votre commande a été livrée. Êtes-vous satisfait ? Votre avis, bon ou mauvais, aide les autres joueurs à choisir. Une minute suffit : connectez-vous, choisissez une note et écrivez quelques mots.', button: 'Donner mon avis', ref: 'Référence', once: 'Nous n’envoyons ce message qu’une seule fois par commande. Un problème avec votre commande ? Écrivez-nous, nous vous aiderons.' },
  en: { subject: 'Your review of your IONARA order', hello: 'Hello', body: 'Your order has been delivered. Are you happy with it? Your review, good or bad, helps other players choose. It takes a minute: sign in, pick a rating and write a few words.', button: 'Write a review', ref: 'Reference', once: 'We send this message only once per order. A problem with your order? Write to us and we will help.' },
  ar: { subject: 'رأيك في طلبك من IONARA', hello: 'مرحبًا', body: 'تم تسليم طلبك. هل أنت راضٍ عنه؟ رأيك، سواء كان إيجابيًا أو سلبيًا، يساعد اللاعبين الآخرين على الاختيار. دقيقة واحدة تكفي: سجّل الدخول، اختر تقييمًا واكتب بضع كلمات.', button: 'أضف رأيك', ref: 'المرجع', once: 'نرسل هذه الرسالة مرة واحدة فقط لكل طلب. هل لديك مشكلة في طلبك؟ راسلنا وسنساعدك.' },
};

// Asks for a review after the delivery, with one link per product of the order: products = [{ title, link }].
function reviewRequestEmail({ locale, username, orderNumber, products }) {
  const t = REVIEW_TEXT[locale] || REVIEW_TEXT.fr;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const text = `${t.hello} ${username},\n\n${t.body}\n\n${products.map(p => `${p.title}\n${p.link}`).join('\n\n')}\n\n${t.ref}: ${orderNumber}\n\n${t.once}\n\nIONARA Tunisia`;
  const html = `<!doctype html><html dir="${dir}"><body style="margin:0;background:#07080f;font-family:Segoe UI,Tahoma,Arial,sans-serif;color:#f6f4fb">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#10131d;border:1px solid #2a2d3d;border-radius:18px;padding:32px" dir="${dir}">
<tr><td style="font-size:22px;font-weight:800;letter-spacing:-.5px;padding-bottom:20px">IONARA<span style="color:#dca2f2">.</span></td></tr>
<tr><td style="font-size:16px;font-weight:700;padding-bottom:10px">${escape(t.hello)} ${escape(username)},</td></tr>
<tr><td style="font-size:14px;line-height:1.7;color:#c3c5d3;padding-bottom:20px">${escape(t.body)}</td></tr>
${products.map(p => `<tr><td style="border-top:1px solid #2a2d3d;padding:18px 0"><div style="font-size:15px;font-weight:700;padding-bottom:12px">${escape(p.title)}</div><a href="${escape(p.link)}" style="display:inline-block;background:#d39cf3;color:#1d0d2a;font-weight:700;font-size:14px;text-decoration:none;padding:13px 22px;border-radius:10px">${escape(t.button)}</a></td></tr>`).join('\n')}
<tr><td style="font-size:12px;line-height:1.6;color:#8a8fa3;border-top:1px solid #2a2d3d;padding-top:16px">${escape(t.ref)}: <span dir="ltr">${escape(orderNumber)}</span><br>${escape(t.once)}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: t.subject, text, html };
}

module.exports = { enabled, send, resetEmail, deliveredEmail, reviewRequestEmail, setTestTransport };
