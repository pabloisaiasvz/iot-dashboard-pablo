// ── Armado de la lista de dispositivos ────────────────────────
// Combina el registro (colección dispositivos/, escrita por el puente) con
// las lecturas en vivo. El registro hace que un dispositivo que dejó de
// reportar siga en la lista como OFFLINE en vez de desaparecer cuando sus
// lecturas salen de la ventana en vivo.
import { CONECTIVIDAD, LATENCIA } from "../config";
import {
  tsMs, vistoMs, calcularLatencia, estadisticas, estadoConectividad, detectarAnomalias,
} from "./telemetria";

export const VENTANA_ACCION_RECIENTE_MS = 60000;

export function etiquetaFuente(fuente) {
  if (fuente === "proteus_serial") return "PROTEUS";
  if (fuente === "simulador_python") return "PYTHON";
  return fuente ? String(fuente).toUpperCase() : null;
}

const esEncendido = (equipo) => {
  if (typeof equipo?.encendido === "boolean") return equipo.encendido;
  if (typeof equipo?.estado === "boolean") return equipo.estado;
  if (typeof equipo?.estado === "string") {
    return ["on", "encendido", "true", "1"].includes(equipo.estado.trim().toLowerCase());
  }
  return Boolean(equipo?.activo);
};

const consumoEquipoW = (equipo, encendido) => {
  if (typeof equipo?.consumo_activo_w === "number" && Number.isFinite(equipo.consumo_activo_w)) {
    return equipo.consumo_activo_w;
  }
  if (typeof equipo?.consumo_w === "number" && Number.isFinite(equipo.consumo_w)) {
    return equipo.consumo_w;
  }
  if (typeof equipo?.consumo === "number" && Number.isFinite(equipo.consumo)) {
    return equipo.consumo;
  }
  if (encendido && typeof equipo?.potencia_nominal_w === "number" && Number.isFinite(equipo.potencia_nominal_w)) {
    return equipo.potencia_nominal_w;
  }
  return 0;
};

/** Extrae y normaliza la lista de electrodomésticos del dispositivo (o null si no tiene). */
export function obtenerElectrodomesticos(dispositivo) {
  const lista = dispositivo?.ultimo?.medicion?.electrodomesticos
    ?? dispositivo?.ultimo?.electrodomesticos
    ?? dispositivo?.registro?.ultima_medicion?.electrodomesticos
    ?? dispositivo?.registro?.electrodomesticos;
  if (!Array.isArray(lista)) return null;
  return lista.map((equipo, idx) => {
    const encendido = esEncendido(equipo);
    const id = equipo?.id ?? equipo?.nombre ?? equipo?.name ?? `equipo-${idx}`;
    const nombre = equipo?.nombre ?? equipo?.name ?? String(id);
    return {
      id,
      nombre,
      encendido,
      consumoW: consumoEquipoW(equipo, encendido),
      potenciaNominalW: typeof equipo?.potencia_nominal_w === "number" ? equipo.potencia_nominal_w : null,
    };
  });
}

const normalizarListaEquipos = (rawEquipos, electrodomesticos) => {
  const lista = Array.isArray(rawEquipos) ? rawEquipos : rawEquipos ? [rawEquipos] : [];
  const porId = new Map((electrodomesticos || []).map((eq) => [String(eq.id).toLowerCase(), eq.nombre]));
  return lista
    .map((item) => {
      if (item && typeof item === "object") return item.nombre ?? item.name ?? item.id ?? "";
      const texto = String(item ?? "").trim();
      return porId.get(texto.toLowerCase()) || texto;
    })
    .filter(Boolean);
};

/**
 * Obtiene la última acción remota (ej. Telegram) de un dispositivo.
 * Revisa `ultimo`, `lecturas` y `registro` (top-level o dentro de `medicion`),
 * eligiendo la más reciente por timestamp y devolviéndola solo si `origen === "telegram"`.
 */
