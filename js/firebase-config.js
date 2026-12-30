// COMPRAS DA CASA - Configuração do Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const keyParts = [
  "AIzaSyBlS7RDL",
  "gi5tIAxUgvLCf",
  "E2UpaZpWf8BJ8"
];

export const firebaseConfig = {
  apiKey: keyParts.join(""),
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
  console.warn("Cache offline persistente indisponível, usando modo padrão:", error);
  firestoreInstance = getFirestore(app);
}

export const db = firestoreInstance;
