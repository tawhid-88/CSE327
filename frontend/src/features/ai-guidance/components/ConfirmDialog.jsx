import { useEffect } from 'react'
import { createPortal } from 'react-dom'

export default function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel, children }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onCancel])

  return createPortal(
    <div
      className="aig-modal-overlay"
      onClick={(e) => {
        e.stopPropagation()
        onCancel()
      }}
    >
      <div className="aig-modal" onClick={(e) => e.stopPropagation()}>
        <div className="aig-modal-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </div>
        <h3 className="aig-modal-title">{title}</h3>
        <p className="aig-modal-text">{message}</p>
        {children}
        <div className="aig-modal-actions">
          <button type="button" className="aig-modal-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="aig-modal-confirm" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}