export function obtenerAccionRemota(dispositivo) {
  if (!dispositivo) return null;
  const candidatos = [];
  const agregar = (raw, fallbackTs) => {
    if (!raw || typeof raw !== "object") return;
    candidatos.push({ raw, fallbackTs, ms: tsMs(raw.timestamp ?? fallbackTs) });
  };

  agregar(dispositivo.ultimo?.accion_remota, dispositivo.ultimo?.timestamp);
  agregar(dispositivo.ultimo?.medicion?.accion_remota, dispositivo.ultimo?.timestamp);
  if (Array.isArray(dispositivo.lecturas)) {
    for (const l of dispositivo.lecturas) {
      agregar(l?.accion_remota, l?.timestamp);
      agregar(l?.medicion?.accion_remota, l?.timestamp);
    }
  }
  agregar(dispositivo.registro?.accion_remota, dispositivo.registro?.ultimo_ts);
  agregar(dispositivo.registro?.ultima_medicion?.accion_remota, dispositivo.registro?.ultimo_ts);

  if (candidatos.length === 0) return null;
  let elegido = candidatos[0];
  for (const c of candidatos) {
    if (c.ms != null && (elegido.ms == null || c.ms > elegido.ms)) elegido = c;
  }

  const { raw, fallbackTs, ms } = elegido;
  if (String(raw.origen || "").trim().toLowerCase() !== "telegram") return null;

  const accionNorm = String(raw.accion || "").trim().toLowerCase();
  const tipo = ["apagar", "apagado", "off"].includes(accionNorm) ? "apagar"
    : ["encender", "encendido", "on"].includes(accionNorm) ? "encender"
    : "otro";
  const textoAccion = tipo === "apagar" ? "Apagado desde Telegram"
    : tipo === "encender" ? "Encendido desde Telegram"
    : "Acción desde Telegram";

  const electrodomesticos = obtenerElectrodomesticos(dispositivo);
  const rawEquipos = raw.equipos !== undefined ? raw.equipos : raw.equipo;
  const equipos = normalizarListaEquipos(rawEquipos, electrodomesticos);
  const equiposRawList = (Array.isArray(rawEquipos) ? rawEquipos : rawEquipos ? [rawEquipos] : [])
    .map((item) => (item && typeof item === "object" ? item.id ?? item.nombre ?? item.name : item))
    .filter(Boolean)
    .map((v) => String(v).trim().toLowerCase());

  return {
    origen: "telegram",
    accion: accionNorm,
    tipo,
    textoAccion,
    equipos,
    equiposClaves: [...new Set([...equiposRawList, ...equipos.map((n) => n.toLowerCase())])],
    resumen: equipos.length ? `${textoAccion}: ${equipos.join(", ")}` : textoAccion,
    timestamp: raw.timestamp ?? fallbackTs ?? null,
    tsMs: ms,
  };
}

export function esAccionRemotaReciente(accionRemota, ahoraMs, ventanaMs = VENTANA_ACCION_RECIENTE_MS) {
  if (!accionRemota || accionRemota.tsMs == null || typeof ahoraMs !== "number") return false;
  return (ahoraMs - accionRemota.tsMs) < ventanaMs;
}

/**
 * Agrupa por casa_id. `docs` viene ordenado por timestamp descendente y cada
 * doc puede traer `_llegadaMs` (hora en que llegó al navegador en vivo).
 * Esta parte no depende del reloj, así se memoiza solo cuando cambian los datos.
 */
