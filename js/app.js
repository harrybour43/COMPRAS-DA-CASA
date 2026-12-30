// COMPRAS DA CASA - Controle principal (js/app.js)
import { isFirebaseConfigured } from "./firebase-config.js";
import {
  observarUsuario,
  verificarRetornoRedirect,
  entrarComGoogle,
  entrarComEmail,
  cadastrarComEmail,
  redefinirSenha,
  sairDaConta
} from "./auth.js";
import {
  CATEGORIAS_PADRAO,
  normalizarTextoBusca,
  normalizarCategoria,
  nomeExibicaoUsuario,
  garantirPerfilUsuario,
  marcarTutorialConcluido,
  observarPerfilUsuario,
  observarFamilia,
  criarFamilia,
  entrarNaFamiliaPorCodigo,
  regenerarCodigoConvite,
  sairDaFamilia,
  observarCatalogo,
  observarItens,
  adicionarItem,
  atualizarItem,
  alternarStatusItem,
  excluirItem,
  limparComprados,
  observarMercados,
  salvarMercado,
  excluirMercado,
  enviarFeedback
} from "./db.js";
import {
  obterLocalAtivo,
  definirLocalManual,
  limparLocalAtivo,
  detectarLocalAtual
} from "./location.js";
import {
  gerarThumbnailDaFoto,
  mostrarTela,
  mostrarToast,
  definirErroInline,
  popularSelectsPadrao,
  atualizarSeloSincronizacao,
  renderizarLocalAtivo,
  renderizarResumoEAbas,
  renderizarChipsCategorias,
  renderizarListaItens,
  renderizarAutocomplete,
  fecharAutocomplete,
  abrirLightbox,
  fecharLightbox,
  abrirModal,
  fecharModal,
  atualizarPreviaFoto,
  atualizarBadgeDetalhes,
  preencherModalItem,
  renderizarMercadosSalvos,
  renderizarModalFamilia,
  renderizarPassoTutorial,
  fecharOverlayTutorial
} from "./ui.js";

// ============================================================================
// DEFINIÇÃO DOS PASSOS DO MINI TUTORIAL GUIADO
// ============================================================================
const PASSOS_TUTORIAL = {
  family: [
    {
      selector: "#form-join-family",
      title: "Já tem o código da família?",
      desc: "Se alguém da casa já criou a lista, digite aqui o código de 6 letras. Você só precisa fazer isso no primeiro acesso."
    },
    {
      selector: "#form-create-family",
      title: "Ou crie a lista da sua casa",
      desc: "Se você for a primeira pessoa, escolha um nome (ex.: Compras da Casa) para criar a lista e gerar o código de convite."
    }
  ],
  main: [
    {
      selector: "#btn-open-family",
      title: "Perfil, casa e convites",
      desc: "Toque aqui para ver quem está na lista, copiar o código de convite, reportar erros/sugestões ou rever este tutorial."
    },
    {
      selector: "#btn-open-location",
      title: "Local da compra (GPS)",
      desc: "Escolha o mercado ou ative o GPS. Quando você marcar um item como comprado, data, hora e local ficam gravados automaticamente."
    },
    {
      selector: "#btn-add-item",
      title: "Adicionar produtos e fotos",
      desc: "Toque aqui para cadastrar um item. Você pode tirar foto com a câmera do celular e usar o autocomplete com miniatura."
    },
    {
      selector: "#tabs-status",
      title: "Marcar, editar e ampliar foto",
      desc: "Use Faltam e Comprados para acompanhar a compra. Toque no círculo do item para dar baixa, no cartão para editar e na foto para ampliar."
    }
  ]
};

// ============================================================================
// ESTADO GLOBAL
// ============================================================================
const estado = {
  user: null,
  profile: null,
  familyId: null,
  family: null,
  itens: [],
  catalogo: [],
  mercados: [],
  localAtivo: obterLocalAtivo(),
  abaAtiva: "pending",
  busca: "",
  categoriaFiltro: "ALL",
  modoAuth: "login",
  fotoRascunho: null,
  fotoRemovidaNoEditor: false,
  syncMeta: { fromCache: false, hasPendingWrites: false },
  gpsFalhouNaSessao: false,
  promessaGpsEmAndamento: null,
  deferredInstallPrompt: null,
  tutorial: {
    ativo: false,
    fase: null,
    indice: 0,
    passos: []
  }
};

let unsubPerfil = null;
let unsubFamilia = null;
let unsubItens = null;
let unsubCatalogo = null;
let unsubMercados = null;

// ============================================================================
// 1. PWA, ATUALIZAÇÃO AUTOMÁTICA E CONECTIVIDADE
// ============================================================================
function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  const tinhaControllerInicial = Boolean(navigator.serviceWorker.controller);
  let jaRecarregou = false;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (tinhaControllerInicial && !jaRecarregou) {
      jaRecarregou = true;
      window.location.reload();
    }
  });

  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("./sw.js");
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && navigator.onLine) {
          reg.update().catch(() => {});
        }
      });
    } catch (err) {
      console.warn("Service Worker não registrado:", err);
    }
  });
}

