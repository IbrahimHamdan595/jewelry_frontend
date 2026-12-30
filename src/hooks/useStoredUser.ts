"use client";
import { useEffect, useState } from "react";
import { getStoredUser, restoreUser, type AuthUser } from "@/lib/auth";

/**
 * The signed-in user's display data (name, role) from sessionStorage.
 *
 * null on the server and on the first client render, then the stored user
 * after mount (or, in a tab that has the session but no stored user, the one
 * the server names) — so server and client render the same markup and hydration
 * does not mismatch. It is for what to SHOW (which tabs, which buttons); the
 * backend's role checks are what actually allow or refuse an action.
 */
export function useStoredUser(): AuthUser | null {
  const [user, setUser] = useState<AuthUser | null>(null);
  useEffect(() => {
    const stored = getStoredUser();
    if (stored) setUser(stored);
    else restoreUser().then(setUser);
  }, []);
  return user;
}