export function agruparDispositivos(docs, registro = [], cfgLat = LATENCIA) {
  const mapa = new Map();

  for (const r of registro) {
    const id = r.casa_id || r.id;
    if (!id) continue;
    mapa.set(id, {
      casa_id: id,
      nombre: r.nombre || id,
      fuente: r.fuente || null,
      ultimo: r.ultima_medicion
        ? { casa_id: id, nombre: r.nombre, medicion: r.ultima_medicion, timestamp: r.ultimo_ts,
            evento_red: r.evento_red, intervalo_s: r.intervalo_s, fuente: r.fuente,
            puerto: r.puerto, seq: r.seq, version: r.version,
            accion_remota: r.accion_remota, electrodomesticos: r.electrodomesticos,
            desdeRegistro: true }
        : null,
      ultimoVistoMs: tsMs(r.ultimo_recibido_ts) ?? tsMs(r.ultimo_ts),
      intervaloS: r.intervalo_s ?? null,
      lecturas: [],
      registro: r,
    });
  }

  for (const d of docs) {
    const id = d.casa_id;
    if (!id) continue;
    let e = mapa.get(id);
    if (!e) {
      e = { casa_id: id, nombre: d.nombre || id, fuente: d.fuente || null, ultimo: null, ultimoVistoMs: null,
            intervaloS: null, lecturas: [], registro: null };
      mapa.set(id, e);
    }
    e.lecturas.push(d);
    const visto = vistoMs(d, d._llegadaMs);
    if (visto != null && (e.ultimoVistoMs == null || visto > e.ultimoVistoMs)) e.ultimoVistoMs = visto;
    // La primera lectura en vivo es la más nueva (orden desc) y pisa al registro
    let actualizoUltimo = false;
    if (!e.ultimo || e.ultimo.desdeRegistro) {
      const tReg = tsMs(e.ultimo?.timestamp);
      const tDoc = tsMs(d.timestamp);
      if (!e.ultimo || tReg == null || (tDoc != null && tDoc >= tReg)) {
        e.ultimo = d;
        actualizoUltimo = true;
      }
    }
    if (actualizoUltimo && d.nombre) e.nombre = d.nombre;
    if (actualizoUltimo && d.fuente) e.fuente = d.fuente;
    if (d.intervalo_s && e.intervaloS == null) e.intervaloS = d.intervalo_s;
  }

  for (const e of mapa.values()) {
    const lats = e.lecturas
      .slice(0, cfgLat.ventana)
      .map((d) => ({ d, lat: calcularLatencia(d, d._llegadaMs, cfgLat) }))
      .filter((x) => x.lat);
    const utiles = lats.filter((x) => !x.lat.reenviado).map((x) => x.lat.mejor);
    e.latencia = {
      ultima: lats[0]?.lat || null,
      stats: estadisticas(utiles),
      serie: lats.slice().reverse().map(({ d, lat }) => ({
        t: tsMs(d.timestamp),
        total: lat.total,
        mejor: lat.reenviado ? null : lat.mejor,
        cola: lat.cola, red: lat.red, escritura: lat.escritura, entrega: lat.entrega,
      })),
      desfase: lats.some((x) => x.lat.desfase),
    };
    e.anomalias = detectarAnomalias(e.ultimo?.medicion);
    e.perdidos = e.registro?.mensajes_perdidos ?? 0;
    e.accionRemota = obtenerAccionRemota(e);
  }

  return [...mapa.values()].sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

/** Aplica el estado de conectividad según la hora actual. */
export function aplicarConectividad(grupos, ahoraMs, cfg = CONECTIVIDAD) {
  return grupos.map((e) => ({
    ...e,
    conectividad: estadoConectividad(e.ultimoVistoMs, e.intervaloS, ahoraMs, cfg),
  }));
}

/** Si el puente publica sus parámetros de offline se usan esos. */
export function configConectividad(puente, base = CONECTIVIDAD) {
  if (!puente) return base;
  return {
    ...base,
    offlineFactor: typeof puente.offline_factor === "number" ? puente.offline_factor : base.offlineFactor,
    offlineMinS: typeof puente.offline_min_s === "number" ? puente.offline_min_s : base.offlineMinS,
  };
}

/**
 * Estado del puente MQTT→Firestore a partir de sistema/puente.
 *   desconocido  no hay documento (puente viejo o sin permisos de lectura)
 *   detenido     se apagó con Ctrl+C
 *   caido        el heartbeat dejó de actualizarse
 *   sin-broker   vivo pero sin conexión MQTT
 *   online
 */
export function estadoPuente(doc, ahoraMs, cfg = CONECTIVIDAD) {
  if (!doc) return { estado: "desconocido", edadS: null };
  const hb = tsMs(doc.heartbeat_ts) ?? tsMs(doc.heartbeat_local_ts);
  const edadS = hb != null ? Math.max(0, (ahoraMs - hb) / 1000) : null;
  const tolerancia = Math.max(cfg.puenteToleranciaS, 3 * (doc.heartbeat_intervalo_s || 15));
  if (doc.estado === "offline") return { estado: "detenido", edadS };
  if (edadS == null || edadS > tolerancia) return { estado: "caido", edadS };
  if (doc.mqtt_conectado === false) return { estado: "sin-broker", edadS };
  return { estado: "online", edadS };
}

export function resumenFlota(dispositivos) {
  const r = { total: dispositivos.length, online: 0, retrasado: 0, offline: 0, sinDatos: 0 };
  for (const d of dispositivos) {
    const e = d.conectividad?.estado;
    if (e === "online") r.online++;
    else if (e === "retrasado") r.retrasado++;
    else if (e === "offline") r.offline++;
    else r.sinDatos++;
  }
  return r;
}
