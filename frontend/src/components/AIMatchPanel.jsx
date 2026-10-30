import React, { useState } from 'react';
import { Sparkles, ShieldCheck, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { submitClaim, API_HOST } from '../services/api';

export default function AIMatchPanel({ 
  lostItem, 
  foundItem, 
  matchScore = 92, 
  verificationQuestion = "Verify it is yours: what card is in the front pocket?",
  onClaimSuccess 
}) {
  const [answer, setAnswer] = useState('');
  const [claimantName, _setClaimantName] = useState('Tawhid Hasan');
  const [claimantEmail, _setClaimantEmail] = useState('tawhid@university.edu');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!answer.trim()) {
      setStatusMessage({ type: 'error', text: 'Please type your answer before submitting.' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const payload = {
        item: foundItem?.id || 2,
        matched_item: lostItem?.id || 1,
        claimant_name: claimantName,
        claimant_email: claimantEmail,
        claimant_id: '2413054042',
        submitted_answer: answer,
        match_score: matchScore,
      };

      await submitClaim(payload);
      setStatusMessage({
        type: 'success',
        text: 'Claim submitted successfully! The Security Office will verify your answer before item release.'
      });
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

  return (
    <div className="match-panel-card">
      <div className="match-panel-header">
        <h2 className="match-panel-title">AI-suggested match</h2>
        <div className="ai-badge">
          <Sparkles size={14} />
          <span>Gemini Vision + ImageHash</span>
        </div>
      </div>

      {/* Side-by-Side Comparison Grid */}
      <div className="match-comparison-grid">
        {/* Lost Item Column */}
        <div className="comparison-col">
          <span className="comparison-tag tag-lost">YOUR LOST ITEM</span>
          <div className="comparison-photo-box">
            {lostItem?.photo ? (
              <img 
                src={typeof lostItem.photo === 'string' && lostItem.photo.startsWith('http') ? lostItem.photo : `${API_HOST}${lostItem.photo}`} 
                alt={lostItem.title} 
                className="comparison-img" 
              />
            ) : (
              <span className="comparison-photo-label">PHOTO</span>
            )}
          </div>
          <h4 className="comparison-item-name">{lostItem?.title || 'Black leather wallet'}</h4>
          <p className="comparison-meta">{lostItem?.location ? `${lostItem.location}` : 'Library'}</p>
        </div>

        {/* Found Item Column */}
        <div className="comparison-col">
          <span className="comparison-tag tag-found">FOUND ITEM</span>
          <div className="comparison-photo-box">
            {foundItem?.photo ? (
              <img 
                src={typeof foundItem.photo === 'string' && foundItem.photo.startsWith('http') ? foundItem.photo : `${API_HOST}${foundItem.photo}`} 
                alt={foundItem.title} 
                className="comparison-img" 
              />
            ) : (
              <span className="comparison-photo-label">PHOTO</span>
            )}
          </div>
          <h4 className="comparison-item-name">{foundItem?.title || 'Black wallet'}</h4>
          <p className="comparison-meta">{foundItem?.location ? `${foundItem.location}` : 'Library desk'}</p>
        </div>
      </div>

      {/* Match Score & Progress Bar */}
      <div className="match-score-section">
        <div className="match-score-row">
          <span className="score-label">Match score</span>
          <span className="score-value">{matchScore}%</span>
        </div>
        <div className="score-track">
          <div 
            className="score-fill" 
            style={{ width: `${Math.min(100, Math.max(5, matchScore))}%` }}
          />
        </div>
      </div>

      {/* Verification Challenge & Claim Submission */}
      <form className="verification-form" onSubmit={handleSubmitClaim}>
        <label className="verification-prompt">
          <ShieldCheck size={16} className="shield-icon" />
          <span>{verificationQuestion}</span>
        </label>

        <div className="input-group">
          <input
            type="text"
            className="verification-input"
            placeholder="Type your answer"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={isSubmitting}
          />
        </div>

        <button 
          type="submit" 
          className="submit-claim-btn"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <RefreshCw size={16} className="spin-icon" />
              Submitting claim...
            </>
          ) : (
            'Submit claim'
          )}
        </button>

        {statusMessage && (
          <div className={`status-banner ${statusMessage.type}`}>
            {statusMessage.type === 'success' ? (
              <CheckCircle2 size={16} />
            ) : (
              <AlertCircle size={16} />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}
      </form>
    </div>
  );
}
