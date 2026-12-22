'use client';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Gift, LockKeyhole, Mail, MailCheck, MessageCircle, ShieldCheck, UserRound } from 'lucide-react';
import { useShop, type AuthView } from '@/context/ShopContext';
import { api, ApiError } from '@/lib/api';
import type { MessageKey } from '@/i18n';
import type { User } from '@/types';
import Dialog from './Dialog';

/* ---------- Third-party scripts (Google Identity Services, Cloudflare Turnstile) ---------- */
const scripts = new Map<string, Promise<void>>();
function loadScript(src: string) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => { scripts.delete(src); script.remove(); reject(new Error('SCRIPT')); };
      document.head.appendChild(script);
    }));
  }
  return scripts.get(src)!;
}

type GoogleId = { accounts: { id: { initialize(options: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: string }): void; renderButton(element: HTMLElement, options: Record<string, unknown>): void } } };
type TurnstileApi = { render(element: HTMLElement, options: Record<string, unknown>): string; reset(id: string): void; remove(id: string): void };

const GoogleLogo = () => <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>;
const DiscordLogo = () => <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="currentColor" d="M20.32 4.37A19.8 19.8 0 0 0 15.39 2.8a.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.3 18.3 0 0 0-5.49 0 12.6 12.6 0 0 0-.62-1.25.08.08 0 0 0-.08-.04 19.7 19.7 0 0 0-4.93 1.53.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 6 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-1.99a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13l.37-.29a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08 0l.37.3a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.36 1.22 1.99a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6-3.03.08.08 0 0 0 .04-.06c.5-5.18-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03zM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.15-1.08-2.15-2.42 0-1.33.95-2.42 2.15-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42z"/></svg>;

