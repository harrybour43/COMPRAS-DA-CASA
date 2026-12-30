// COMPRAS DA CASA - Interface, foto otimizada (640px), lightbox e tutorial (js/ui.js)
import {
  APP_VERSION,
  CATEGORIAS_PADRAO,
  UNIDADES_QUANTIDADE,
  UNIDADES_VOLUME,
  normalizarCategoria
} from "./db.js";
import { formatarCoordenadas } from "./location.js";

const formatadorMoeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL"
});

const formatadorDataHora = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit"
});

const ICONE_CAMERA_SVG = `
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
    <circle cx="12" cy="13" r="4"/>
  </svg>
`;

export function escaparHtml(texto) {
  return String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatarMoeda(valor) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return "";
  return formatadorMoeda.format(valor);
}

export function formatarNumeroBr(valor) {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return "";
  return Number.isInteger(valor) ? String(valor) : String(valor).replace(".", ",");
}

export function formatarDataCompra(item) {
  let data = null;
  if (item?.purchasedAt && typeof item.purchasedAt.toDate === "function") {
    data = item.purchasedAt.toDate();
  } else if (item?.purchasedAtClient) {
    data = new Date(item.purchasedAtClient);
  }
  if (!data || Number.isNaN(data.getTime())) return "agora";
  return formatadorDataHora.format(data);
}

function calcularPrecoPorBase(unitPrice, volumeValue, volumeUnit) {
  if (
    typeof unitPrice !== "number" ||
    unitPrice <= 0 ||
    typeof volumeValue !== "number" ||
    volumeValue <= 0 ||
    !volumeUnit
  ) {
    return "";
  }

  if (volumeUnit === "ml") return `${formatarMoeda((unitPrice / volumeValue) * 1000)}/L`;
  if (volumeUnit === "L") return `${formatarMoeda(unitPrice / volumeValue)}/L`;
  if (volumeUnit === "g") return `${formatarMoeda((unitPrice / volumeValue) * 1000)}/kg`;
  if (volumeUnit === "kg") return `${formatarMoeda(unitPrice / volumeValue)}/kg`;
  return "";
}

// ============================================================================
// CONVERSÃO DE FOTO PARA FORMATO LEVE E NÍTIDO NO ZOOM (640x640)
// ============================================================================
export function gerarThumbnailDaFoto(arquivo, tamanho = 640) {
  return new Promise((resolve, reject) => {
    if (!arquivo || !arquivo.type.startsWith("image/")) {
      reject(new Error("Selecione um arquivo de imagem válido."));
      return;
    }

    const urlTemporaria = URL.createObjectURL(arquivo);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = tamanho;
        canvas.height = tamanho;
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, tamanho, tamanho);

        // Recorte central quadrado sem distorcer a proporção
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const lado = Math.min(w, h);
        const sx = (w - lado) / 2;
        const sy = (h - lado) / 2;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, lado, lado, 0, 0, tamanho, tamanho);

        // WebP leve primeiro; fallback para JPEG caso o navegador não suporte
        let dataUrl = canvas.toDataURL("image/webp", 0.78);
        const usaWebp = dataUrl.startsWith("data:image/webp");
        if (!usaWebp) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        }

        // Controla tamanho máximo (~105 KB) para manter o Firestore rápido e leve offline
        if (dataUrl.length > 140000) {
          dataUrl = canvas.toDataURL(usaWebp ? "image/webp" : "image/jpeg", 0.65);
        }
        if (dataUrl.length > 180000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.55);
        }

        const kbAproximado = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
        resolve({ dataUrl, kb: kbAproximado });
      } catch {
        reject(new Error("Não foi possível processar esta imagem."));
      } finally {
        URL.revokeObjectURL(urlTemporaria);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(urlTemporaria);
      reject(new Error("Não foi possível ler a foto selecionada."));
    };

    img.src = urlTemporaria;
  });
}

// ============================================================================
// TELAS, TOASTS E CONTROLES GERAIS
// ============================================================================
export function mostrarTela(nomeTela) {
  for (const t of ["loading", "auth", "family", "main"]) {
    const el = document.getElementById(`view-${t}`);
    if (el) el.classList.toggle("hidden", t !== nomeTela);
  }
}

