import { ArrowRight, Camera } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, messageFor } from '../api';
import { useAuth } from '../auth';
import AppShell from '../components/AppShell';
import Avatar from '../components/Avatar';
import CropModal from '../components/CropModal';
import Stepper from '../components/Stepper';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export default function Profile() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [first, ...rest] = (user?.name ?? '').split(' ');
  const [firstName, setFirstName] = useState(first ?? '');
  const [lastName, setLastName] = useState(rest.join(' '));
  const [avatar, setAvatar] = useState(user?.avatarUrl ?? null);
  const [cropping, setCropping] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

  async function uploadAvatar(blob: Blob) {
    setCropping(null);
    setError('');
    try {
      const form = new FormData();
      form.append('file', blob, 'avatar.jpg');
      const { avatarUrl } = await api.post<{ avatarUrl: string }>('/api/me/avatar', form);
      setAvatar(avatarUrl);
    } catch (e) {
      setError(messageFor(e));
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.put('/api/me/profile', { name: fullName });
      await refresh();
      navigate('/site');
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  }

  return (
    <AppShell narrow>
      <Stepper current={1} />
      <div className="page-title">
        <h1>Complete your profile</h1>
        <p className="muted">Tell us a little about yourself. This is what visitors see on your website.</p>
      </div>

      <div className="onboard">
        <form className="panel stack-lg" onSubmit={save} aria-labelledby="profile-title">
          <h2 id="profile-title" className="sr-only">
            Your details
          </h2>

          <div className="avatar-upload">
            <button type="button" className="avatar-pick" onClick={() => fileInput.current?.click()} aria-label="Upload a profile photo">
              <Avatar src={avatar} name={fullName || user?.email} size={104} />
              <span className="avatar-pick-badge">
                <Camera size={16} />
              </span>
            </button>
            <div>
              <strong>Profile photo</strong>
              <p className="muted small">JPG, PNG or WebP, up to 2 MB. You can crop it next.</p>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => fileInput.current?.click()}>
                {avatar ? 'Change photo' : 'Upload photo'}
              </button>
            </div>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) setCropping(f);
            }}
          />

          <div className="two-col">
            <div>
              <label htmlFor="first">First name</label>
              <input id="first" className="input" value={firstName} maxLength={40} required onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" />
            </div>
            <div>
              <label htmlFor="last">Last name</label>
              <input id="last" className="input" value={lastName} maxLength={40} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" />
            </div>
          </div>

          {error && (
            <p className="error left" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-dark btn-lg" type="submit" disabled={busy || !firstName.trim()}>
            {busy ? 'Saving…' : 'Continue'} {!busy && <ArrowRight size={18} />}
          </button>
        </form>

        <aside className="panel preview-card" aria-label="Preview">
          <p className="eyebrow">Live preview</p>
          <Avatar src={avatar} name={fullName || user?.email} size={88} />
          <h3>{fullName || 'Your name'}</h3>
          <p className="muted small">Your short bio will appear here.</p>
          <div className="skeleton-row">
            <span />
            <span />
          </div>
        </aside>
      </div>
      {cropping && <CropModal file={cropping} onCancel={() => setCropping(null)} onDone={uploadAvatar} />}
    </AppShell>
  );
}
