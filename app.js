const STORAGE_KEY = "msfs_flights_v2";
const NM_TO_KM = 1.852;
const KT_TO_KMH = 1.852;

const form = document.querySelector("#flight-form");
const departureInput = document.querySelector("#departure");
const destinationInput = document.querySelector("#destination");
const pilotNameInput = document.querySelector("#pilot-name");
const aircraftTypeInput = document.querySelector("#aircraft-type");
const distanceNmInput = document.querySelector("#distance-nm");
const distanceKmInput = document.querySelector("#distance-km");
const speedKtInput = document.querySelector("#speed-kt");
const speedKmhInput = document.querySelector("#speed-kmh");
const cruiseAltitudeInput = document.querySelector("#cruise-altitude");
const destinationAltitudeInput = document.querySelector("#destination-altitude");
const etaPreview = document.querySelector("#eta-preview");
const cruisePreview = document.querySelector("#cruise-preview");
const todPreview = document.querySelector("#tod-preview");
const vsPreview = document.querySelector("#vs-preview");
const searchInput = document.querySelector("#search");
const clearAllButton = document.querySelector("#clear-all");
const totalFlightsEl = document.querySelector("#total-flights");
const totalHoursEl = document.querySelector("#total-hours");
const totalCruiseHoursEl = document.querySelector("#total-cruise-hours");
const saveStatusEl = document.querySelector("#save-status");
const listElement = document.querySelector("#flight-list");
const emptyState = document.querySelector("#empty-state");
const itemTemplate = document.querySelector("#flight-item-template");

let flights = loadFlights();
let syncLock = false;

renderFlights(flights);
updateSaveStatus("loaded");

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const departure = normalizeCode(departureInput.value);
  const destination = normalizeCode(destinationInput.value);
  const pilotName = normalizePilotName(pilotNameInput.value);
  const aircraftType = normalizeAircraftType(aircraftTypeInput.value);
  const distanceNm = parsePositive(distanceNmInput.value);
  const speedKt = parsePositive(speedKtInput.value);
  const cruiseAltitude = parsePositive(cruiseAltitudeInput.value);
  const destinationAltitude = parseNonNegative(destinationAltitudeInput.value);

  if (!departure || !destination || !pilotName || !aircraftType || !distanceNm || !speedKt || !cruiseAltitude || destinationAltitude === null) {
    window.alert("Preencha origem, destino, nome do piloto, tipo de aeronave, distancia, velocidade e altitudes com valores validos.");
    return;
  }

  const distanceKm = round(distanceNm * NM_TO_KM);
  const speedKmh = round(speedKt * KT_TO_KMH);
  const etaMinutes = Math.round((distanceNm / speedKt) * 60);
  const topOfDescentNm = calculateTopOfDescentNm(cruiseAltitude, destinationAltitude, distanceNm);
  const cruiseMinutes = calculateCruiseMinutes(distanceNm, speedKt, cruiseAltitude, destinationAltitude, topOfDescentNm);
  const verticalSpeedFpm = calculateVerticalSpeedFpm(cruiseAltitude, destinationAltitude, speedKt, topOfDescentNm);

  const newFlight = {
    id: makeId(),
    departure,
    destination,
    pilotName,
    aircraftType,
    distanceNm,
    distanceKm,
    speedKt,
    speedKmh,
    cruiseAltitude: Math.round(cruiseAltitude),
    destinationAltitude: round(destinationAltitude),
    etaMinutes,
    cruiseMinutes,
    topOfDescentNm,
    verticalSpeedFpm,
    createdAt: new Date().toISOString(),
  };

  flights = [newFlight, ...flights];
  persistFlights();
  renderFlights(filterFlights(searchInput.value));

  form.reset();
  destinationAltitudeInput.value = "0";
  speedKmhInput.value = "";
  etaPreview.textContent = "Tempo estimado: --";
  cruisePreview.textContent = "Tempo medio em cruzeiro: --";
  todPreview.textContent = "Iniciar descida: --";
  vsPreview.textContent = "Vertical speed recomendada: --";
  departureInput.focus();
});

distanceNmInput.addEventListener("input", () => {
  if (syncLock) {
    return;
  }

  syncLock = true;
  const nm = parsePositive(distanceNmInput.value);
  distanceKmInput.value = Number.isFinite(nm) && nm > 0 ? String(round(nm * NM_TO_KM)) : "";
  updateEtaPreview();
  updateCruisePreview();
  updateTodPreview();
  updateVsPreview();
  syncLock = false;
});