export function mostrarToast(mensagem, tipo = "info", duracao = 3000) {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${tipo}`;
  toast.textContent = mensagem;
  container.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add("show"));

  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 220);
  }, duracao);
}

export function definirErroInline(elementId, mensagem) {
  const el = document.getElementById(elementId);
  if (!el) return;
  if (!mensagem) {
    el.textContent = "";
    el.classList.add("hidden");
  } else {
    el.textContent = mensagem;
    el.classList.remove("hidden");
  }
}

export function popularSelectsPadrao() {
  const selectTipo = document.getElementById("item-type");
  const selectUnidade = document.getElementById("item-unit");
  const selectVolume = document.getElementById("item-volume-unit");
  const versionLabel = document.getElementById("app-version-label");

  if (selectTipo) {
    selectTipo.innerHTML = CATEGORIAS_PADRAO.map(
      (cat) => `<option value="${escaparHtml(cat)}">${escaparHtml(cat)}</option>`
    ).join("");
  }

  if (selectUnidade) {
    selectUnidade.innerHTML = UNIDADES_QUANTIDADE.map(
      (u) => `<option value="${escaparHtml(u)}">${escaparHtml(u)}</option>`
    ).join("");
  }

  if (selectVolume) {
    selectVolume.innerHTML = UNIDADES_VOLUME.map(
      (u) => `<option value="${escaparHtml(u)}">${u ? escaparHtml(u) : "—"}</option>`
    ).join("");
  }

  if (versionLabel) {
    versionLabel.textContent = `COMPRAS DA CASA · v${APP_VERSION}`;
  }
}

export function atualizarSeloSincronizacao({ online, fromCache, hasPendingWrites }) {
  const dot = document.getElementById("sync-dot");
  const text = document.getElementById("sync-text");
  if (!dot || !text) return;

  dot.classList.remove("online", "syncing", "offline");

  if (!online) {
    dot.classList.add("offline");
    text.textContent = "Offline • salva no aparelho";
  } else if (hasPendingWrites) {
    dot.classList.add("syncing");
    text.textContent = "Sincronizando...";
  } else if (fromCache) {
    dot.classList.add("syncing");
    text.textContent = "Atualizando...";
  } else {
    dot.classList.add("online");
    text.textContent = "Sincronizado em tempo real";
  }
}

export function renderizarLocalAtivo(localAtivo) {
  const displayEl = document.getElementById("location-display");
  if (!displayEl) return;
  displayEl.textContent = localAtivo?.placeName || "Definir local da compra";
}

export function renderizarResumoEAbas(itens, abaAtiva) {
  const pendentes = itens.filter((i) => i.status !== "purchased");
  const comprados = itens.filter((i) => i.status === "purchased");

  let totalGeral = 0;
  let temAlgumPreco = false;
  for (const item of itens) {
    if (typeof item.unitPrice === "number") {
      totalGeral += item.unitPrice * (item.quantity || 1);
      temAlgumPreco = true;
    }
  }

  const totalPill = document.getElementById("total-pill");
  const statTotal = document.getElementById("stat-total");
  if (totalPill && statTotal) {
    totalPill.classList.toggle("hidden", !temAlgumPreco);
    statTotal.textContent = formatarMoeda(totalGeral);
  }

  const cPending = document.getElementById("count-pending");
  const cPurchased = document.getElementById("count-purchased");
  if (cPending) cPending.textContent = String(pendentes.length);
  if (cPurchased) cPurchased.textContent = String(comprados.length);

  for (const tab of ["pending", "purchased"]) {
    const btn = document.getElementById(`tab-${tab}`);
    if (!btn) continue;
    const ativo = tab === abaAtiva;
    btn.classList.toggle("active", ativo);
    btn.setAttribute("aria-selected", ativo ? "true" : "false");
  }

  const purchasedActions = document.getElementById("purchased-actions");
  if (purchasedActions) {
    purchasedActions.classList.toggle(
      "hidden",
      !(abaAtiva === "purchased" && comprados.length > 0)
    );
  }
}

export function renderizarChipsCategorias(itensDaAba, categoriaAtiva) {
  const container = document.getElementById("category-chips");
  if (!container) return;

  const categoriasUnicas = Array.from(
    new Set(itensDaAba.map((i) => normalizarCategoria(i.type)))
  ).sort((a, b) => a.localeCompare(b, "pt-BR"));

  if (categoriasUnicas.length < 2) {
    container.classList.add("hidden");
    container.innerHTML = "";
    return;
  }

  container.classList.remove("hidden");
  const botoes = [
    `<button type="button" class="cat-chip ${categoriaAtiva === "ALL" ? "active" : ""}" data-cat="ALL">Todos</button>`,
    ...categoriasUnicas.map(
      (cat) =>
        `<button type="button" class="cat-chip ${categoriaAtiva === cat ? "active" : ""}" data-cat="${escaparHtml(cat)}">${escaparHtml(cat)}</button>`
    )
  ];
  container.innerHTML = botoes.join("");
}

// ============================================================================
// CARTÕES DE ITEM (COM ZOOM AO TOCAR NO THUMBNAIL)
// ============================================================================
function criarCardItemHtml(item) {
  const comprado = item.status === "purchased";
  const qtd = formatarNumeroBr(item.quantity || 1);
  const unidade = item.unit || "un";
  const temPreco = typeof item.unitPrice === "number" && Number.isFinite(item.unitPrice);
  const subtotal = temPreco ? item.unitPrice * (item.quantity || 1) : null;
  const precoPorBase = calcularPrecoPorBase(item.unitPrice, item.volumeValue, item.volumeUnit);

  const partesResumo = [`${qtd} ${unidade}`];
  if (item.brand) partesResumo.push(item.brand);
  if (item.volumeValue && item.volumeUnit) {
    partesResumo.push(`${formatarNumeroBr(item.volumeValue)} ${item.volumeUnit}`);
  } else if (item.volumeValue) {
    partesResumo.push(formatarNumeroBr(item.volumeValue));
  }
  if (precoPorBase) partesResumo.push(precoPorBase);

  const thumbHtml = item.photo
    ? `
      <button
        type="button"
        class="item-thumb-btn"
        data-action="zoom"
        data-id="${escaparHtml(item.id)}"
        aria-label="Ampliar foto de ${escaparHtml(item.name)}"
        title="Toque para ampliar"
      >
        <img class="item-thumb" src="${escaparHtml(item.photo)}" alt="${escaparHtml(item.name)}" loading="lazy" />
      </button>
    `
    : "";

  const notasHtml = item.notes
    ? `<div class="item-notes">${escaparHtml(item.notes)}</div>`
    : "";

  let carimboHtml = "";
  if (comprado) {
    const quem = item.purchasedBy?.name || "Familiar";
    const quando = formatarDataCompra(item);
    const onde = item.location?.placeName || "Local não informado";
    carimboHtml = `
      <div class="item-stamp">
        <strong>Comprado</strong> por ${escaparHtml(quem)} em ${escaparHtml(quando)}<br />
        Local: ${escaparHtml(onde)}
      </div>
    `;
  }

  return `
    <article class="item-card ${comprado ? "purchased" : ""}" data-card-id="${escaparHtml(item.id)}">
      <button
        type="button"
        class="item-check"
        data-action="toggle"
        data-id="${escaparHtml(item.id)}"
        aria-label="${comprado ? "Voltar para faltam" : "Marcar como comprado"}"
      >
        ${
          comprado
            ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`
            : ""
        }
      </button>

      ${thumbHtml}

      <div class="item-main">
        <div class="item-top">
          <span class="item-name">${escaparHtml(item.name)}</span>
          ${subtotal !== null ? `<span class="item-subtotal">${escaparHtml(formatarMoeda(subtotal))}</span>` : ""}
        </div>
        <div class="item-summary">${escaparHtml(partesResumo.join(" · "))}</div>
        ${notasHtml}
        ${carimboHtml}
      </div>
    </article>
  `;
}

export function renderizarListaItens(itensFiltrados, abaAtiva, temFiltrosAtivos) {
  const container = document.getElementById("items-list");
  if (!container) return;

  if (!itensFiltrados.length) {
    let titulo = "Sua lista está vazia";
    let subtitulo = "Toque em \"Adicionar item\" abaixo para incluir o que precisa comprar.";

    if (temFiltrosAtivos) {
      titulo = "Nenhum item encontrado";
      subtitulo = "Limpe a busca ou toque em \"Todos\" para ver a lista inteira.";
    } else if (abaAtiva === "purchased") {
      titulo = "Nada comprado ainda";
      subtitulo = "Toque no círculo ao lado de um item quando colocar no carrinho.";
    }

    container.innerHTML = `
      <div class="empty-state">
        <strong>${escaparHtml(titulo)}</strong>
        <span>${escaparHtml(subtitulo)}</span>
      </div>
    `;
    return;
  }

  const grupos = new Map();
  for (const item of itensFiltrados) {
    const categoria = normalizarCategoria(item.type);
    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria).push(item);
  }

  const categoriasOrdenadas = Array.from(grupos.keys()).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );

  container.innerHTML = categoriasOrdenadas
    .map((cat) => {
      const lista = grupos.get(cat);
      return `
        <section class="category-group">
          <div class="category-heading">
            <span>${escaparHtml(cat)}</span>
            <span>${lista.length}</span>
          </div>
          ${lista.map(criarCardItemHtml).join("")}
        </section>
      `;
    })
    .join("");
}

