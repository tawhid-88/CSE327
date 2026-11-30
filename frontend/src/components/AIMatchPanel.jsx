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
import { submitClaim, API_HOST, API_BASE_URL } from '../services/api';
import { useAuth } from '../features/accounts';

export default function AIMatchPanel({
  selectedItem,
  onClaimSuccess,
  onOpenReport
}) {
  const auth = useAuth();
  const loggedInUser = auth?.user;

  const [answer, setAnswer] = useState('');
  const [claimantName, setClaimantName] = useState(loggedInUser?.name || loggedInUser?.username || '');
  const [claimantEmail, setClaimantEmail] = useState(loggedInUser?.email || '');
  const [claimantId, setClaimantId] = useState(loggedInUser?.student_id || loggedInUser?.student_employee_id || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  // Sync with logged-in user account loaded from database
  useEffect(() => {
    if (loggedInUser) {
      setClaimantName(loggedInUser.name || loggedInUser.username || '');
      setClaimantEmail(loggedInUser.email || '');
      setClaimantId(loggedInUser.student_id || loggedInUser.student_employee_id || '');
    }
  }, [loggedInUser]);

  const isAdmin = Boolean(auth?.isAdmin || loggedInUser?.is_admin || loggedInUser?.is_staff);

  const handleResolveItem = async () => {
    if (!selectedItem) return;
    setIsSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`${API_BASE_URL}/items/${selectedItem.id}/resolve/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ admin_username: loggedInUser?.username }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setStatusMessage({
          type: 'success',
          text: '🎉 Case Closed! Handover confirmed. Item is now marked RESOLVED.'
        });
        if (onClaimSuccess) onClaimSuccess();
      } else {
        setStatusMessage({
          type: 'error',
          text: data.error || 'Failed to resolve item. Only administrators can perform this action.'
        });
      }
    } catch (err) {
      setStatusMessage({ type: 'error', text: 'Failed to resolve item. Please check network connection.' });
    } finally {
      setIsSubmitting(false);
    }
  };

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

  const isResolved = selectedItem.status === 'RESOLVED';
  const isPending = selectedItem.status === 'CLAIM_PENDING';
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
            {isResolved
              ? 'Item Resolved & Reunited'
              : isFound
                ? 'Claim & Ownership Verification'
                : 'Lost Item Report'}
          </h2>
          <p className="claim-desk-subtitle">
            {isResolved
              ? 'This item has already been successfully verified and returned to its owner.'
              : isFound
                ? 'Answer the security challenge to verify ownership and collect this item.'
                : 'Details of the missing item reported by a fellow student or staff.'}
          </p>
        </div>
        <span className={`desk-status-badge ${isResolved ? 'badge-resolved' : isFound ? 'badge-found' : 'badge-lost'}`}>
          {isResolved ? 'Resolved' : isFound ? 'Found Item' : 'Lost Report'}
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
            <span className={`type-tag ${isResolved ? 'tag-resolved' : isFound ? 'tag-found' : 'tag-lost'}`}>
              {isResolved ? 'CASE RESOLVED' : isFound ? 'FOUND ON CAMPUS' : 'REPORTED LOST'}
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

      {/* IF RESOLVED: Show case closed notice instead of claim form */}
      {isResolved ? (
        <div className="item-resolved-notice-card" style={{
          backgroundColor: '#f0fdf4',
          border: '1px solid #bbf7d0',
          borderRadius: '14px',
          padding: '28px 20px',
          textAlign: 'center',
          margin: '18px 0',
          boxShadow: '0 2px 8px rgba(22, 163, 74, 0.06)'
        }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            backgroundColor: '#dcfce7',
            color: '#16a34a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 14px auto'
          }}>
            <CheckCircle2 size={32} />
          </div>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#166534', marginBottom: '8px' }}>
            Case Closed — Item Reunited
          </h3>
          <p style={{ fontSize: '0.9rem', color: '#15803d', lineHeight: 1.5, margin: '0 auto 16px auto', maxWidth: '380px' }}>
            This property was successfully verified and returned to its rightful owner. No further claims can be submitted for this listing.
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 16px', backgroundColor: '#ffffff', border: '1px solid #86efac', borderRadius: '20px', fontSize: '0.82rem', fontWeight: 700, color: '#166534' }}>
            <ShieldCheck size={15} /> Handed Over by Campus Security
          </div>
        </div>
      ) : isPending ? (
        <div className="item-pending-notice-card" style={{
          backgroundColor: '#fffbeb',
          border: '1px solid #fde68a',
          borderRadius: '14px',
          padding: '24px 18px',
          textAlign: 'center',
          margin: '18px 0',
          boxShadow: '0 2px 8px rgba(245, 158, 11, 0.08)'
        }}>
          <div style={{
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            backgroundColor: '#fef3c7',
            color: '#d97706',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 12px auto'
          }}>
            <AlertCircle size={28} />
          </div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#92400e', marginBottom: '6px' }}>
            Claim Pending Verification
          </h3>
          <p style={{ fontSize: '0.86rem', color: '#b45309', lineHeight: 1.5, margin: '0 auto 14px auto', maxWidth: '380px' }}>
            An ownership claim has been submitted. Physical student ID verification and item collection are currently pending at Campus Security.
          </p>

          {isAdmin ? (
            <div style={{ marginTop: '14px' }}>
              <div style={{ fontSize: '0.78rem', color: '#15803d', fontWeight: 600, marginBottom: '8px' }}>
                ✓ Logged in as Administrator / Staff
              </div>
              <button
                type="button"
                onClick={handleResolveItem}
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  padding: '11px 16px',
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '10px',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 2px 6px rgba(22, 163, 74, 0.25)'
                }}
              >
                <CheckCircle2 size={17} /> Admin Action: Confirm Handover & Resolve
              </button>
            </div>
          ) : (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 14px',
              backgroundColor: '#ffffff',
              border: '1px solid #fde68a',
              borderRadius: '10px',
              fontSize: '0.82rem',
              color: '#92400e',
              lineHeight: 1.4,
              textAlign: 'left'
            }}>
              <ShieldCheck size={18} style={{ flexShrink: 0, color: '#d97706' }} />
              <span>
                <strong>Admin Authorization Required:</strong> Only Campus Administrators or Security Staff can confirm physical handover and resolve this item.
              </span>
            </div>
          )}

          {statusMessage && (
            <div className={`claim-status-alert ${statusMessage.type}`} style={{ marginTop: '14px' }}>
              {statusMessage.type === 'success' ? (
                <CheckCircle2 size={18} className="alert-icon" />
              ) : (
                <AlertCircle size={18} className="alert-icon" />
              )}
              <div className="alert-text">{statusMessage.text}</div>
            </div>
          )}
        </div>
      ) : isFound ? (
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
            <div className="claimant-section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <User size={13} /> Claimant Contact Information
              </div>
              <span style={{ fontSize: '0.72rem', color: '#16a34a', fontWeight: 600, backgroundColor: '#dcfce7', padding: '2px 8px', borderRadius: '12px' }}>
                ✓ Synced from Database Profile
              </span>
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
                <label className="field-sublabel">Student / Employee ID #</label>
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
