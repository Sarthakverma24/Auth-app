import { ArrowRight, Check, LayoutGrid, Monitor, Moon, Rows3, Smartphone, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, messageFor, type Site } from '../api';
import { useAuth } from '../auth';
import AppShell from '../components/AppShell';
import Loading from '../components/Loading';
import SiteCanvas from '../components/SiteCanvas';
import Stepper from '../components/Stepper';

const COLORS = [
  { value: '#5b3df5', name: 'Violet' },
  { value: '#111111', name: 'Black' },
  { value: '#e11d48', name: 'Rose' },
  { value: '#ea580c', name: 'Orange' },
  { value: '#059669', name: 'Green' },
  { value: '#0284c7', name: 'Blue' },
];

export default function SitePreview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [site, setSite] = useState<Site | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');

  useEffect(() => {
    api.get<{ site: Site }>('/api/me/site').then((r) => setSite(r.site), () => navigate('/profile', { replace: true }));
  }, [navigate]);

  if (!site || !user) {
    return (
      <AppShell>
        <Loading label="Setting up your website" />
      </AppShell>
    );
  }
  const update = (patch: Partial<Site>) => setSite({ ...site, ...patch });

  async function save() {
    if (!site) return;
    setBusy(true);
    setError('');
    try {
      await api.put('/api/me/site', { accent: site.accent, theme: site.theme, layout: site.layout });
      navigate('/dashboard');
    } catch (e) {
      setError(messageFor(e));
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <Stepper current={2} />
      <div className="page-title">
        <h1>Here's your website</h1>
        <p className="muted">We've set it up for you. Pick a look and watch it change.</p>
      </div>

      <div className="site-grid">
        <div className="stage">
          <div className="stage-tools" role="group" aria-label="Preview size">
            <button type="button" className={device === 'desktop' ? 'on' : ''} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>
              <Monitor size={16} /> Desktop
            </button>
            <button type="button" className={device === 'mobile' ? 'on' : ''} aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>
              <Smartphone size={16} /> Mobile
            </button>
          </div>
          <div className={`frame ${device}`}>
            <div className="mock-bar">
              <i />
              <i />
              <i />
              <span className="mock-url">creators.app/{site.slug}</span>
            </div>
            <SiteCanvas name={user.name ?? 'Your name'} handle={site.slug} avatarUrl={user.avatarUrl} accent={site.accent} theme={site.theme} layout={site.layout} />
          </div>
        </div>

        <aside className="panel controls">
          <h2>Make it yours</h2>

          <fieldset>
            <legend>Accent colour</legend>
            <div className="swatches" role="radiogroup" aria-label="Accent colour">
              {COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={site.accent === c.value}
                  aria-label={c.name}
                  title={c.name}
                  className={site.accent === c.value ? 'swatch on' : 'swatch'}
                  style={{ background: c.value }}
                  onClick={() => update({ accent: c.value })}
                >
                  {site.accent === c.value && <Check size={16} strokeWidth={3} />}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Theme</legend>
            <div className="seg">
              {(
                [
                  ['light', Sun],
                  ['dark', Moon],
                ] as const
              ).map(([t, Icon]) => (
                <button key={t} type="button" className={site.theme === t ? 'on' : ''} aria-pressed={site.theme === t} onClick={() => update({ theme: t })}>
                  <Icon size={16} /> {t}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Layout</legend>
            <div className="seg">
              {(
                [
                  ['classic', Rows3],
                  ['grid', LayoutGrid],
                ] as const
              ).map(([l, Icon]) => (
                <button key={l} type="button" className={site.layout === l ? 'on' : ''} aria-pressed={site.layout === l} onClick={() => update({ layout: l })}>
                  <Icon size={16} /> {l}
                </button>
              ))}
            </div>
          </fieldset>

          <p className="hint">The links shown are samples. Adding your own comes soon.</p>
          {error && (
            <p className="error left" role="alert">
              {error}
            </p>
          )}
          <div className="stack">
            <button className="btn btn-dark btn-lg" type="button" onClick={save} disabled={busy}>
              {busy ? 'Saving…' : 'Looks good, continue'} {!busy && <ArrowRight size={18} />}
            </button>
            <button className="btn btn-outline" type="button" onClick={() => navigate('/dashboard')}>
              Skip to dashboard
            </button>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
