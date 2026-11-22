import React, { useState, useEffect } from 'react';
import { 
  X, 
  MapPin, 
  CalendarDays, 
  Layers, 
  UserCircle2, 
  ShieldCheck, 
  Sparkles, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  RefreshCw, 
  ArrowRight,
  ImageOff
} from 'lucide-react';
import { API_HOST } from '../services/api';
import { fetchItemDetailsFromDb, generateAIQuestions, verifyOwnershipClaim } from './detailsApi';
import { useAuth } from '../features/accounts';
import './ItemDetails.css';

export default function ItemDetailsModal({ item, isOpen, onClose }) {
  const auth = useAuth();
  const loggedInUser = auth?.user;

  // Active Tab: 'info' (Item Details & Security) or 'claim' (AI Ownership Verification)
  const [activeTab, setActiveTab] = useState('info');

  // Loaded full item data from database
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
  const [verdict, setVerdict] = useState(null);
  const [evaluationError, setEvaluationError] = useState('');

  // 1. Load fresh item details directly from database when opened
  useEffect(() => {
    if (isOpen && item?.id) {
      setDetailedItem(item);
      setActiveTab('info');
      setVerdict(null);
      setAnswers({});
      setEvaluationError('');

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
    }
  }, [isOpen, item]);

  // 2. Fetch AI questions when switching to the claim tab if not already loaded
  const handleSwitchToClaim = async () => {
    setActiveTab('claim');
    if (aiQuestions.length === 0 && !verdict) {
      loadQuestions();
    }
  };

  const loadQuestions = async () => {
    setLoadingQuestions(true);
    setEvaluationError('');
    try {
      const res = await generateAIQuestions(detailedItem.id);
      if (res && res.questions) {
        setAiQuestions(res.questions);
        // Initialize answer keys
        const initialAnswers = {};
        res.questions.forEach((q, idx) => {
          initialAnswers[`question_${idx + 1}`] = '';
        });
        setAnswers(initialAnswers);
      }
    } catch (err) {
      console.error('Failed to load questions:', err);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleAnswerChange = (key, value) => {
    setAnswers(prev => ({ ...prev, [key]: value }));
  };

  // 3. Submit answers to AI verification engine
  const handleVerifyClaim = async (e) => {
    e.preventDefault();
    if (!claimantName.trim() || !claimantEmail.trim()) {
      setEvaluationError('Please provide your name and university email address.');
      return;
    }

    // The question given by the founder is mandatory; others are optional
    const hasFounderChallenge = Boolean(detailedItem.secret_verification_question);
    if (hasFounderChallenge) {
      const mandatoryAnswer = answers['question_1']?.trim();
      if (!mandatoryAnswer) {
        setEvaluationError('Please answer the mandatory question (Question 1) from the founder.');
        return;
      }
    } else {
      const answeredCount = Object.values(answers).filter(a => a.trim().length > 0).length;
      if (answeredCount === 0) {
        setEvaluationError('Please answer at least one verification question to verify ownership.');
        return;
      }
    }

    setEvaluationError('');
    setIsEvaluating(true);

    try {
      // Formatted payload
      const questionsWithAnswers = {};
      aiQuestions.forEach((q, idx) => {
        questionsWithAnswers[q] = answers[`question_${idx + 1}`]?.trim() || '';
      });

      const payload = {
        claimant_name: claimantName.trim(),
        claimant_email: claimantEmail.trim(),
        claimant_id: claimantId.trim(),
        answers: questionsWithAnswers
      };

      const result = await verifyOwnershipClaim(detailedItem.id, payload);
      setVerdict(result);
      if (result.new_item_status) {
        setDetailedItem(prev => ({ ...prev, status: result.new_item_status }));
      }
    } catch (err) {
      setEvaluationError(err.message || 'Error communicating with AI verification service.');
    } finally {
      setIsEvaluating(false);
    }
  };

  if (!isOpen || !detailedItem) return null;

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

          <button className="details-close-btn" onClick={onClose} title="Close details">
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="details-tabs">
          <button 
            className={`details-tab-btn ${activeTab === 'info' ? 'active' : ''}`}
            onClick={() => setActiveTab('info')}
          >
            <ShieldCheck size={16} />
            <span>Item Details</span>
          </button>
          <button 
            className={`details-tab-btn ${activeTab === 'claim' ? 'active' : ''}`}
            onClick={handleSwitchToClaim}
          >
            <Sparkles size={16} />
            <span>Claim Ownership</span>
            <span className="tab-ai-pill">Gemini AI</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="details-content-scroll">
          {/* TAB 1: ITEM INFORMATION & SECURITY */}
          {activeTab === 'info' && (
            <>
              {/* Main 2-Column Overview (Photo & Specs) */}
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

          {/* TAB 2: AI OWNERSHIP CLAIM & VERIFICATION */}
          {activeTab === 'claim' && (
            <div className="ai-challenge-container">
              {/* If Currently Evaluating */}
              {isEvaluating ? (
                <div className="ai-analyzing-state">
                  <div className="analyzing-brain-pulse">
                    <Sparkles size={36} />
                  </div>
                  <div className="analyzing-text">
                    <h4>Gemini AI Analyzing Ownership Answers...</h4>
                    <p>Evaluating answers against confidential database records & identifying characteristics.</p>
                  </div>
                  <div className="analyzing-progress-bar">
                    <div className="analyzing-progress-fill"></div>
                  </div>
                </div>
              ) : verdict ? (
                /* VERDICT RESULTS VIEW */
                <div className={`verdict-banner-container verdict-${verdict.verdict_status?.toLowerCase() || 'needs_review'}`}>
                  <div className="verdict-top-row">
                    <div className="verdict-icon-title">
                      <div className="verdict-icon-large">
                        {verdict.verdict_status === 'VERIFIED' ? (
                          <CheckCircle2 size={26} />
                        ) : verdict.verdict_status === 'REJECTED' ? (
                          <XCircle size={26} />
                        ) : (
                          <AlertTriangle size={26} />
                        )}
                      </div>
                      <div>
                        <h3>
                          {verdict.verdict_status === 'VERIFIED' && 'Ownership Verified!'}
                          {verdict.verdict_status === 'REJECTED' && 'Ownership Could Not Be Verified'}
                          {verdict.verdict_status === 'NEEDS_REVIEW' && 'Partial Match — Needs Review'}
                        </h3>
                        <span className="verdict-claim-tag">
                          Claim Ticket #{verdict.claim_id || 'LF-104'} · Analyzed by Gemini AI
                        </span>
                      </div>
                    </div>

                    <div className="verdict-score-pill">
                      <span>Match Confidence:</span>
                      <span className="score-number">{verdict.confidence_score}%</span>
                    </div>
                  </div>

                  {/* Verdict Message Text */}
                  <div className="verdict-message-box">
                    {verdict.verdict_message}
                  </div>

                  {/* Criteria Summary */}
                  {verdict.matched_criteria && verdict.matched_criteria.length > 0 && (
                    <div className="verdict-criteria-list">
                      {verdict.matched_criteria.map((c, i) => (
                        <div key={i} className="criteria-item matched">
                          <CheckCircle2 size={14} />
                          <span>{c}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {verdict.missing_criteria && verdict.missing_criteria.length > 0 && (
                    <div className="verdict-criteria-list">
                      {verdict.missing_criteria.map((c, i) => (
                        <div key={i} className="criteria-item missing">
                          <XCircle size={14} />
                          <span>{c}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Actions after verdict */}
                  <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                    {verdict.verdict_status !== 'VERIFIED' && (
                      <button 
                        className="btn-secondary"
                        onClick={() => {
                          setVerdict(null);
                        }}
                      >
                        Try Answering Again
                      </button>
                    )}
                    <button className="btn-primary-action" onClick={onClose}>
                      Done & Close
                    </button>
                  </div>
                </div>
              ) : (
                /* QUESTIONNAIRE FORM VIEW */
                <form onSubmit={handleVerifyClaim} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {evaluationError && (
                    <div style={{ 
                      padding: '0.75rem 1rem', 
                      background: 'rgba(239, 68, 68, 0.15)', 
                      border: '1px solid rgba(239, 68, 68, 0.3)', 
                      borderRadius: '8px', 
                      color: '#f87171',
                      fontSize: '0.85rem'
                    }}>
                      {evaluationError}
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

                  {/* AI Questions Block */}
                  <div className="ai-questions-block">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Verification Questions
                      </span>
                      <button 
                        type="button" 
                        onClick={loadQuestions} 
                        style={{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '0.78rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <RefreshCw size={12} /> Regenerate Questions
                      </button>
                    </div>

                    {loadingQuestions ? (
                      <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                        <RefreshCw size={20} className="spin-icon" style={{ marginBottom: '8px' }} />
                        <p style={{ margin: 0, fontSize: '0.85rem' }}>Formulating AI challenge questions...</p>
                      </div>
                    ) : aiQuestions.length === 0 ? (
                      <div style={{ padding: '1.5rem', background: 'rgba(30, 41, 59, 0.4)', borderRadius: '10px', textAlign: 'center' }}>
                        <p style={{ margin: '0 0 0.75rem 0', color: '#cbd5e1', fontSize: '0.88rem' }}>
                          Ready to generate verification questions for {detailedItem.title}.
                        </p>
                        <button type="button" className="btn-secondary" onClick={loadQuestions}>
                          Generate Questions
                        </button>
                      </div>
                    ) : (
                      aiQuestions.map((question, idx) => {
                        const isMandatory = Boolean(
                          detailedItem.secret_verification_question && 
                          (question.trim().toLowerCase() === detailedItem.secret_verification_question.trim().toLowerCase() || idx === 0)
                        );

                        return (
                          <div key={idx} className="ai-question-card">
                            <div className="clean-question-header">
                              <p className="clean-question-text">
                                {question}
                                {isMandatory && <span className="mandatory-symbol"> (Mandatory)</span>}
                              </p>
                            </div>
                            <textarea 
                              className="ai-answer-textarea"
                              placeholder="Your answer..."
                              value={answers[`question_${idx + 1}`] || ''}
                              onChange={(e) => handleAnswerChange(`question_${idx + 1}`, e.target.value)}
                              rows={2}
                            />
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Submit Button */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                    <button type="button" className="btn-secondary" onClick={() => setActiveTab('info')}>
                      Back to Overview
                    </button>
                    <button 
                      type="submit" 
                      className="btn-primary-action"
                      disabled={isEvaluating || aiQuestions.length === 0}
                    >
                      <Sparkles size={16} />
                      <span>Verify Ownership with AI</span>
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
            <span>CampusConnect AI Security Shield Active · Data Verified against University Database</span>
          </div>

          <div className="footer-btn-group">
            <button className="btn-secondary" onClick={onClose}>
              Close Details
            </button>
            {activeTab === 'info' && (
              <button className="btn-primary-action" onClick={handleSwitchToClaim}>
                <Sparkles size={15} />
                <span>Verify & Claim Item</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