function configurarInstalacaoPwa() {
  const btnInstall = document.getElementById("btn-install-pwa");

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    estado.deferredInstallPrompt = event;
    btnInstall?.classList.remove("hidden");
  });

  window.addEventListener("appinstalled", () => {
    estado.deferredInstallPrompt = null;
    btnInstall?.classList.add("hidden");
    mostrarToast("COMPRAS DA CASA instalado na tela inicial!", "success");
  });

  btnInstall?.addEventListener("click", async () => {
    if (!estado.deferredInstallPrompt) return;
    estado.deferredInstallPrompt.prompt();
    const { outcome } = await estado.deferredInstallPrompt.userChoice;
    if (outcome === "accepted") {
      estado.deferredInstallPrompt = null;
      btnInstall.classList.add("hidden");
    }
  });
}

function configurarEventosRede() {
  const atualizar = () => {
    atualizarSeloSincronizacao({
      online: navigator.onLine,
      fromCache: estado.syncMeta.fromCache,
      hasPendingWrites: estado.syncMeta.hasPendingWrites
    });
  };

  window.addEventListener("online", () => {
    atualizar();
    mostrarToast("Conexão restabelecida. Sincronizando...", "success");
  });

  window.addEventListener("offline", () => {
    atualizar();
    mostrarToast("Sem internet. Suas alterações serão enviadas depois.");
  });
}

// ============================================================================
// 2. MINI TUTORIAL GUIADO (PRIMEIRO LOGIN + REVER TUTORIAL)
// ============================================================================
function chaveLocalTutorial(uid, fase) {
  return `compras_casa_tour_${uid}_${fase}`;
}

function tutorialJaVistoLocal(uid, fase) {
  try {
    return localStorage.getItem(chaveLocalTutorial(uid, fase)) === "1";
  } catch {
    return false;
  }
}

function salvarTutorialLocal(uid, fase) {
  try {
    localStorage.setItem(chaveLocalTutorial(uid, fase), "1");
  } catch {
    // Ignora erro de localStorage
  }
}

function iniciarTutorial(fase, forcar = false) {
  const passos = PASSOS_TUTORIAL[fase];
  if (!passos || !passos.length || !estado.user) return;

  if (!forcar) {
    const campoPerfil = fase === "family" ? "tutorialFamilyDone" : "tutorialMainDone";
    if (estado.profile?.[campoPerfil] || tutorialJaVistoLocal(estado.user.uid, fase)) {
      return;
    }
  }

  estado.tutorial = {
    ativo: true,
    fase,
    indice: 0,
    passos
  };

  renderizarPassoTutorial(passos[0], 0, passos.length);
}

async function encerrarTutorial(salvarComoVisto = true) {
  const faseAtual = estado.tutorial.fase;
  estado.tutorial.ativo = false;
  estado.tutorial.fase = null;
  fecharOverlayTutorial();

  if (salvarComoVisto && estado.user && faseAtual) {
    salvarTutorialLocal(estado.user.uid, faseAtual);
    if (estado.profile) {
      const campo = faseAtual === "family" ? "tutorialFamilyDone" : "tutorialMainDone";
      estado.profile[campo] = true;
    }
    await marcarTutorialConcluido(estado.user.uid, faseAtual);
  }
}

function configurarEventosTutorial() {
  document.getElementById("btn-tour-skip")?.addEventListener("click", () => {
    encerrarTutorial(true);
  });

  document.getElementById("btn-tour-prev")?.addEventListener("click", () => {
    if (!estado.tutorial.ativo || estado.tutorial.indice <= 0) return;
    estado.tutorial.indice -= 1;
    const { passos, indice } = estado.tutorial;
    renderizarPassoTutorial(passos[indice], indice, passos.length);
  });

  document.getElementById("btn-tour-next")?.addEventListener("click", () => {
    if (!estado.tutorial.ativo) return;
    const { passos, indice } = estado.tutorial;
    if (indice < passos.length - 1) {
      estado.tutorial.indice += 1;
      renderizarPassoTutorial(
        passos[estado.tutorial.indice],
        estado.tutorial.indice,
        passos.length
      );
    } else {
      encerrarTutorial(true);
    }
  });

  window.addEventListener("resize", () => {
    if (!estado.tutorial.ativo) return;
    const { passos, indice } = estado.tutorial;
    renderizarPassoTutorial(passos[indice], indice, passos.length);
  });
}

// ============================================================================
// 3. LISTENERS EM TEMPO REAL
// ============================================================================
function limparListenersFamilia() {
  if (unsubFamilia) { unsubFamilia(); unsubFamilia = null; }
  if (unsubItens) { unsubItens(); unsubItens = null; }
  if (unsubCatalogo) { unsubCatalogo(); unsubCatalogo = null; }
  if (unsubMercados) { unsubMercados(); unsubMercados = null; }
  estado.familyId = null;
  estado.family = null;
  estado.itens = [];
  estado.catalogo = [];
  estado.mercados = [];
}

function limparTodosListeners() {
  if (unsubPerfil) { unsubPerfil(); unsubPerfil = null; }
  limparListenersFamilia();
}

