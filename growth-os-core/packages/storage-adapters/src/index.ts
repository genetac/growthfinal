import type { BaseRecord } from '../../contracts/src/index.js';
export interface StorageAdapter {
  get<T extends BaseRecord>(type: string, id: string): Promise<T | null>;
  list<T extends BaseRecord>(type: string, scope?: Record<string, string>): Promise<T[]>;
  put<T extends BaseRecord>(record: T): Promise<T>;
  delete(type: string, id: string): Promise<void>;
  transaction<T>(operation: () => Promise<T>): Promise<T>;
}
export interface ChromeStorageAdapterOptions { prefix: string; area: 'local' | 'sync' | 'session'; }
export interface SqlStorageAdapterOptions { tenantId: string; transactionId?: string; }
