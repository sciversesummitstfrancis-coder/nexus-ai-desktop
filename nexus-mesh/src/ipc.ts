import { invoke } from "@tauri-apps/api/core";

export interface Account {
  id: string;
  username: string;
  real_name: string;
}

export interface AccountSession {
  token: string;
  account: Account;
}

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
  setupNeeded: () => invoke<boolean>("account_setup_needed"),
  register: (username: string, realName: string, password: string) =>
    invoke<AccountSession>("account_register", { username, realName, password }),
  login: (username: string, password: string) =>
    invoke<AccountSession>("account_login", { username, password }),
  me: (token: string) => invoke<Account>("account_me", { token }),
  logout: (token: string) => invoke<void>("account_logout", { token }),

  identity: () => invoke<Identity>("identity"),
  status: () => invoke<Status>("mesh_status"),
  start: () => invoke<string>("mesh_start"),
  stop: () => invoke<void>("mesh_stop"),
  qr: () => invoke<string>("mesh_qr_svg"),
  discovered: () => invoke<Peer[]>("mesh_discovered"),
  pair: (url: string) => invoke<Peer>("mesh_pair", { url }),
  peers: () => invoke<Peer[]>("mesh_peers"),
  removePeer: (id: string) => invoke<void>("mesh_remove_peer", { id }),
  send: (peerId: string, content: string) => invoke<void>("mesh_send", { peerId, content }),
  poll: () => invoke<number>("mesh_poll"),
  messages: (peerId: string, limit: number = 200) => invoke<MeshMessage[]>("mesh_messages", { peerId, limit }),
};
