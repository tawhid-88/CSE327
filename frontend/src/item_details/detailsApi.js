import { API_HOST } from '../services/api';

const DETAILS_API_BASE = `${API_HOST}/api/item-details`;
const LOST_FOUND_API_BASE = `${API_HOST}/api/lost-found`;

/**
 * Fetch item details directly from the database by ID.
 * Returns safe details with sensitive verification secrets masked.
 */
export async function fetchItemDetailsFromDb(itemId) {
  try {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token');
    const headers = {
      'Accept': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${DETAILS_API_BASE}/${itemId}/`, { headers });
    if (!res.ok) {
      // Fallback to general items endpoint if custom endpoint is unavailable
      const fallbackRes = await fetch(`${LOST_FOUND_API_BASE}/items/${itemId}/`, { headers });
      if (!fallbackRes.ok) {
        throw new Error(`Item ${itemId} not found in database.`);
      }
      return await fallbackRes.json();
    }
    return await res.json();
  } catch (err) {
    console.warn(`[detailsApi] Database fetch failed for item ${itemId}:`, err);
    throw err;
  }
}

/**
 * Fetch the founder's secret verification question for this specific item.
 */
export async function fetchVerificationQuestions(itemId) {
  try {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token');
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${DETAILS_API_BASE}/${itemId}/questions/`, {
      method: 'POST',
      headers,
    });

    if (!res.ok) {
      throw new Error('Failed to load verification question from server.');
    }
    return await res.json();
  } catch (err) {
    console.warn('[detailsApi] Error loading question from server:', err);
    return {
      item_id: itemId,
      has_secret_question: false,
      questions: [],
    };
  }
}

/**
 * Submit the claimant's answer to the verification question.
 * Returns whether the answer is correct or not, and collection instructions.
 */
export async function verifyOwnershipClaim(itemId, claimPayload) {
  try {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token');
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(`${DETAILS_API_BASE}/${itemId}/verify/`, {
      method: 'POST',
      headers,
      body: JSON.stringify(claimPayload)
    });

    if (!res.ok) {
      const errorData = await res.json().catch(() => ({}));
      throw new Error(errorData.error || errorData.detail || 'Failed to verify ownership claim.');
    }

    return await res.json();
  } catch (err) {
    console.warn('[detailsApi] Server claim verification failed:', err);
    throw err;
  }
}
