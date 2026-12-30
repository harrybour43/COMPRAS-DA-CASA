// COMPRAS DA CASA - Geolocalização e local ativo da compra
const STORAGE_KEY = "compras_casa_local_ativo";
const RAIO_MERCADO_METROS = 180;

export function obterLocalAtivo() {
  try {
    const salvo = sessionStorage.getItem(STORAGE_KEY);
    return salvo ? JSON.parse(salvo) : null;
  } catch {
    return null;
  }
}

export function salvarLocalAtivo(local) {
  if (!local) {
    limparLocalAtivo();
    return null;
  }
  const normalizado = {
    placeName: (local.placeName || "").trim() || "Local não informado",
    lat: typeof local.lat === "number" ? Number(local.lat.toFixed(6)) : null,
    lng: typeof local.lng === "number" ? Number(local.lng.toFixed(6)) : null,
    accuracy: typeof local.accuracy === "number" ? Math.round(local.accuracy) : null,
    source: local.source || "manual",
    updatedAt: local.updatedAt || new Date().toISOString()
  };

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(normalizado));
  } catch {
    // Ignora se sessionStorage não estiver disponível
  }
  return normalizado;
}

export function definirLocalManual(placeName, coords = null) {
  return salvarLocalAtivo({
    placeName,
    lat: coords?.lat ?? null,
    lng: coords?.lng ?? null,
    accuracy: coords?.accuracy ?? null,
    source: coords ? "saved-store" : "manual"
  });
}

export function limparLocalAtivo() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignora erro de storage
  }
}

export function calcularDistanciaMetros(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatarCoordenadas(lat, lng) {
  if (typeof lat !== "number" || typeof lng !== "number") return "";
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

function obterPosicaoGPS() {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Este aparelho não suporta geolocalização."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy
        });
      },
      (err) => {
        const mensagens = {
          1: "Permissão de localização negada. Você pode informar o mercado manualmente.",
          2: "Sinal de GPS indisponível no momento.",
          3: "Demorou demais para obter o GPS. Tente perto da entrada ou digite o mercado."
        };
        reject(new Error(mensagens[err.code] || "Não foi possível obter sua localização."));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  });
}

async function geocodificacaoReversa(lat, lng) {
  if (!navigator.onLine) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`;

    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!resp.ok) return null;

    const data = await resp.json();
    const addr = data.address || {};

    const estabelecimento =
      data.name ||
      addr.supermarket ||
      addr.shop ||
      addr.amenity ||
      addr.mall ||
      "";
    const rua = addr.road || addr.pedestrian || "";
    const bairro = addr.suburb || addr.neighbourhood || addr.city_district || "";
    const cidade = addr.city || addr.town || addr.municipality || "";

    if (estabelecimento) {
      return bairro ? `${estabelecimento} - ${bairro}` : estabelecimento;
    }
    if (rua && bairro) return `${rua}, ${bairro}`;
    if (rua && cidade) return `${rua}, ${cidade}`;
    if (bairro && cidade) return `${bairro}, ${cidade}`;
    return cidade || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function detectarLocalAtual(mercadosSalvos = []) {
  const coords = await obterPosicaoGPS();

  let mercadoMaisProximo = null;
  let menorDistancia = Infinity;

  for (const mercado of mercadosSalvos) {
    if (typeof mercado.lat !== "number" || typeof mercado.lng !== "number") continue;
    const dist = calcularDistanciaMetros(coords.lat, coords.lng, mercado.lat, mercado.lng);
    if (dist <= RAIO_MERCADO_METROS && dist < menorDistancia) {
      menorDistancia = dist;
      mercadoMaisProximo = mercado;
    }
  }

  if (mercadoMaisProximo) {
    return salvarLocalAtivo({
      placeName: mercadoMaisProximo.name,
      lat: coords.lat,
      lng: coords.lng,
      accuracy: coords.accuracy,
      source: "saved-store"
    });
  }

  const nomeDetectado = await geocodificacaoReversa(coords.lat, coords.lng);

  return salvarLocalAtivo({
    placeName: nomeDetectado || `GPS (${formatarCoordenadas(coords.lat, coords.lng)})`,
    lat: coords.lat,
    lng: coords.lng,
    accuracy: coords.accuracy,
    source: nomeDetectado ? "gps-geocoded" : "gps-coords"
  });
}