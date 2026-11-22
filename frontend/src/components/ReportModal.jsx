import React, { useState, useEffect, useMemo } from 'react';
import { X, Upload, AlertCircle, Sparkles, Check, RefreshCw } from 'lucide-react';
import { createItem, generatePhotoDescription } from '../services/api';
import { useAuth } from '../features/accounts';

export default function ReportModal({ 
  isOpen, 
  onClose, 
  initialType = 'LOST', 
  onItemCreated,
  existingItems = [],
  onSelectFoundItem 
}) {
  const auth = useAuth();
  const loggedInUser = auth?.user;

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
  const [isGeneratingDesc, setIsGeneratingDesc] = useState(false);
  const [aiGeneratedNotice, setAiGeneratedNotice] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Sync itemType and reset state whenever modal opens or initialType changes
  useEffect(() => {
    if (isOpen) {
      setItemType(initialType);
      setTitle('');
      setLocation('');
      setDescription('');
      setColor('');
      setPhotoFile(null);
      setPhotoPreview(null);
      setError(null);
      setAiGeneratedNotice(false);
      setIsGeneratingDesc(false);
      if (!hasCustomQuestion) {
        setVerificationQuestion(getCategoryQuestionTemplate(initialType === 'FOUND' ? 'WALLET' : 'OTHER'));
      }
    }
  }, [isOpen, initialType]);

  // Dynamic instant match check:
  // If reporting LOST item, check if someone already reported a matching FOUND item
  const potentialMatch = useMemo(() => {
    if (!title || title.trim().length < 3 || itemType !== 'LOST') return null;
    const cleanTitle = title.toLowerCase().trim();
    return existingItems.find(item => {
      if (item.item_type !== 'FOUND' || item.status === 'RESOLVED') return false;
      const otherTitle = (item.title || '').toLowerCase();
      const otherLoc = (item.location || '').toLowerCase();
      const sameCategory = item.category === category;
      const titleMatches = cleanTitle.includes(otherTitle) || otherTitle.includes(cleanTitle);
      const locMatches = location && otherLoc.includes(location.toLowerCase());
      return titleMatches || (sameCategory && locMatches);
    });
  }, [title, category, location, itemType, existingItems]);

  if (!isOpen) return null;

  const handlePhotoChange = async (e) => {
    const file = e.target.files[0];
    if (file) {
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));

      // Trigger Gemini Vision description generation
      setIsGeneratingDesc(true);
      setAiGeneratedNotice(false);
      try {
        const aiData = await generatePhotoDescription(file);
        if (aiData && aiData.description) {
          setDescription(aiData.description);
          setAiGeneratedNotice(true);
          if (aiData.color && !color) {
            setColor(aiData.color);
          }
          if (aiData.category && category === 'WALLET') {
            setCategory(aiData.category);
            if (!hasCustomQuestion) {
              setVerificationQuestion(getCategoryQuestionTemplate(aiData.category));
            }
          }
        }
      } catch (err) {
        console.warn('Gemini vision generation notice:', err);
      } finally {
        setIsGeneratingDesc(false);
      }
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
    if (loggedInUser) {
      formData.append('reported_by_name', loggedInUser.name || loggedInUser.username || 'Student');
      if (loggedInUser.email) formData.append('reported_by_email', loggedInUser.email);
      formData.append('reported_by_id', loggedInUser.student_id || loggedInUser.student_employee_id || '');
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

            {/* Photo Upload */}
            <div className="form-group full-width">
              <label>
                Item Photo 
                <span className="tooltip-hint">(Upload a photo to automatically generate description via Gemini Vision)</span>
              </label>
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

              {/* Gemini Vision AI Status Notifications */}
              {isGeneratingDesc && (
                <div className="ai-vision-banner analyzing">
                  <Sparkles size={16} className="spin-icon" />
                  <span>Gemini Vision AI is analyzing your photo and drafting an accurate description...</span>
                </div>
              )}
              {aiGeneratedNotice && (
                <div className="ai-vision-banner success">
                  <Check size={16} />
                  <span>Description & details auto-generated by Gemini Vision AI! You can review or edit below.</span>
                </div>
              )}
            </div>

            {/* Description Field */}
            <div className="form-group full-width">
              <div className="label-with-ai">
                <label>Description</label>
                {aiGeneratedNotice && (
                  <span className="ai-tag-inline">
                    <Sparkles size={12} /> Gemini Vision
                  </span>
                )}
              </div>
              <textarea
                rows={3}
                placeholder="Detailed description, distinct scratches, brand, color, or markings..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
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

          {potentialMatch && (
            <div className="instant-match-card">
              <div className="instant-match-badge">
                <Sparkles size={14} />
                <span>Potential Match Already Turned In!</span>
              </div>
              <p className="instant-match-text">
                Someone already found <strong>"{potentialMatch.title}"</strong> at <strong>{potentialMatch.location}</strong>. Is this your lost item?
              </p>
              <button 
                type="button" 
                className="instant-match-btn"
                onClick={() => {
                  if (onSelectFoundItem) onSelectFoundItem(potentialMatch);
                  onClose();
                }}
              >
                Inspect & Claim This Item Instead →
              </button>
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
