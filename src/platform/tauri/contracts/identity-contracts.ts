/**
 * Contratos IPC para Perfil e Identidade Civil do DevOS Desktop.
 *
 * Sincronizado com os modelos e comandos nativos em:
 * - src-tauri/src/modules/identity/models.rs
 * - src-tauri/src/commands/identity_commands.rs
 */

export type PersonType = 'PF' | 'PJ';

export type SocialField = 'facebook' | 'instagram' | 'linkedin' | 'twitter';

export type SocialLinks = Partial<Record<SocialField, string | null>>;

/**
 * Modelo de dados de Perfil e Qualificação Civil decifrado da custódia do cofre.
 */
export interface UserProfile {
  personType: PersonType;
  userNumber?: string;
  username: string;
  firstName: string;
  lastName: string;
  displayName: string;
  cpf: string;
  rg: string;
  rgIssuer: string;
  cnh: string;
  cnhCategory: string;
  motherName: string;
  fatherName: string;
  birthDate: string;
  nationality: string;
  maritalStatus: string;
  companyName: string;
  cnpj: string;
  legalRepresentative: string;
  legalRepresentativeCpf: string;
  email: string;
  phoneNumber: string;
  country: string;
  zipCode: string;
  state: string;
  city: string;
  neighborhood: string;
  address: string;
  addressNumber: string;
  complement: string;
  occupation: string;
  company: string;
  website: string;
  about: string;
  isPublic: boolean;
  completenessScore: number;
  revision: number;
  updatedAt: string;
  photoUrl?: string | null;
  coverUrl?: string | null;
  linkedProviders?: string[];
  socialLinks?: SocialLinks | null;
}

/**
 * Payload para salvar ou atualizar o perfil.
 */
export interface SaveUserProfilePayload {
  personType?: PersonType;
  /**
   * Identificador único emitido exclusivamente pelo servidor/D1 no padrão internacional
   * `<ISO2>-XXXXXX` (ex.: `BR-000001`). Campo somente leitura, não editável pelo cliente.
   */
  userNumber?: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  displayName?: string | null;
  cpf?: string;
  rg?: string;
  rgIssuer?: string;
  cnh?: string;
  cnhCategory?: string;
  motherName?: string;
  fatherName?: string;
  birthDate?: string;
  nationality?: string;
  maritalStatus?: string;
  companyName?: string;
  cnpj?: string;
  legalRepresentative?: string;
  legalRepresentativeCpf?: string;
  email?: string;
  phoneNumber?: string;
  country?: string;
  zipCode?: string;
  state?: string;
  city?: string;
  neighborhood?: string;
  address?: string;
  addressNumber?: string;
  complement?: string;
  occupation?: string;
  company?: string;
  website?: string;
  about?: string;
  isPublic?: boolean;
  photoUrl?: string | null;
  coverUrl?: string | null;
  linkedProviders?: string[];
  socialLinks?: SocialLinks | null;
  expectedRevision?: number | null;
  /** Campos (camelCase) limpos explicitamente pelo titular para remoção no cofre (LGPD). */
  clearFields?: string[];
}

/**
 * Preferências de canais e eventos de notificação do titular.
 * Contém exclusivamente flags booleanas (zero PII), pronto para sincronização futura no cofre/D1.
 */
export interface NotificationPreferences {
  email_notifications: boolean;
  sms_notifications: boolean;
  whatsapp_notifications: boolean;
  push_notifications: boolean;
  activity_comments: boolean;
  activity_transactions: boolean;
  security_alerts: boolean;
}

export type NotificationPreferenceKey = keyof NotificationPreferences;
