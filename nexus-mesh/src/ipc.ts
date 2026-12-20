import { invoke } from "@tauri-apps/api/core";

export interface Identity {
  device_id: string;
  name: string;
  url: string;
  secret: string;
}

export interface Status {
  running: boolean;
  url: string;
  device_id: string;
  name: string;
  queued: number;
}

export interface Peer {
  id: string;
  name: string;
  address: string;
  device_id: string;
  last_seen: string | null;
}

export interface MeshMessage {
  id: string;
  peer_id: string;
  direction: "in" | "out";
  content: string;
  state: string;
  created_at: string;
}

export const api = {
  identity: () => invoke<Identity>("identity"),
  status: () => invoke<Status>("mesh_status"),
  start: () => invoke<string>("mesh_start"),
  stop: () => invoke<void>("mesh_stop"),
  qr: () => invoke<string>("mesh_qr_svg"),
  pair: (url: string) => invoke<Peer>("mesh_pair", { url }),
  peers: () => invoke<Peer[]>("mesh_peers"),
  renamePeer: (id: string, name: string) => invoke<void>("mesh_rename_peer", { id, name }),
  removePeer: (id: string) => invoke<void>("mesh_remove_peer", { id }),
  send: (peerId: string, content: string) => invoke<void>("mesh_send", { peerId, content }),
  poll: () => invoke<number>("mesh_poll"),
  messages: (peerId: string, limit: number = 200) => invoke<MeshMessage[]>("mesh_messages", { peerId, limit }),
  setName: (name: string) => invoke<void>("set_name", { name }),
};