distanceKmInput.addEventListener("input", () => {
  if (syncLock) {
    return;
  }

  syncLock = true;
  const km = parsePositive(distanceKmInput.value);
  distanceNmInput.value = Number.isFinite(km) && km > 0 ? String(round(km / NM_TO_KM)) : "";
  updateEtaPreview();
  updateCruisePreview();
  updateTodPreview();
  updateVsPreview();
  syncLock = false;
});

speedKtInput.addEventListener("input", () => {
  const kt = parsePositive(speedKtInput.value);
  speedKmhInput.value = Number.isFinite(kt) && kt > 0 ? String(round(kt * KT_TO_KMH)) : "";
  updateEtaPreview();
  updateCruisePreview();
  updateVsPreview();
});

cruiseAltitudeInput.addEventListener("input", () => {
  updateCruisePreview();
  updateTodPreview();
  updateVsPreview();
});

destinationAltitudeInput.addEventListener("input", () => {
  updateCruisePreview();
  updateTodPreview();
  updateVsPreview();
});

searchInput.addEventListener("input", () => {
  renderFlights(filterFlights(searchInput.value));
});

clearAllButton.addEventListener("click", () => {
  if (!flights.length) {
    return;
  }

  const confirmed = window.confirm("Deseja apagar todos os voos salvos?");
  if (!confirmed) {
    return;
  }

  flights = [];
  persistFlights();
  renderFlights(flights);
});

function renderFlights(items) {
  listElement.innerHTML = "";
  updateTotals();

  if (!items.length) {
    emptyState.hidden = false;
    return;
  }

  emptyState.hidden = true;

  for (const flight of items) {
    const fragment = itemTemplate.content.cloneNode(true);
    fragment.querySelector(".departure").textContent = flight.departure;
    fragment.querySelector(".destination").textContent = flight.destination;
    fragment.querySelector(".pilot").textContent = flight.pilotName;
    fragment.querySelector(".aircraft").textContent = `Aeronave: ${flight.aircraftType}`;
    fragment.querySelector(".distance").textContent = `Distancia: ${round(flight.distanceNm)} NM | ${round(flight.distanceKm)} km`;
    fragment.querySelector(".speed").textContent = `Velocidade: ${round(flight.speedKt)} kt | ${round(flight.speedKmh)} km/h`;
    fragment.querySelector(".altitude").textContent = `Cruzeiro: ${Math.round(flight.cruiseAltitude)} ft | Destino: ${round(flight.destinationAltitude)} ft`;
    fragment.querySelector(".eta").textContent = `Tempo estimado: ${formatDuration(flight.etaMinutes)}`;
    fragment.querySelector(".cruise-time").textContent = formatDuration(flight.cruiseMinutes);
    fragment.querySelector(".date").textContent = formatDate(flight.createdAt);
    fragment.querySelector(".tod").textContent = `Top of Descent: iniciar a ${round(flight.topOfDescentNm)} NM do destino`;
    fragment.querySelector(".vertical-speed").textContent = `VS recomendada: ${formatVerticalSpeed(flight.verticalSpeedFpm)}`;

    const deleteButton = fragment.querySelector(".btn-delete");
    const printButton = fragment.querySelector(".btn-print");
    deleteButton.addEventListener("click", () => {
      flights = flights.filter((item) => item.id !== flight.id);
      persistFlights();
      renderFlights(filterFlights(searchInput.value));
    });
    printButton.addEventListener("click", () => {
      printFlightPlan(flight);
    });

    listElement.appendChild(fragment);
  }
}

function filterFlights(term) {
  const normalizedTerm = term.trim().toLowerCase();

  if (!normalizedTerm) {
    return flights;
  }

  return flights.filter((flight) => {
    const route = `${flight.departure} ${flight.destination}`.toLowerCase();
    const pilot = String(flight.pilotName || "").toLowerCase();
    const aircraft = String(flight.aircraftType || "").toLowerCase();
    return (
      route.includes(normalizedTerm) ||
      pilot.includes(normalizedTerm) ||
      aircraft.includes(normalizedTerm) ||
      String(round(flight.distanceNm)).includes(normalizedTerm) ||
      String(round(flight.distanceKm)).includes(normalizedTerm) ||
      String(round(flight.speedKt)).includes(normalizedTerm) ||
      String(round(flight.speedKmh)).includes(normalizedTerm) ||
      String(Math.round(flight.cruiseAltitude)).includes(normalizedTerm) ||
      String(Math.round(flight.destinationAltitude || 0)).includes(normalizedTerm) ||
      String(Math.round(flight.cruiseMinutes || 0)).includes(normalizedTerm) ||
      String(round(flight.topOfDescentNm || 0)).includes(normalizedTerm) ||
      String(Math.round(Math.abs(flight.verticalSpeedFpm || 0))).includes(normalizedTerm)
    );
  });
}

