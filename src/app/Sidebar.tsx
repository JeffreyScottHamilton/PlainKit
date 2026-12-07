import { useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { Search, Settings, Star, X } from 'lucide-react';
import { accepts, activeNavItem, filterNav, mustTool, searchTools, type NavItem } from '@/registry';
import { BRAND } from './brand';
import { toggleFavorite, usePrefs } from './prefs';
import { setNavFile, useNavFile } from './navFilter';

function Mark() {
  return (
    <svg className="side__mark" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M2 2h16v8H10v8H2z" fill="currentColor" />
    </svg>
  );
}

const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'side__link is-active' : 'side__link');
const href = (i: NavItem) => `/tools/${i.tool}${i.view ? `?view=${i.view}` : ''}`;

function TaskRow({ item, active, on, onNavigate }: { item: NavItem; active: boolean; on: boolean; onNavigate?: () => void }) {
  const t = mustTool(item.tool);
  return (
    <li>
      <div className="side__row">
        <Link to={href(item)} className={active ? 'side__link is-active' : 'side__link'} aria-current={active ? 'page' : undefined} onClick={onNavigate}>
          <t.icon aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
        <button
          type="button"
          className="star"
          aria-pressed={on}
          aria-label={`${on ? 'Remove' : 'Add'} ${t.name} ${on ? 'from' : 'to'} favorites`}
          title={`${t.name} (${on ? 'favorite' : 'add to favorites'})`}
          onClick={() => toggleFavorite(t.id)}
        >
          <Star aria-hidden="true" fill={on ? 'currentColor' : 'none'} />
        </button>
      </div>
    </li>
  );
}

/** Tasks grouped by file type, then "Any file". Used in the desktop sidebar and the mobile drawer. */
export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const [query, setQuery] = useState('');
  const { favorites } = usePrefs();
  const file = useNavFile();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const sections = useMemo(() => {
    const q = query.trim();
    const hits = q ? new Set(searchTools(q).map((t) => t.id)) : null;
    return filterNav(q, hits, file, (id, f) => accepts(mustTool(id), f.mime || 'application/octet-stream'));
  }, [query, file]);
  const toolId = pathname.startsWith('/tools/') ? pathname.slice('/tools/'.length) : undefined;
  const active = activeNavItem(toolId, params.get('view'));
  const fav = new Set(favorites);

  return (
    <div className="side">
      <div className="side__brand">
        <Mark />
        <span>{BRAND.wordmark}</span>
      </div>
      <div className="side__search">
        <Search aria-hidden="true" />
        <input type="search" aria-label="Find a tool" placeholder="Find a tool…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {file && (
        <div className="side__filter" role="status">
          <span>
            Tasks for <strong>{file.name}</strong>
          </span>
          <button type="button" className="pk-linkbtn" onClick={() => setNavFile(null)}>
            <X aria-hidden="true" />
            Show all
          </button>
        </div>
      )}
      <nav aria-label="Tools" className="side__nav">
        {sections.length === 0 ? (
          <p className="side__empty">{query.trim() ? `No tool matches “${query.trim()}”.` : 'No task takes this file.'}</p>
        ) : (
          sections.map((s, n) => (
            <div key={s.label} className="side__group">
              <p id={`side-group-${n}`} className="side__label">
                {s.label}
              </p>
              <ul aria-labelledby={`side-group-${n}`}>
                {s.items.map((i) => (
                  <TaskRow key={href(i) + i.label} item={i} active={i === active} on={fav.has(i.tool)} onNavigate={onNavigate} />
                ))}
              </ul>
            </div>
          ))
        )}
      </nav>
      <div className="side__foot">
        <NavLink to="/settings" className={linkClass} onClick={onNavigate}>
          <Settings aria-hidden="true" />
          <span>Settings</span>
        </NavLink>
        <p className="side__free">{BRAND.free}</p>
      </div>
    </div>
  );
}
