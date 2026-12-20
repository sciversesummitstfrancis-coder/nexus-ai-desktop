import { create } from "zustand";
import { api } from "@/lib/ipc";
import type {
  AttachmentInput,
  Conversation,
  Memory,
  Message,
  ModelInfo,
  NetworkStatus,
  Project,
  Provider,
  ResourceStatus,
  StreamEvent,
  User,
  View,
} from "@/types";

type Toast = { message: string; tone: "info" | "error" | "success" } | null;

let toastTimer: number | null = null;

interface AppStore {
  authReady: boolean;
  token: string | null;
  user: User | null;
  view: View;
  conversations: Conversation[];
  currentId: string | null;
  messages: Message[];
  messageOffset: number;
  hasMoreMessages: boolean;
  resources: ResourceStatus | null;
  lowSpec: boolean;
  models: ModelInfo[];
  providers: Provider[];
  projects: Project[];
  memories: Memory[];
  network: NetworkStatus | null;
  settings: Record<string, string>;
  notices: string[];
  streaming: boolean;
  streamText: string;
  toast: Toast;
  selectedModelId: string | null;
  mode: string;

  init: () => Promise<void>;
  setupOwner: (username: string, displayName: string, password: string) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  syncLogin: (url: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setView: (view: View) => void;
  refreshAll: () => Promise<void>;
  loadConversations: () => Promise<void>;
  openConversation: (id: string) => Promise<void>;
  loadEarlierMessages: () => Promise<void>;
  newConversation: (projectId?: string) => Promise<void>;
  send: (text: string, attachments?: AttachmentInput[]) => Promise<void>;
  stop: () => Promise<void>;
  refreshModels: () => Promise<void>;
  refreshProviders: () => Promise<void>;
  refreshNetwork: () => Promise<void>;
  refreshResources: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshMemories: () => Promise<void>;
  setModel: (id: string) => Promise<void>;
  setMode: (mode: string) => Promise<void>;
  setSettingValue: (key: string, value: string) => Promise<boolean>;
  showToast: (message: string, tone?: "info" | "error" | "success") => void;
  pauseToast: () => void;
  resumeToast: () => void;
  dismissToast: () => void;
  applyTheme: () => void;
}

const TOKEN_KEY = "nexus.session.token";

function applyResolvedTheme(theme: string, lowSpec: boolean) {
  const root = document.documentElement;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = theme === "dark" || (theme === "system" && systemDark);
  root.classList.toggle("light", !dark);
  root.classList.toggle("low-spec", lowSpec);
}

export const useApp = create<AppStore>((set, get) => ({
  authReady: false,
  token: null,
  user: null,
  view: "chat",
  conversations: [],
  currentId: null,
  messages: [],
  messageOffset: 0,
  hasMoreMessages: false,
  resources: null,
  lowSpec: false,
  models: [],
  providers: [],
  projects: [],
  memories: [],
  network: null,
  settings: {},
  notices: [],
  streaming: false,
  streamText: "",
  toast: null,
  selectedModelId: null,
  mode: "general",

  showToast: (message, tone = "info") => {
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    set({ toast: { message, tone } });
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      if (get().toast?.message === message) set({ toast: null });
    }, 2000);
  },

  // Hovering keeps a notice readable; leaving resumes the same 2s window.
  pauseToast: () => {
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = null;
  },
  resumeToast: () => {
    if (toastTimer !== null || !get().toast) return;
    const message = get().toast!.message;
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      if (get().toast?.message === message) set({ toast: null });
    }, 2000);
  },
  dismissToast: () => {
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = null;
    set({ toast: null });
  },

  applyTheme: () => applyResolvedTheme(get().settings.theme ?? "system", get().lowSpec),

  init: async () => {
    try {
      await api.needsSetup();
      const stored = localStorage.getItem(TOKEN_KEY);
      if (stored) {
        const user = await api.me(stored).catch(() => null);
        if (user) {
          set({ token: stored, user });
          await get().refreshAll();
        } else {
          localStorage.removeItem(TOKEN_KEY);
        }
      }
    } catch (e) {
      get().showToast(String(e), "error");
    } finally {
      set({ authReady: true });
      get().applyTheme();
    }
  },

  setupOwner: async (username, displayName, password) => {
    const res = await api.setupOwner(username, displayName, password);
    localStorage.setItem(TOKEN_KEY, res.token);
    set({ token: res.token, user: res.user });
    await get().refreshAll();
  },

  syncLogin: async (url, username, password) => {
    const res = await api.syncLogin(url, username, password);
    localStorage.setItem(TOKEN_KEY, res.token);
    set({ token: res.token, user: res.user });
    await get().refreshAll();
  },

  login: async (username, password) => {
    const res = await api.login(username, password);
    localStorage.setItem(TOKEN_KEY, res.token);
    set({ token: res.token, user: res.user });
    await get().refreshAll();
  },

  logout: async () => {
    const token = get().token;
    if (token) await api.logout(token).catch(() => undefined);
    localStorage.removeItem(TOKEN_KEY);
    set({ token: null, user: null, conversations: [], messages: [], currentId: null, view: "chat" });
  },

  setView: (view) => set({ view }),

  refreshAll: async () => {
    const token = get().token;
    if (!token) return;
    await Promise.all([
      get().loadConversations(),
      get().refreshModels(),
      get().refreshProviders(),
      get().refreshNetwork(),
      get().refreshProjects(),
    ]);
    const settings = await api.getAllSettings(token).catch(() => ({} as Record<string, string>));
    set({ settings, lowSpec: settings.low_spec === "1" });
    get().applyTheme();
    const models = get().models;
    const saved = settings.default_model_id;
    const current = get().selectedModelId;
    if (!current || !models.some((m) => m.id === current && m.installed)) {
      const local = models.find((m) => m.is_local && m.installed);
      set({
        selectedModelId:
          (saved && models.find((m) => m.id === saved && m.installed)?.id) ||
          local?.id ||
          models.find((m) => m.installed)?.id ||
          null,
      });
    }
    if (!get().currentId && get().conversations.length > 0) {
      await get().openConversation(get().conversations[0].id);
    }
  },

  loadConversations: async () => {
    const token = get().token;
    if (!token) return;
    const conversations = await api.listConversations(token, false).catch(() => []);
    set({ conversations });
  },

  openConversation: async (id) => {
    const token = get().token;
    if (!token) return;
    const pageLimit = get().lowSpec ? 60 : 100;
    const conv = await api.getConversation(token, id).catch(() => null);
    const messages = await api.listMessagesPaged(token, id, pageLimit, 0).catch(() => []);
    set({ currentId: id, messages, messageOffset: 0, hasMoreMessages: messages.length >= pageLimit, view: "chat", mode: conv?.mode ?? "general", selectedModelId: conv?.model_id ?? get().selectedModelId });
  },

  loadEarlierMessages: async () => {
    const { token, currentId, messageOffset, hasMoreMessages, lowSpec } = get();
    if (!token || !currentId || !hasMoreMessages) return;
    const pageLimit = lowSpec ? 60 : 100;
    const offset = messageOffset + pageLimit;
    const older = await api.listMessagesPaged(token, currentId, pageLimit, offset).catch(() => []);
    set((s) => ({ messages: [...older, ...s.messages], messageOffset: offset, hasMoreMessages: older.length >= pageLimit }));
  },

  newConversation: async (projectId) => {
    const token = get().token;
    if (!token) return;
    const conv = await api.createConversation(token, "New conversation", get().mode, "", projectId);
    set((s) => ({ conversations: [conv, ...s.conversations], currentId: conv.id, messages: [], messageOffset: 0, hasMoreMessages: false, view: "chat", notices: [] }));
  },

  setModel: async (id) => {
    const model = get().models.find((m) => m.id === id);
    set({ selectedModelId: id });
    const { token, currentId } = get();
    if (!token || !model) return;
    // Selecting a model installs it automatically — no trip to Model Management.
    if (!model.installed && model.is_local && model.capabilities && !model.capabilities.includes("embedding")) {
      get().showToast(`Installing ${model.display_name}…`, "info");
      try {
        await api.pullModel(token, model.name, model.size_bytes, false, (ev) => {
          if (ev.kind === "status") get().showToast(ev.text, "info");
        });
        await get().refreshModels();
        get().showToast(`${model.display_name} is ready`, "success");
      } catch (e) {
        get().showToast(String(e), "error");
        return;
      }
    }
    if (currentId) await api.setConversationMeta(token, currentId, undefined, undefined, id).catch(() => undefined);
  },

  setMode: async (mode) => {
    set({ mode });
    const { token, currentId } = get();
    if (token && currentId) await api.setConversationMeta(token, currentId, mode).catch(() => undefined);
  },

  setSettingValue: async (key, value) => {
    const prevSettings = get().settings;
    const prevLowSpec = get().lowSpec;
    set((s) => ({
      settings: { ...s.settings, [key]: value },
      ...(key === "low_spec" ? { lowSpec: value === "1" } : {}),
    }));
    const token = get().token;
    if (!token) return true;
    try {
      await api.setSetting(token, key, value);
      return true;
    } catch (e) {
      set({ settings: prevSettings, lowSpec: prevLowSpec });
      get().showToast(String(e), "error");
      return false;
    }
  },

  stop: async () => {
    await api.stopGeneration().catch(() => undefined);
  },

  send: async (text, attachments = []) => {
    const { token, currentId, selectedModelId, mode } = get();
    if (!token || !text.trim() || get().streaming) return;
    let conversationId = currentId;
    try {
      if (!conversationId) {
        const conv = await api.createConversation(token, "New conversation", mode);
        conversationId = conv.id;
        set((s) => ({ conversations: [conv, ...s.conversations], currentId: conv.id }));
      }
      const userMessage: Message = {
        id: `temp-${Date.now()}`,
        conversation_id: conversationId,
        role: "user",
        content: text,
        model_id: null,
        parent_id: null,
        branch: "main",
        token_count: 0,
        created_at: new Date().toISOString(),
      };
      set((s) => ({ messages: [...s.messages, userMessage], streamText: "", streaming: true, notices: [] }));

      let buffered = "";
      let flushTimer: number | null = null;
      const flush = () => {
        flushTimer = null;
        if (!buffered) return;
        const chunk = buffered;
        buffered = "";
        set((s) => ({ streamText: s.streamText + chunk }));
      };

      const handle = (event: StreamEvent) => {
        if (event.kind === "token") {
          buffered += event.text;
          if (flushTimer === null) {
            flushTimer = get().lowSpec
              ? window.setTimeout(flush, 60)
              : window.requestAnimationFrame(flush);
          }
        } else if (event.kind === "status" || event.kind === "switched") {
          if (event.kind === "switched" && event.model_id) set({ selectedModelId: event.model_id });
          set((s) => ({ notices: [...s.notices, event.text].slice(-3) }));
        } else if (event.kind === "done") {
          if (flushTimer !== null) {
            if (get().lowSpec) window.clearTimeout(flushTimer);
            else window.cancelAnimationFrame(flushTimer);
            flush();
          }
        }
      };

      await api.chatStream(
        { token, conversationId, userText: text, modelId: selectedModelId, attachments },
        handle,
      );

      if (flushTimer !== null) {
        if (get().lowSpec) window.clearTimeout(flushTimer);
        else window.cancelAnimationFrame(flushTimer);
        flush();
      }
      set({ streaming: false, streamText: "" });
      const pageLimit = get().lowSpec ? 60 : 100;
      const messages = await api.listMessagesPaged(token, conversationId, pageLimit, 0);
      set({ messages, messageOffset: 0, hasMoreMessages: messages.length >= pageLimit });
      await get().loadConversations();

      const conv = get().conversations.find((c) => c.id === conversationId);
      if (conv && conv.title === "New conversation") {
        const title = text.trim().replace(/\s+/g, " ").slice(0, 48);
        await api.renameConversation(token, conversationId, title).catch(() => undefined);
        await get().loadConversations();
      }
    } catch (e) {
      set({ streaming: false, streamText: "" });
      get().showToast(String(e), "error");
    }
  },

  refreshModels: async () => {
    const token = get().token;
    if (!token) return;
    const models = await api.listModels(token).catch(() => []);
    set({ models });
  },

  refreshProviders: async () => {
    const token = get().token;
    if (!token) return;
    set({ providers: await api.listProviders(token).catch(() => []) });
  },

  refreshNetwork: async () => {
    try {
      set({ network: await api.networkStatus() });
    } catch (e) {
      get().showToast(String(e), "error");
    }
  },

  refreshResources: async () => {
    const token = get().token;
    if (!token) return;
    try { set({ resources: await api.resourceStatus(token) }); }
    catch { /* telemetry is optional; never break the workspace */ }
  },

  refreshProjects: async () => {
    const token = get().token;
    if (!token) return;
    set({ projects: await api.listProjects(token).catch(() => []) });
  },

  refreshMemories: async () => {
    const token = get().token;
    if (!token) return;
    set({ memories: await api.listMemories(token).catch(() => []) });
  },
}));