function aplicarFiltrosERenderizar() {
  const itensDaAba = estado.itens.filter((item) =>
    estado.abaAtiva === "purchased"
      ? item.status === "purchased"
      : item.status !== "purchased"
  );

  if (
    estado.categoriaFiltro !== "ALL" &&
    !itensDaAba.some((i) => normalizarCategoria(i.type) === estado.categoriaFiltro)
  ) {
    estado.categoriaFiltro = "ALL";
  }

  const termo = normalizarTextoBusca(estado.busca);
  const filtrados = itensDaAba.filter((item) => {
    if (
      estado.categoriaFiltro !== "ALL" &&
      normalizarCategoria(item.type) !== estado.categoriaFiltro
    ) {
      return false;
    }

    if (termo) {
      const texto = normalizarTextoBusca(
        `${item.name || ""} ${item.brand || ""} ${item.type || ""} ${item.notes || ""}`
      );
      if (!texto.includes(termo)) return false;
    }

    return true;
  });

  renderizarResumoEAbas(estado.itens, estado.abaAtiva);
  renderizarChipsCategorias(itensDaAba, estado.categoriaFiltro);
  renderizarListaItens(
    filtrados,
    estado.abaAtiva,
    Boolean(termo) || estado.categoriaFiltro !== "ALL"
  );
}

function iniciarSessaoFamilia(familyId) {
  if (estado.familyId === familyId && unsubItens) return;
  limparListenersFamilia();
  estado.familyId = familyId;

  mostrarTela("main");
  renderizarLocalAtivo(estado.localAtivo);

  setTimeout(() => {
    if (estado.familyId === familyId) {
      iniciarTutorial("main", false);
    }
  }, 450);

  unsubFamilia = observarFamilia(
    familyId,
    (familia) => {
      estado.family = familia;
      const headerName = document.getElementById("header-family-name");
      if (headerName) headerName.textContent = familia?.name || "COMPRAS DA CASA";
      renderizarModalFamilia(familia, estado.user?.uid);
    },
    (err) => {
      console.error("Erro ao observar família:", err);
      mostrarToast("Sem permissão para acessar esta casa.", "error");
    }
  );

  unsubItens = observarItens(
    familyId,
    (itens, meta) => {
      estado.itens = itens;
      estado.syncMeta = meta;
      atualizarSeloSincronizacao({
        online: navigator.onLine,
        fromCache: meta.fromCache,
        hasPendingWrites: meta.hasPendingWrites
      });
      aplicarFiltrosERenderizar();
    },
    (err) => {
      console.error("Erro ao observar itens:", err);
      mostrarToast("Erro ao carregar os itens da lista.", "error");
    }
  );

  unsubCatalogo = observarCatalogo(
    familyId,
    (produtos) => {
      estado.catalogo = produtos;
    },
    (err) => {
      console.warn("Erro ao carregar catálogo de autocomplete:", err);
    }
  );

  unsubMercados = observarMercados(
    familyId,
    (mercados) => {
      estado.mercados = mercados;
      renderizarMercadosSalvos(mercados);
    },
    (err) => {
      console.warn("Erro ao carregar mercados salvos:", err);
    }
  );
}

// ============================================================================
// 4. AUTOCOMPLETE COM THUMBNAIL
// ============================================================================
function obterBaseAutocomplete() {
  const mapa = new Map();

  for (const prod of estado.catalogo) {
    mapa.set(prod.id, prod);
  }

  for (const item of estado.itens) {
    const chave = normalizarTextoBusca(`${item.name || ""}|${item.brand || ""}`);
    const jaExiste = Array.from(mapa.values()).some(
      (p) => normalizarTextoBusca(`${p.name || ""}|${p.brand || ""}`) === chave
    );
    if (!jaExiste && item.name) {
      mapa.set(`item-${item.id}`, {
        id: `item-${item.id}`,
        name: item.name,
        brand: item.brand || "",
        type: normalizarCategoria(item.type),
        unit: item.unit || "un",
        volumeValue: item.volumeValue ?? null,
        volumeUnit: item.volumeUnit || "",
        lastPrice: item.unitPrice ?? null,
        photo: item.photo || null,
        updatedAtClient: item.createdAtClient || ""
      });
    }
  }

  return Array.from(mapa.values());
}

function buscarSugestoesAutocomplete(textoDigitado) {
  const base = obterBaseAutocomplete();
  if (!base.length) return [];

  const termo = normalizarTextoBusca(textoDigitado);

  if (!termo) {
    return base
      .slice()
      .sort((a, b) => (b.updatedAtClient || "").localeCompare(a.updatedAtClient || ""))
      .slice(0, 5);
  }

  const filtrados = base.filter((prod) => {
    const alvo = normalizarTextoBusca(`${prod.name || ""} ${prod.brand || ""}`);
    return alvo.includes(termo);
  });

  filtrados.sort((a, b) => {
    const aStarts = normalizarTextoBusca(a.name).startsWith(termo) ? 0 : 1;
    const bStarts = normalizarTextoBusca(b.name).startsWith(termo) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return (a.name || "").localeCompare(b.name || "", "pt-BR");
  });

  return filtrados.slice(0, 6);
}