// ============================================================================
// AUTOCOMPLETE VISUAL (THUMBNAIL + NOME + DETALHES)
// ============================================================================
export function renderizarAutocomplete(sugestoes = []) {
  const listEl = document.getElementById("autocomplete-list");
  if (!listEl) return;

  if (!sugestoes.length) {
    listEl.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }

  listEl.innerHTML = sugestoes
    .map((prod) => {
      const inicial = (prod.name || "?").trim().charAt(0).toUpperCase();
      const thumbHtml = prod.photo
        ? `<img class="ac-thumb" src="${escaparHtml(prod.photo)}" alt="" />`
        : `<span class="ac-thumb-placeholder" aria-hidden="true">${escaparHtml(inicial)}</span>`;

      const meta = [];
      if (prod.brand) meta.push(prod.brand);
      if (prod.volumeValue && prod.volumeUnit) {
        meta.push(`${formatarNumeroBr(prod.volumeValue)} ${prod.volumeUnit}`);
      }
      if (prod.type) meta.push(normalizarCategoria(prod.type));
      if (typeof prod.lastPrice === "number") meta.push(formatarMoeda(prod.lastPrice));

      return `
        <button type="button" class="autocomplete-item" role="option" data-ac-id="${escaparHtml(prod.id)}">
          ${thumbHtml}
          <span class="ac-info">
            <span class="ac-name">${escaparHtml(prod.name)}</span>
            ${meta.length ? `<span class="ac-meta">${escaparHtml(meta.join(" · "))}</span>` : ""}
          </span>
        </button>
      `;
    })
    .join("");

  listEl.classList.remove("hidden");
}

