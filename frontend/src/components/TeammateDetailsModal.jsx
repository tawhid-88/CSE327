import React from 'react';
import { X, Calendar, MapPin, Tag, User, Shield, Info } from 'lucide-react';
import { API_HOST } from '../services/api';

export default function TeammateDetailsModal({ item, isOpen, onClose }) {
  if (!isOpen || !item) return null;

  const isLost = item.item_type === 'LOST';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-container details-modal" onClick={(e) => e.stopPropagation()}>
        {/* Teammate Integration Banner */}
        <div className="teammate-notice-banner">
          <Info size={16} />
          <span>
            <strong>Teammate Module Hook:</strong> Item Details view. Ready to plug in your teammate's custom view component or sub-page.
          </span>
        </div>

        {/* Modal Header */}
        <div className="modal-header">
          <div className="title-with-badge">
            <span className={`status-badge ${isLost ? 'badge-lost' : 'badge-found'}`}>
              {isLost ? 'Lost Item' : 'Found Item'}
            </span>
            <h3 className="modal-title" style={{ marginTop: '4px' }}>{item.title}</h3>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="details-body">
          <div className="details-photo-box">
            {item.photo ? (
              <img 
                src={typeof item.photo === 'string' && item.photo.startsWith('http') ? item.photo : `${API_HOST}${item.photo}`} 
                alt={item.title} 
                className="details-img" 
              />
            ) : (
              <div className="photo-placeholder-text">PHOTO</div>
            )}
          </div>

          <div className="details-meta-grid">
            <div className="meta-item">
              <MapPin size={16} className="meta-icon" />
              <div>
                <span className="meta-label">Location</span>
                <p className="meta-value">{item.location}</p>
              </div>
            </div>

            <div className="meta-item">
              <Calendar size={16} className="meta-icon" />
              <div>
                <span className="meta-label">Date Reported</span>
                <p className="meta-value">{item.date_lost_or_found}</p>
              </div>
            </div>

            <div className="meta-item">
              <Tag size={16} className="meta-icon" />
              <div>
                <span className="meta-label">Category</span>
                <p className="meta-value">{item.category || 'General'}</p>
              </div>
            </div>

            <div className="meta-item">
              <User size={16} className="meta-icon" />
              <div>
                <span className="meta-label">Reported By</span>
                <p className="meta-value">{item.reported_by_name || 'University Member'}</p>
              </div>
            </div>
          </div>

          <div className="details-description-box">
            <h4>Description</h4>
            <p>{item.description || 'No additional description provided.'}</p>
          </div>

          {item.secret_verification_question && (
            <div className="details-verification-box">
              <Shield size={16} className="shield-icon" />
              <div>
                <strong>Active Verification Prompt:</strong>
                <p>{item.secret_verification_question}</p>
              </div>
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button className="btn-primary" onClick={onClose}>
            Close Details
          </button>
        </div>
      </div>
    </div>
  );
}
