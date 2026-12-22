'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { api } from '@/lib/api';
import type { User } from '@/types';
import { Field, PasswordInput, StrengthMeter } from './AuthDialog';

function ProfileDetails({ user }: { user: User }) {
  const s = useShop();
  const [name, setName] = useState(user.username);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api<{ user: User }>('/auth/profile', { username: name }, 'PATCH');
      s.setUser(result.user); setName(result.user.username); s.setToast(s.t('profileSaved'));
    } catch (err) { setError(s.errorText(err)); } finally { setBusy(false); }
  }
  return <section className="co-card" aria-labelledby="profile-info">
    <h2 id="profile-info"><UserRound size={18} aria-hidden="true" />{s.t('profileInfo')}</h2>
    <div className="acct-profile">
      <span className="acct-avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
      <div className="acct-id">
        <p className="acct-hello">{user.username}</p>
        <p className="acct-email" dir="ltr">{user.email}</p>
      </div>
    </div>
    <form className="auth-form" onSubmit={submit}>
      <Field id="profile-name" label={s.t('username')} icon={<UserRound size={17} />}>
        <input id="profile-name" name="username" required minLength={3} maxLength={60} autoComplete="username" value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field id="profile-email" label={s.t('email')} icon={<Mail size={17} />}>
        <input id="profile-email" type="email" readOnly dir="ltr" value={user.email} aria-describedby="profile-email-note" />
      </Field>
      <p id="profile-email-note" className="profile-note">{s.t('profileEmailNote')}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary profile-save" disabled={busy || name.trim() === user.username}>{s.t(busy ? 'working' : 'profileSave')}</button>
    </form>
  </section>;
}

function ProfilePassword({ user }: { user: User }) {
  const s = useShop();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = s.t(user.hasPassword ? 'profileChangePassword' : 'profileSetPassword');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError('');
    if (password !== confirm) { setError(s.t('passwordsDiffer')); return; }
    setBusy(true);
    try {
      const result = await api<{ user: User }>('/auth/password', { newPassword: password, ...(user.hasPassword ? { currentPassword: current } : {}) });
      s.setUser(result.user); setCurrent(''); setPassword(''); setConfirm(''); s.setToast(s.t('profilePasswordSaved'));
    } catch (err) { setError(s.errorText(err)); } finally { setBusy(false); }
  }
  return <section className="co-card" aria-labelledby="profile-password">
    <h2 id="profile-password"><LockKeyhole size={18} aria-hidden="true" />{title}</h2>
    {!user.hasPassword && <p className="profile-note">{s.t('profileSetPasswordHint')}</p>}
    <form className="auth-form" onSubmit={submit}>
      {user.hasPassword && <Field id="profile-current" label={s.t('currentPassword')} icon={<LockKeyhole size={17} />}>
        <PasswordInput id="profile-current" name="currentPassword" autoComplete="current-password" label={s.t('currentPassword')} value={current} onChange={setCurrent} />
      </Field>}
      <Field id="profile-new" label={s.t('newPassword')} icon={<LockKeyhole size={17} />}>
        <PasswordInput id="profile-new" name="newPassword" autoComplete="new-password" label={s.t('newPassword')} describedBy="password-hint" value={password} onChange={setPassword} />
      </Field>
      <StrengthMeter password={password} />
      <Field id="profile-confirm" label={s.t('confirmPassword')} icon={<LockKeyhole size={17} />}>
        <PasswordInput id="profile-confirm" name="confirm" autoComplete="new-password" label={s.t('confirmPassword')} value={confirm} onChange={setConfirm} />
      </Field>
      <p className="profile-note">{s.t('profilePasswordNote')}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary profile-save" disabled={busy}>{busy ? s.t('working') : title}</button>
    </form>
  </section>;
}

/* ---------------- /profil ---------------- */
export function ProfilePage() {
  const s = useShop();
  const { setUser } = s;
  // The session is checked before asking to sign in, so a reload does not flash the sign-in message.
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    api<{ user: User }>('/auth/me').then(data => setUser(data.user)).catch(() => {}).finally(() => setChecked(true));
  }, [setUser]);

  if (checked && !s.user) return <div className="container orders-page"><div className="co-card orders-message">
    <KeyRound size={34} className="accent" />
    <p>{s.t('profileLogin')}</p>
    <button type="button" className="button primary" onClick={() => s.openAuth()}>{s.t('login')}</button>
  </div></div>;

  return <div className="container orders-page profile-page">
    <div className="page-heading orders-heading">
      <h1>{s.t('profileTitle')}</h1>
      <p>{s.t('profileIntro')}</p>
    </div>
    {s.user
      ? <div className="profile-stack" key={s.user.id}><ProfileDetails user={s.user} /><ProfilePassword user={s.user} /></div>
      : <div className="co-loading profile-skeleton" aria-hidden="true" />}
  </div>;
}
