import fs from 'fs';
import path from 'path';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

export function initAdminFirebase(configPath = path.resolve('./firebase-applet-config.json')) {
  if (!fs.existsSync(configPath)) {
    return { app: null, db: null, auth: null, config: null };
  }

  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const projectId = String(config?.projectId || '').trim();
  if (!projectId || projectId === 'remixed-project-id') {
    return { app: null, db: null, auth: null, config };
  }

  const app = getApps().length
    ? getApp()
    : initializeApp({ projectId });

  const databaseId = String(config?.firestoreDatabaseId || '').trim();
  const db =
    databaseId && databaseId !== '(default)' && databaseId !== 'remixed-firestore-database-id'
      ? getFirestore(app, databaseId)
      : getFirestore(app);

  const auth = getAuth(app);
  return { app, db, auth, config };
}

function wrapSnapshot(snap) {
  return {
    id: snap.id,
    ref: snap.ref,
    exists: () => Boolean(snap.exists),
    data: () => snap.data()
  };
}

export function collection(db, ...pathSegments) {
  if (!db) throw new Error('Firestore Admin instance is not initialized.');
  return db.collection(pathSegments.filter(Boolean).join('/'));
}

export function doc(dbOrCollectionRef, ...pathSegments) {
  if (!dbOrCollectionRef) throw new Error('Firestore Admin reference is not initialized.');
  if (typeof dbOrCollectionRef.doc === 'function' && typeof dbOrCollectionRef.collection === 'function') {
    // db instance
    return dbOrCollectionRef.doc(pathSegments.filter(Boolean).join('/'));
  }
  if (typeof dbOrCollectionRef.doc === 'function') {
    // CollectionReference
    const clean = pathSegments.filter(Boolean).join('/');
    return clean ? dbOrCollectionRef.doc(clean) : dbOrCollectionRef.doc();
  }
  throw new Error('Invalid Firestore reference passed to doc().');
}

export function where(fieldPath, opStr, value) {
  return { type: 'where', fieldPath, opStr, value };
}

export function limit(n) {
  return { type: 'limit', value: Number(n) };
}

export function query(baseRef, ...constraints) {
  let q = baseRef;
  for (const c of constraints) {
    if (!c) continue;
    if (c.type === 'where') {
      q = q.where(c.fieldPath, c.opStr, c.value);
    } else if (c.type === 'limit') {
      q = q.limit(c.value);
    }
  }
  return q;
}

export async function getDoc(docRef) {
  const snap = await docRef.get();
  return wrapSnapshot(snap);
}

export async function getDocs(queryOrCollectionRef) {
  const snap = await queryOrCollectionRef.get();
  const wrappedDocs = snap.docs.map(wrapSnapshot);
  return {
    empty: snap.empty,
    size: snap.size,
    docs: wrappedDocs,
    forEach: (cb) => wrappedDocs.forEach(cb)
  };
}

export async function setDoc(docRef, data, options) {
  if (options && typeof options === 'object') {
    return docRef.set(data, options);
  }
  return docRef.set(data);
}

export async function updateDoc(docRef, data) {
  return docRef.update(data);
}

export async function deleteDoc(docRef) {
  return docRef.delete();
}

export async function addDoc(colRef, data) {
  return colRef.add(data);
}
