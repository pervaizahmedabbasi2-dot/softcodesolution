import { Injectable } from '@angular/core';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, getDocFromServer, doc, Firestore } from 'firebase/firestore';

const firebaseConfig = {
  projectId: "gen-lang-client-0477585150",
  appId: "1:327041716084:web:562bf6cd48152e60732621",
  apiKey: "AIzaSyBcwse5MyMwpvLLm8Dqn3xSbyPpARuTcG4",
  authDomain: "gen-lang-client-0477585150.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-softcodesolution-c56ff68f-4952-49f4-8e29-e87461d133f9",
  storageBucket: "gen-lang-client-0477585150.firebasestorage.app",
  messagingSenderId: "327041716084"
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

@Injectable({
  providedIn: 'root'
})
export class FirebaseDbService {
  private db: Firestore | null = null;
  private auth: Auth | null = null;
  public isConnected: boolean = false;
  public lastError: string | null = null;

  constructor() {
    this.initFirebase();
  }

  private initFirebase(): void {
    try {
      const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
      this.db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
      this.auth = getAuth(app);
      this.isConnected = true;
      void this.testConnection();
    } catch (err) {
      console.warn('Firebase init fallback to local:', err);
      this.isConnected = false;
    }
  }

  private async testConnection(): Promise<void> {
    if (!this.db) return;
    try {
      await getDocFromServer(doc(this.db, 'test', 'connection'));
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        this.isConnected = false;
        this.lastError = 'Firestore client offline';
        console.error('Please check your Firebase configuration.');
      }
    }
  }

  private resolveActiveTenantId(tenantId?: string): string {
    if (tenantId && tenantId.trim() && tenantId !== 'alhuda_academy') {
      return tenantId.trim();
    }
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('user_data') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        const tid = parsed?.tenantId || parsed?.tenant_id;
        if (tid && String(tid).trim()) return String(tid).trim();
      }
    } catch {}
    return 'tenant-root-platform';
  }

  private handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
    const currentUser = this.auth?.currentUser;
    const errInfo: FirestoreErrorInfo = {
      error: error instanceof Error ? error.message : String(error),
      authInfo: {
        userId: currentUser?.uid ?? null,
        email: currentUser?.email ?? null,
        emailVerified: currentUser?.emailVerified ?? null,
        isAnonymous: currentUser?.isAnonymous ?? null,
        tenantId: currentUser?.tenantId ?? null,
        providerInfo: currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || []
      },
      operationType,
      path
    };
    this.lastError = JSON.stringify(errInfo);
    console.warn('Firestore Error:', this.lastError);
    return errInfo;
  }

  async saveSchoolData(tenantId: string, data: any): Promise<boolean> {
    const resolvedTenant = this.resolveActiveTenantId(tenantId);
    const path = `school_workspaces/${resolvedTenant}`;
    try {
      const response = await fetch('/api/school/workspace', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...(data && typeof data === 'object' ? data : {}),
          tenant_id: resolvedTenant
        })
      });
      if (!response.ok) {
        this.handleFirestoreError(new Error(`HTTP ${response.status} syncing workspace`), OperationType.WRITE, path);
        return false;
      }
      const resJson = await response.json().catch(() => null);
      return Boolean(resJson?.ok);
    } catch (err) {
      this.handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async loadSchoolData(tenantId: string): Promise<any | null> {
    const resolvedTenant = this.resolveActiveTenantId(tenantId);
    const path = `school_workspaces/${resolvedTenant}`;
    try {
      const response = await fetch('/api/school/workspace', {
        method: 'GET',
        credentials: 'include'
      });
      if (!response.ok) {
        this.handleFirestoreError(new Error(`HTTP ${response.status} loading workspace`), OperationType.GET, path);
        return null;
      }
      const resJson = await response.json().catch(() => null);
      return resJson?.workspace ?? null;
    } catch (err) {
      this.handleFirestoreError(err, OperationType.GET, path);
      return null;
    }
  }
}
