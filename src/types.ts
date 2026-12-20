export type RedactStyle = 'pixelate' | 'blur' | 'solid' | 'noise' | 'stamp';
export type RedactStrength = 'light' | 'medium' | 'heavy';
export type UiTheme = 'dark' | 'light';
export type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

export type SecretCategory =
  | 'api_key'
  | 'db_uri'
  | 'token'
  | 'email'
  | 'phone'
  | 'ip'
  | 'account_id'
  | 'card';

export interface DetectedSecret {
  id: string;
  category: SecretCategory;
  categoryLabel: string;
  maskedText: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RedactAnnotation {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  style: RedactStyle;
  strength: RedactStrength;
  source?: 'manual' | 'auto';
  secretCategory?: SecretCategory;
  secretLabel?: string;
  maskedPreview?: string;
}

export type MetadataCategory = 'exif' | 'text' | 'profile' | 'time' | 'gps' | 'other';

export interface MetadataEntry {
  key: string;
  value: string;
  category: MetadataCategory;
}

export interface MetadataReport {
  format: 'PNG' | 'JPEG' | 'WEBP' | 'UNKNOWN';
  fileSizeBytes: number;
  entries: MetadataEntry[];
}

export type SecurityGrade = 'hardened' | 'moderate' | 'exposed';

export interface SecurityAudit {
  grade: SecurityGrade;
  weakCount: number;
  message: string;
}

export interface PrivacyReceipt {
  originalHash: string;
  cleanHash: string;
  originalMetaCount: number;
  cleanMetaCount: number;
  redactedCount: number;
}

export interface RenderOptions {
  selectedId?: string | null;
  draftRedact?: Omit<RedactAnnotation, 'id'> | null;
  forExport?: boolean;
  peekOriginal?: boolean;
}
