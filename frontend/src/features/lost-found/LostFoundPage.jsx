import React, { useState, useEffect } from 'react';
import { AppShell } from '../shell';
import ItemCard from '../../components/ItemCard';
import AIMatchPanel from '../../components/AIMatchPanel';
import ReportModal from '../../components/ReportModal';
import TeammateDetailsModal from '../../components/TeammateDetailsModal';
import { fetchItems, fetchFeaturedMatch, fetchItemMatches } from '../../services/api';
import { Search, RefreshCw } from 'lucide-react';
import '../../App.css';

export default function LostFoundPage() {
  const [activeNav, setActiveNav] = useState('Lost & Found');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL'); // ALL, LOST, FOUND

  // Single selected item state
  const [selectedItem, setSelectedItem] = useState(null);

  // Modals
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportModalType, setReportModalType] = useState('LOST');
  
  // Teammate details modal
  const [detailsModalItem, setDetailsModalItem] = useState(null);

  // Load items (Option B: active listings by default, or resolved archive)
  const loadData = async (filterOverride) => {
    setLoading(true);
    try {
      const currentFilter = filterOverride !== undefined ? filterOverride : activeFilter;
      const filterParams = {};
      if (currentFilter === 'CLAIMED') {
        filterParams.status = 'CLAIMED';
      }
      const allItems = await fetchItems(filterParams);
      setItems(allItems);
    } catch (err) {
      console.error('Error loading data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Select single item (toggle if clicking same item)
  const handleSelectItem = (item) => {
    if (selectedItem?.id === item.id) {
      setSelectedItem(null);
    } else {
      setSelectedItem(item);
    }
  };

  // Open report modal
  const handleOpenReport = (type) => {
    setReportModalType(type);
    setReportModalOpen(true);
  };

  const handleItemCreated = (newItem) => {
    setItems(prev => [newItem, ...prev]);
    setSelectedItem(newItem);
  };

  // Filter items
  const filteredItems = items.filter(item => {
    if (activeFilter === 'MY_ITEMS') {
      // Show items reported in current session or matching student profile
      const isMine = item.reported_by_name?.toLowerCase().includes('tawhid') || 
                     item.reported_by_name?.toLowerCase().includes('student') ||
                     item.id >= 10;
      return isMine;
    }
    if (activeFilter === 'CLAIMED') {
      return item.status === 'CLAIM_PENDING' || item.status === 'RESOLVED';
    }
    const matchesFilter = activeFilter === 'ALL' || item.item_type === activeFilter;
    const matchesSearch = !searchQuery || 
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.color && item.color.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesFilter && matchesSearch;
  });

  const myItemsCount = items.filter(item => 
    item.reported_by_name?.toLowerCase().includes('tawhid') || 
    item.reported_by_name?.toLowerCase().includes('student') ||
    item.id >= 10
  ).length;

  return (
    <AppShell>
      <div className="lost-found-shell-container" style={{ width: '100%', height: '100%', overflowY: 'auto' }}>
        {/* Main Content Area */}
        <main className="main-content" style={{ width: '100%', minHeight: '100%' }}>
        {/* Top Header */}
        <header className="page-header">
          <div className="header-titles">
            <h1 className="header-title">Lost & Found Portal</h1>
            <p className="header-subtitle">
              Intelligent campus property recovery with AI similarity matching & anti-fraud verification.
            </p>
          </div>

          <div className="header-action-buttons">
            <button 
              className="btn-outline-report"
              onClick={() => handleOpenReport('LOST')}
              title="Post an item you lost on campus"
            >
              + Report lost item
            </button>
            <button 
              className="btn-solid-report"
              onClick={() => handleOpenReport('FOUND')}
              title="Turn in or post an item you found"
            >
              + Report found item
            </button>
          </div>
        </header>

        {/* Practical 3-Step Guide Banner */}
        <div className="how-it-works-banner">
          <div 
            className={`how-step ${activeFilter === 'FOUND' ? 'active-step' : ''}`}
            onClick={() => setActiveFilter('FOUND')}
          >
            <div className="how-step-num">1</div>
            <div className="how-step-content">
              <strong>1. Search Found Feed</strong>
              <span>Check if someone or Campus Security already turned it in</span>
            </div>
          </div>
          <div className="how-step-divider">→</div>
          <div 
            className="how-step"
            onClick={() => handleOpenReport('LOST')}
          >
            <div className="how-step-num">2</div>
            <div className="how-step-content">
              <strong>2. Report If Missing</strong>
              <span>Post your item so AI continuously matches incoming posts</span>
            </div>
          </div>
          <div className="how-step-divider">→</div>
          <div className="how-step">
            <div className="how-step-num">3</div>
            <div className="how-step-content">
              <strong>3. Verify & Reclaim</strong>
              <span>Answer the secret ownership challenge to collect safely</span>
            </div>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="toolbar-section">
          <div className="search-bar">
            <Search size={17} className="search-icon" />
            <input 
              type="text" 
              placeholder="Search by title, location (e.g. Library, SAC), or color..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button 
                className="clear-search-btn"
                onClick={() => setSearchQuery('')}
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="filter-chips">
            <button 
              className={`filter-chip ${activeFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => { setActiveFilter('ALL'); if (activeFilter === 'CLAIMED') loadData('ALL'); }}
            >
              All Active ({items.filter(i => i.status !== 'RESOLVED').length})
            </button>
            <button 
              className={`filter-chip ${activeFilter === 'FOUND' ? 'active' : ''}`}
              onClick={() => { setActiveFilter('FOUND'); if (activeFilter === 'CLAIMED') loadData('FOUND'); }}
            >
              Found Items
            </button>
            <button 
              className={`filter-chip ${activeFilter === 'LOST' ? 'active' : ''}`}
              onClick={() => { setActiveFilter('LOST'); if (activeFilter === 'CLAIMED') loadData('LOST'); }}
            >
              Lost Reports
            </button>
            <button 
              className={`filter-chip ${activeFilter === 'MY_ITEMS' ? 'active' : ''}`}
              onClick={() => { setActiveFilter('MY_ITEMS'); if (activeFilter === 'CLAIMED') loadData('MY_ITEMS'); }}
            >
              My Reports ({myItemsCount})
            </button>
            <button 
              className={`filter-chip ${activeFilter === 'CLAIMED' ? 'active claimed-chip' : 'claimed-chip'}`}
              onClick={() => { setActiveFilter('CLAIMED'); loadData('CLAIMED'); }}
              title="View all claimed and reunited items"
            >
              Recently Claimed
            </button>
            <button 
              className="refresh-btn" 
              onClick={() => loadData()} 
              title="Refresh listings from database"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </div>

        {/* 2-Column Main Workspace */}
        <div className="workspace-grid">
          {/* Left Column: Recent Listings */}
          <section className="listings-column">
            <div className="section-title-row">
              <h2 className="section-heading">Recent listings</h2>
              <span className="section-caption">Click any item to view details or claim</span>
            </div>

            {loading ? (
              <div className="loading-state">
                <RefreshCw size={24} className="spin-icon" />
                <span>Loading campus listings...</span>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="empty-state">
                <p>No listings found matching your search.</p>
              </div>
            ) : (
              <div className="cards-grid">
                {filteredItems.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    isSelected={selectedItem?.id === item.id}
                    onSelect={handleSelectItem}
                    onOpenDetails={(itemToView) => setDetailsModalItem(itemToView)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Right Column: Claim & Verification Desk */}
          <section className="match-column">
            <AIMatchPanel
              selectedItem={selectedItem}
              onOpenReport={handleOpenReport}
              onClaimSuccess={() => {
                loadData();
                setSelectedItem(null);
              }}
            />
          </section>
        </div>
      </main>

      {/* Report Modal */}
      <ReportModal
        isOpen={reportModalOpen}
        initialType={reportModalType}
        existingItems={items}
        onSelectFoundItem={handleSelectItem}
        onClose={() => setReportModalOpen(false)}
        onItemCreated={handleItemCreated}
      />

      {/* Teammate Item Details Modal */}
      <TeammateDetailsModal
        isOpen={!!detailsModalItem}
        item={detailsModalItem}
        onClose={() => setDetailsModalItem(null)}
      />
      </div>
    </AppShell>
  );
}
