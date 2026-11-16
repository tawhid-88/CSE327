export const API_HOST = 'http://127.0.0.1:8001';
export const API_BASE_URL = `${API_HOST}/api/lost-found`;

export const fallbackItems = [
  {
    id: 1,
    item_type: 'LOST',
    title: 'Black leather wallet',
    category: 'WALLET',
    location: 'Library',
    date_lost_or_found: '2026-10-11',
    description: 'Men black genuine leather bifold wallet with cards and cash.',
    photo: null,
    secret_verification_question: 'What cards were inside the wallet?'
  },
  {
    id: 2,
    item_type: 'FOUND',
    title: 'Black wallet',
    category: 'WALLET',
    location: 'Library desk',
    date_lost_or_found: '2026-10-12',
    description: 'Black leather wallet found near 3rd-floor study desk.',
    photo: null,
    secret_verification_question: 'what card is in the front pocket?'
  },
  {
    id: 3,
    item_type: 'LOST',
    title: 'Student ID card',
    category: 'ID_CARD',
    location: 'Cafeteria',
    date_lost_or_found: '2026-10-12',
    description: 'University student ID card in a blue lanyard.',
    photo: null,
    secret_verification_question: 'What is the full student ID number?'
  },
  {
    id: 4,
    item_type: 'FOUND',
    title: 'Blue water bottle',
    category: 'BOTTLE',
    location: 'Room 4B-18',
    date_lost_or_found: '2026-10-12',
    description: 'Stainless steel blue water bottle with silver cap.',
    photo: null,
    secret_verification_question: 'Is there any sticker or brand on the bottom?'
  }
];

export async function fetchItems(filter = {}) {
  try {
    const params = new URLSearchParams();
    if (filter.item_type) params.append('item_type', filter.item_type);
    if (filter.status) params.append('status', filter.status);
    if (filter.search) params.append('search', filter.search);

    const res = await fetch(`${API_BASE_URL}/items/?${params.toString()}`);
    if (!res.ok) throw new Error('Network response was not ok');
    const data = await res.json();
    return data && data.length > 0 ? data : fallbackItems;
  } catch (err) {
    console.warn('Backend unavailable, using fallback seed items:', err);
    return fallbackItems;
  }
}

export async function fetchFeaturedMatch() {
  try {
    const res = await fetch(`${API_BASE_URL}/featured-match/`);
    if (!res.ok) throw new Error('Failed to fetch featured match');
    return await res.json();
  } catch (err) {
    console.warn('Backend unavailable, using fallback featured match:', err);
    return {
      lost_item: fallbackItems[0],
      found_item: fallbackItems[1],
      match_score: 92,
      verification_question: 'Verify it is yours: what card is in the front pocket?'
    };
  }
}

export async function fetchItemMatches(itemId) {
  try {
    const res = await fetch(`${API_BASE_URL}/items/${itemId}/matches/`);
    if (!res.ok) throw new Error('Failed to fetch matches');
    return await res.json();
  } catch (err) {
    console.warn('Backend unavailable, generating sample match:', err);
    return [];
  }
}

export async function createItem(formData) {
  try {
    const res = await fetch(`${API_BASE_URL}/items/`, {
      method: 'POST',
      body: formData // Form data handles multipart photo upload automatically
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || 'Failed to report item');
    }
    return await res.json();
  } catch (err) {
    console.error('API createItem error:', err);
    throw err;
  }
}

export async function submitClaim(claimData) {
  try {
    const res = await fetch(`${API_BASE_URL}/claims/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(claimData)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || errData.verdict_message || errData.detail || 'Failed to submit claim');
    }
    return await res.json();
  } catch (err) {
    console.warn('Submitting claim:', err);
    throw err;
  }
}

export async function generatePhotoDescription(photoFile) {
  try {
    const formData = new FormData();
    formData.append('photo', photoFile);

    const res = await fetch(`${API_BASE_URL}/generate-description/`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw new Error('Failed to generate description from image');
    return await res.json();
  } catch (err) {
    console.warn('Gemini vision API error:', err);
    return null;
  }
}


