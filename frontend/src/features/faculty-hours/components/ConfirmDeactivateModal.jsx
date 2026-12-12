import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDeactivateModal({ faculty, onClose, onConfirm }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape' && !submitting) onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  async function handleConfirm() {
    setSubmitting(true);
    setError('');
    try {
      await onConfirm(faculty);
    } catch (err) {
      setError(err.message || 'Could not deactivate faculty entry.');
      setSubmitting(false);
    }
  }

  return (
    <div
      className="foh-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        className="foh-modal foh-modal-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="foh-deactivate-title"
      >
        <div className="foh-modal-head">
          <div className="foh-confirm-title-wrap">
            <AlertTriangle size={20} className="foh-warn-icon" aria-hidden="true" />
            <h2 id="foh-deactivate-title">Deactivate Directory Entry</h2>
          </div>
          <button
            type="button"
            className="foh-modal-close"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p className="foh-confirm-copy">
          Are you sure you want to deactivate <strong>{faculty.name}</strong> from the active
          Faculty Office Hours directory? Their linked user account will remain intact, and an
          administrator can reactivate this entry later.
        </p>

        {error && (
          <div className="foh-form-error" role="alert">
            {error}
          </div>
        )}

        <div className="foh-modal-foot">
          <button
            type="button"
            className="foh-btn foh-btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="foh-btn foh-btn-danger"
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? 'Deactivating...' : 'Deactivate Entry'}
          </button>
        </div>
      </div>
    </div>
  );
}
