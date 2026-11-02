import React from 'react';
import { ExternalLink, CheckCircle } from 'lucide-react';
import { API_HOST } from '../services/api';

export default function ItemCard({ 
  item, 
  isSelected = false, 
  onSelect, 
  onOpenDetails,
  onCheckMatches
}) {
  const isLost = item.item_type === 'LOST';

  // Format date nicely (e.g. 11 Oct)
  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    } catch {
      return dateStr;
    }
  };

  const handleCardClick = (e) => {
    e.stopPropagation();
    if (onSelect) onSelect(item);
  };

  const handleDetailsClick = (e) => {
    e.stopPropagation();
    if (onOpenDetails) onOpenDetails(item);
  };

  return (
    <div 
      className={`listing-card ${isSelected ? 'selected' : ''}`}
      onClick={handleCardClick}
      title="Click to select & check AI matches"
    >
      {/* Top Badge & Teammate Details Hook */}
      <div className="card-top-bar">
        <div className="badge-group">
          <span className={`status-badge ${isLost ? 'badge-lost' : 'badge-found'}`}>
            {isLost ? 'Lost' : 'Found'}
          </span>
          {item.status === 'CLAIM_PENDING' && (
            <span className="status-badge badge-pending">Claim Pending</span>
          )}
          {item.status === 'RESOLVED' && (
            <span className="status-badge badge-resolved">Resolved</span>
          )}
        </div>

        <button 
          className="details-link-btn" 
          onClick={handleDetailsClick}
          title="View full item details & verify with AI"
        >
          <span>Details</span>
          <ExternalLink size={13} />
        </button>
      </div>

      {/* Photo Preview Container */}
      <div className="card-photo-box">
        {item.photo ? (
          <img 
            src={typeof item.photo === 'string' && item.photo.startsWith('http') ? item.photo : `${API_HOST}${item.photo}`} 
            alt={item.title} 
            className="card-img" 
          />
        ) : (
          <div className="photo-placeholder-text">PHOTO</div>
        )}
      </div>

      {/* Card Info */}
      <div className="card-info">
        <h3 className="card-title">{item.title}</h3>
        <p className="card-meta">
          📍 {item.location} · 📅 {formatDate(item.date_lost_or_found)}
        </p>
      </div>

      {/* Direct Action Button */}
      <div className="card-footer-action">
        <button 
          className={`card-cta-btn ${isLost ? 'cta-lost' : 'cta-found'}`}
          onClick={(e) => {
            e.stopPropagation();
            if (isLost) {
              if (onOpenDetails) onOpenDetails(item);
            } else {
              handleCardClick(e);
            }
          }}
        >
          {isLost ? 'View Details' : 'Claim This Item'}
        </button>
      </div>

      {isSelected && (
        <div className="selected-indicator">
          <CheckCircle size={14} /> Active Selection
        </div>
      )}
    </div>
  );
}