function aplicarSugestaoAutocomplete(produto) {
  if (!produto) return;

  const categoria = normalizarCategoria(produto.type);

  document.getElementById("item-name").value = produto.name || "";
  document.getElementById("item-type").value = CATEGORIAS_PADRAO.includes(categoria)
    ? categoria
    : "Mercearia";
  document.getElementById("item-unit").value = produto.unit || "un";
  document.getElementById("item-brand").value = produto.brand || "";
  document.getElementById("item-volume-value").value = produto.volumeValue ?? "";
  document.getElementById("item-volume-unit").value = produto.volumeUnit || "";
  document.getElementById("item-price").value =
    typeof produto.lastPrice === "number"
      ? produto.lastPrice.toFixed(2).replace(".", ",")
      : "";

  if (produto.photo) {
    estado.fotoRascunho = produto.photo;
    estado.fotoRemovidaNoEditor = false;
    atualizarPreviaFoto(produto.photo, "Foto carregada do histórico. Toque nela para ampliar.");
  }

  atualizarBadgeDetalhes();
  fecharAutocomplete();
}

// ============================================================================
// 5. GEOLOCALIZAÇÃO AUTOMÁTICA E MANUAL
// ============================================================================
async function obterOuDetectarLocal(silencioso = false) {
  if (estado.localAtivo) return estado.localAtivo;
  if (silencioso && estado.gpsFalhouNaSessao) return null;

  if (!estado.promessaGpsEmAndamento) {
    estado.promessaGpsEmAndamento = detectarLocalAtual(estado.mercados)
      .then((local) => {
        estado.localAtivo = local;
        estado.gpsFalhouNaSessao = false;
        renderizarLocalAtivo(local);
        return local;
      })
      .catch((err) => {
        estado.gpsFalhouNaSessao = true;
        if (!silencioso) mostrarToast(err.message, "error", 4200);
        return null;
      })
      .finally(() => {
        estado.promessaGpsEmAndamento = null;
      });
  }

  return estado.promessaGpsEmAndamento;
}

async function forcarDeteccaoGps() {
  const btnModal = document.getElementById("btn-modal-gps");
  if (btnModal) {
    btnModal.disabled = true;
    btnModal.textContent = "Obtendo localização...";
  }

  try {
    const local = await detectarLocalAtual(estado.mercados);
    estado.localAtivo = local;
    estado.gpsFalhouNaSessao = false;
    renderizarLocalAtivo(local);
    mostrarToast(`Local definido: ${local.placeName}`, "success");
    return local;
  } catch (err) {
    estado.gpsFalhouNaSessao = true;
    mostrarToast(err.message, "error", 4200);
    return null;
  } finally {
    if (btnModal) {
      btnModal.disabled = false;
      btnModal.textContent = "Usar minha localização atual (GPS)";
    }
  }
}

// ============================================================================
// 6. EVENTOS DE AUTENTICAÇÃO, FAMÍLIA E FEEDBACK
// ============================================================================
function configurarEventosAuth() {
  const tabLogin = document.getElementById("auth-tab-login");
  const tabRegister = document.getElementById("auth-tab-register");
  const fieldName = document.getElementById("field-auth-name");
  const btnSubmit = document.getElementById("btn-auth-submit");
  const formAuth = document.getElementById("form-auth");

  const alternarModoAuth = (modo) => {
    estado.modoAuth = modo;
    const isRegister = modo === "register";
    tabLogin?.classList.toggle("active", !isRegister);
    tabRegister?.classList.toggle("active", isRegister);
    tabLogin?.setAttribute("aria-selected", !isRegister ? "true" : "false");
    tabRegister?.setAttribute("aria-selected", isRegister ? "true" : "false");
    fieldName?.classList.toggle("hidden", !isRegister);
    if (btnSubmit) btnSubmit.textContent = isRegister ? "Criar conta" : "Entrar";
    definirErroInline("auth-error", "");
  };

  tabLogin?.addEventListener("click", () => alternarModoAuth("login"));
  tabRegister?.addEventListener("click", () => alternarModoAuth("register"));

  document.getElementById("btn-google-login")?.addEventListener("click", async () => {
    definirErroInline("auth-error", "");
    try {
      await entrarComGoogle();
    } catch (err) {
      definirErroInline("auth-error", err.message);
    }
  });

  formAuth?.addEventListener("submit", async (e) => {
    e.preventDefault();
    definirErroInline("auth-error", "");

    const nome = document.getElementById("auth-name").value;
    const email = document.getElementById("auth-email").value;
    const senha = document.getElementById("auth-password").value;

    if (!email.trim() || senha.length < 6) {
      definirErroInline(
        "auth-error",
        "Preencha um e-mail válido e senha com pelo menos 6 caracteres."
      );
      return;
    }

    btnSubmit.disabled = true;
    try {
      if (estado.modoAuth === "register") {
        await cadastrarComEmail(nome, email, senha);
        mostrarToast("Conta criada com sucesso!", "success");
      } else {
        await entrarComEmail(email, senha);
      }
    } catch (err) {
      definirErroInline("auth-error", err.message);
    } finally {
      btnSubmit.disabled = false;
    }
  });

  document.getElementById("btn-forgot-password")?.addEventListener("click", async () => {
    definirErroInline("auth-error", "");
    const email = document.getElementById("auth-email").value.trim();
    if (!email) {
      definirErroInline(
        "auth-error",
        "Digite seu e-mail acima para receber o link de redefinição."
      );
      return;
    }
    try {
      await redefinirSenha(email);
      mostrarToast("Link de redefinição enviado para o seu e-mail.", "success", 4200);
    } catch (err) {
      definirErroInline("auth-error", err.message);
    }
  });
}

