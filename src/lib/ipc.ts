import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  AttachmentInput,
  AuditLog,
  Conversation,
  HardwareInfo,
  LoginResponse,
  Memory,
  MemoryHit,
  Message,
  ModelInfo,
  NetworkStatus,
  PluginInfo,
  Project,
  ProjectFile,
  InferenceStat,
  SessionInfo,
  Provider,
  ResourceStatus,
  StorageInfo,
  BenchmarkSnapshot, ModelFit, GraphNode, GraphEdge, MeshPeer, MeshMessage, MeshStatus,
  PromptTrace, PrivacyEvent,
  SyncStatus,
  Note, Flashcard, Quiz, Mindmap, CalendarEvent, StudyPackResult, Sketch,
  StreamEvent,
  User,
} from "@/types";

/** Single typed boundary between React and the Rust backend. */
export const api = {
  // Auth
  needsSetup: () => invoke<boolean>("needs_setup"),
  setupOwner: (username: string, displayName: string, password: string) =>
    invoke<LoginResponse>("setup_owner", { username, displayName, password }),
  login: (username: string, password: string) => invoke<LoginResponse>("login", { username, password }),
  logout: (token: string) => invoke<boolean>("logout", { token }),
  me: (token: string) => invoke<User | null>("me", { token }),
  listUsers: (token: string) => invoke<User[]>("list_users", { token }),
  createUser: (token: string, username: string, displayName: string, password: string, role: string) =>
    invoke<User>("create_user", { token, username, displayName, password, role }),
  setUserDisabled: (token: string, userId: string, disabled: boolean) =>
    invoke<void>("set_user_disabled", { token, userId, disabled }),
  deleteUser: (token: string, userId: string) => invoke<void>("delete_user", { token, userId }),
  resetPassword: (token: string, userId: string, newPassword: string) =>
    invoke<void>("reset_password", { token, userId, newPassword }),
  setUserRole: (token: string, userId: string, role: string) =>
    invoke<void>("set_user_role", { token, userId, role }),
  setUsageLimit: (token: string, userId: string, limit: number) =>
    invoke<void>("set_usage_limit", { token, userId, limit }),
  listSessions: (token: string) => invoke<SessionInfo[]>("list_sessions", { token }),
  revokeUserSessions: (token: string, userId: string) => invoke<void>("revoke_user_sessions", { token, userId }),

  // Conversations
  createConversation: (token: string, title?: string, mode?: string, systemInstructions?: string, projectId?: string) =>
    invoke<Conversation>("create_conversation", { token, title, mode, systemInstructions, projectId }),
  listConversations: (token: string, includeArchived = false) =>
    invoke<Conversation[]>("list_conversations", { token, includeArchived }),
  getConversation: (token: string, id: string) => invoke<Conversation | null>("get_conversation", { token, id }),
  renameConversation: (token: string, id: string, title: string) =>
    invoke<void>("rename_conversation", { token, id, title }),
  setConversationFlags: (token: string, id: string, pinned?: boolean, archived?: boolean) =>
    invoke<void>("set_conversation_flags", { token, id, pinned, archived }),
  setConversationMeta: (token: string, id: string, mode?: string, systemInstructions?: string, modelId?: string) =>
    invoke<void>("set_conversation_meta", { token, id, mode, systemInstructions, modelId }),
  deleteConversation: (token: string, id: string) => invoke<void>("delete_conversation", { token, id }),
  listMessages: (token: string, conversationId: string, branch?: string) =>
    invoke<Message[]>("list_messages", { token, conversationId, branch }),
  listMessagesPaged: (token: string, conversationId: string, limit?: number, offset?: number) =>
    invoke<Message[]>("list_messages_paged", { token, conversationId, limit, offset }),
  editMessage: (token: string, messageId: string, content: string) =>
    invoke<void>("edit_message", { token, messageId, content }),
  branchConversation: (token: string, conversationId: string, fromMessageId: string) =>
    invoke<Conversation>("branch_conversation", { token, conversationId, fromMessageId }),
  searchMessages: (token: string, query: string, limit?: number) =>
    invoke<Message[]>("search_messages", { token, query, limit }),
  exportConversation: (token: string, conversationId: string) =>
    invoke<string>("export_conversation", { token, conversationId }),

  // Projects & memory
  listProjects: (token: string) => invoke<Project[]>("list_projects", { token }),
  createProject: (token: string, name: string, description?: string, instructions?: string) =>
    invoke<Project>("create_project", { token, name, description, instructions }),
  deleteProject: (token: string, id: string) => invoke<void>("delete_project", { token, id }),
  importProjectFolder: (token: string, projectId: string, path: string, maxFiles?: number) => invoke<number>("import_project_folder", { token, projectId, path, maxFiles }),
  listProjectFiles: (token: string, projectId: string) => invoke<ProjectFile[]>("list_project_files", { token, projectId }),
  searchProjectFiles: (token: string, projectId: string, query: string, limit?: number) => invoke<ProjectFile[]>("search_project_files", { token, projectId, query, limit }),
  listMemories: (token: string, projectId?: string) => invoke<Memory[]>("list_memories", { token, projectId }),
  addMemory: (token: string, content: string, category?: string, projectId?: string) =>
    invoke<Memory>("add_memory", { token, content, category, projectId }),
  deleteMemory: (token: string, id: string) => invoke<void>("delete_memory", { token, id }),
  indexMemory: (token: string, memoryId: string, text: string) => invoke<boolean>("index_memory", { token, memoryId, text }),
  searchMemoriesSemantic: (token: string, query: string, limit?: number) => invoke<MemoryHit[]>("search_memories_semantic", { token, query, limit }),

  // Models & providers
  discoverModels: (token: string) => invoke<ModelInfo[]>("discover_models", { token }),
  listModels: (token: string) => invoke<ModelInfo[]>("list_models", { token }),
  setDefaultModel: (token: string, modelId: string) => invoke<void>("set_default_model", { token, modelId }),
  updateModelParams: (token: string, modelId: string, displayName?: string, contextWindow?: number, paramsJson?: string) =>
    invoke<void>("update_model_params", { token, modelId, displayName, contextWindow, paramsJson }),
  pullModel: (token: string, modelName: string, estimatedBytes?: number, force?: boolean, onEvent?: (e: StreamEvent) => void) => {
    const channel = new Channel<StreamEvent>();
    if (onEvent) channel.onmessage = onEvent;
    return invoke<void>("pull_model", { token, modelName, estimatedBytes, force, onEvent: channel });
  },
  warmModel: (token: string, modelId: string) => invoke<void>("warm_model", { token, modelId }),
  inferenceStats: (token: string, conversationId: string, limit?: number) => invoke<InferenceStat[]>("inference_stats", { token, conversationId, limit }),
  processDocument: (token: string, name: string, mimeType: string, dataBase64: string) =>
    invoke<{ attachment: { name: string; mime_type: string; stored_path: string; size_bytes: number }; text: string; extractor: string }>(
      "process_document", { token, name, mimeType, dataBase64 }),
  removeModel: (token: string, modelId: string) => invoke<void>("remove_model", { token, modelId }),
  hardwareInfo: (token: string) => invoke<HardwareInfo>("hardware_info", { token }),
  listProviders: (token: string) => invoke<Provider[]>("list_providers", { token }),
  upsertProvider: (token: string, id: string, name: string, kind: string, baseUrl: string, enabled: boolean) =>
    invoke<void>("upsert_provider", { token, id, name, kind, baseUrl, enabled }),
  setProviderCredential: (token: string, providerId: string, apiKey: string) =>
    invoke<void>("set_provider_credential", { token, providerId, apiKey }),
  clearProviderCredential: (token: string, providerId: string) =>
    invoke<void>("clear_provider_credential", { token, providerId }),

  // AI
  chatStream: (
    args: { token: string; conversationId: string; userText: string; modelId?: string | null; attachments?: AttachmentInput[] },
    onEvent: (e: StreamEvent) => void,
  ) => {
    const channel = new Channel<StreamEvent>();
    channel.onmessage = onEvent;
    return invoke<void>("chat_stream", { ...args, onEvent: channel });
  },
  stopGeneration: () => invoke<void>("stop_generation"),
  networkStatus: () => invoke<NetworkStatus>("network_status"),

  // Settings & admin
  getAllSettings: (token: string) => invoke<Record<string, string>>("get_all_settings", { token }),
  setSetting: (token: string, key: string, value: string) => invoke<void>("set_setting", { token, key, value }),
  storageInfo: (token: string) => invoke<StorageInfo>("storage_info", { token }),
  exportBackup: (token: string, destination: string) => invoke<string>("export_backup", { token, destination }),
  restoreBackup: (token: string, source: string) => invoke<void>("restore_backup", { token, source }),
  auditLogs: (token: string, limit?: number) => invoke<AuditLog[]>("audit_logs", { token, limit }),
  listPlugins: (token: string) => invoke<PluginInfo[]>("list_plugins", { token }),
  installPlugin: (token: string, manifestPath: string) => invoke<void>("install_plugin", { token, manifestPath }),
  setPluginEnabled: (token: string, id: string, enabled: boolean) => invoke<void>("set_plugin_enabled", { token, id, enabled }),
  removePlugin: (token: string, id: string) => invoke<void>("remove_plugin", { token, id }),
  resourceStatus: (token: string) => invoke<ResourceStatus>("resource_status", { token }),
  knowledgeGraph: (token: string) => invoke<{ nodes: GraphNode[]; edges: GraphEdge[] }>("knowledge_graph", { token }),
  meshStart: (token: string) => invoke<string>("mesh_start", { token }),
  meshStop: (token: string) => invoke<void>("mesh_stop", { token }),
  meshQrSvg: (token: string) => invoke<string>("mesh_qr_svg", { token }),
  meshStatus: (token: string) => invoke<MeshStatus>("mesh_status", { token }),
  meshPair: (token: string, url: string) => invoke<MeshPeer>("mesh_pair", { token, url }),
  meshPeers: (token: string) => invoke<MeshPeer[]>("mesh_peers", { token }),
  meshSend: (token: string, peerId: string, content: string) => invoke<void>("mesh_send", { token, peerId, content }),
  meshPoll: (token: string) => invoke<number>("mesh_poll", { token }),
  meshMessages: (token: string, peerId: string, limit?: number) => invoke<MeshMessage[]>("mesh_messages", { token, peerId, limit }),
  compareDocuments: (token: string, titleA: string, contentA: string, titleB: string, contentB: string) =>
    invoke<string>("compare_documents", { token, titleA, contentA, titleB, contentB }),
  benchmarkSnapshot: (token: string) => invoke<BenchmarkSnapshot>("benchmark_snapshot", { token }),
  modelFit: (token: string, modelId: string) => invoke<ModelFit>("model_fit", { token, modelId }),
  modelFits: (token: string) => invoke<ModelFit[]>("model_fits", { token }),
  getPromptTrace: (token: string, messageId: string) => invoke<PromptTrace | null>("get_prompt_trace", { token, messageId }),
  listTraces: (token: string, conversationId: string) => invoke<PromptTrace[]>("list_traces", { token, conversationId }),
  privacyLedger: (token: string, limit?: number) => invoke<PrivacyEvent[]>("privacy_ledger", { token, limit }),
  exportTrace: (token: string, conversationId: string) => invoke<string>("export_trace", { token, conversationId }),
  checkOceanic: (token: string, executablePath: string) => invoke<boolean>("check_oceanic", { token, executablePath }),
  startLanSync: (token: string) => invoke<string>("start_lan_sync", { token }),
  stopLanSync: (token: string) => invoke<void>("stop_lan_sync", { token }),
  syncStatus: (token: string) => invoke<SyncStatus>("sync_status", { token }),
  syncQrSvg: (token: string) => invoke<string>("sync_qr_svg", { token }),
  pullSync: (token: string, url: string) => invoke<number>("pull_sync", { token, url }),
  syncLogin: (url: string, username: string, password: string, displayName?: string) => invoke<LoginResponse>("sync_login", { url, username, password, displayName }),
  listSyncConflicts: (token: string) => invoke<{ id: string; entity: string; entity_id: string; local_updated: string; remote_updated: string; resolution: string; created_at: string }[]>("list_sync_conflicts", { token }),
  resolveSyncConflict: (token: string, id: string, choice: string) => invoke<void>("resolve_sync_conflict", { token, id, choice }),
  launchOceanic: (token: string, executablePath: string) => invoke<void>("launch_oceanic", { token, executablePath }),
  listNotes: (token: string, projectId?: string) => invoke<Note[]>("list_notes", { token, projectId }),
  saveNote: (token: string, id: string | null, title: string, content: string, projectId?: string) => invoke<Note>("save_note", { token, id, title, content, projectId }),
  deleteNote: (token: string, id: string) => invoke<void>("delete_note", { token, id }),
  generateStudyPack: (token: string, sourceType: string, sourceId: string, projectId?: string, title?: string) => invoke<StudyPackResult>("generate_study_pack", { token, sourceType, sourceId, projectId, title }),
  listFlashcards: (token: string, dueOnly?: boolean) => invoke<Flashcard[]>("list_flashcards", { token, dueOnly }),
  reviewFlashcard: (token: string, id: string, quality: number) => invoke<void>("review_flashcard", { token, id, quality }),
  listQuizzes: (token: string) => invoke<Quiz[]>("list_quizzes", { token }),
  listMindmaps: (token: string) => invoke<Mindmap[]>("list_mindmaps", { token }),
  listCalendarEvents: (token: string) => invoke<CalendarEvent[]>("list_calendar_events", { token }),
  addCalendarEvent: (token: string, title: string, dueAt: string) => invoke<void>("add_calendar_event", { token, title, dueAt }),
  deleteCalendarEvent: (token: string, id: string) => invoke<void>("delete_calendar_event", { token, id }),
  saveSketch: (token: string, id: string | null, name: string, data: string, projectId?: string) => invoke<Sketch>("save_sketch", { token, id, name, data, projectId }),
  listSketches: (token: string) => invoke<Sketch[]>("list_sketches", { token }),
  deleteSketch: (token: string, id: string) => invoke<void>("delete_sketch", { token, id }),
  listTrashedNotes: (token: string) => invoke<Note[]>("list_trashed_notes", { token }),
  restoreNote: (token: string, id: string) => invoke<void>("restore_note", { token, id }),
  listCanvasNodes: (token: string) => invoke<{ id: string; note_id: string; x: number; y: number }[]>("list_canvas_nodes", { token }),
  saveCanvasNode: (token: string, noteId: string, x: number, y: number) => invoke<void>("save_canvas_node", { token, noteId, x, y }),
  exportWorkspace: (token: string) => invoke<string>("export_workspace", { token }),
  importWorkspace: (token: string, json: string) => invoke<void>("import_workspace", { token, json }),
  ping: () => invoke<string>("ping"),
};
