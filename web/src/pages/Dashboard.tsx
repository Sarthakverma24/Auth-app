import { ArrowRight, BarChart3, Check, Circle, Link2, Pencil, Globe, Phone, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Site } from '../api';
import { useAuth } from '../auth';
import AppShell from '../components/AppShell';
import Avatar from '../components/Avatar';
import SiteCanvas from '../components/SiteCanvas';

export default function Dashboard() {
  const { user } = useAuth();
  const [site, setSite] = useState<Site | null>(null);

  useEffect(() => {
    api.get<{ site: Site }>('/api/me/site').then((r) => setSite(r.site), () => setSite(null));
  }, []);

  const name = user?.name ?? 'creator';
  const first = name.split(' ')[0];

  const checklist = [
    { label: 'Create your account', done: true },
    { label: 'Complete your profile', done: !!user?.profileCompleted, to: '/profile' },
    { label: 'Add a profile photo', done: !!user?.avatarUrl, to: '/profile' },
    { label: 'Set up your website', done: !!site, to: '/site' },
  ];
  const doneCount = checklist.filter((c) => c.done).length;

  return (
    <AppShell>
      <div className="page-title row-title">
        <div>
          <h1>Welcome, {first}</h1>
          <p className="muted">Here is where your creator website lives.</p>
        </div>
        <Link className="btn btn-dark" to="/site">
          <Pencil size={16} /> Edit website
        </Link>
      </div>

      <div className="dash-grid">
        <section className="panel site-card" aria-labelledby="site-card-title">
          <div className="panel-head">
            <div>
              <h2 id="site-card-title">Your website</h2>
              {site && (
                <p className="url">
                  <Globe size={14} /> creators.app/{site.slug}
                </p>
              )}
            </div>
            <span className="badge">Preview</span>
          </div>
          <div className="mini-stage">
            {site ? (
              <div className="mini-frame">
                <SiteCanvas name={name} handle={site.slug} avatarUrl={user?.avatarUrl} accent={site.accent} theme={site.theme} layout={site.layout} />
              </div>
            ) : (
              <div className="empty">
                <p className="muted">Your website is not set up yet.</p>
                <Link className="btn btn-dark btn-sm" to="/site">
                  Set it up <ArrowRight size={14} />
                </Link>
              </div>
            )}
          </div>
        </section>

        <div className="dash-side">
          <section className="panel" aria-labelledby="start-title">
            <div className="panel-head">
              <h2 id="start-title">Getting started</h2>
              <span className="muted small">
                {doneCount} of {checklist.length} done
              </span>
            </div>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={checklist.length} aria-valuenow={doneCount} aria-label="Setup progress">
              <span style={{ width: `${(doneCount / checklist.length) * 100}%` }} />
            </div>
            <ul className="checklist">
              {checklist.map((c) => (
                <li key={c.label} className={c.done ? 'done' : ''}>
                  <span className="check">{c.done ? <Check size={14} strokeWidth={3} /> : <Circle size={14} />}</span>
                  {c.done || !c.to ? c.label : <Link to={c.to}>{c.label}</Link>}
                </li>
              ))}
            </ul>
          </section>

          <section className="panel account" aria-labelledby="acct-title">
            <h2 id="acct-title" className="sr-only">
              Account
            </h2>
            <Avatar src={user?.avatarUrl} name={user?.name ?? user?.email} size={52} />
            <div className="account-text">
              <strong>{name}</strong>
              <span className="muted small">
                {user?.email ? (
                  <>
                    <Mail size={13} /> {user.email}
                  </>
                ) : user?.phoneHint ? (
                  <>
                    <Phone size={13} /> {user.phoneHint}
                  </>
                ) : null}
              </span>
              {user?.isDemo && <span className="badge warn">Demo account</span>}
            </div>
            <Link className="btn btn-outline btn-sm" to="/profile">
              Edit
            </Link>
          </section>
        </div>
      </div>

      <h2 className="section-label">Coming next</h2>
      <ul className="soon-grid">
        <li>
          <span className="icon-tile">
            <Link2 size={20} />
          </span>
          <div>
            <strong>Your links</strong>
            <p>Add videos, shop pages and booking links.</p>
          </div>
          <span className="badge">Soon</span>
        </li>
        <li>
          <span className="icon-tile">
            <Globe size={20} />
          </span>
          <div>
            <strong>Publish and share</strong>
            <p>Make your page public with its own address.</p>
          </div>
          <span className="badge">Soon</span>
        </li>
        <li>
          <span className="icon-tile">
            <BarChart3 size={20} />
          </span>
          <div>
            <strong>Visitor insights</strong>
            <p>See who visits and what they click.</p>
          </div>
          <span className="badge">Soon</span>
        </li>
      </ul>
    </AppShell>
  );
}
