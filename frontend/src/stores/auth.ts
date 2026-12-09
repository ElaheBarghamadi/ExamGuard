import { create } from "zustand";

import { api, type Me, tokenStore } from "../services/api";

interface AuthState {
  user: Me | null;
  loadMe: () => Promise<void>;
  logout: () => void;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  loadMe: async () => {
    try {
      set({ user: await api.me() });
    } catch {
      tokenStore.clear();
      set({ user: null });
    }
  },
  logout: () => {
    tokenStore.clear();
    set({ user: null });
  },
}));
