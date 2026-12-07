import { useAuth } from "../accounts/AuthContext";

/** True only for admins. Safe when no login provider wraps the page (returns false). */
export const useIsAdmin = () => useAuth()?.isAdmin === true;