function configurarEventosFamiliaEFeedback() {
  document.getElementById("form-join-family")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    definirErroInline("family-error", "");
    const input = document.getElementById("input-invite-code");
    const btn = e.target.querySelector("button[type='submit']");

    btn.disabled = true;
    try {
      const res = await entrarNaFamiliaPorCodigo(estado.user, input.value);
      input.value = "";
      mostrarToast(`Você entrou em "${res.familyName}"!`, "success");
    } catch (err) {
      definirErroInline("family-error", err.message);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("form-create-family")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    definirErroInline("family-error", "");
    const input = document.getElementById("input-family-name");
    const btn = e.target.querySelector("button[type='submit']");

    btn.disabled = true;
    try {
      const res = await criarFamilia(estado.user, input.value);
      input.value = "";
      mostrarToast(`Casa criada! Código da família: ${res.inviteCode}`, "success", 4500);
    } catch (err) {
      definirErroInline("family-error", err.message);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("btn-family-logout")?.addEventListener("click", async () => {
    encerrarTutorial(false);
    await sairDaConta();
  });

  document.getElementById("btn-open-family")?.addEventListener("click", () => {
    renderizarModalFamilia(estado.family, estado.user?.uid);
    abrirModal("modal-family");
  });

  document.getElementById("btn-close-family-modal")?.addEventListener("click", () => {
    fecharModal("modal-family");
  });

  document.getElementById("btn-copy-code")?.addEventListener("click", async () => {
    const code = estado.family?.inviteCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      mostrarToast(`Código ${code} copiado!`, "success");
    } catch {
      mostrarToast(`Código da família: ${code}`, "info", 4500);
    }
  });

  document.getElementById("btn-regen-code")?.addEventListener("click", async () => {
    if (!estado.familyId || !estado.family) return;
    const ok = confirm(
      "Gerar um novo código? O código antigo deixará de funcionar para novos convites."
    );
    if (!ok) return;

    try {
      const novo = await regenerarCodigoConvite(
        estado.familyId,
        estado.family.inviteCode,
        estado.family.name,
        estado.user
      );
      mostrarToast(`Novo código gerado: ${novo}`, "success");
    } catch (err) {
      mostrarToast(err.message || "Não foi possível gerar novo código.", "error");
    }
  });

  document.getElementById("btn-replay-tour")?.addEventListener("click", () => {
    fecharModal("modal-family");
    setTimeout(() => iniciarTutorial("main", true), 150);
  });

  document.getElementById("btn-open-feedback")?.addEventListener("click", () => {
    fecharModal("modal-family");
    document.getElementById("feedback-type").value = "melhoria";
    document.getElementById("feedback-message").value = "";
    abrirModal("modal-feedback");
    setTimeout(() => document.getElementById("feedback-message")?.focus(), 80);
  });

  document.getElementById("btn-close-feedback-modal")?.addEventListener("click", () => {
    fecharModal("modal-feedback");
  });

  document.getElementById("form-feedback")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!estado.user) return;

    const btn = document.getElementById("btn-send-feedback");
    const tipo = document.getElementById("feedback-type").value;
    const mensagem = document.getElementById("feedback-message").value;

    btn.disabled = true;
    try {
      await enviarFeedback(estado.user, estado.family, { tipo, mensagem });
      fecharModal("modal-feedback");
      document.getElementById("feedback-message").value = "";
      mostrarToast("Mensagem enviada! Obrigado por ajudar a melhorar o app.", "success", 4000);
    } catch (err) {
      mostrarToast(err.message || "Não foi possível enviar sua mensagem.", "error");
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("btn-leave-family")?.addEventListener("click", async () => {
    const ok = confirm(
      "Deseja sair desta lista da casa? Você poderá entrar novamente com o código."
    );
    if (!ok) return;
    try {
      fecharModal("modal-family");
      await sairDaFamilia(estado.user, estado.familyId);
      mostrarToast("Você saiu da lista da casa.");
    } catch (err) {
      mostrarToast(err.message || "Erro ao sair da casa.", "error");
    }
  });

  document.getElementById("btn-logout")?.addEventListener("click", async () => {
    fecharModal("modal-family");
    encerrarTutorial(false);
    await sairDaConta();
  });
}

// ============================================================================
// 7. EVENTOS DA LISTA, MODAL DE ITEM, FOTO, ZOOM E AUTOCOMPLETE
// ============================================================================
function abrirEditorItem(item = null) {
  estado.fotoRascunho = item?.photo || null;
  estado.fotoRemovidaNoEditor = false;
  preencherModalItem(item);
}

async function processarArquivoFoto(inputEl) {
  const arquivo = inputEl.files?.[0];
  inputEl.value = "";
  if (!arquivo) return;

  const statusEl = document.getElementById("photo-status");
  if (statusEl) statusEl.textContent = "Otimizando foto...";

  try {
    const { dataUrl, kb } = await gerarThumbnailDaFoto(arquivo, 640);
    estado.fotoRascunho = dataUrl;
    estado.fotoRemovidaNoEditor = false;
    atualizarPreviaFoto(dataUrl, `Foto pronta (${kb} KB). Toque nela para ampliar.`);
  } catch (err) {
    mostrarToast(err.message || "Não foi possível usar esta foto.", "error");
    atualizarPreviaFoto(estado.fotoRascunho);
  }
}

function configurarEventosLista() {
  // Busca e chips de categoria
  document.getElementById("input-search")?.addEventListener("input", (e) => {
    estado.busca = e.target.value;
    aplicarFiltrosERenderizar();
  });

  document.getElementById("category-chips")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cat]");
    if (!btn) return;
    estado.categoriaFiltro = btn.dataset.cat;
    aplicarFiltrosERenderizar();
  });

  // Abas (Faltam / Comprados)
  for (const tab of ["pending", "purchased"]) {
    document.getElementById(`tab-${tab}`)?.addEventListener("click", () => {
      estado.abaAtiva = tab;
      estado.categoriaFiltro = "ALL";
      aplicarFiltrosERenderizar();
    });
  }

  // Novo item
  document.getElementById("btn-add-item")?.addEventListener("click", () => {
    abrirEditorItem(null);
  });

  document.getElementById("btn-close-item-modal")?.addEventListener("click", () => {
    fecharModal("modal-item");
  });

  // Stepper de quantidade (- / +)
  document.getElementById("btn-qty-minus")?.addEventListener("click", () => {
    const input = document.getElementById("item-quantity");
    const atual = Number(String(input.value).replace(",", ".")) || 1;
    const novo = atual > 1 ? Math.round((atual - 1) * 100) / 100 : 1;
    input.value = novo;
  });

  document.getElementById("btn-qty-plus")?.addEventListener("click", () => {
    const input = document.getElementById("item-quantity");
    const atual = Number(String(input.value).replace(",", ".")) || 0;
    const novo = Math.round((atual + 1) * 100) / 100;
    input.value = novo;
  });

  // Badge de detalhes preenchidos
  for (const id of ["item-brand", "item-volume-value", "item-price", "item-notes"]) {
    document.getElementById(id)?.addEventListener("input", atualizarBadgeDetalhes);
  }

  // Autocomplete com thumbnail
  const inputName = document.getElementById("item-name");
  const acWrap = document.getElementById("autocomplete-wrap");
  const acList = document.getElementById("autocomplete-list");

  const atualizarSugestoes = () => {
    const sugestoes = buscarSugestoesAutocomplete(inputName.value);
    renderizarAutocomplete(sugestoes);
  };

  inputName?.addEventListener("focus", () => {
    if (!document.getElementById("item-id").value) {
      atualizarSugestoes();
    }
  });

  inputName?.addEventListener("input", () => {
    atualizarSugestoes();
  });

  acList?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-ac-id]");
    if (!btn) return;
    const acId = btn.dataset.acId;
    const base = obterBaseAutocomplete();
    const produto = base.find((p) => p.id === acId);
    if (produto) {
      aplicarSugestaoAutocomplete(produto);
    }
  });

  document.addEventListener("click", (e) => {
    if (acWrap && !acWrap.contains(e.target)) {
      fecharAutocomplete();
    }
  });

  // Foto pela câmera, galeria e zoom na prévia do editor
  const inputCamera = document.getElementById("input-photo-camera");
  const inputGallery = document.getElementById("input-photo-gallery");

  document.getElementById("btn-take-photo")?.addEventListener("click", () => {
    inputCamera?.click();
  });

  document.getElementById("btn-pick-gallery")?.addEventListener("click", () => {
    inputGallery?.click();
  });

  document.getElementById("item-photo-preview")?.addEventListener("click", () => {
    if (!estado.fotoRascunho) return;
    const nome = document.getElementById("item-name")?.value.trim() || "Foto do produto";
    abrirLightbox(estado.fotoRascunho, nome);
  });

  inputCamera?.addEventListener("change", () => processarArquivoFoto(inputCamera));
  inputGallery?.addEventListener("change", () => processarArquivoFoto(inputGallery));

  document.getElementById("btn-remove-photo")?.addEventListener("click", () => {
    estado.fotoRascunho = null;
    estado.fotoRemovidaNoEditor = true;
    atualizarPreviaFoto(null, "Foto removida.");
  });

  // Salvar item (novo ou edição)
  document.getElementById("form-item")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!estado.familyId) return;

    const btnSave = document.getElementById("btn-save-item");
    const itemId = document.getElementById("item-id").value.trim();

    const dados = {
      name: document.getElementById("item-name").value,
      type: document.getElementById("item-type").value,
      brand: document.getElementById("item-brand").value,
      quantity: document.getElementById("item-quantity").value,
      unit: document.getElementById("item-unit").value,
      volumeValue: document.getElementById("item-volume-value").value,
      volumeUnit: document.getElementById("item-volume-unit").value,
      unitPrice: document.getElementById("item-price").value,
      notes: document.getElementById("item-notes").value,
      photo: estado.fotoRascunho,
      photoRemoved: estado.fotoRemovidaNoEditor
    };

    btnSave.disabled = true;
    try {
      if (itemId) {
        await atualizarItem(estado.familyId, itemId, dados);
        mostrarToast("Item atualizado!", "success");
      } else {
        await adicionarItem(estado.familyId, estado.user, dados);
        mostrarToast("Item adicionado à lista!", "success");
      }
      fecharModal("modal-item");
    } catch (err) {
      mostrarToast(err.message || "Não foi possível salvar o item.", "error");
    } finally {
      btnSave.disabled = false;
    }
  });

  // Excluir item dentro do editor
  document.getElementById("btn-delete-item")?.addEventListener("click", async () => {
    const itemId = document.getElementById("item-id").value.trim();
    const nome = document.getElementById("item-name").value.trim() || "este item";
    if (!itemId || !estado.familyId) return;

    const ok = confirm(`Excluir "${nome}" da lista?`);
    if (!ok) return;

    try {
      await excluirItem(estado.familyId, itemId);
      fecharModal("modal-item");
      mostrarToast("Item excluído.");
    } catch (err) {
      mostrarToast(err.message || "Erro ao excluir item.", "error");
    }
  });

  // Cliques na lista: círculo dá baixa, thumbnail abre zoom, cartão abre edição
  document.getElementById("items-list")?.addEventListener("click", async (e) => {
    if (!estado.familyId) return;

    const zoomBtn = e.target.closest("button[data-action='zoom']");
    if (zoomBtn) {
      const item = estado.itens.find((i) => i.id === zoomBtn.dataset.id);
      if (item?.photo) {
        const legenda = item.brand ? `${item.name} — ${item.brand}` : item.name;
        abrirLightbox(item.photo, legenda);
      }
      return;
    }

    const toggleBtn = e.target.closest("button[data-action='toggle']");
    if (toggleBtn) {
      const item = estado.itens.find((i) => i.id === toggleBtn.dataset.id);
      if (!item) return;

      toggleBtn.disabled = true;
      try {
        let localParaCarimbo = estado.localAtivo;
        const vaiMarcarComprado = item.status !== "purchased";

        if (vaiMarcarComprado && !localParaCarimbo && !estado.gpsFalhouNaSessao) {
          mostrarToast("Registrando data, hora e local...", "info", 1800);
          localParaCarimbo = await obterOuDetectarLocal(true);
        }

        const novoStatus = await alternarStatusItem(
          estado.familyId,
          item,
          estado.user,
          localParaCarimbo
        );

        if (novoStatus === "purchased") {
          const onde = localParaCarimbo?.placeName
            ? ` em ${localParaCarimbo.placeName}`
            : "";
          mostrarToast(`"${item.name}" marcado como comprado${onde}!`, "success");
        } else {
          mostrarToast(`"${item.name}" voltou para Faltam.`);
        }
      } catch (err) {
        mostrarToast(err.message || "Não foi possível atualizar o item.", "error");
      } finally {
        toggleBtn.disabled = false;
      }
      return;
    }

    const card = e.target.closest("article[data-card-id]");
    if (card) {
      const item = estado.itens.find((i) => i.id === card.dataset.cardId);
      if (item) abrirEditorItem(item);
    }
  });

  // Limpar lista de comprados
  document.getElementById("btn-clear-purchased")?.addEventListener("click", async () => {
    const comprados = estado.itens.filter((i) => i.status === "purchased");
    if (!comprados.length) return;

    const ok = confirm(
      `Limpar ${comprados.length} item(ns) comprados da lista? Eles continuarão salvos no autocomplete.`
    );
    if (!ok) return;

    try {
      const removidos = await limparComprados(estado.familyId, comprados);
      mostrarToast(`${removidos} item(ns) removidos.`, "success");
    } catch (err) {
      mostrarToast(err.message || "Erro ao limpar comprados.", "error");
    }
  });

  // Localização e mercados salvos
  document.getElementById("btn-open-location")?.addEventListener("click", () => {
    const input = document.getElementById("input-manual-place");
    if (input) input.value = estado.localAtivo?.placeName || "";
    renderizarMercadosSalvos(estado.mercados);
    abrirModal("modal-location");
  });

  document.getElementById("btn-close-location-modal")?.addEventListener("click", () => {
    fecharModal("modal-location");
  });

  document.getElementById("btn-modal-gps")?.addEventListener("click", async () => {
    const local = await forcarDeteccaoGps();
    if (local) {
      const input = document.getElementById("input-manual-place");
      if (input) input.value = local.placeName;
    }
  });

  document.getElementById("form-manual-location")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = document.getElementById("input-manual-place").value.trim();
    const deveSalvarMercado = document.getElementById("chk-save-store").checked;
    if (!nome) return;

    const coordsAtuais =
      typeof estado.localAtivo?.lat === "number" && typeof estado.localAtivo?.lng === "number"
        ? { lat: estado.localAtivo.lat, lng: estado.localAtivo.lng }
        : null;

    estado.localAtivo = definirLocalManual(nome, coordsAtuais);
    renderizarLocalAtivo(estado.localAtivo);

    if (deveSalvarMercado && estado.familyId) {
      const jaExiste = estado.mercados.some(
        (m) => (m.name || "").trim().toLowerCase() === nome.toLowerCase()
      );
      if (!jaExiste) {
        try {
          await salvarMercado(estado.familyId, estado.user, {
            name: nome,
            lat: coordsAtuais?.lat ?? null,
            lng: coordsAtuais?.lng ?? null
          });
        } catch (err) {
          console.warn("Não foi possível salvar o mercado:", err);
        }
      }
    }

    fecharModal("modal-location");
    mostrarToast(`Local definido: ${nome}`, "success");
  });

  document.getElementById("saved-stores-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-store-action]");
    if (!btn || !estado.familyId) return;

    const action = btn.dataset.storeAction;
    const storeId = btn.dataset.storeId;
    const mercado = estado.mercados.find((m) => m.id === storeId);
    if (!mercado) return;

    if (action === "use") {
      const coords =
        typeof mercado.lat === "number" && typeof mercado.lng === "number"
          ? { lat: mercado.lat, lng: mercado.lng }
          : null;
      estado.localAtivo = definirLocalManual(mercado.name, coords);
      renderizarLocalAtivo(estado.localAtivo);
      fecharModal("modal-location");
      mostrarToast(`Local ativo: ${mercado.name}`, "success");
    } else if (action === "delete") {
      const ok = confirm(`Remover "${mercado.name}" dos mercados salvos?`);
      if (!ok) return;
      try {
        await excluirMercado(estado.familyId, mercado.id);
        mostrarToast("Mercado removido.");
      } catch (err) {
        mostrarToast(err.message || "Erro ao remover mercado.", "error");
      }
    }
  });

  document.getElementById("btn-clear-location")?.addEventListener("click", () => {
    limparLocalAtivo();
    estado.localAtivo = null;
    renderizarLocalAtivo(null);
    fecharModal("modal-location");
    mostrarToast("Local ativo limpo.");
  });

  // Lightbox (fechar no X ou tocando fora da imagem)
  document.getElementById("btn-close-lightbox")?.addEventListener("click", fecharLightbox);
  document.getElementById("modal-lightbox")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-lightbox") fecharLightbox();
  });

  // Fechar modais clicando fora ou com Escape
  for (const modalId of ["modal-item", "modal-location", "modal-family", "modal-feedback"]) {
    document.getElementById(modalId)?.addEventListener("click", (e) => {
      if (e.target.id === modalId) fecharModal(modalId);
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fecharLightbox();
      fecharAutocomplete();
      if (estado.tutorial.ativo) encerrarTutorial(true);
      fecharModal("modal-item");
      fecharModal("modal-location");
      fecharModal("modal-family");
      fecharModal("modal-feedback");
    }
  });
}

