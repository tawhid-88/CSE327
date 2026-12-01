import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Building2,
  Check,
  ChevronDown,
  Copy,
  Headphones,
  HeartPulse,
  LayoutGrid,
  List,
  Phone,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { fetchContacts, fetchDepartments } from './pabxApi';
import {
  CATEGORY_ORDER,
  CATEGORY_TONE_MAP,
  EMERGENCY_QUICK_ACCESS,
  SMART_INTENT_CHIPS,
  copyToClipboard,
  getInitials,
  getRoleTier,
  isServiceDesk,
  matchesIntentChip,
  matchesSmartSearch,
  parseExtensions,
} from './pabxUtils';
import './PabxDirectory.css';

const FAVORITES_STORAGE_KEY = 'campusconnect_pabx_favorites';
const PAGE_BATCH_SIZE = 48;

const EMERGENCY_ICONS = {
  'emergency-medical': HeartPulse,
  'emergency-security': ShieldAlert,
  'emergency-it': Headphones,
};

function readSavedFavorites() {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function HighlightText({ text, query }) {
  const source = String(text || '');
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (!tokens.length || !source) return source;

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const splitRegex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const exactRegex = new RegExp(`^(?:${escaped.join('|')})$`, 'i');
  const parts = source.split(splitRegex);

  return parts.map((part, idx) =>
    exactRegex.test(part) ? (
      <mark key={idx} className="pabx-highlight">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export default function PabxDirectory() {
  const [departments, setDepartments] = useState([]);
  const [allContacts, setAllContacts] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilterText, setDeptFilterText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('');
  const [activeIntent, setActiveIntent] = useState('all');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'grouped'
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH_SIZE);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [favoriteIds, setFavoriteIds] = useState(() => readSavedFavorites());

  const searchInputRef = useRef(null);
  const topAnchorRef = useRef(null);
  const toastTimerRef = useRef(null);

  // Fetch all departments & contacts once for instant multi-token client filtering
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchDepartments({ signal: controller.signal }),
      fetchContacts({ signal: controller.signal }),
    ])
      .then(([deptData, contactData]) => {
        setDepartments(Array.isArray(deptData) ? deptData : []);
        setAllContacts(Array.isArray(contactData) ? contactData : []);
        setLoading(false);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  // Keyboard shortcuts: '/' focuses search, 'Escape' clears search
  useEffect(() => {
    function onKeyDown(e) {
      const tag = e.target?.tagName?.toLowerCase();
      if (e.key === '/' && tag !== 'input' && tag !== 'textarea') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchTerm('');
        searchInputRef.current?.blur();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Persist speed-dial favorites
  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...favoriteIds]));
    } catch {
      // Ignore storage errors
    }
  }, [favoriteIds]);

  const categories = useMemo(() => {
    const counts = new Map();
    for (const dept of departments) {
      counts.set(dept.category, (counts.get(dept.category) || 0) + (dept.contact_count || 0));
    }
    const ordered = CATEGORY_ORDER.filter((c) => counts.has(c));
    const extras = [...counts.keys()].filter((c) => !CATEGORY_ORDER.includes(c));
    return [...ordered, ...extras].map((name) => ({
      name,
      count: counts.get(name) || 0,
      tone: CATEGORY_TONE_MAP[name] || 'admin',
    }));
  }, [departments]);

  const visibleDepartments = useMemo(() => {
    const query = deptFilterText.trim().toLowerCase();
    return departments.filter((dept) => {
      if (selectedCategory && dept.category !== selectedCategory) return false;
      if (query && !dept.name.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [departments, selectedCategory, deptFilterText]);

  const filteredContacts = useMemo(() => {
    return allContacts.filter((contact) => {
      if (selectedCategory && contact.department_category !== selectedCategory) return false;
      if (selectedDepartment && String(contact.department) !== String(selectedDepartment)) return false;
      if (!matchesIntentChip(contact, activeIntent, favoriteIds)) return false;
      if (!matchesSmartSearch(contact, searchTerm)) return false;
      return true;
    });
  }, [allContacts, selectedCategory, selectedDepartment, activeIntent, favoriteIds, searchTerm]);

  const displayedContacts = useMemo(
    () => (viewMode === 'grouped' ? filteredContacts : filteredContacts.slice(0, visibleCount)),
    [filteredContacts, viewMode, visibleCount]
  );

  const groupedByDepartment = useMemo(() => {
    const map = new Map();
    for (const contact of displayedContacts) {
      const key = contact.department_name || 'Other';
      if (!map.has(key)) {
        map.set(key, {
          id: contact.department,
          name: key,
          category: contact.department_category,
          contacts: [],
        });
      }
      map.get(key).contacts.push(contact);
    }
    return [...map.values()];
  }, [displayedContacts]);

  const activeDepartmentObj = useMemo(
    () => departments.find((d) => String(d.id) === String(selectedDepartment)) || null,
    [departments, selectedDepartment]
  );

  const totalContactsCount = allContacts.length;
  const favoritesCount = favoriteIds.size;

  function showToast(message) {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(''), 2200);
  }

  async function handleCopy(key, extensionValue, label = '') {
    if (!extensionValue) return;
    try {
      await copyToClipboard(extensionValue);
      setCopiedKey(key);
      showToast(label ? `Copied Ext. ${extensionValue} (${label})` : `Copied Ext. ${extensionValue}`);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? '' : current));
      }, 1800);
    } catch {
      setError('Could not copy extension number to clipboard.');
    }
  }

  function toggleFavorite(contact) {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(contact.id)) {
        next.delete(contact.id);
        showToast(`Removed ${contact.name} from Speed Dial`);
      } else {
        next.add(contact.id);
        showToast(`Saved ${contact.name} to Speed Dial`);
      }
      return next;
    });
  }

  function handleSelectCategory(categoryName) {
    setSelectedCategory(categoryName);
    setSelectedDepartment('');
    setVisibleCount(PAGE_BATCH_SIZE);
  }

  function handleSelectDepartment(deptId) {
    setSelectedDepartment((prev) => (String(prev) === String(deptId) ? '' : String(deptId)));
    setVisibleCount(PAGE_BATCH_SIZE);
    setFiltersExpanded(false);
  }

  function clearAllFilters() {
    setSearchTerm('');
    setDeptFilterText('');
    setSelectedCategory('');
    setSelectedDepartment('');
    setActiveIntent('all');
    setVisibleCount(PAGE_BATCH_SIZE);
    setFiltersExpanded(false);
  }

  const filterLabelSummary = activeDepartmentObj
    ? activeDepartmentObj.name
    : selectedCategory || 'All Departments';

  const hasActiveFilters = Boolean(
    selectedCategory || selectedDepartment || searchTerm || activeIntent !== 'all'
  );

  const renderFilterControls = () => (
    <div className="pabx-filter-groups">
      <div className="pabx-filter-section">
        <div className="pabx-filter-heading">Categories</div>
        <div className="pabx-category-list" role="tablist" aria-label="Department categories">
          <button
            type="button"
            className={`pabx-category-btn ${!selectedCategory ? 'pabx-active' : ''}`}
            onClick={() => handleSelectCategory('')}
          >
            <span className="pabx-cat-label">
              <span className="pabx-cat-dot pabx-dot-all" aria-hidden="true" />
              All Categories
            </span>
            <span className="pabx-count-pill">{totalContactsCount}</span>
          </button>
          {categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              className={`pabx-category-btn ${selectedCategory === cat.name ? 'pabx-active' : ''}`}
              onClick={() => handleSelectCategory(cat.name)}
            >
              <span className="pabx-cat-label">
                <span className={`pabx-cat-dot pabx-dot-${cat.tone}`} aria-hidden="true" />
                {cat.name}
              </span>
              <span className="pabx-count-pill">{cat.count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pabx-filter-section">
        <div className="pabx-filter-heading">
          <span>Departments</span>
          <span className="pabx-filter-subcount">{visibleDepartments.length}</span>
        </div>

        <div className="pabx-dept-search-wrap">
          <Search size={14} className="pabx-dept-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="pabx-dept-search-input"
            value={deptFilterText}
            onChange={(e) => setDeptFilterText(e.target.value)}
            placeholder="Find department..."
            aria-label="Filter departments list"
          />
        </div>

        <div className="pabx-dept-list">
          {!deptFilterText && (
            <button
              type="button"
              className={`pabx-dept-btn ${!selectedDepartment ? 'pabx-active' : ''}`}
              onClick={() => setSelectedDepartment('')}
            >
              <span className="pabx-dept-name">All Listed Departments</span>
            </button>
          )}
          {visibleDepartments.map((dept) => (
            <button
              key={dept.id}
              type="button"
              className={`pabx-dept-btn ${String(selectedDepartment) === String(dept.id) ? 'pabx-active' : ''}`}
              onClick={() => handleSelectDepartment(dept.id)}
              title={dept.name}
            >
              <span className="pabx-dept-name">{dept.name}</span>
              <span className="pabx-count-pill">{dept.contact_count ?? 0}</span>
            </button>
          ))}
          {visibleDepartments.length === 0 && (
            <div className="pabx-dept-empty">No matching departments</div>
          )}
        </div>
      </div>
    </div>
  );

  const renderContactCard = (contact, hideDeptBadge = false) => {
    const ext = (contact.extension_number || '').trim();
    const dialOptions = parseExtensions(ext);
    const primaryDial = dialOptions[0] || '';
    const copyKey = `contact-${contact.id}`;
    const isCopied = copiedKey === copyKey;
    const isSaved = favoriteIds.has(contact.id);
    const roleTier = getRoleTier(contact);
    const deskMode = isServiceDesk(contact);
    const catTone = CATEGORY_TONE_MAP[contact.department_category] || 'admin';

    return (
      <article
        key={contact.id}
        className={`pabx-contact-card pabx-card-tone-${catTone} ${isSaved ? 'pabx-card-starred' : ''}`}
      >
        <div className="pabx-card-top">
          <div className="pabx-card-badges">
            {!hideDeptBadge && (
              <span className={`pabx-card-category pabx-badge-${catTone}`}>
                {contact.department_category}
              </span>
            )}
            {roleTier && (
              <span className={`pabx-role-tier pabx-tier-${roleTier.toLowerCase()}`}>
                {roleTier}
              </span>
            )}
          </div>
          <button
            type="button"
            className={`pabx-star-btn ${isSaved ? 'pabx-starred' : ''}`}
            onClick={() => toggleFavorite(contact)}
            aria-label={isSaved ? `Remove ${contact.name} from Speed Dial` : `Save ${contact.name} to Speed Dial`}
            title={isSaved ? 'Saved in Speed Dial' : 'Save to Speed Dial'}
          >
            <Star size={16} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        </div>

        <div className="pabx-card-person">
          <div className={`pabx-avatar ${deskMode ? 'pabx-avatar-desk' : ''}`} aria-hidden="true">
            {deskMode ? <Building2 size={18} /> : getInitials(contact.name)}
          </div>
          <div className="pabx-card-body">
            <h3 className="pabx-card-name">
              <HighlightText text={contact.name} query={searchTerm} />
            </h3>
            <p className="pabx-card-role">
              <HighlightText
                text={contact.designation || 'Department Desk / General Extension'}
                query={searchTerm}
              />
            </p>
            {!hideDeptBadge && (
              <button
                type="button"
                className="pabx-card-dept-link"
                onClick={() => handleSelectDepartment(contact.department)}
                title={`Filter by ${contact.department_name}`}
              >
                <HighlightText text={contact.department_name} query={searchTerm} />
              </button>
            )}
          </div>
        </div>

        <div className="pabx-card-footer">
          <div className={`pabx-ext-badge ${!ext ? 'pabx-ext-empty' : ''}`}>
            <span className="pabx-ext-label">EXT</span>
            <span className="pabx-ext-number">
              <HighlightText text={ext || 'N/A'} query={searchTerm} />
            </span>
          </div>

          {ext ? (
            <div className="pabx-action-btns">
              {dialOptions.length > 1 ? (
                dialOptions.map((opt) => {
                  const subKey = `${copyKey}-${opt}`;
                  const subCopied = copiedKey === subKey;
                  return (
                    <button
                      key={opt}
                      type="button"
                      className={`pabx-action-btn pabx-copy-btn ${subCopied ? 'pabx-copied' : ''}`}
                      onClick={() => handleCopy(subKey, opt, contact.name)}
                      title={`Copy extension ${opt}`}
                    >
                      {subCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{opt}</span>
                    </button>
                  );
                })
              ) : (
                <button
                  type="button"
                  className={`pabx-action-btn pabx-copy-btn ${isCopied ? 'pabx-copied' : ''}`}
                  onClick={() => handleCopy(copyKey, ext, contact.name)}
                  aria-label={`Copy extension ${ext} for ${contact.name}`}
                  title="Copy extension"
                >
                  {isCopied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  <span>{isCopied ? 'Copied' : 'Copy'}</span>
                </button>
              )}
              <a
                href={`tel:${primaryDial}`}
                className="pabx-action-btn pabx-call-btn"
                aria-label={`Call ${contact.name} on extension ${primaryDial}`}
                title={`Dial ${primaryDial}`}
              >
                <Phone size={15} aria-hidden="true" />
                <span>Call</span>
              </a>
            </div>
          ) : (
            <span className="pabx-no-ext-note">No direct ext.</span>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="pabx-page" ref={topAnchorRef}>
      {toastMessage && (
        <div className="pabx-toast" role="status" aria-live="polite">
          <Check size={16} aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}

      <header className="pabx-header">
        <div className="pabx-header-copy">
          <span className="pabx-eyebrow">North South University · Smart Campus Assistant</span>
          <h1 className="pabx-title">PABX Extension Directory</h1>
          <p className="pabx-subtitle">
            Search faculty, offices, helpdesks, or extensions effortlessly — try multi-word queries like{' '}
            <button type="button" className="pabx-hint-pill" onClick={() => setSearchTerm('Chair ECE')}>
              “Chair ECE”
            </button>{' '}
            or{' '}
            <button type="button" className="pabx-hint-pill" onClick={() => setSearchTerm('Proctor')}>
              “Proctor”
            </button>.
          </p>
        </div>

        <div className="pabx-header-right">
          <div className="pabx-stats-chip">
            <Building2 size={16} aria-hidden="true" />
            <span>{departments.length} Departments</span>
            <span className="pabx-dot" aria-hidden="true">•</span>
            <span>{totalContactsCount} Extensions</span>
          </div>
          <div className="pabx-dial-tip">
            <span>IT 24/7 Mobile:</span>{' '}
            <a href="tel:01784653322" className="pabx-dial-tip-link">
              01784 653 322
            </a>
          </div>
        </div>
      </header>

      {/* Pinned Emergency & Quick Access Section */}
      <section className="pabx-emergency-section" aria-labelledby="pabx-emergency-heading">
        <div className="pabx-section-head">
          <h2 id="pabx-emergency-heading" className="pabx-section-title">
            Emergency &amp; Quick Access
          </h2>
          <span className="pabx-section-note">Pinned campus priority lines</span>
        </div>
        <div className="pabx-emergency-grid">
          {EMERGENCY_QUICK_ACCESS.map((item) => {
            const Icon = EMERGENCY_ICONS[item.id] || Phone;
            const copyKey = `pinned-${item.id}`;
            const isCopied = copiedKey === copyKey;
            const dial = parseExtensions(item.extension)[0];

            return (
              <article key={item.id} className={`pabx-emergency-card pabx-tone-${item.tone}`}>
                <div className="pabx-emergency-top">
                  <div className="pabx-emergency-icon">
                    <Icon size={20} aria-hidden="true" />
                  </div>
                  <div className="pabx-emergency-info">
                    <span className="pabx-emergency-badge">{item.badge}</span>
                    <h3 className="pabx-emergency-name">{item.title}</h3>
                    <p className="pabx-emergency-sub">{item.subtitle}</p>
                    <span className="pabx-emergency-alt">Alt: {item.altExtension}</span>
                  </div>
                </div>

                <div className="pabx-emergency-actions">
                  <div className="pabx-ext-display">
                    <span className="pabx-ext-label">EXT</span>
                    <strong className="pabx-ext-value">{item.extension}</strong>
                  </div>
                  <div className="pabx-action-btns">
                    <button
                      type="button"
                      className={`pabx-action-btn pabx-copy-btn ${isCopied ? 'pabx-copied' : ''}`}
                      onClick={() => handleCopy(copyKey, item.extension, item.title)}
                      aria-label={`Copy ${item.title} extension ${item.extension}`}
                    >
                      {isCopied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                    <a
                      href={`tel:${dial}`}
                      className="pabx-action-btn pabx-call-btn"
                      aria-label={`Call ${item.title} at extension ${item.extension}`}
                    >
                      <Phone size={16} aria-hidden="true" />
                      <span>Call</span>
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Persistent Sticky Search Bar + Smart Intent Chips */}
      <div className="pabx-search-sticky">
        <div className="pabx-search-bar">
          <Search size={18} className="pabx-search-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            className="pabx-search-input"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setVisibleCount(PAGE_BATCH_SIZE);
            }}
            placeholder="Search name, role, department, or extension (e.g., 1210, Chair ECE, Proctor)..."
            aria-label="Search PABX directory"
          />
          {!searchTerm && (
            <kbd className="pabx-kbd-hint" title="Press / to search">
              /
            </kbd>
          )}
          {searchTerm && (
            <button
              type="button"
              className="pabx-search-clear"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Smart Quick-Intent Pills */}
        <div className="pabx-intent-strip" role="group" aria-label="Quick directory filters">
          {SMART_INTENT_CHIPS.map((chip) => {
            const isSelected = activeIntent === chip.id;
            const showStar = chip.id === 'favorites';
            return (
              <button
                key={chip.id}
                type="button"
                className={`pabx-intent-chip ${isSelected ? 'pabx-active' : ''}`}
                onClick={() => {
                  setActiveIntent(chip.id);
                  setVisibleCount(PAGE_BATCH_SIZE);
                }}
              >
                {showStar ? (
                  <Star size={14} fill={isSelected ? 'currentColor' : 'none'} aria-hidden="true" />
                ) : chip.id === 'leadership' ? (
                  <Sparkles size={14} aria-hidden="true" />
                ) : null}
                <span>{chip.label}</span>
                {showStar && favoritesCount > 0 && (
                  <span className="pabx-chip-badge">{favoritesCount}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile / Tablet Collapsible Accordion Department Filter */}
        <div className="pabx-accordion">
          <button
            type="button"
            className="pabx-accordion-toggle"
            aria-expanded={filtersExpanded}
            onClick={() => setFiltersExpanded((prev) => !prev)}
          >
            <div className="pabx-accordion-label">
              <span className="pabx-accordion-title">Filter Department</span>
              <span className="pabx-accordion-current">{filterLabelSummary}</span>
            </div>
            <ChevronDown
              size={18}
              className={`pabx-accordion-chevron ${filtersExpanded ? 'pabx-open' : ''}`}
              aria-hidden="true"
            />
          </button>
          {filtersExpanded && <div className="pabx-accordion-body">{renderFilterControls()}</div>}
        </div>
      </div>

      {/* Main Split Workspace: Desktop Persistent Sidebar + Directory Grid */}
      <div className="pabx-workspace">
        <aside className="pabx-sidebar" aria-label="Department filters">
          {renderFilterControls()}
        </aside>

        <section className="pabx-results" aria-label="Directory contacts">
          {activeDepartmentObj && (
            <div className="pabx-dept-spotlight">
              <div>
                <span className="pabx-spotlight-cat">{activeDepartmentObj.category}</span>
                <h2 className="pabx-spotlight-title">{activeDepartmentObj.name}</h2>
              </div>
              <button
                type="button"
                className="pabx-reset-btn"
                onClick={() => setSelectedDepartment('')}
              >
                All Departments
              </button>
            </div>
          )}

          <div className="pabx-results-bar">
            <div className="pabx-results-meta">
              <strong className="pabx-results-count">
                {loading
                  ? 'Loading campus directory...'
                  : `${filteredContacts.length} ${filteredContacts.length === 1 ? 'contact' : 'contacts'} ${hasActiveFilters ? 'matched' : 'available'}`}
              </strong>
              {hasActiveFilters && (
                <button type="button" className="pabx-reset-btn" onClick={clearAllFilters}>
                  Reset all filters
                </button>
              )}
            </div>

            <div className="pabx-view-toggle" role="group" aria-label="Display mode">
              <button
                type="button"
                className={`pabx-view-btn ${viewMode === 'grid' ? 'pabx-active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Grid view"
              >
                <LayoutGrid size={15} aria-hidden="true" />
                <span>Cards</span>
              </button>
              <button
                type="button"
                className={`pabx-view-btn ${viewMode === 'grouped' ? 'pabx-active' : ''}`}
                onClick={() => setViewMode('grouped')}
                title="Grouped by department"
              >
                <List size={15} aria-hidden="true" />
                <span>By Dept</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="pabx-error-banner" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="pabx-contact-grid" aria-busy="true">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="pabx-skeleton-card" />
              ))}
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="pabx-empty-state">
              {activeIntent === 'favorites' ? (
                <>
                  <Star size={32} aria-hidden="true" />
                  <h3>No saved Speed Dial contacts yet</h3>
                  <p>Click the star icon on any contact card to pin frequently dialed extensions here.</p>
                </>
              ) : (
                <>
                  <Search size={32} aria-hidden="true" />
                  <h3>No matching extensions found</h3>
                  <p>Try searching a different name, role, extension number, or clear active filters.</p>
                </>
              )}
              <button type="button" className="pabx-empty-reset" onClick={clearAllFilters}>
                Show full directory
              </button>
            </div>
          ) : viewMode === 'grouped' ? (
            <div className="pabx-grouped-stack">
              {groupedByDepartment.map((group) => (
                <div key={group.name} className="pabx-group-block">
                  <div className="pabx-group-header">
                    <div>
                      <span className="pabx-group-cat">{group.category}</span>
                      <h3 className="pabx-group-title">{group.name}</h3>
                    </div>
                    <span className="pabx-count-pill">{group.contacts.length}</span>
                  </div>
                  <div className="pabx-contact-grid">
                    {group.contacts.map((contact) => renderContactCard(contact, true))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="pabx-contact-grid">
                {displayedContacts.map((contact) => renderContactCard(contact, false))}
              </div>

              {filteredContacts.length > visibleCount && (
                <div className="pabx-pagination-bar">
                  <span className="pabx-pagination-info">
                    Showing {displayedContacts.length} of {filteredContacts.length} contacts
                  </span>
                  <div className="pabx-pagination-actions">
                    <button
                      type="button"
                      className="pabx-load-more-btn"
                      onClick={() => setVisibleCount((prev) => prev + PAGE_BATCH_SIZE)}
                    >
                      Show {Math.min(PAGE_BATCH_SIZE, filteredContacts.length - visibleCount)} more
                    </button>
                    <button
                      type="button"
                      className="pabx-show-all-btn"
                      onClick={() => setVisibleCount(filteredContacts.length)}
                    >
                      Show all ({filteredContacts.length})
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {!loading && filteredContacts.length > 12 && (
            <div className="pabx-back-top-wrap">
              <button
                type="button"
                className="pabx-back-top-btn"
                onClick={() => topAnchorRef.current?.scrollIntoView({ behavior: 'smooth' })}
              >
                <ArrowUp size={15} aria-hidden="true" />
                <span>Back to top</span>
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
