import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  HelpCircle, 
  MapPin, 
  Calendar, 
  Tag, 
  User, 
  FileText,
  Lock,
  ArrowRight
} from 'lucide-react';
import { submitClaim, API_HOST } from '../services/api';

export default function AIMatchPanel({ 
  selectedItem,
  onClaimSuccess,
  onOpenReport
}) {
  const [answer, setAnswer] = useState('');
  const [claimantName, setClaimantName] = useState('Tawhid Hasan');
  const [claimantEmail, setClaimantEmail] = useState('tawhid@university.edu');
  const [claimantId, setClaimantId] = useState('2413054042');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  // Reset form status when selected item changes
  useEffect(() => {
    setAnswer('');
    setStatusMessage(null);
  }, [selectedItem?.id]);

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!answer.trim()) {
      setStatusMessage({ type: 'error', text: 'Please enter your verification answer before submitting.' });
      return;
    }

    if (!selectedItem || selectedItem.item_type !== 'FOUND') {
      setStatusMessage({ type: 'error', text: 'Please select a valid found item to claim.' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const payload = {
        item: selectedItem.id,
        claimant_name: claimantName,
        claimant_email: claimantEmail,
        claimant_id: claimantId,
        submitted_answer: answer.trim(),
        match_score: 100,
      };

      const claimRes = await submitClaim(payload);
      if (claimRes?.is_resolved) {
        setStatusMessage({
          type: 'success',
          text: '🎉 Ownership Verified! Your challenge answer matched the record. The item is marked RESOLVED and ready for pickup at Campus Security Desk.'
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: '✅ Claim request submitted! Campus Security will verify your student ID and details before handover.'
        });
      }
      setAnswer('');
      if (onClaimSuccess) onClaimSuccess();
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Failed to submit claim. Please try again.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // 1. Empty State: No item selected
  if (!selectedItem) {
    return (
      <div className="claim-desk-card empty-desk">
        <div className="empty-desk-icon-box">
          <ShieldCheck size={38} className="shield-hero-icon" />
        </div>
        <h3 className="empty-desk-title">Campus Claim & Verification Desk</h3>
        <p className="empty-desk-subtitle">
          Select any item from the campus listings on the left to view details or start the recovery process:
        </p>

        <div className="desk-guide-cards">
          <div className="desk-guide-item" onClick={() => onOpenReport && onOpenReport('FOUND')}>
            <div className="guide-dot green-dot"></div>
            <div className="guide-text">
              <strong>Found an item?</strong>
              <span>Turn it in so the rightful owner can verify and claim it.</span>
            </div>
          </div>
          <div className="desk-guide-item" onClick={() => onOpenReport && onOpenReport('LOST')}>
            <div className="guide-dot red-dot"></div>
            <div className="guide-text">
              <strong>Lost an item?</strong>
              <span>Post a lost report so security and finders can connect with you.</span>
            </div>
          </div>
        </div>

        <div className="empty-desk-cta-row">
          <button 
            className="desk-action-btn btn-lost" 
            onClick={() => onOpenReport && onOpenReport('LOST')}
          >
            + Report Lost Item
          </button>
          <button 
            className="desk-action-btn btn-found" 
            onClick={() => onOpenReport && onOpenReport('FOUND')}
          >
            + Report Found Item
          </button>
        </div>
      </div>
    );
  }

  const isFound = selectedItem.item_type === 'FOUND';
  const photoUrl = selectedItem.photo 
    ? (typeof selectedItem.photo === 'string' && selectedItem.photo.startsWith('http') 
        ? selectedItem.photo 
        : `${API_HOST}${selectedItem.photo}`)
    : null;

  return (
    <div className="claim-desk-card">
      {/* Top Header */}
      <div className="claim-desk-header">
        <div>
          <div className="desk-eyebrow">
            <ShieldCheck size={14} className="eyebrow-icon" />
            <span>CAMPUS VERIFICATION DESK</span>
          </div>
          <h2 className="claim-desk-title">
            {isFound ? 'Claim & Ownership Verification' : 'Lost Item Report'}
          </h2>
          <p className="claim-desk-subtitle">
            {isFound 
              ? 'Answer the security challenge to verify ownership and collect this item.' 
              : 'Details of the missing item reported by a fellow student or staff.'}
          </p>
        </div>
        <span className={`desk-status-badge ${isFound ? 'badge-found' : 'badge-lost'}`}>
          {isFound ? 'Found Item' : 'Lost Report'}
        </span>
      </div>

      {/* Selected Item Summary Card */}
      <div className="selected-item-summary">
        <div className="summary-thumb-box">
          {photoUrl ? (
            <img src={photoUrl} alt={selectedItem.title} className="summary-img" />
          ) : (
            <div className="summary-thumb-placeholder">
              {selectedItem.category?.[0] || 'I'}
            </div>
          )}
        </div>

        <div className="summary-details">
          <div className="summary-badge-line">
            <span className={`type-tag ${isFound ? 'tag-found' : 'tag-lost'}`}>
              {isFound ? 'FOUND ON CAMPUS' : 'REPORTED LOST'}
            </span>
            {selectedItem.category && (
              <span className="category-tag">
                <Tag size={11} /> {selectedItem.category.replace('_', ' ')}
              </span>
            )}
          </div>

          <h3 className="summary-title">{selectedItem.title}</h3>

          <div className="summary-meta-grid">
            <span className="meta-pill">
              <MapPin size={12} /> {selectedItem.location}
            </span>
            <span className="meta-pill">
              <Calendar size={12} /> {formatDate(selectedItem.date_lost_or_found)}
            </span>
            {selectedItem.color && (
              <span className="meta-pill">
                🎨 {selectedItem.color}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Item Description (if any) */}
      {selectedItem.description && (
        <div className="item-description-card">
          <div className="desc-heading">
            <FileText size={13} /> Description Notes
          </div>
          <p className="desc-body">{selectedItem.description}</p>
        </div>
      )}

      {/* IF FOUND ITEM: Direct Ownership Claim Form */}
      {isFound ? (
        <form className="claim-form-section" onSubmit={handleSubmitClaim}>
          {/* Challenge Box */}
          <div className="security-challenge-box">
            <div className="challenge-top-row">
              <div className="challenge-title-group">
                <Lock size={15} className="lock-icon" />
                <strong>Ownership Verification Challenge</strong>
              </div>
              <span className="anti-fraud-pill">Anti-Fraud Check</span>
            </div>
            <p className="challenge-question-text">
              "{selectedItem.secret_verification_question || 'Describe distinguishing marks, serial numbers, cards, or contents to prove ownership'}"
            </p>
            <span className="challenge-instruction">
              Only the rightful owner should know these details. Security will verify this answer upon collection.
            </span>
          </div>

          {/* Answer Input */}
          <div className="claim-field-group">
            <label className="field-label">
              Your Verification Answer <span className="required-star">*</span>
            </label>
            <textarea
              className="challenge-answer-textarea"
              rows={3}
              placeholder="e.g. It contains an NSU student ID card, a black gym pass, and has a small scratch near the top corner..."
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          {/* Claimant Contact Information */}
          <div className="claimant-info-section">
            <div className="claimant-section-title">
              <User size={13} /> Claimant Contact Information
            </div>
            
            <div className="claimant-two-col">
              <div className="claim-field-group">
                <label className="field-sublabel">Your Full Name</label>
                <input 
                  type="text" 
                  className="claim-input"
                  value={claimantName} 
                  onChange={(e) => setClaimantName(e.target.value)} 
                  required
                />
              </div>

              <div className="claim-field-group">
                <label className="field-sublabel">Student ID #</label>
                <input 
                  type="text" 
                  className="claim-input"
                  value={claimantId} 
                  onChange={(e) => setClaimantId(e.target.value)} 
                  placeholder="e.g. 2413054042"
                />
              </div>
            </div>

            <div className="claim-field-group" style={{ marginTop: 8 }}>
              <label className="field-sublabel">University Email</label>
              <input 
                type="email" 
                className="claim-input"
                value={claimantEmail} 
                onChange={(e) => setClaimantEmail(e.target.value)} 
                required
              />
            </div>
          </div>

          {/* Feedback Verdict Alert */}
          {statusMessage && (
            <div className={`claim-status-alert ${statusMessage.type}`}>
              {statusMessage.type === 'success' ? (
                <CheckCircle2 size={18} className="alert-icon" />
              ) : (
                <AlertCircle size={18} className="alert-icon" />
              )}
              <div className="alert-text">{statusMessage.text}</div>
            </div>
          )}

          {/* Submit CTA */}
          <button 
            type="submit" 
            className="btn-submit-claim-desk"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <RefreshCw size={17} className="spin-icon" />
                <span>Verifying Claim...</span>
              </>
            ) : (
              <>
                <ShieldCheck size={18} />
                <span>Submit Ownership Claim</span>
              </>
            )}
          </button>
        </form>
      ) : (
        /* IF LOST ITEM: Guidance Box */
        <div className="lost-guidance-card">
          <div className="guidance-header-row">
            <User size={16} />
            <span>Reported by: <strong>{selectedItem.reported_by_name || 'Student'}</strong></span>
          </div>
          <p className="guidance-body">
            If you have found or turned in this item, please bring it to the <strong>Campus Security Front Desk</strong> or click below to submit a found report.
          </p>
          <button 
            className="btn-i-found-this"
            onClick={() => onOpenReport && onOpenReport('FOUND')}
          >
            + I Found This Item
          </button>
        </div>
      )}
    </div>
  );
}