// ============================================================================
// 8. INICIALIZAÇÃO PRINCIPAL
// ============================================================================
async function iniciarApp() {
  popularSelectsPadrao();
  registrarServiceWorker();
  configurarInstalacaoPwa();
  configurarEventosRede();
  configurarEventosTutorial();
  configurarEventosAuth();
  configurarEventosFamiliaEFeedback();
  configurarEventosLista();

  if (!isFirebaseConfigured()) {
    document.getElementById("loading-message").textContent = "Quase lá!";
    document.getElementById("config-warning").classList.remove("hidden");
    return;
  }

  try {
    await verificarRetornoRedirect();
  } catch (err) {
    mostrarToast(err.message, "error", 4500);
  }

  observarUsuario(async (user) => {
    limparTodosListeners();
    encerrarTutorial(false);
    estado.user = user;

    if (!user) {
      mostrarTela("auth");
      return;
    }

    mostrarTela("loading");
    document.getElementById("loading-message").textContent = "Carregando sua lista...";

    try {
      await garantirPerfilUsuario(user);
    } catch (err) {
      console.error("Erro ao preparar perfil:", err);
      mostrarToast("Erro ao conectar ao banco. Confira as regras do Firestore.", "error", 5000);
    }

    unsubPerfil = observarPerfilUsuario(
      user.uid,
      (perfil) => {
        estado.profile = perfil;
        if (perfil?.familyId) {
          iniciarSessaoFamilia(perfil.familyId);
        } else {
          limparListenersFamilia();
          const greeting = document.getElementById("family-user-greeting");
          if (greeting) {
            greeting.textContent = `Olá, ${nomeExibicaoUsuario(user)}! Entre com o código ou crie a lista da casa.`;
          }
          mostrarTela("family");
          setTimeout(() => {
            if (!estado.familyId) iniciarTutorial("family", false);
          }, 450);
        }
      },
      (err) => {
        console.error("Erro ao observar perfil:", err);
        mostrarToast("Erro de permissão ao ler o perfil no Firestore.", "error", 5000);
      }
    );
  });
}

iniciarApp();