export function fecharAutocomplete() {
  const listEl = document.getElementById("autocomplete-list");
  if (listEl) {
    listEl.classList.add("hidden");
    listEl.innerHTML = "";
  }
}

// ============================================================================
// LIGHTBOX, MODAIS E PRÉVIA DE FOTO
// ============================================================================
export function abrirLightbox(src, legenda = "") {
  if (!src) return;
  const img = document.getElementById("lightbox-img");
  const cap = document.getElementById("lightbox-caption");
  const box = document.getElementById("modal-lightbox");
  if (!img || !box) return;

  img.src = src;
  img.alt = legenda || "Foto do produto";
  if (cap) {
    cap.textContent = legenda || "";
    cap.classList.toggle("hidden", !legenda);
  }
  box.classList.remove("hidden");
}

export function fecharLightbox() {
  const box = document.getElementById("modal-lightbox");
  const img = document.getElementById("lightbox-img");
  if (box) box.classList.add("hidden");
  if (img) img.removeAttribute("src");
}

export function abrirModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove("hidden");
}

export function fecharModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add("hidden");
}

export function atualizarPreviaFoto(dataUrl, statusTexto = "") {
  const preview = document.getElementById("item-photo-preview");
  const btnRemove = document.getElementById("btn-remove-photo");
  const statusEl = document.getElementById("photo-status");
  if (!preview) return;

  if (dataUrl) {
    preview.classList.add("has-photo");
    preview.setAttribute("title", "Toque na foto para ampliar");
    preview.innerHTML = `<img src="${escaparHtml(dataUrl)}" alt="Foto do produto" />`;
    btnRemove?.classList.remove("hidden");
    if (statusEl) {
      statusEl.textContent = statusTexto || "Toque na foto ao lado para ampliar.";
    }
  } else {
    preview.classList.remove("has-photo");
    preview.removeAttribute("title");
    preview.innerHTML = ICONE_CAMERA_SVG;
    btnRemove?.classList.add("hidden");
    if (statusEl) {
      statusEl.textContent = statusTexto || "Otimizada automaticamente para abrir rápido.";
    }
  }
}

