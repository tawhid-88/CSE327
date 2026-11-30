/**
 * STANDALONE-ONLY token helpers.
 * MERGE NOTE: the shared university login owns the token. Replace getToken()/clearToken()
 * with the team's auth store; nothing else in this module touches authentication.
 */
const KEY = "cc_access_token";

export const getToken = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
export const setToken = (token) => localStorage.setItem(KEY, token);
export const clearToken = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};
