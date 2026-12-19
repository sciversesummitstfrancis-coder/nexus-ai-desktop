export type Role = "OWNER" | "ADMIN" | "USER" | "GUEST";

export interface User {
  id: string; username: string; display_name: string; role: Role; disabled: boolean;
  created_at: string; last_login: string | null; usage_limit_tokens: number; usage_used_tokens: number;
}
export interface LoginResponse { token: string; user: User; }
export interface Conversation {
  id: string; user_id: string; project_id: string | null; parent_conversation_id: string | null;
  title: string; system_instructions: string; mode: string; model_id: string | null;
  pinned: boolean; archived: boolean; created_at: string; updated_at: string; message_count: number;
}
export interface Message {
  id: string; conversation_id: string; role: "user" | "assistant" | "system"; content: string;
  model_id: string | null; parent_id: string | null; branch: string; token_count: number; created_at: string;
}
export interface AttachmentInput { name: string; mime_type: string; data_base64: string; }
export interface Project {
  id: string; user_id: string; name: string; description: string; instructions: string;
  preferred_model: string | null; folder_path: string | null; created_at: string; updated_at: string;
}
export interface Memory {
  id: string; user_id: string; project_id: string | null; content: string; category: string;
  source: string; verified: boolean; created_at: string; updated_at: string;
}
export interface ModelInfo {
  id: string; name: string; display_name: string; provider_id: string; family: string;
  context_window: number; capabilities: string[]; is_local: boolean; installed: boolean;
  size_bytes: number; quant: string; params_json: string; description: string; updated_at: string;
}
export interface Provider {
  id: string; name: string; kind: "ollama" | "llamacpp" | "openai_compat" | "anthropic";
  base_url: string; is_local: boolean; enabled: boolean; has_credentials: boolean; config_json: string;
}
export interface NetworkStatus { online: boolean; ollama_available: boolean; llamacpp_available: boolean; checked_at: string; }
export interface HardwareInfo {
  os: string; arch: string; cpu_cores: number; total_ram_gb: number; free_disk_gb: number;
  gpu_hint: string; recommendation: string;
}
export interface StreamEvent { kind: "status" | "token" | "done" | "error" | "switched"; text: string; model_id: string | null; message_id: string | null; }
export interface PluginInfo {
  id: string; name: string; version: string; description: string; enabled: boolean;
  permissions: string[]; installed_at: string;
}
export interface ModelMemory { name: string; size_gb: number; vram_gb: number; processor: string; }
export interface ResourceStatus {
  app_rss_mb: number; system_total_gb: number; system_available_gb: number; cpu_percent: number;
  model_memory: ModelMemory[]; active_model: string; execution: string; inference_status: string;
  vram_note: string; pressure_percent: number; checked_at: string;
}
export interface Note { id: string; user_id: string; project_id: string | null; title: string; content: string; created_at: string; updated_at: string; }
export interface Flashcard { id: string; project_id: string | null; front: string; back: string; ease: number; interval_days: number; reps: number; due_at: string; }
export interface Quiz { id: string; project_id: string | null; title: string; questions_json: string; created_at: string; }
export interface Mindmap { id: string; project_id: string | null; title: string; mermaid: string; outline: string; updated_at: string; }
export interface CalendarEvent { id: string; project_id: string | null; title: string; due_at: string; source: string; }
export interface Sketch { id: string; project_id: string | null; name: string; data: string; updated_at: string; }
export interface StudyPackResult { cards: number; questions: number; deadlines: number; mindmap: string; }
export interface InferenceStat {
  id: string; conversation_id: string; model_id: string | null; prompt_tokens: number;
  completion_tokens: number; elapsed_ms: number; ttft_ms: number; created_at: string;
}
export interface PromptTrace {
  id: string; message_id: string | null; conversation_id: string; model_id: string | null;
  provider: string; provider_path: string; system_prompt: string; prompt_messages_json: string;
  context_tokens: number; ttft_ms: number; elapsed_ms: number; prompt_tokens: number;
  completion_tokens: number; created_at: string;
}
export interface PrivacyEvent { id: string; user_id: string; kind: string; target: string; details: string; created_at: string; }
export interface MemoryHit { memory: Memory; score: number; }
export interface ProjectFile { id: string; project_id: string; name: string; source_path: string; mime_type: string; size_bytes: number; created_at: string; }
export interface SessionInfo { token_prefix: string; user_id: string; created_at: string; expires_at: string; label: string | null; }
export interface SyncStatus { running: boolean; url: string; token: string; }
export interface ModelFit { model_id: string; score: number; verdict: string; reason: string; needed_gb: number; available_gb: number; }
export interface MeshPeer { id: string; name: string; address: string; device_id: string; last_seen: string | null; }
export interface MeshMessage { id: string; peer_id: string; direction: string; content: string; state: string; created_at: string; }
export interface MeshStatus { running: boolean; url: string; device_id: string; queued: number; }

export interface GraphNode { id: string; label: string; kind: string; ref_id: string; }
export interface GraphEdge { source: string; target: string; kind: string; }
export interface BenchmarkSnapshot {
  startup_ms: number; uptime_s: number; app_rss_mb: number; peak_rss_mb: number;
  system_total_gb: number; system_available_gb: number; cpu_percent: number;
  database_bytes: number; conversations: number; messages: number; models: number; tokens_per_sec: number;
}
export interface AuditLog { id: string; user_id: string | null; action: string; target: string; details: string; success: boolean; created_at: string; }
export interface StorageInfo { data_dir: string; database_bytes: number; uploads_bytes: number; }
export type View = "chat" | "models" | "plugins" | "settings" | "admin" | "projects" | "memories" | "search" | "system" | "study" | "profile" | "graph" | "mesh" | "messages";
export const CHAT_MODES = [
  { id: "general", label: "General Assistant", description: "Everyday help, reasoning and questions" },
  { id: "coding", label: "Coding Assistant", description: "Correct, minimal code with clear trade-offs" },
  { id: "research", label: "Research Assistant", description: "Evidence-first answers with uncertainty" },
  { id: "writing", label: "Writing Assistant", description: "Polished prose for a chosen audience" },
  { id: "study", label: "Study Assistant", description: "Step-by-step teaching and checks" },
  { id: "document", label: "Document Analyst", description: "Answer strictly from uploaded files" },
  { id: "creative", label: "Creative Assistant", description: "Original ideas within your constraints" },
] as const;
