const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

/**
 * Datos fijos: Estacionamiento, Dispositivo, Latitud, Longitud
 * CAMBIO: se agregó friendlyName a cada fila para mostrar nombres amigables en la app
 */
const ROWS = [
  { parking: "MONEDA-ESTADO", deviceId: "PKSTGO0001", friendlyName: "Plaza A1", lat: -33.44184, lon: -70.649644 },
  { parking: "MONEDA-ESTADO", deviceId: "PKSTGO0002", friendlyName: "Plaza A2", lat: -33.441829, lon: -70.649557 },
  { parking: "MONEDA-ESTADO", deviceId: "PKSTGO0003", friendlyName: "Plaza A3", lat: -33.44182, lon: -70.649486 },
  { parking: "MONEDA-ESTADO", deviceId: "PKSTGO0004", friendlyName: "Plaza A4", lat: -33.441806, lon: -70.649429 },
  { parking: "MONEDA-ESTADO", deviceId: "PKSTGO0005", friendlyName: "Plaza A5", lat: -33.441801, lon: -70.649364 },
  { parking: "MONEDA-SANANTONIO", deviceId: "PKSTGO00101", friendlyName: "Plaza B1", lat: -33.441673, lon: -70.648170 },
  { parking: "MONEDA-SANANTONIO", deviceId: "PKSTGO00102", friendlyName: "Plaza B2", lat: -33.441688, lon: -70.648223 },
  { parking: "MONEDA-SANANTONIO", deviceId: "PKSTGO00103", friendlyName: "Plaza B3", lat: -33.441695, lon: -70.648279 },
  { parking: "MONEDA-SANANTONIO", deviceId: "PKSTGO00104", friendlyName: "Plaza B4", lat: -33.441696, lon: -70.648330 },
  { parking: "MONEDA-SANANTONIO", deviceId: "PKSTGO00105", friendlyName: "Plaza B5", lat: -33.441702, lon: -70.648389 }
];

/**
 * Estado fijo por dispositivo
 * AVAILABLE | FULL
 */
const deviceState = new Map();

function initDeviceState() {
  for (const r of ROWS) {
    const available = Math.random() > 0.35;
    deviceState.set(r.deviceId, {
      status: available ? "AVAILABLE" : "FULL",
      capacity: 1,
      occupied: available ? 0 : 1,
      updatedAt: new Date().toISOString(),
    });
  }
}

/**
 * Agrupa ROWS por estacionamiento y calcula métricas
 */
function buildParkings() {
  const byParking = new Map();

  for (const r of ROWS) {
    const st = deviceState.get(r.deviceId);

    const device = {
      deviceId: r.deviceId,
      friendlyName: r.friendlyName, // CAMBIO: se agrega friendlyName para que el frontend pueda mostrar nombres amigables
      location: { lat: r.lat, lon: r.lon },
      status: st.status,
      capacity: st.capacity,
      occupied: st.occupied,
      availableSpots: st.capacity - st.occupied,
      updatedAt: st.updatedAt,
    };

    if (!byParking.has(r.parking)) {
      byParking.set(r.parking, {
        parkingId: r.parking,
        devices: [],
      });
    }
    byParking.get(r.parking).devices.push(device);
  }

  // calcula estado agregado por estacionamiento
  const result = Array.from(byParking.values()).map((p) => {
    const capacity = p.devices.reduce((acc, d) => acc + d.capacity, 0);
    const occupied = p.devices.reduce((acc, d) => acc + d.occupied, 0);
    const availableSpots = capacity - occupied;

    const status = availableSpots > 0 ? "AVAILABLE" : "FULL";

    const updatedAt = p.devices
      .map((d) => d.updatedAt)
      .sort()
      .slice(-1)[0];

    return {
      ...p,
      status,
      capacity,
      occupied,
      availableSpots,
      updatedAt,
    };
  });

  return result;
}

/**
 * Endpoints
 */

// health
app.get("/health", (req, res) =>
  res.json({ ok: true, ts: new Date().toISOString() })
);

// listado de estacionamientos (agrupado)
// GET /parkings?status=AVAILABLE|FULL
app.get("/parkings", (req, res) => {
  const { status } = req.query;
  let data = buildParkings();

  if (status) {
    const s = String(status).toUpperCase();
    data = data.filter((p) => p.status === s);
  }

  res.json({ total: data.length, data });
});

// obtener un estacionamiento por id
app.get("/parkings/:parkingId", (req, res) => {
  const { parkingId } = req.params;
  const found = buildParkings().find((p) => p.parkingId === parkingId);
  if (!found) return res.status(404).json({ error: "Not found" });
  res.json(found);
});

// obtener un dispositivo
app.get("/devices/:deviceId", (req, res) => {
  const { deviceId } = req.params;
  const row = ROWS.find((r) => r.deviceId === deviceId);
  if (!row) return res.status(404).json({ error: "Not found" });

  const st = deviceState.get(deviceId);
  res.json({
    parkingId: row.parking,
    deviceId,
    friendlyName: row.friendlyName, // CAMBIO: se agrega friendlyName para que el frontend lo use
    location: { lat: row.lat, lon: row.lon },
    status: st.status,
    capacity: st.capacity,
    occupied: st.occupied,
    availableSpots: st.capacity - st.occupied,
    updatedAt: st.updatedAt,
  });
});

// forzar estado de un dispositivo
// PATCH /devices/:deviceId  { "status": "FULL" } o { "status": "AVAILABLE" }
app.patch("/devices/:deviceId", (req, res) => {
  const { deviceId } = req.params;
  const row = ROWS.find((r) => r.deviceId === deviceId);
  if (!row) return res.status(404).json({ error: "Not found" });

  const { status } = req.body ?? {};
  if (typeof status !== "string") {
    return res.status(400).json({ error: "Body debe incluir status" });
  }

  const s = status.toUpperCase();
  if (!["AVAILABLE", "FULL"].includes(s)) {
    return res.status(400).json({ error: "status debe ser AVAILABLE o FULL" });
  }

  const nowIso = new Date().toISOString();
  deviceState.set(deviceId, {
    status: s,
    capacity: 1,
    occupied: s === "FULL" ? 1 : 0,
    updatedAt: nowIso,
  });

  res.json({
    parkingId: row.parking,
    deviceId,
    friendlyName: row.friendlyName, // CAMBIO: se agrega friendlyName en la respuesta
    location: { lat: row.lat, lon: row.lon },
    status: s,
    capacity: 1,
    occupied: s === "FULL" ? 1 : 0,
    availableSpots: s === "FULL" ? 0 : 1,
    updatedAt: nowIso,
  });
});

const PORT = process.env.PORT || 3000;

// Inicializa estados pero NO hay simulación periódica
initDeviceState();

app.listen(PORT, "0.0.0.0", () =>
  console.log(`API running on port ${PORT}`)
);