import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  MapPin, 
  CalendarDays, 
  Layers, 
  UserCircle2, 
  ShieldCheck, 
  CheckCircle2, 
  XCircle, 
  ArrowRight,
  ImageOff,
  KeyRound,
  RefreshCw
} from 'lucide-react';
import { API_HOST } from '../services/api';
import { fetchItemDetailsFromDb, fetchVerificationQuestions, verifyOwnershipClaim } from './detailsApi';
import { useAuth } from '../features/accounts';
import './ItemDetails.css';

export default function ItemDetailsModal({ item, isOpen, onClose }) {
  const auth = useAuth();
  const loggedInUser = auth?.user;

  // Active Tab: 'info' (Item Details & Security) or 'claim' (AI Ownership Verification)
  const [activeTab, setActiveTab] = useState('info');

  // Full item data from database
  const [detailedItem, setDetailedItem] = useState(item);
  const [_loadingDetails, setLoadingDetails] = useState(false);

  // AI Verification State
  const [aiQuestions, setAiQuestions] = useState([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [claimantName, setClaimantName] = useState(loggedInUser?.name || loggedInUser?.username || '');
  const [claimantEmail, setClaimantEmail] = useState(loggedInUser?.email || '');
  const [claimantId, setClaimantId] = useState(loggedInUser?.student_id || loggedInUser?.student_employee_id || '');
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    if (loggedInUser) {
      setClaimantName(loggedInUser.name || loggedInUser.username || '');
      setClaimantEmail(loggedInUser.email || '');
      setClaimantId(loggedInUser.student_id || loggedInUser.student_employee_id || '');
    }
  }, [loggedInUser, isOpen]);

  // Evaluation & Verdict State
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [submittedAnswer, setSubmittedAnswer] = useState('');
  const [verdict, setVerdict] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  // Ref to track modal item ID so activeTab is NEVER reset on re-renders
  const currentModalItemIdRef = useRef(null);

  // 1. Load fresh item details directly from database when opened
  useEffect(() => {
    if (isOpen && item?.id) {
      const isNewItem = currentModalItemIdRef.current !== item.id;
      currentModalItemIdRef.current = item.id;

      if (isNewItem) {
        setDetailedItem(item);
        setActiveTab('info');
        setVerdict(null);
        setSubmittedAnswer('');
        setErrorMessage('');
      }

      setLoadingDetails(true);
      fetchItemDetailsFromDb(item.id)
        .then((data) => {
          if (data && data.id) {
            setDetailedItem(data);
          }
        })
        .catch((err) => {
          console.warn('[ItemDetailsModal] Using prop item data:', err);
        })
        .finally(() => {
          setLoadingDetails(false);
        });
    } else if (!isOpen) {
      currentModalItemIdRef.current = null;
    }
  }, [isOpen, item?.id]);

  if (!isOpen || !detailedItem) return null;

  // Determine if the founder recorded a secret verification question
  const hasSecretQuestion = Boolean(
    detailedItem.secret_verification_question && 
    detailedItem.secret_verification_question.trim().length > 0
  );

  const isLost = detailedItem.item_type === 'LOST';

  // Format date nicely
  const formatDate = (dateStr) => {
    if (!dateStr) return 'Recently';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Photo URL builder
  const photoUrl = detailedItem.photo 
    ? (typeof detailedItem.photo === 'string' && detailedItem.photo.startsWith('http') 
        ? detailedItem.photo 
        : `${API_HOST}${detailedItem.photo}`)
    : null;

  // Handle claim submission
  const handleVerifyClaim = async (e) => {
    e.preventDefault();
    if (!claimantName.trim() || !claimantEmail.trim()) {
      setErrorMessage('Please provide your name and university email address.');
      return;
    }

    if (!submittedAnswer.trim()) {
      setErrorMessage("Please answer the founder's secret verification question.");
      return;
    }

    setErrorMessage('');
    setIsVerifying(true);

    try {
      const payload = {
        claimant_name: claimantName.trim(),
        claimant_email: claimantEmail.trim(),
        claimant_id: claimantId.trim(),
        answer: submittedAnswer.trim(),
        answers: {
          [detailedItem.secret_verification_question]: submittedAnswer.trim()
        }
      };

      const result = await verifyOwnershipClaim(detailedItem.id, payload);
      setVerdict(result);
      if (result.new_item_status) {
        setDetailedItem(prev => ({ ...prev, status: result.new_item_status }));
      }
    } catch (err) {
      setErrorMessage(err.message || 'Error communicating with verification service.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="details-overlay" onClick={onClose}>
      <div className="details-modal-window" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="details-header">
          <div className="details-header-info">
            <div className="details-badge-row">
              <span className={`details-type-badge ${isLost ? 'badge-lost-tag' : 'badge-found-tag'}`}>
                {isLost ? 'Lost Item' : 'Found Item'}
              </span>
              <span className={`details-status-badge ${detailedItem.status === 'CLAIM_PENDING' ? 'status-claim-pending' : 'status-open'}`}>
                {detailedItem.status === 'CLAIM_PENDING' ? 'Claim Pending Verification' : 'Open for Claim'}
              </span>
            </div>
            <h2 className="details-title">{detailedItem.title}</h2>
          </div>

          <button type="button" className="details-close-btn" onClick={onClose} title="Close details">
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs - Only show Claim Ownership tab if founder provided a secret question */}
        {hasSecretQuestion && (
          <div className="details-tabs">
            <button 
              type="button"
              className={`details-tab-btn ${activeTab === 'info' ? 'active' : ''}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setActiveTab('info');
              }}
            >
              <ShieldCheck size={16} />
              <span>Item Details</span>
            </button>
            <button 
              type="button"
              className={`details-tab-btn ${activeTab === 'claim' ? 'active' : ''}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setActiveTab('claim');
                setErrorMessage('');
              }}
            >
              <KeyRound size={16} />
              <span>Claim Ownership</span>
            </button>
          </div>
        )}

        {/* Scrollable Content Body */}
        <div className="details-content-scroll">
          {/* Main 2-Column Overview (Photo & Specs) shown on both tabs so item context is never lost */}
          <div className="details-overview-grid">
            {/* Photo Preview Container */}
            <div className="details-photo-wrapper">
              {photoUrl ? (
                <img src={photoUrl} alt={detailedItem.title} className="details-photo-img" />
              ) : (
                <div className="details-photo-placeholder">
                  <ImageOff size={40} />
                  <span>No Photo Attached</span>
                </div>
              )}
              <div className="photo-badge-overlay">
                {isLost ? 'Reported Lost' : 'Logged by Finder'}
              </div>
            </div>

            {/* Key Specifications Grid */}
            <div className="details-specs-grid">
              <div className="spec-card">
                <div className="spec-icon-box spec-icon-location">
                  <MapPin size={20} strokeWidth={2.2} />
                </div>
                <div className="spec-info-col">
                  <span className="spec-label">Location</span>
                  <p className="spec-value" title={detailedItem.location}>{detailedItem.location || 'Campus'}</p>
                </div>
              </div>

              <div className="spec-card">
                <div className="spec-icon-box spec-icon-date">
                  <CalendarDays size={20} strokeWidth={2.2} />
                </div>
                <div className="spec-info-col">
                  <span className="spec-label">Date Reported</span>
                  <p className="spec-value">{formatDate(detailedItem.date_lost_or_found)}</p>
                </div>
              </div>

              <div className="spec-card">
                <div className="spec-icon-box spec-icon-category">
                  <Layers size={20} strokeWidth={2.2} />
                </div>
                <div className="spec-info-col">
                  <span className="spec-label">Category</span>
                  <p className="spec-value">{detailedItem.category_display || detailedItem.category || 'General'}</p>
                </div>
              </div>

              <div className="spec-card">
                <div className="spec-icon-box spec-icon-reporter">
                  <UserCircle2 size={20} strokeWidth={2.2} />
                </div>
                <div className="spec-info-col">
                  <span className="spec-label">Reported By</span>
                  <p className="spec-value">
                    {detailedItem.masked_reporter_name || detailedItem.reported_by_name || 'Campus Student'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* TAB 1: ITEM INFORMATION & SPECIFICATIONS */}
          {activeTab === 'info' && (
            <>
              {/* Description Card */}
              <div className="details-desc-card">
                <h4>Public Description</h4>
                <p>
                  {detailedItem.description || 'No additional public description provided.'}
                </p>
              </div>


              {/* Claim CTA or Resolved Notice */}
              {detailedItem.status === 'RESOLVED' ? (
                <div className="details-claim-cta" style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0' }}>
                  <div className="cta-text">
                    <h4 style={{ color: '#166534', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <CheckCircle2 size={18} color="#16a34a" /> Case Resolved & Handed Over
                    </h4>
                    <p style={{ color: '#15803d' }}>
                      This item was already matched and returned to its verified owner. No further claims can be submitted.
                    </p>
                  </div>
                </div>
              ) : detailedItem.item_type === 'FOUND' ? (
                <div className="details-claim-cta">
                  <div className="cta-text">
                    <h4>Is this your missing item?</h4>
                    <p>Answer dynamic AI verification questions to confirm your ownership and claim this product.</p>
                  </div>
                  <button className="btn-cta-claim" onClick={handleSwitchToClaim}>
                    <span>Claim Ownership </span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              ) : null}
            </>
          )}

          {/* TAB 2: CLAIM OWNERSHIP (Only accessible if founder provided a secret question) */}
          {hasSecretQuestion && activeTab === 'claim' && (
            <div className="claim-challenge-container">
              {/* Verifying Loading State */}
              {isVerifying ? (
                <div className="claim-verifying-state">
                  <div className="verifying-spinner-box">
                    <RefreshCw size={30} className="spin-icon" />
                  </div>
                  <div className="verifying-text">
                    <h4>Verifying Your Answer...</h4>
                    <p>Checking your answer against the founder's confidential verification record.</p>
                  </div>
                  <div className="verifying-progress-bar">
                    <div className="verifying-progress-fill"></div>
                  </div>
                </div>
              ) : verdict ? (
                /* VERDICT RESULTS VIEW */
                <div className={`verdict-banner-container ${verdict.is_correct ? 'verdict-verified' : 'verdict-rejected'}`}>
                  <div className="verdict-top-row">
                    <div className="verdict-icon-title">
                      <div className="verdict-icon-large">
                        {verdict.is_correct ? (
                          <CheckCircle2 size={26} />
                        ) : (
                          <XCircle size={26} />
                        )}
                      </div>
                      <div>
                        <h3>
                          {verdict.is_correct ? 'Answer Correct!' : 'Answer Incorrect'}
                        </h3>
                        <span className="verdict-claim-tag">
                          {verdict.is_correct 
                            ? 'Status: Pending Collection' 
                            : 'Verification Failed · Access Denied'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Verdict Message Text */}
                  <div className="verdict-message-box">
                    {verdict.verdict_message}
                  </div>

                  {/* Actions after verdict */}
                  <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                    {!verdict.is_correct && (
                      <button 
                        type="button"
                        className="btn-secondary"
                        onClick={() => {
                          setVerdict(null);
                        }}
                      >
                        Try Answering Again
                      </button>
                    )}
                    <button type="button" className="btn-primary-action" onClick={onClose}>
                      Done & Close
                    </button>
                  </div>
                </div>
              ) : (
                /* QUESTIONNAIRE FORM VIEW */
                <form onSubmit={handleVerifyClaim} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {errorMessage && (
                    <div style={{ 
                      padding: '0.75rem 1rem', 
                      background: 'rgba(239, 68, 68, 0.15)', 
                      border: '1px solid rgba(239, 68, 68, 0.3)', 
                      borderRadius: '8px', 
                      color: '#f87171',
                      fontSize: '0.85rem'
                    }}>
                      {errorMessage}
                    </div>
                  )}

                  {/* Claimant Profile Info */}
                  <div className="claimant-profile-grid">
                    <div className="form-field-group">
                      <label>Full Name *</label>
                      <input 
                        type="text" 
                        placeholder="e.g. Rahim Chowdhury"
                        value={claimantName}
                        onChange={(e) => setClaimantName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-field-group">
                      <label>University Email *</label>
                      <input 
                        type="email" 
                        placeholder="e.g. student@university.edu"
                        value={claimantEmail}
                        onChange={(e) => setClaimantEmail(e.target.value)}
                        required
                      />
                    </div>

                    <div className="form-field-group">
                      <label>Student ID (Optional)</label>
                      <input 
                        type="text" 
                        placeholder="e.g. 2410992"
                        value={claimantId}
                        onChange={(e) => setClaimantId(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Secret Verification Question Box */}
                  <div className="claim-question-block">
                    <div className="founder-question-card">
                      <p className="clean-question-text">
                        {detailedItem.secret_verification_question}
                      </p>
                      <textarea 
                        className="claim-answer-textarea"
                        placeholder="Your answer..."
                        value={submittedAnswer}
                        onChange={(e) => setSubmittedAnswer(e.target.value)}
                        rows={2}
                        required
                      />
                    </div>
                  </div>

                  {/* Submit Button */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                    <button type="button" className="btn-secondary" onClick={() => setActiveTab('info')}>
                      Back to Overview
                    </button>
                    <button 
                      type="submit" 
                      className="btn-primary-action"
                      disabled={isVerifying || !submittedAnswer.trim()}
                    >
                      <CheckCircle2 size={16} />
                      <span>Submit Verification Answer</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        {/* Footer Bar */}
        <div className="details-footer-bar">
          <div className="footer-notice">
            <ShieldCheck size={13} />
            <span>CampusConnect Security Shield Active · Verified against University Database</span>
          </div>

          <div className="footer-btn-group">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Close Details
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
