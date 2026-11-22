/**
 * Contratos IPC do Domínio de Carteiras EVM e Derivação BIP-39/BIP-44
 * Sincronizados com `src-tauri/src/commands/wallet_commands.rs`.
 */

export type WalletTarget = 'DAO' | 'CLIENT';
export type CustodyType = 'WATCH_ONLY' | 'CUSTODIAL_LOCAL';
export type WalletStatus = 'ACTIVE' | 'PENDING' | 'ROTATED';
export type KycStatus = 'UNVERIFIED' | 'SIMULATED_TEST' | 'VERIFIED';

export interface DerivedWalletPreview {
  index: number;
  derivation_path: string;
  address: string;
  label: string;
  network: string;
}

export interface GeneratePreviewResponse {
  session_id: string;
  words_count: number;
  previews: DerivedWalletPreview[];
}

export interface StoredWallet {
  id: number;
  target: WalletTarget;
  custody_type: CustodyType;
  user: string;
  label: string;
  derivation_path: string;
  network: string;
  address: string;
  status: WalletStatus;
  kyc_status: KycStatus;
  seed_words_count: number;
  created_at: string;
  vault_id?: string | null;
  client_doc?: string | null;
}

export interface SaveWalletsRequest {
  session_id: string;
  label: string;
  client_name?: string;
  client_doc?: string;
}

export interface GenerateSeedOptions {
  wordCount: number;
  target: WalletTarget;
  accountBranch: number;
  count: number;
  baseLabel: string;
  network: string;
}
