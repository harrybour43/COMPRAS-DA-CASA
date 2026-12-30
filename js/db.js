// COMPRAS DA CASA - Banco Firestore em tempo real (js/db.js)
import {
  collection,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  arrayUnion,
  arrayRemove,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";

export const APP_VERSION = "1.3.0";

export const CATEGORIAS_PADRAO = [
  "Mercearia",
  "Hortifruti",
  "Laticínios",
  "Carnes e Frios",
  "Padaria",
  "Bebidas",
  "Limpeza",
  "Higiene",
  "Congelados",
  "Pet",
  "Farmácia",
  "Outros"
];

export const UNIDADES_QUANTIDADE = ["un", "pct", "cx", "fd", "dz", "kg", "g", "L", "ml"];
export const UNIDADES_VOLUME = ["", "ml", "L", "g", "kg", "un", "m"];

export function normalizarTextoBusca(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function normalizarCategoria(tipo) {
  const limpo = (tipo || "").trim();
  if (!limpo) return "Outros";
  const mapaLegado = {
    Laticinios: "Laticínios",
    Farmacia: "Farmácia"
  };
  return mapaLegado[limpo] || limpo;
}

function gerarSlugCatalogo(nome, marca = "") {
  const base = normalizarTextoBusca(marca ? `${nome} ${marca}` : nome)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (base || `item-${Date.now()}`).slice(0, 80);
}

export function nomeExibicaoUsuario(user) {
  if (!user) return "Familiar";
  if (user.displayName && user.displayName.trim()) return user.displayName.trim();
  if (user.email) return user.email.split("@")[0];
  return "Familiar";
}

function normalizarNumero(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const texto = String(valor).trim().replace(",", ".");
  const num = Number(texto);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function gerarCodigoConvite(tamanho = 6) {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let codigo = "";

  if (window.crypto && window.crypto.getRandomValues) {
    const bytes = new Uint8Array(tamanho);
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < tamanho; i++) {
      codigo += alfabeto[bytes[i] % alfabeto.length];
    }
    return codigo;
  }

  for (let i = 0; i < tamanho; i++) {
    codigo += alfabeto[Math.floor(Math.random() * alfabeto.length)];
  }
  return codigo;
}

// ============================================================================
// 1. PERFIL DO USUÁRIO, TUTORIAL E VÍNCULO FAMILIAR
// ============================================================================

export async function garantirPerfilUsuario(user) {
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);

  const dadosBasicos = {
    displayName: nomeExibicaoUsuario(user),
    email: user.email || "",
    updatedAt: serverTimestamp()
  };

  if (!snap.exists()) {
    await setDoc(userRef, {
      ...dadosBasicos,
      familyId: null,
      tutorialFamilyDone: false,
      tutorialMainDone: false,
      createdAt: serverTimestamp()
    });
    return {
      uid: user.uid,
      ...dadosBasicos,
      familyId: null,
      tutorialFamilyDone: false,
      tutorialMainDone: false
    };
  }

  await updateDoc(userRef, dadosBasicos);
  return { uid: user.uid, ...snap.data(), ...dadosBasicos };
}

export async function marcarTutorialConcluido(uid, fase) {
  if (!uid) return;
  const campo = fase === "family" ? "tutorialFamilyDone" : "tutorialMainDone";
  try {
    await setDoc(
      doc(db, "users", uid),
      {
        [campo]: true,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (error) {
    console.warn("Não foi possível salvar estado do tutorial:", error);
  }
}

export function observarPerfilUsuario(uid, onData, onError) {
  const userRef = doc(db, "users", uid);
  return onSnapshot(
    userRef,
    (snap) => {
      onData(snap.exists() ? { uid: snap.id, ...snap.data() } : null);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export function observarFamilia(familyId, onData, onError) {
  const familyRef = doc(db, "families", familyId);
  return onSnapshot(
    familyRef,
    (snap) => {
      onData(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function criarFamilia(user, nomeFamilia) {
  const nomeLimpo = (nomeFamilia || "").trim();
  if (!nomeLimpo) {
    throw new Error("Informe um nome para a casa ou família.");
  }

  const familyRef = doc(collection(db, "families"));
  const inviteCode = gerarCodigoConvite(6);
  const nomeUser = nomeExibicaoUsuario(user);

  await setDoc(familyRef, {
    name: nomeLimpo,
    inviteCode,
    createdBy: user.uid,
    memberUids: [user.uid],
    members: {
      [user.uid]: {
        name: nomeUser,
        email: user.email || "",
        joinedAt: new Date().toISOString()
      }
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  await setDoc(doc(db, "invites", inviteCode), {
    familyId: familyRef.id,
    familyName: nomeLimpo,
    createdBy: user.uid,
    createdAt: serverTimestamp()
  });

  await setDoc(
    doc(db, "users", user.uid),
    {
      displayName: nomeUser,
      email: user.email || "",
      familyId: familyRef.id,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  return { familyId: familyRef.id, inviteCode, name: nomeLimpo };
}

export async function entrarNaFamiliaPorCodigo(user, codigoDigitado) {
  const codigo = (codigoDigitado || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (codigo.length < 4) {
    throw new Error("Digite um código de convite válido.");
  }

  const inviteRef = doc(db, "invites", codigo);
  const inviteSnap = await getDoc(inviteRef);

  if (!inviteSnap.exists()) {
    throw new Error("Código de convite não encontrado. Confira com quem compartilhou.");
  }

  const { familyId, familyName } = inviteSnap.data();
  const familyRef = doc(db, "families", familyId);
  const nomeUser = nomeExibicaoUsuario(user);

  await updateDoc(familyRef, {
    memberUids: arrayUnion(user.uid),
    [`members.${user.uid}`]: {
      name: nomeUser,
      email: user.email || "",
      joinedAt: new Date().toISOString()
    },
    joinCodeAttempt: codigo,
    updatedAt: serverTimestamp()
  });

  await setDoc(
    doc(db, "users", user.uid),
    {
      displayName: nomeUser,
      email: user.email || "",
      familyId,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );

  return { familyId, familyName };
}

export async function regenerarCodigoConvite(familyId, codigoAntigo, nomeFamilia, user) {
  const novoCodigo = gerarCodigoConvite(6);
  const familyRef = doc(db, "families", familyId);

  await updateDoc(familyRef, {
    inviteCode: novoCodigo,
    updatedAt: serverTimestamp()
  });

  await setDoc(doc(db, "invites", novoCodigo), {
    familyId,
    familyName: nomeFamilia || "Compras da Casa",
    createdBy: user.uid,
    createdAt: serverTimestamp()
  });

  if (codigoAntigo && codigoAntigo !== novoCodigo) {
    try {
      await deleteDoc(doc(db, "invites", codigoAntigo));
    } catch {
      // Se o convite antigo já não existir, segue normalmente
    }
  }

  return novoCodigo;
}

export async function sairDaFamilia(user, familyId) {
  if (familyId) {
    try {
      await updateDoc(doc(db, "families", familyId), {
        memberUids: arrayRemove(user.uid),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.warn("Não foi possível remover UID da família:", error);
    }
  }

  await setDoc(
    doc(db, "users", user.uid),
    {
      familyId: null,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

// ============================================================================
// 2. CATÁLOGO DA CASA (AUTOCOMPLETE + THUMBNAILS PERSISTENTES)
// ============================================================================

export function observarCatalogo(familyId, onData, onError) {
  const catalogRef = collection(db, "families", familyId, "catalog");
  const q = query(catalogRef, orderBy("name", "asc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const produtos = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        type: normalizarCategoria(d.data().type)
      }));
      onData(produtos);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

async function salvarNoCatalogo(familyId, dadosNormalizados, removerFoto = false) {
  try {
    const slug = gerarSlugCatalogo(dadosNormalizados.name, dadosNormalizados.brand);
    const catRef = doc(db, "families", familyId, "catalog", slug);

    const payload = {
      name: dadosNormalizados.name,
      searchKey: normalizarTextoBusca(`${dadosNormalizados.name} ${dadosNormalizados.brand || ""}`),
      type: dadosNormalizados.type,
      unit: dadosNormalizados.unit,
      brand: dadosNormalizados.brand,
      volumeValue: dadosNormalizados.volumeValue,
      volumeUnit: dadosNormalizados.volumeUnit,
      lastPrice: dadosNormalizados.unitPrice,
      updatedAtClient: new Date().toISOString(),
      updatedAt: serverTimestamp()
    };

    if (dadosNormalizados.photo) {
      payload.photo = dadosNormalizados.photo;
    } else if (removerFoto) {
      payload.photo = null;
    }

    await setDoc(catRef, payload, { merge: true });
  } catch (error) {
    console.warn("Não foi possível atualizar o catálogo de autocomplete:", error);
  }
}

// ============================================================================
// 3. ITENS DA LISTA DE COMPRAS (TEMPO REAL + OFFLINE)
// ============================================================================

export function observarItens(familyId, onData, onError) {
  const itemsRef = collection(db, "families", familyId, "items");
  const q = query(itemsRef, orderBy("createdAtClient", "desc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const itens = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
        type: normalizarCategoria(d.data().type)
      }));
      onData(itens, {
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

function prepararDadosItem(dados) {
  const nome = (dados.name || "").trim();
  if (!nome) {
    throw new Error("Informe o nome do produto.");
  }

  const quantidade = normalizarNumero(dados.quantity);
  const volumeValor = normalizarNumero(dados.volumeValue);
  const precoUnitario = normalizarNumero(dados.unitPrice);

  return {
    name: nome,
    type: normalizarCategoria(dados.type),
    quantity: quantidade && quantidade > 0 ? quantidade : 1,
    unit: (dados.unit || "un").trim() || "un",
    brand: (dados.brand || "").trim(),
    volumeValue: volumeValor && volumeValor > 0 ? volumeValor : null,
    volumeUnit: volumeValor && volumeValor > 0 ? (dados.volumeUnit || "").trim() : "",
    unitPrice: precoUnitario !== null ? Number(precoUnitario.toFixed(2)) : null,
    notes: (dados.notes || "").trim(),
    photo: typeof dados.photo === "string" && dados.photo.startsWith("data:image/") ? dados.photo : null
  };
}

export async function adicionarItem(familyId, user, dados) {
  const base = prepararDadosItem(dados);

  const novoItem = {
    ...base,
    status: "pending",
    addedBy: {
      uid: user.uid,
      name: nomeExibicaoUsuario(user)
    },
    purchasedBy: null,
    purchasedAt: null,
    purchasedAtClient: null,
    location: null,
    createdAtClient: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const itemsRef = collection(db, "families", familyId, "items");
  const docRef = await addDoc(itemsRef, novoItem);
  salvarNoCatalogo(familyId, base, false);
  return docRef.id;
}

export async function atualizarItem(familyId, itemId, dados) {
  const base = prepararDadosItem(dados);
  const itemRef = doc(db, "families", familyId, "items", itemId);

  await updateDoc(itemRef, {
    ...base,
    updatedAt: serverTimestamp()
  });

  salvarNoCatalogo(familyId, base, Boolean(dados.photoRemoved));
}

export async function alternarStatusItem(familyId, item, user, localAtivo = null) {
  const itemRef = doc(db, "families", familyId, "items", item.id);
  const marcarComoComprado = item.status !== "purchased";

  if (marcarComoComprado) {
    const localCarimbo = localAtivo
      ? {
          placeName: localAtivo.placeName || "Local não informado",
          lat: typeof localAtivo.lat === "number" ? localAtivo.lat : null,
          lng: typeof localAtivo.lng === "number" ? localAtivo.lng : null,
          accuracy: typeof localAtivo.accuracy === "number" ? localAtivo.accuracy : null,
          source: localAtivo.source || "manual"
        }
      : {
          placeName: "Local não informado",
          lat: null,
          lng: null,
          accuracy: null,
          source: "none"
        };

    await updateDoc(itemRef, {
      status: "purchased",
      purchasedBy: {
        uid: user.uid,
        name: nomeExibicaoUsuario(user)
      },
      purchasedAtClient: new Date().toISOString(),
      purchasedAt: serverTimestamp(),
      location: localCarimbo,
      updatedAt: serverTimestamp()
    });
    return "purchased";
  }

  await updateDoc(itemRef, {
    status: "pending",
    purchasedBy: null,
    purchasedAtClient: null,
    purchasedAt: null,
    location: null,
    updatedAt: serverTimestamp()
  });
  return "pending";
}

export async function excluirItem(familyId, itemId) {
  await deleteDoc(doc(db, "families", familyId, "items", itemId));
}

export async function limparComprados(familyId, itensComprados = []) {
  if (!itensComprados.length) return 0;

  const tamanhoLote = 400;
  for (let i = 0; i < itensComprados.length; i += tamanhoLote) {
    const fatia = itensComprados.slice(i, i + tamanhoLote);
    const batch = writeBatch(db);
    for (const item of fatia) {
      batch.delete(doc(db, "families", familyId, "items", item.id));
    }
    await batch.commit();
  }

  return itensComprados.length;
}

// ============================================================================
// 4. MERCADOS SALVOS DA FAMÍLIA
// ============================================================================

export function observarMercados(familyId, onData, onError) {
  const storesRef = collection(db, "families", familyId, "stores");
  const q = query(storesRef, orderBy("name", "asc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const mercados = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));
      onData(mercados);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function salvarMercado(familyId, user, dados) {
  const nome = (dados.name || "").trim();
  if (!nome) {
    throw new Error("Informe o nome do mercado ou local.");
  }

  const storesRef = collection(db, "families", familyId, "stores");
  const docRef = await addDoc(storesRef, {
    name: nome,
    lat: typeof dados.lat === "number" ? Number(dados.lat.toFixed(6)) : null,
    lng: typeof dados.lng === "number" ? Number(dados.lng.toFixed(6)) : null,
    addedBy: nomeExibicaoUsuario(user),
    createdAt: serverTimestamp()
  });
  return docRef.id;
}

export async function excluirMercado(familyId, storeId) {
  await deleteDoc(doc(db, "families", familyId, "stores", storeId));
}

// ============================================================================
// 5. REPORT DE ERROS E SUGESTÕES DE MELHORIA
// ============================================================================

export async function enviarFeedback(user, familia, { tipo, mensagem }) {
  const texto = (mensagem || "").trim();
  if (texto.length < 5) {
    throw new Error("Escreva pelo menos alguns detalhes para enviar.");
  }

  const feedbackRef = collection(db, "feedback");
  const docRef = await addDoc(feedbackRef, {
    type: tipo === "erro" ? "erro" : "melhoria",
    message: texto,
    userId: user.uid,
    userName: nomeExibicaoUsuario(user),
    userEmail: user.email || "",
    familyId: familia?.id || null,
    familyName: familia?.name || "",
    appVersion: APP_VERSION,
    userAgent: navigator.userAgent || "",
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    online: navigator.onLine,
    createdAtClient: new Date().toISOString(),
    createdAt: serverTimestamp()
  });

  return docRef.id;
}
