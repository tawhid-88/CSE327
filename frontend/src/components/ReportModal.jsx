import React, { useState } from 'react';
import { X, Upload, AlertCircle } from 'lucide-react';
import { createItem } from '../services/api';

export default function ReportModal({ isOpen, onClose, initialType = 'LOST', onItemCreated }) {
  const getCategoryQuestionTemplate = (cat) => {
    switch (cat) {
      case 'WALLET':
        return 'What cards or specific items are stored inside the wallet?';
      case 'ID_CARD':
        return 'What is the full student ID number or name printed on the card?';
      case 'ELECTRONICS':
        return 'What color and model series or distinctive marks does it have?';
      case 'BOTTLE':
        return 'What brand, stickers, or distinctive marks are on the bottle?';
      case 'BAG':
        return 'What specific items or distinctive markings are in or on the bag?';
      case 'KEYS':
        return 'What keychain, trinket, or specific key is on the ring?';
      case 'BOOKS':
        return 'What course code, author, or student name is written inside?';
      case 'CLOTHING':
        return 'What brand, size, or items in the pockets?';
      default:
        return 'What specific contents or identifiable marks distinguish this item?';
    }
  };

  const [itemType, setItemType] = useState(initialType);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('WALLET');
  const [location, setLocation] = useState('');
  const [dateLostOrFound, setDateLostOrFound] = useState(() => new Date().toISOString().split('T')[0]);
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('');

  const [hasCustomQuestion, setHasCustomQuestion] = useState(false);
  const [verificationQuestion, setVerificationQuestion] = useState(() => getCategoryQuestionTemplate(initialType === 'FOUND' ? 'WALLET' : 'OTHER'));
  const [verificationAnswer, setVerificationAnswer] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title || !location) {
      setError('Title and location are required.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const formData = new FormData();
    formData.append('item_type', itemType);
    formData.append('title', title);
    formData.append('category', category);
    formData.append('location', location);
    formData.append('date_lost_or_found', dateLostOrFound);
    formData.append('description', description);
    formData.append('color', color);
    formData.append('secret_verification_question', verificationQuestion);
    formData.append('secret_verification_answer', verificationAnswer);
    if (photoFile) {
      formData.append('photo', photoFile);
    }

    try {
      const newItem = await createItem(formData);
      if (onItemCreated) onItemCreated(newItem);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to submit item report.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="modal-header">
          <div>
            <h3 className="modal-title">
              {itemType === 'LOST' ? 'Report Lost Item' : 'Report Found Item'}
            </h3>
            <p className="modal-subtitle">
              Submit details so the AI matching engine can pair it with potential owners.
            </p>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="modal-form">
          {/* Type Toggle */}
          <div className="type-toggle-group">
            <button
              type="button"
              className={`type-toggle-btn ${itemType === 'LOST' ? 'active-lost' : ''}`}
              onClick={() => {
                setItemType('LOST');
                if (!hasCustomQuestion) {
                  setVerificationQuestion(getCategoryQuestionTemplate(category));
                }
              }}
            >
              Report Lost Item
            </button>
            <button
              type="button"
              className={`type-toggle-btn ${itemType === 'FOUND' ? 'active-found' : ''}`}
              onClick={() => {
                setItemType('FOUND');
                if (!hasCustomQuestion) {
                  setVerificationQuestion(getCategoryQuestionTemplate(category));
                }
              }}
            >
              Report Found Item
            </button>
          </div>

          <div className="form-grid">
            <div className="form-group">
              <label>Item Name / Title *</label>
              <input
                type="text"
                placeholder="e.g. Black leather wallet"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Category</label>
              <select 
                value={category} 
                onChange={(e) => {
                  const newCat = e.target.value;
                  setCategory(newCat);
                  if (!hasCustomQuestion) {
                    setVerificationQuestion(getCategoryQuestionTemplate(newCat));
                  }
                }}
              >
                <option value="WALLET">Wallet & Purse</option>
                <option value="ID_CARD">ID & Cards</option>
                <option value="ELECTRONICS">Electronics & Accessories</option>
                <option value="BOTTLE">Water Bottles & Mugs</option>
                <option value="BAG">Bags & Backpacks</option>
                <option value="KEYS">Keys</option>
                <option value="BOOKS">Books & Documents</option>
                <option value="OTHER">Other Items</option>
              </select>
            </div>

            <div className="form-group">
              <label>Location *</label>
              <input
                type="text"
                placeholder="e.g. Library 3rd floor / Cafeteria"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label>Date</label>
              <input
                type="date"
                value={dateLostOrFound}
                onChange={(e) => setDateLostOrFound(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Color (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Black / Navy Blue"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>

            <div className="form-group full-width">
              <label>Description</label>
              <textarea
                rows={2}
                placeholder="Detailed description, distinct scratches, brand, color..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            {/* Photo Upload */}
            <div className="form-group full-width">
              <label>Item Photo (Used by AI ImageHash & Gemini Vision)</label>
              <div className="photo-upload-dropzone">
                <input
                  type="file"
                  id="photo-upload"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  style={{ display: 'none' }}
                />
                <label htmlFor="photo-upload" className="dropzone-label">
                  {photoPreview ? (
                    <div className="preview-container">
                      <img src={photoPreview} alt="Preview" className="upload-preview" />
                      <span>Click to choose a different photo</span>
                    </div>
                  ) : (
                    <div className="upload-prompt">
                      <Upload size={24} className="upload-icon" />
                      <span>Click or drag photo here to upload</span>
                      <small>PNG, JPG, WebP supported</small>
                    </div>
                  )}
                </label>
              </div>
            </div>

            {/* Private Verification Challenge */}
            <div className="form-group full-width verification-highlight">
              <label>
                Ownership Verification Question 
                <span className="tooltip-hint">(Claimants will be asked this in the Claim Section to verify ownership)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. What color and model series is this item?"
                value={verificationQuestion}
                onChange={(e) => {
                  setVerificationQuestion(e.target.value);
                  setHasCustomQuestion(true);
                }}
              />

              <label style={{ marginTop: '8px' }}>
                Secret Answer 
                <span className="tooltip-hint">(AI compares claimant answers with this for closeness & accuracy)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Black Casio fx-991EX with name Sakib on back"
                value={verificationAnswer}
                onChange={(e) => setVerificationAnswer(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <div className="status-banner error">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting...' : 'Post Listing'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