function loadFlights() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.map(normalizeFlight).filter(Boolean);
  } catch {
    updateSaveStatus("error");
    return [];
  }
}

function persistFlights() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(flights));
    updateSaveStatus("saved");
  } catch {
    updateSaveStatus("error");
    window.alert("Nao foi possivel salvar localmente neste dispositivo.");
  }
}

function normalizeCode(value) {
  return value.trim().toUpperCase();
}

function normalizeAircraftType(value) {
  return String(value ?? "").trim().toUpperCase();
}

function normalizePilotName(value) {
  return String(value ?? "").trim();
}

function formatDate(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDuration(totalMinutes) {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
    return "--";
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

function normalizeFlight(flight) {
  if (!flight || typeof flight !== "object") {
    return null;
  }

  const id = typeof flight.id === "string" ? flight.id : makeId();
  const departure = typeof flight.departure === "string" ? flight.departure : "";
  const destination = typeof flight.destination === "string" ? flight.destination : "";
  const pilotName = typeof flight.pilotName === "string" ? normalizePilotName(flight.pilotName) : "";
  const aircraftType = typeof flight.aircraftType === "string" ? normalizeAircraftType(flight.aircraftType) : "";
  const createdAt = typeof flight.createdAt === "string" ? flight.createdAt : new Date().toISOString();

  if (!departure || !destination || !pilotName || !aircraftType) {
    return null;
  }

  const distanceNm = numericOrNull(flight.distanceNm ?? flight.distance);
  const speedKt = numericOrNull(flight.speedKt);
  const cruiseAltitude = numericOrNull(flight.cruiseAltitude);
  const destinationAltitude = numericOrNullOrZero(flight.destinationAltitude);

  if (!distanceNm || !speedKt || !cruiseAltitude || destinationAltitude === null) {
    return null;
  }

  const topOfDescentNm = numericOrNull(flight.topOfDescentNm) ?? calculateTopOfDescentNm(cruiseAltitude, destinationAltitude, distanceNm);
  const cruiseMinutes = numericOrNull(flight.cruiseMinutes) ?? calculateCruiseMinutes(distanceNm, speedKt, cruiseAltitude, destinationAltitude, topOfDescentNm);
  const verticalSpeedFpm = numericOrNull(flight.verticalSpeedFpm) ?? calculateVerticalSpeedFpm(cruiseAltitude, destinationAltitude, speedKt, topOfDescentNm);

  return {
    id,
    departure,
    destination,
    pilotName,
    aircraftType,
    distanceNm,
    distanceKm: numericOrNull(flight.distanceKm) ?? round(distanceNm * NM_TO_KM),
    speedKt,
    speedKmh: numericOrNull(flight.speedKmh) ?? round(speedKt * KT_TO_KMH),
    cruiseAltitude: Math.round(cruiseAltitude),
    destinationAltitude: round(destinationAltitude),
    etaMinutes: numericOrNull(flight.etaMinutes) ?? Math.round((distanceNm / speedKt) * 60),
    cruiseMinutes,
    topOfDescentNm,
    verticalSpeedFpm,
    createdAt,
  };
}

function numericOrNull(value) {
  const number = parsePositive(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function numericOrNullOrZero(value) {
  const number = parseNonNegative(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function parsePositive(value) {
  const normalized = String(value ?? "").trim().replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function parseNonNegative(value) {
  const normalized = String(value ?? "").trim().replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function updateEtaPreview() {
  const distanceNm = parsePositive(distanceNmInput.value);
  const speedKt = parsePositive(speedKtInput.value);

  if (!distanceNm || !speedKt) {
    etaPreview.textContent = "Tempo estimado: --";
    return;
  }

  const etaMinutes = Math.round((distanceNm / speedKt) * 60);
  etaPreview.textContent = `Tempo estimado: ${formatDuration(etaMinutes)}`;
}

function updateCruisePreview() {
  const distanceNm = parsePositive(distanceNmInput.value);
  const speedKt = parsePositive(speedKtInput.value);
  const cruiseAltitude = parsePositive(cruiseAltitudeInput.value);
  const destinationAltitude = parseNonNegative(destinationAltitudeInput.value);

  if (!distanceNm || !speedKt || !cruiseAltitude || destinationAltitude === null) {
    cruisePreview.textContent = "Tempo medio em cruzeiro: --";
    return;
  }

  const topOfDescentNm = calculateTopOfDescentNm(cruiseAltitude, destinationAltitude, distanceNm);
  const cruiseMinutes = calculateCruiseMinutes(distanceNm, speedKt, cruiseAltitude, destinationAltitude, topOfDescentNm);
  cruisePreview.textContent = `Tempo medio em cruzeiro: ${formatDuration(cruiseMinutes)}`;
}

function updateTodPreview() {
  const distanceNm = parsePositive(distanceNmInput.value);
  const cruiseAltitude = parsePositive(cruiseAltitudeInput.value);
  const destinationAltitude = parseNonNegative(destinationAltitudeInput.value);

  if (!distanceNm || !cruiseAltitude || destinationAltitude === null) {
    todPreview.textContent = "Iniciar descida: --";
    return;
  }

  const topOfDescentNm = calculateTopOfDescentNm(cruiseAltitude, destinationAltitude, distanceNm);
  todPreview.textContent = `Iniciar descida a ${round(topOfDescentNm)} NM do destino`;
}

function updateVsPreview() {
  const speedKt = parsePositive(speedKtInput.value);
  const distanceNm = parsePositive(distanceNmInput.value);
  const cruiseAltitude = parsePositive(cruiseAltitudeInput.value);
  const destinationAltitude = parseNonNegative(destinationAltitudeInput.value);

  if (!speedKt || !distanceNm || !cruiseAltitude || destinationAltitude === null) {
    vsPreview.textContent = "Vertical speed recomendada: --";
    return;
  }

  const topOfDescentNm = calculateTopOfDescentNm(cruiseAltitude, destinationAltitude, distanceNm);
  const verticalSpeedFpm = calculateVerticalSpeedFpm(cruiseAltitude, destinationAltitude, speedKt, topOfDescentNm);
  vsPreview.textContent = `Vertical speed recomendada: ${formatVerticalSpeed(verticalSpeedFpm)}`;
}

function calculateTopOfDescentNm(cruiseAltitudeFt, destinationAltitudeFt, routeDistanceNm) {
  const altitudeToLose = Math.max(0, cruiseAltitudeFt - destinationAltitudeFt);
  const descentByRule = (altitudeToLose / 1000) * 3;
  const decelBuffer = 10;
  const rawTod = descentByRule + decelBuffer;
  const limitedTod = Math.min(rawTod, Math.max(1, routeDistanceNm - 1));
  return round(limitedTod);
}

function calculateCruiseMinutes(routeDistanceNm, cruiseSpeedKt, cruiseAltitudeFt, destinationAltitudeFt, topOfDescentNm) {
  const altitudeToClimb = Math.max(0, cruiseAltitudeFt);
  const climbDistanceNm = (altitudeToClimb / 1000) * 2.5;
  const descentDistanceNm = Math.max(0, topOfDescentNm - 10);
  const cruiseDistanceNm = Math.max(0, routeDistanceNm - climbDistanceNm - descentDistanceNm);
  const minutes = Math.round((cruiseDistanceNm / cruiseSpeedKt) * 60);
  return Math.max(0, minutes);
}

function calculateVerticalSpeedFpm(cruiseAltitudeFt, destinationAltitudeFt, speedKt, descentDistanceNm) {
  const altitudeToLose = Math.max(0, cruiseAltitudeFt - destinationAltitudeFt);
  if (altitudeToLose <= 0 || !speedKt || !descentDistanceNm) {
    return 0;
  }

  const descentTimeMinutes = descentDistanceNm / (speedKt / 60);
  if (!Number.isFinite(descentTimeMinutes) || descentTimeMinutes <= 0) {
    return 0;
  }

  return Math.round(altitudeToLose / descentTimeMinutes);
}

function formatVerticalSpeed(verticalSpeedFpm) {
  const value = Math.round(Number(verticalSpeedFpm) || 0);
  if (value <= 0) {
    return "0 ft/min";
  }

  return `-${value} ft/min`;
}

function makeId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  return `flight_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

function updateTotals() {
  const totalFlights = flights.length;
  const totalMinutes = flights.reduce((acc, flight) => acc + (Number(flight.etaMinutes) || 0), 0);
  const totalCruiseMinutes = flights.reduce((acc, flight) => acc + (Number(flight.cruiseMinutes) || 0), 0);

  totalFlightsEl.textContent = String(totalFlights);
  totalHoursEl.textContent = formatDuration(totalMinutes);
  totalCruiseHoursEl.textContent = formatDuration(totalCruiseMinutes);
}

function updateSaveStatus(mode) {
  if (!saveStatusEl) {
    return;
  }

  const now = new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  if (mode === "saved") {
    saveStatusEl.textContent = `Salvamento local: ativo neste dispositivo (ultimo salvamento as ${now}).`;
    return;
  }

  if (mode === "loaded") {
    saveStatusEl.textContent = `Salvamento local: ativo neste dispositivo (dados carregados).`;
    return;
  }

  saveStatusEl.textContent = "Salvamento local: erro ao gravar neste dispositivo.";
}

function printFlightPlan(flight) {
  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (!printWindow) {
    window.alert("Nao foi possivel abrir a janela de impressao.");
    return;
  }

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Ficha de Voo ${escapeHtml(flight.departure)}-${escapeHtml(flight.destination)}</title>
  <style>
    :root {
      --bg-1: #041021;
      --bg-2: #0b1d3b;
      --panel: rgba(8, 24, 48, 0.94);
      --panel-border: rgba(68, 186, 255, 0.55);
      --text: #e9f7ff;
      --muted: #9ab9d9;
      --accent-1: #00d4ff;
      --accent-2: #26ff9c;
      --accent-3: #ffb703;
    }
    body {
      font-family: Arial, sans-serif;
      margin: 24px;
      color: var(--text);
      background:
        radial-gradient(circle at 20% 10%, rgba(0, 212, 255, 0.18), transparent 40%),
        radial-gradient(circle at 80% 20%, rgba(38, 255, 156, 0.12), transparent 34%),
        linear-gradient(140deg, var(--bg-1), var(--bg-2));
    }
    .sheet {
      border: 1px solid var(--panel-border);
      border-radius: 14px;
      background: var(--panel);
      padding: 18px;
    }
    h1 { margin: 0 0 8px; font-size: 22px; color: var(--accent-1); }
    .subtitle { margin: 0 0 20px; color: var(--muted); }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .cell {
      border: 1px solid rgba(146, 212, 255, 0.38);
      border-radius: 8px;
      padding: 10px;
      background: rgba(4, 21, 45, 0.7);
    }
    .label {
      display: block;
      color: var(--accent-2);
      font-size: 12px;
      text-transform: uppercase;
      margin-bottom: 4px;
      letter-spacing: 0.05em;
      font-weight: 700;
    }
    .value { font-weight: 700; color: var(--text); }
    .wide { grid-column: 1 / -1; }
    .footer { margin-top: 16px; color: var(--accent-3); font-size: 12px; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>✈ Ficha de Plano de Voo</h1>
    <p class="subtitle">${escapeHtml(flight.departure)} -> ${escapeHtml(flight.destination)}</p>
    <div class="grid">
      <div class="cell"><span class="label">Piloto</span><span class="value">${escapeHtml(flight.pilotName)}</span></div>
      <div class="cell"><span class="label">Aeronave</span><span class="value">${escapeHtml(flight.aircraftType)}</span></div>
      <div class="cell"><span class="label">Data</span><span class="value">${escapeHtml(formatDate(flight.createdAt))}</span></div>
      <div class="cell"><span class="label">Distancia</span><span class="value">${round(flight.distanceNm)} NM | ${round(flight.distanceKm)} km</span></div>
      <div class="cell"><span class="label">Velocidade</span><span class="value">${round(flight.speedKt)} kt | ${round(flight.speedKmh)} km/h</span></div>
      <div class="cell"><span class="label">Altitude</span><span class="value">Cruzeiro ${Math.round(flight.cruiseAltitude)} ft | Destino ${round(flight.destinationAltitude)} ft</span></div>
      <div class="cell"><span class="label">Tempo Total</span><span class="value">${escapeHtml(formatDuration(flight.etaMinutes))}</span></div>
      <div class="cell"><span class="label">Tempo de Cruzeiro</span><span class="value">${escapeHtml(formatDuration(flight.cruiseMinutes))}</span></div>
      <div class="cell"><span class="label">Top of Descent</span><span class="value">Iniciar a ${round(flight.topOfDescentNm)} NM do destino</span></div>
      <div class="cell"><span class="label">Vertical Speed</span><span class="value">${escapeHtml(formatVerticalSpeed(flight.verticalSpeedFpm))}</span></div>
      <div class="cell wide"><span class="label">Observacao</span><span class="value">Calculos estimados para planejamento no simulador.</span></div>
    </div>
    <p class="footer">Gerado pelo Flight Planner 2024</p>
  </div>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}
