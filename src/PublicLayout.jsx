import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { BLACK_HORSE } from './series';
import './public.css';

export function PublicBrand({ title, children, backHref }) {
  return <header className={`public-header${backHref ? ' public-header--with-back' : ''}`}>
    {backHref && <a className="public-back-link" href={backHref}>返回系列賽</a>}
    <div className="public-brand">
      <span className="public-brand-window"><img src={`${import.meta.env.BASE_URL}brand/black-horse-original.png`} alt="黑馬記念" width="2160" height="3553" fetchPriority="high" /></span>
    </div>
    <div className="public-heading"><h1>{title}</h1>{children}</div>
  </header>;
}

export function PublicBottomNav({ seriesCode, series = false, hasSchedule = false, hasRanking = false, eventCode, activeView, onViewChange }) {
  const path = window.location.pathname;
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => { window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update); };
  }, []);
  const pageHref = view => {
    const params = new URLSearchParams(window.location.search);
    if (series) params.set('series', seriesCode);
    else if (eventCode) params.set('event', eventCode);
    params.set('view', view);
    return `${path}?${params}`;
  };
  const items = series ? [
    { href: pageHref('ranking'), label: '排名', view: 'ranking' },
    { href: pageHref('events'), label: '單場賽事', view: 'events' }
  ] : [
    ...(hasSchedule ? [{ href: activeView ? pageHref('matches') : '#current-round', label: '賽況', view: 'matches' }] : []),
    ...(hasRanking ? [{ href: activeView ? pageHref('ranking') : '#event-ranking', label: '排名', view: 'ranking' }] : []),
    ...(seriesCode ? [{ href: `${path}?series=${seriesCode}`, label: '系列' }] : [])
  ];
  if (items.length < 2) return null;
  const active = items.find(item => activeView ? item.view === activeView : item.href === hash) || items[0];
  return <nav className="public-bottom-nav" aria-label="公開頁面導覽">
    {items.map(item => <a key={item.href} href={item.href} onClick={item.view && onViewChange ? event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (item !== active) onViewChange(item.view, item.href);
    } : undefined} aria-current={item === active ? (activeView ? 'page' : 'location') : undefined}>{item.label}</a>)}
  </nav>;
}

export function PublicNotice({ children, tone = 'info', onRetry }) {
  return <div className={`public-notice public-notice--${tone}`} role={tone === 'info' ? 'status' : 'alert'}>
    <p>{children}</p>{onRetry && <button type="button" className="public-text-action" onClick={onRetry}>重試</button>}
  </div>;
}

export function PublicPlayerSearch({ value, onChange, id = 'public-player-search', label = '搜尋打師名', children, onSubmit }) {
  const Container = onSubmit ? 'form' : 'div';
  return <Container className="public-player-search" onSubmit={onSubmit}>
    <label className="public-search-field" htmlFor={id}><Search aria-hidden="true" /><span className="sr-only">{label}</span>
      <input id={id} type="search" enterKeyHint="search" onKeyDown={event => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} value={value} onChange={event => onChange(event.target.value)} placeholder={label} autoComplete="off" />
    </label>{children}
  </Container>;
}

export const publicSeriesName = series => series?.publicCode === BLACK_HORSE.publicCode ? '黑馬記念系列賽' : series?.name;
