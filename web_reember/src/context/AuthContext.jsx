"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { canAccessPath, normalizeRole, ROLES } from "@/constants/roles";

const AuthContext = createContext(null);

const initialState = {
  loading: true,
  authenticated: false,
  user: null,
  role: null,
  membership: null,
  roleSource: null,
};

export function AuthProvider({ children }) {
  const [state, setState] = useState(initialState);
  const [lastRefresh, setLastRefresh] = useState(Date.now());

  const refreshSession = useCallback(async () => {
    try {
      const sessionRes = await fetch("/api/auth/session", {
        method: "GET",
        cache: "no-store",
      });

      if (!sessionRes.ok) {
        setState({
          loading: false,
          authenticated: false,
          user: null,
          role: null,
          membership: null,
          roleSource: null,
        });
        return;
      }

      const sessionData = await sessionRes.json();
      const user = sessionData?.user || null;

      if (!user) {
        setState({
          loading: false,
          authenticated: false,
          user: null,
          role: null,
          membership: null,
          roleSource: null,
        });
        return;
      }

      let role = ROLES.STAFF;
      let membership = null;
      let roleSource = "fallback";

      try {
        const membershipRes = await fetch("/api/membership", {
          method: "GET",
          cache: "no-store",
        });

        if (membershipRes.ok) {
          const membershipData = await membershipRes.json().catch(() => ({}));
          role = normalizeRole(membershipData?.role);
          membership = membershipData?.membership || null;
          roleSource = membershipData?.source || "fallback";
        }
      } catch (_error) {
        role = ROLES.STAFF;
      }

      setState({
        loading: false,
        authenticated: true,
        user,
        role,
        membership,
        roleSource,
      });
      setLastRefresh(Date.now());
    } catch (_error) {
      setState({
        loading: false,
        authenticated: false,
        user: null,
        role: null,
        membership: null,
        roleSource: null,
      });
    }
  }, []);

  // Initial session check on mount
  useEffect(() => {
    setState((prev) => ({ ...prev, loading: true }));
    refreshSession();
  }, [refreshSession]);

  // Periodic refresh every 10 minutes to keep session alive
  useEffect(() => {
    const intervalId = setInterval(() => {
      refreshSession();
    }, 10 * 60 * 1000); // 10 minutes

    return () => clearInterval(intervalId);
  }, [refreshSession]);

  // Activity-based refresh: refresh on user interactions
  useEffect(() => {
    const handleActivity = () => {
      const timeSinceLastRefresh = Date.now() - lastRefresh;
      if (timeSinceLastRefresh > 5 * 60 * 1000) { // At least 5 min since last refresh
        refreshSession();
      }
    };

    const events = ["mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((event) => {
      window.addEventListener(event, handleActivity);
    });

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
    };
  }, [refreshSession, lastRefresh]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setState({
      loading: false,
      authenticated: false,
      user: null,
      role: null,
      membership: null,
      roleSource: null,
    });
  }, []);

  const value = useMemo(() => {
    return {
      ...state,
      refreshSession,
      logout,
      hasRole: (roles = []) => roles.includes(state.role),
      canAccess: (path) => canAccessPath(state.role, path),
    };
  }, [state, refreshSession, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}