export function atualizarBadgeDetalhes() {
  const badge = document.getElementById("details-badge");
  if (!badge) return;

  const temExtra = Boolean(
    document.getElementById("item-brand")?.value.trim() ||
    document.getElementById("item-volume-value")?.value.trim() ||
    document.getElementById("item-price")?.value.trim() ||
    document.getElementById("item-notes")?.value.trim()
  );

  badge.classList.toggle("hidden", !temExtra);
}

export function preencherModalItem(item = null) {
  const titleEl = document.getElementById("modal-item-title");
  const saveBtn = document.getElementById("btn-save-item");
  const deleteBtn = document.getElementById("btn-delete-item");
  const detailsEl = document.getElementById("item-extra-details");

  const categoria = normalizarCategoria(item?.type);

  document.getElementById("item-id").value = item?.id || "";
  document.getElementById("item-name").value = item?.name || "";
  document.getElementById("item-type").value = CATEGORIAS_PADRAO.includes(categoria)
    ? categoria
    : "Mercearia";
  document.getElementById("item-brand").value = item?.brand || "";
  document.getElementById("item-quantity").value = item?.quantity ?? 1;
  document.getElementById("item-unit").value = item?.unit || "un";
  document.getElementById("item-volume-value").value = item?.volumeValue ?? "";
  document.getElementById("item-volume-unit").value = item?.volumeUnit || "";
  document.getElementById("item-price").value =
    typeof item?.unitPrice === "number" ? item.unitPrice.toFixed(2).replace(".", ",") : "";
  document.getElementById("item-notes").value = item?.notes || "";

  atualizarPreviaFoto(item?.photo || null);
  fecharAutocomplete();

  const temExtra = Boolean(item?.brand || item?.volumeValue || item?.unitPrice || item?.notes);
  if (detailsEl) detailsEl.open = Boolean(item && temExtra);
  atualizarBadgeDetalhes();

  if (titleEl) titleEl.textContent = item ? "Editar item" : "Adicionar item";
  if (saveBtn) saveBtn.textContent = item ? "Salvar alterações" : "Salvar na lista";
  if (deleteBtn) deleteBtn.classList.toggle("hidden", !item);

  abrirModal("modal-item");
  if (!item) {
    setTimeout(() => document.getElementById("item-name")?.focus(), 80);
  }
}

export function renderizarMercadosSalvos(mercados = []) {
  const container = document.getElementById("saved-stores-list");
  if (!container) return;

  if (!mercados.length) {
    container.innerHTML = `<p class="small muted">Nenhum mercado salvo ainda. Digite acima para salvar.</p>`;
    return;
  }

  container.innerHTML = mercados
    .map((m) => {
      const coords = formatarCoordenadas(m.lat, m.lng);
      return `
        <div class="list-row">
          <div class="list-row-info">
            <strong>${escaparHtml(m.name)}</strong>
            <span class="small muted">${coords ? `GPS: ${escaparHtml(coords)}` : "Sem coordenadas GPS"}</span>
          </div>
          <div class="location-buttons">
            <button type="button" class="btn btn-sm btn-soft" data-store-action="use" data-store-id="${escaparHtml(m.id)}">Usar</button>
            <button type="button" class="btn btn-sm btn-danger-soft" data-store-action="delete" data-store-id="${escaparHtml(m.id)}" aria-label="Remover mercado">×</button>
          </div>
        </div>
      `;
    })
    .join("");
}

