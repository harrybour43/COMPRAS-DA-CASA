// COMPRAS DA CASA - Autenticação (Google e E-mail/Senha)
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { auth } from "./firebase-config.js";

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export function observarUsuario(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function verificarRetornoRedirect() {
  try {
    return await getRedirectResult(auth);
  } catch (error) {
    throw new Error(traduzirErroAuth(error));
  }
}

export async function entrarComGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    if (
      error?.code === "auth/popup-blocked" ||
      error?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw new Error(traduzirErroAuth(error));
  }
}

export async function entrarComEmail(email, senha) {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), senha);
    return cred.user;
  } catch (error) {
    throw new Error(traduzirErroAuth(error));
  }
}

export async function cadastrarComEmail(nome, email, senha) {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), senha);
    const nomeLimpo = (nome || "").trim();
    if (nomeLimpo) {
      await updateProfile(cred.user, { displayName: nomeLimpo });
    }
    return cred.user;
  } catch (error) {
    throw new Error(traduzirErroAuth(error));
  }
}

export async function redefinirSenha(email) {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    throw new Error(traduzirErroAuth(error));
  }
}

export async function sairDaConta() {
  await signOut(auth);
}

export function traduzirErroAuth(error) {
  const code = error?.code || "";
  const mapa = {
    "auth/invalid-email": "E-mail inválido. Confira o endereço digitado.",
    "auth/user-disabled": "Esta conta foi desativada.",
    "auth/user-not-found": "Nenhuma conta encontrada com este e-mail.",
    "auth/wrong-password": "Senha incorreta.",
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/email-already-in-use": "Este e-mail já está cadastrado. Tente entrar.",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/popup-closed-by-user": "Login com Google cancelado.",
    "auth/cancelled-popup-request": "Outra janela de login já estava aberta.",
    "auth/network-request-failed": "Sem conexão com a internet para fazer login.",
    "auth/too-many-requests": "Muitas tentativas seguidas. Aguarde alguns instantes.",
    "auth/unauthorized-domain":
      "Este endereço ainda não está autorizado no Firebase (Authentication > Settings > Authorized domains)."
  };
  return mapa[code] || error?.message || "Não foi possível entrar agora.";
}
