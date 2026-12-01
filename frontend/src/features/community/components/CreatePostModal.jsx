import React, { useEffect, useRef, useState } from 'react'
import { BarChart3, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { COMMUNITY_CATEGORIES } from '../utils'

const POST_TOPICS = COMMUNITY_CATEGORIES.filter((item) => item.key !== 'all')
const MAX_POLL_OPTIONS = 6

const getSafeImageUrl = (value) => {
  if (typeof value !== 'string') return ''
  try {
    const url = new URL(value, window.location.origin)
    if (url.protocol === 'blob:' && url.origin === window.location.origin) return url.href
    if (url.origin === window.location.origin && url.pathname.startsWith('/media/')) return url.href
  } catch {
    return ''
  }
  return ''
}

export default function CreatePostModal({ onClose, onSubmit, initialPost = null }) {
  const isEditing = Boolean(initialPost)
  const [title, setTitle] = useState(initialPost?.title || '')
  const [body, setBody] = useState(initialPost?.body || '')
  const [category, setCategory] = useState(initialPost?.category || 'general')
  const [imageFile, setImageFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(initialPost?.image || '')
  const [removeImage, setRemoveImage] = useState(false)
  const [pollEnabled, setPollEnabled] = useState(false)
  const [pollOptions, setPollOptions] = useState(['', ''])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const blobUrlRef = useRef('')
  const safePreviewUrl = getSafeImageUrl(previewUrl)

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current)
      }
    }
  }, [])

  const revokeCurrentBlob = () => {
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current)
      blobUrlRef.current = ''
    }
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    revokeCurrentBlob()
    const objectUrl = URL.createObjectURL(file)
    blobUrlRef.current = objectUrl
    setImageFile(file)
    setPreviewUrl(objectUrl)
    setRemoveImage(false)
  }

  const handleClearImage = () => {
    revokeCurrentBlob()
    setImageFile(null)
    setPreviewUrl('')
    if (isEditing && initialPost?.image) {
      setRemoveImage(true)
    }
  }

  const handlePollOptionChange = (index, value) => {
    setPollOptions((prev) => prev.map((opt, idx) => (idx === index ? value : opt)))
  }

  const handleAddPollOption = () => {
    if (pollOptions.length >= MAX_POLL_OPTIONS) return
    setPollOptions((prev) => [...prev, ''])
  }

  const handleRemovePollOption = (index) => {
    if (pollOptions.length <= 2) return
    setPollOptions((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Please enter a title for your post.')
      return
    }

    const cleanedPollOptions = pollEnabled
      ? pollOptions.map((item) => item.trim()).filter(Boolean)
      : []

    if (pollEnabled && cleanedPollOptions.length < 2) {
      setError('Please provide at least 2 poll options, or turn off the poll.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await onSubmit({
        title: title.trim(),
        body: body.trim(),
        category,
        image: imageFile,
        removeImage,
        pollOptions: cleanedPollOptions,
      })
      onClose()
    } catch (err) {
      setError(err.message || 'Could not save post.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="community-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="community-modal" onClick={(e) => e.stopPropagation()}>
        <div className="community-modal-header">
          <h2 className="community-modal-title">
            {isEditing ? 'Edit Community Post' : 'Create a Community Post'}
          </h2>
          <button
            type="button"
            className="community-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="community-form">
          {error && <div className="community-error-banner">{error}</div>}

          <div className="community-field">
            <label className="community-label" htmlFor="community-post-category">
              Topic
            </label>
            <select
              id="community-post-category"
              className="community-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {POST_TOPICS.map((topic) => (
                <option key={topic.key} value={topic.key}>
                  {topic.label}
                </option>
              ))}
            </select>
          </div>

          <div className="community-field">
            <label className="community-label" htmlFor="community-post-title">
              Title
            </label>
            <input
              id="community-post-title"
              type="text"
              className="community-input"
              placeholder="An interesting title for campus students..."
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="community-field">
            <label className="community-label" htmlFor="community-post-body">
              Details <span className="community-optional">(optional)</span>
            </label>
            <textarea
              id="community-post-body"
              className="community-textarea"
              rows={5}
              placeholder="Share details, ask a question, or start a discussion..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>

          <div className="community-field">
            <span className="community-label">
              Image <span className="community-optional">(optional, max 5 MB)</span>
            </span>

            {safePreviewUrl ? (
              <div className="community-upload-preview">
                <img src={safePreviewUrl} alt="Post upload preview" />
                <button
                  type="button"
                  className="community-remove-image-btn"
                  onClick={handleClearImage}
                >
                  <Trash2 size={14} />
                  <span>Remove Image</span>
                </button>
              </div>
            ) : (
              <label className="community-upload-drop">
                <ImagePlus size={18} />
                <span>Attach an image</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFileChange}
                  hidden
                />
              </label>
            )}
          </div>

          {!isEditing && (
            <div className="community-field">
              <div className="community-poll-builder-header">
                <span className="community-label">
                  Poll <span className="community-optional">(optional, 2–{MAX_POLL_OPTIONS} options)</span>
                </span>
                <button
                  type="button"
                  className={`community-poll-toggle-btn ${pollEnabled ? 'active' : ''}`}
                  onClick={() => setPollEnabled((prev) => !prev)}
                >
                  <BarChart3 size={14} />
                  <span>{pollEnabled ? 'Remove Poll' : 'Add Poll'}</span>
                </button>
              </div>

              {pollEnabled && (
                <div className="community-poll-builder-list">
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="community-poll-builder-row">
                      <input
                        type="text"
                        className="community-input"
                        placeholder={`Option ${idx + 1}`}
                        maxLength={120}
                        value={opt}
                        onChange={(e) => handlePollOptionChange(idx, e.target.value)}
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          className="community-poll-remove-opt"
                          onClick={() => handleRemovePollOption(idx)}
                          aria-label={`Remove option ${idx + 1}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < MAX_POLL_OPTIONS && (
                    <button
                      type="button"
                      className="community-poll-add-opt"
                      onClick={handleAddPollOption}
                    >
                      <Plus size={14} />
                      <span>Add Option</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="community-modal-footer">
            <button type="button" className="community-btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="community-btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Publish Post'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