export function renderizarModalFamilia(familia, currentUid) {
  const nameEl = document.getElementById("modal-family-name");
  const codeEl = document.getElementById("modal-invite-code");
  const membersEl = document.getElementById("modal-members-list");

  if (nameEl) nameEl.textContent = familia?.name || "COMPRAS DA CASA";
  if (codeEl) codeEl.textContent = familia?.inviteCode || "------";
  if (!membersEl) return;

  const uids = Array.isArray(familia?.memberUids) ? familia.memberUids : [];
  const membersMap = familia?.members || {};

  if (!uids.length) {
    membersEl.innerHTML = `<p class="small muted">Nenhum morador listado.</p>`;
    return;
  }

  membersEl.innerHTML = uids
    .map((uid) => {
      const info = membersMap[uid] || {};
      const nome = info.name || "Familiar";
      const email = info.email || "";
      const ehVoce = uid === currentUid ? " (você)" : "";

      return `
        <div class="list-row">
          <div class="list-row-info">
            <strong>${escaparHtml(nome)}${ehVoce}</strong>
            ${email ? `<span class="small muted">${escaparHtml(email)}</span>` : ""}
          </div>
        </div>
      `;
    })
    .join("");
}

// ============================================================================
// POSICIONAMENTO DO MINI TUTORIAL (SPOTLIGHT + BALÃO ADAPTATIVO)
// ============================================================================
export function renderizarPassoTutorial(passo, indice, total) {
  const overlay = document.getElementById("tour-overlay");
  const spotlight = document.getElementById("tour-spotlight");
  const tooltip = document.getElementById("tour-tooltip");
  const badge = document.getElementById("tour-step-badge");
  const title = document.getElementById("tour-title");
  const desc = document.getElementById("tour-desc");
  const btnPrev = document.getElementById("btn-tour-prev");
  const btnNext = document.getElementById("btn-tour-next");

  if (!overlay || !spotlight || !tooltip) return;

  badge.textContent = `${indice + 1} de ${total}`;
  title.textContent = passo.title;
  desc.textContent = passo.desc;

  btnPrev.classList.toggle("hidden", indice === 0);
  btnNext.textContent = indice === total - 1 ? "Entendi!" : "Próximo";

  overlay.classList.remove("hidden");

  const alvo = passo.selector ? document.querySelector(passo.selector) : null;
  const visivel =
    alvo &&
    alvo.offsetParent !== null &&
    alvo.getBoundingClientRect().width > 0 &&
    alvo.getBoundingClientRect().height > 0;

  const posicionar = () => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const tipWidth = Math.min(340, vw - 24);
    const tipHeight = tooltip.offsetHeight || 190;
    const margem = 12;

    if (!visivel) {
      spotlight.classList.add("no-target");
      tooltip.style.left = `${Math.max(margem, (vw - tipWidth) / 2)}px`;
      tooltip.style.top = `${Math.max(margem, (vh - tipHeight) / 2)}px`;
      return;
    }

    const rect = alvo.getBoundingClientRect();
    const pad = 6;
    const spotTop = Math.max(4, rect.top - pad);
    const spotLeft = Math.max(4, rect.left - pad);
    const spotWidth = Math.min(vw - 8, rect.width + pad * 2);
    const spotHeight = Math.min(vh - 8, rect.height + pad * 2);

    spotlight.classList.remove("no-target");
    spotlight.style.top = `${spotTop}px`;
    spotlight.style.left = `${spotLeft}px`;
    spotlight.style.width = `${spotWidth}px`;
    spotlight.style.height = `${spotHeight}px`;

    const espacoAbaixo = vh - (spotTop + spotHeight);
    const espacoAcima = spotTop;
    let tipTop;

    if (espacoAbaixo >= tipHeight + 18) {
      tipTop = spotTop + spotHeight + 14;
    } else if (espacoAcima >= tipHeight + 18) {
      tipTop = spotTop - tipHeight - 14;
    } else {
      tipTop = Math.max(margem, Math.min(vh - tipHeight - margem, (vh - tipHeight) / 2));
    }

    let tipLeft = spotLeft + spotWidth / 2 - tipWidth / 2;
    tipLeft = Math.max(margem, Math.min(vw - tipWidth - margem, tipLeft));

    tooltip.style.top = `${Math.round(tipTop)}px`;
    tooltip.style.left = `${Math.round(tipLeft)}px`;
  };

  if (visivel) {
    alvo.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(posicionar, 200);
  } else {
    posicionar();
  }
}

export function fecharOverlayTutorial() {
  document.getElementById("tour-overlay")?.classList.add("hidden");
}