// Real Google Sign-In: the official button is laid invisibly over our own tile, so the click goes to Google
// and the API verifies the signed ID token it returns.
function GoogleTile({ disabled, onCredential, onFailure }: { disabled: boolean; onCredential: (credential: string) => void; onFailure: () => void }) {
  const s = useShop();
  const tile = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  useEffect(() => { callback.current = onCredential; }, [onCredential]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const clientId = s.config.googleClientId;
  useEffect(() => {
    let cancelled = false;
    loadScript('https://accounts.google.com/gsi/client').then(() => {
      const google = (window as unknown as { google?: GoogleId }).google;
      if (cancelled || !google || !holder.current || !tile.current) return;
      google.accounts.id.initialize({ client_id: clientId, ux_mode: 'popup', callback: response => { if (response.credential) callback.current(response.credential); } });
      holder.current.replaceChildren();
      google.accounts.id.renderButton(holder.current, { theme: 'filled_black', size: 'large', shape: 'rectangular', text: 'continue_with', locale: s.locale, width: Math.max(200, Math.min(tile.current.clientWidth, 400)) });
      setState('ready');
    }).catch(() => { if (!cancelled) setState('failed'); });
    return () => { cancelled = true; };
  }, [clientId, s.locale]);
  return <div ref={tile} className={'social-tile google' + (state !== 'ready' || disabled ? ' is-disabled' : '')} title={s.t('authWithGoogle')}>
    <span className="social-face" aria-hidden="true"><GoogleLogo /><span>Google</span></span>
    {state === 'failed'
      ? <button type="button" className="social-overlay-fallback" aria-label={s.t('authWithGoogle')} onClick={onFailure} />
      : <div ref={holder} className="social-overlay" aria-label={s.t('authWithGoogle')} />}
  </div>;
}

function DiscordTile({ disabled }: { disabled: boolean }) {
  const s = useShop();
  const [returnTo] = useState(() => (typeof window === 'undefined' ? '/' : window.location.pathname));
  return <a className={'social-tile discord' + (disabled ? ' is-disabled' : '')} href={'/api/auth/discord?returnTo=' + encodeURIComponent(returnTo)} aria-label={s.t('authWithDiscord')} aria-disabled={disabled || undefined} onClick={e => { if (disabled) e.preventDefault(); }}>
    <span className="social-face"><DiscordLogo /><span>Discord</span></span>
  </a>;
}

/* ---------- Cloudflare Turnstile (only when the shop has set its keys) ---------- */
type CaptchaHandle = { reset(): void };
function Turnstile({ siteKey, onToken, ref }: { siteKey: string; onToken: (token: string) => void; ref?: Ref<CaptchaHandle> }) {
  const s = useShop();
  const holder = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const callback = useRef(onToken);
  useEffect(() => { callback.current = onToken; }, [onToken]);
  const [failed, setFailed] = useState(false);
  useImperativeHandle(ref, () => ({
    reset() {
      const turnstile = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      callback.current('');
      if (turnstile && widget.current) turnstile.reset(widget.current);
    },
  }), []);
  useEffect(() => {
    let cancelled = false;
    loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => {
      const turnstile = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (cancelled || !turnstile || !holder.current) return;
      widget.current = turnstile.render(holder.current, {
        sitekey: siteKey, theme: 'dark', size: 'flexible', language: s.locale,
        callback: (token: string) => callback.current(token),
        'expired-callback': () => callback.current(''),
        'error-callback': () => callback.current(''),
      });
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      const turnstile = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (turnstile && widget.current) { try { turnstile.remove(widget.current); } catch { /* already gone */ } }
      widget.current = null;
    };
  }, [siteKey, s.locale]);
  return failed ? <p role="alert" className="error">{s.t('CAPTCHA_FAILED')}</p> : <div ref={holder} className="captcha-box" />;
}

/* ---------- Fields ---------- */
export function Field({ id, label, icon, aside, children }: { id: string; label: string; icon: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return <div className="auth-field">
    <div className="auth-label-row"><label htmlFor={id}>{label}</label>{aside}</div>
    <div className="auth-input">{icon}{children}</div>
  </div>;
}

export function PasswordInput({ id, name, autoComplete, label, placeholder, describedBy, value, onChange }: { id: string; name: string; autoComplete: string; label: string; placeholder?: string; describedBy?: string; value?: string; onChange?: (value: string) => void }) {
  const s = useShop();
  const [visible, setVisible] = useState(false);
  return <>
    <input id={id} name={name} type={visible ? 'text' : 'password'} required minLength={8} maxLength={72} autoComplete={autoComplete} placeholder={placeholder} aria-describedby={describedBy} dir="ltr"
      {...(onChange ? { value: value ?? '', onChange: e => onChange(e.target.value) } : {})} aria-label={label} />
    <button type="button" className="auth-eye" aria-label={s.t(visible ? 'hidePassword' : 'showPassword')} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
  </>;
}

function strength(password: string) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
  return Math.max(1, score);
}
export function StrengthMeter({ password }: { password: string }) {
  const s = useShop();
  const score = strength(password);
  const labels: MessageKey[] = ['pwWeak', 'pwWeak', 'pwFair', 'pwGood', 'pwStrong'];
  return <div className={'pw-meter level-' + score} aria-live="polite">
    <div className="pw-bars" aria-hidden="true">{[1, 2, 3, 4].map(i => <span key={i} className={i <= score ? 'on' : ''} />)}</div>
    <small id="password-hint">{password ? s.t('pwStrength') + ' : ' + s.t(labels[score]) + ' · ' : ''}{s.t('passwordHint')}</small>
  </div>;
}

/* ---------- Dialog ---------- */
const TITLES: Record<AuthView, [MessageKey, MessageKey]> = {
  login: ['authLoginTitle', 'authLoginSub'],
  register: ['authRegisterTitle', 'authRegisterSub'],
  forgot: ['forgotTitle', 'forgotSub'],
  reset: ['resetTitle', 'resetSub'],
};

export default function AuthDialog() {
  const s = useShop();
  const view = s.authView;
  const [error, setError] = useState(s.authError ? s.t(s.authError as MessageKey) : '');
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState('');
  const captchaRef = useRef<CaptchaHandle>(null);
  const [password, setPassword] = useState('');
  const [referral, setReferral] = useState(false);
  const [sent, setSent] = useState(false);
  const siteKey = s.config.turnstileSiteKey;
  const social = Boolean(s.config.googleClientId) || s.config.discordEnabled;
  const usesCaptcha = Boolean(siteKey) && view !== 'reset' && !(view === 'forgot' && (!s.config.passwordReset || sent));

  function go(next: AuthView) { s.setAuthView(next); setError(''); setPassword(''); setSent(false); setCaptcha(''); setReferral(false); }
  const failed = useCallback((err: unknown) => { setError(s.errorText(err)); captchaRef.current?.reset(); }, [s]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (view === 'reset' && data.password !== data.confirm) { setError(s.t('passwordsDiffer')); return; }
    if (usesCaptcha && !captcha) { setError(s.t('captchaRequired')); return; }
    setBusy(true);
    try {
      if (view === 'forgot') {
        await api('/auth/forgot', { email: data.email, locale: s.locale, ...(captcha ? { turnstileToken: captcha } : {}) });
        setSent(true);
      } else if (view === 'reset') {
        const result = await api<{ user: User }>('/auth/reset', { token: s.resetToken, password: data.password });
        s.setUser(result.user); s.close(); s.setToast(s.t('resetDone'));
      } else {
        const body = { ...data, ...(captcha ? { turnstileToken: captcha } : {}) };
        const result = await api<{ user: User }>(view === 'register' ? '/auth/register' : '/auth/login', body);
        s.setUser(result.user); s.close();
      }
    } catch (err) { failed(err); } finally { setBusy(false); }
  }
  async function google(credential: string) {
    setError(''); setBusy(true);
    try {
      const result = await api<{ user: User }>('/auth/google', { credential });
      s.setUser(result.user); s.close();
    } catch (err) { setError(s.errorText(err instanceof ApiError ? err : new ApiError('GOOGLE_AUTH_FAILED'))); } finally { setBusy(false); }
  }

  const [title, subtitle] = TITLES[view];
  const captchaBlock = usesCaptcha && <Turnstile key={view} ref={captchaRef} siteKey={siteKey} onToken={setCaptcha} />;
  const errorBlock = error && <p role="alert" className="error">{error}</p>;
  const whatsapp = 'https://wa.me/' + s.config.whatsapp;

  return <Dialog className="auth-dialog" title={s.t(title)} subtitle={s.t(subtitle)} onClose={() => { if (!busy) s.close(); }}>
    {(view === 'login' || view === 'register') && <>
      {social && <>
        <div className={'social-grid' + (s.config.googleClientId && s.config.discordEnabled ? '' : ' single')}>
          {s.config.googleClientId && <GoogleTile disabled={busy} onCredential={google} onFailure={() => setError(s.t('GOOGLE_AUTH_FAILED'))} />}
          {s.config.discordEnabled && <DiscordTile disabled={busy} />}
        </div>
        <div className="auth-divider"><span>{s.t('authOr')}</span></div>
      </>}
      <form className="auth-form" onSubmit={submit} noValidate={false}>
        {view === 'register' && <Field id="auth-username" label={s.t('username')} icon={<UserRound size={17} />}>
          <input id="auth-username" name="username" required minLength={3} maxLength={60} autoComplete="username" placeholder={s.t('usernamePlaceholder')} />
        </Field>}
        <Field id="auth-email" label={s.t('email')} icon={<Mail size={17} />}>
          <input id="auth-email" name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" placeholder={s.t('emailPlaceholder')} />
        </Field>
        <Field id="auth-password" label={s.t('password')} icon={<LockKeyhole size={17} />}
          aside={view === 'login' && <button type="button" className="auth-link" onClick={() => go('forgot')}>{s.t('forgotPassword')}</button>}>
          {view === 'register'
            ? <PasswordInput key="new" id="auth-password" name="password" autoComplete="new-password" label={s.t('password')} placeholder="••••••••" describedBy="password-hint" value={password} onChange={setPassword} />
            : <PasswordInput key="current" id="auth-password" name="password" autoComplete="current-password" label={s.t('password')} placeholder={s.t('passwordPlaceholder')} />}
        </Field>
        {view === 'register' && <StrengthMeter password={password} />}
        {view === 'register' && (referral
          ? <Field id="auth-referral" label={s.t('referredByLabel')} icon={<Gift size={17} />}>
            <input id="auth-referral" name="referredBy" maxLength={24} placeholder="ION-…" dir="ltr" autoFocus />
          </Field>
          : <button type="button" className="auth-link referral-toggle" onClick={() => setReferral(true)}><Gift size={15} />{s.t('haveReferral')}</button>)}
        {captchaBlock}
        {errorBlock}
        <button disabled={busy} className="button primary auth-submit" type="submit">
          {busy ? <span className="auth-spinner" aria-hidden="true" /> : null}
          <span>{s.t(busy ? 'working' : view === 'register' ? 'register' : 'login')}</span>
          {!busy && <ArrowRight size={18} className="flip-rtl" aria-hidden="true" />}
        </button>
      </form>
      <div className="auth-switch">
        <span>{s.t(view === 'register' ? 'haveAccount' : 'noAccount')}</span>
        <button type="button" disabled={busy} className="button secondary full-width" onClick={() => go(view === 'register' ? 'login' : 'register')}>{s.t(view === 'register' ? 'login' : 'register')}</button>
      </div>
    </>}

    {view === 'forgot' && (!s.config.passwordReset
      ? <div className="auth-form">
        <p className="notice">{s.t('forgotUnavailable')}</p>
        <div className="button-row auth-contact">
          <a className="button primary" href={whatsapp} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />{s.t('whatsapp')}</a>
          <a className="button secondary" href={'mailto:' + s.config.contactEmail}><Mail size={17} />{s.config.contactEmail}</a>
        </div>
      </div>
      : sent
        ? <div className="auth-sent" role="status"><span className="auth-sent-icon"><MailCheck size={26} /></span><p>{s.t('forgotSent')}</p></div>
        : <form className="auth-form" onSubmit={submit}>
          <Field id="auth-email" label={s.t('email')} icon={<Mail size={17} />}>
            <input id="auth-email" name="email" type="email" required maxLength={254} autoComplete="email" dir="ltr" placeholder={s.t('emailPlaceholder')} autoFocus />
          </Field>
          {captchaBlock}
          {errorBlock}
          <button disabled={busy} className="button primary auth-submit" type="submit">{busy && <span className="auth-spinner" aria-hidden="true" />}<span>{s.t(busy ? 'working' : 'forgotSend')}</span></button>
        </form>)}

    {view === 'reset' && <form className="auth-form" onSubmit={submit}>
      <Field id="auth-new-password" label={s.t('newPassword')} icon={<LockKeyhole size={17} />}>
        <PasswordInput id="auth-new-password" name="password" autoComplete="new-password" label={s.t('newPassword')} placeholder="••••••••" describedBy="password-hint" value={password} onChange={setPassword} />
      </Field>
      <StrengthMeter password={password} />
      <Field id="auth-confirm" label={s.t('confirmPassword')} icon={<LockKeyhole size={17} />}>
        <PasswordInput id="auth-confirm" name="confirm" autoComplete="new-password" label={s.t('confirmPassword')} placeholder="••••••••" />
      </Field>
      {errorBlock}
      {error === s.t('RESET_INVALID') && <button type="button" className="auth-link" onClick={() => go('forgot')}>{s.t('forgotSend')}</button>}
      <button disabled={busy} className="button primary auth-submit" type="submit">{busy && <span className="auth-spinner" aria-hidden="true" />}<span>{s.t(busy ? 'working' : 'resetSave')}</span></button>
    </form>}

    {(view === 'forgot' || view === 'reset') && <button type="button" className="auth-back" onClick={() => go('login')}><ArrowLeft size={16} className="flip-rtl" />{s.t('forgotBack')}</button>}

    <p className="auth-secure"><ShieldCheck size={14} />{s.t('secureNote')}</p>
  </Dialog>;
}
