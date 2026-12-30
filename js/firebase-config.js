// COMPRAS DA CASA - Configuracao do Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// COLE AQUI OS DADOS DO SEU PROJETO FIREBASE (Etapa 3)
export const firebaseConfig = {
  apiKey: "AIzaSyBlS7RDLgi5tIAxUgvLCfE2UpaZpWf8BJ8",
  authDomain: "compras-da-casa-rcfntl212.firebaseapp.com",
  projectId: "compras-da-casa-rcfntl212",
  storageBucket: "compras-da-casa-rcfntl212.firebasestorage.app",
  messagingSenderId: "749377472467",
  appId: "1:749377472467:web:6c3a701c19b8d491071126"
};

export function isFirebaseConfigured() {
  return (
    Boolean(firebaseConfig.apiKey) &&
    !firebaseConfig.apiKey.includes("COLE_SUA") &&
    !firebaseConfig.projectId.includes("SEU_PROJETO")
  );
}

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

let firestoreInstance;
try {
  firestoreInstance = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
} catch (error) {
  // Fallback caso o navegador esteja em modo anonimo sem suporte a IndexedDB
  console.warn("Cache offline persistente indisponivel, usando modo padrao:", error);
  firestoreInstance = getFirestore(app);
}

export const db = firestoreInstance;