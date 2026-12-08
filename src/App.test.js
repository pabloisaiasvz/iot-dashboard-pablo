import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";

const ahora = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const fetchOriginal = global.fetch;
let lecturas;
let historial;
let ultimaRespuesta;

const responder = (datos) => ({ ok: true, json: async () => datos });

async function emitir(adicionales = []) {
  lecturas = [
    { id: "t1", casa_id: "CASA_01", nombre: "Casa familiar grande", timestamp: iso(ahora - 1000),
      medicion: { consumo_w: 1500, tension_v: 221, factor_potencia: 0.95, frecuencia_hz: 50 }, intervalo_s: 5 },
    { id: "t2", casa_id: "CASA_02", nombre: "Departamento pequeño", timestamp: iso(ahora - 120000),
      medicion: { consumo_w: 600, tension_v: 219, factor_potencia: 0.9, frecuencia_hz: 50 }, intervalo_s: 5 },
    ...adicionales,
  ];
  await act(async () => {});
  if (lecturas !== ultimaRespuesta) await act(async () => { jest.advanceTimersByTime(1000); });
}

beforeAll(() => {
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  lecturas = [];
  ultimaRespuesta = null;
  historial = jest.fn(() => responder({ lecturas: [], alertas: [], eventos: [], errores: {} }));
  global.fetch = jest.fn(async (url) => {
    const ruta = new URL(url);
    if (ruta.pathname === "/api/historial") return historial(ruta);
    if (ruta.pathname === "/api/estado") return { ok: true, json: async () => {
      ultimaRespuesta = lecturas;
      return { ok: true, telemetria: lecturas, registro: [],
        puente: { firestore_habilitado: true, firestore_disponible: true, estado: "online",
          heartbeat_ts: iso(ahora), mqtt_conectado: true } };
    } };
    return { ok: false };
  });
});
afterEach(() => {
  global.fetch = fetchOriginal;
  jest.useRealTimers();
});

test("muestra la pantalla de carga mientras conecta", () => {
  global.fetch.mockImplementation(() => new Promise(() => {}));
  render(<App />);
  expect(screen.getByText(/CONECTANDO AL PUENTE/)).toBeInTheDocument();
});

test("lista dispositivos y marca offline al que dejó de reportar", async () => {
  render(<App />);
  await emitir();
  expect(screen.getAllByText("Casa familiar grande").length).toBeGreaterThan(0);
  expect(screen.getByText("Departamento pequeño")).toBeInTheDocument();
  expect(screen.getByText(/1 offline/)).toBeInTheDocument();
  expect(screen.getByText("1/2")).toBeInTheDocument();

  // Seleccionar el dispositivo offline muestra el aviso
  fireEvent.click(screen.getByText("Departamento pequeño"));
  expect(screen.getByText(/DISPOSITIVO OFFLINE/)).toBeInTheDocument();
});

test("la pestaña historial consulta Firestore", async () => {
  historial.mockReturnValue(responder({ lecturas: [{
    id: "confirmada", casa_id: "CASA_01", timestamp: iso(ahora - 10000), servidor_ts: iso(ahora - 9500),
    medicion: { consumo_w: 1200, tension_v: 220 },
  }], alertas: [], eventos: [], errores: {} }));
  render(<App />);
  await emitir();
  await act(async () => {
    fireEvent.click(screen.getByRole("tab", { name: /HISTORIAL/ }));
  });
  expect(historial).toHaveBeenCalledTimes(1);
  expect(historial.mock.calls[0][0].searchParams.get("casa_id")).toBe("CASA_01");
  expect(screen.getByText(/PUENTE ONLINE · FIRESTORE/)).toBeInTheDocument();
  expect(await screen.findByText(/2 lecturas · consultado/)).toBeInTheDocument();
});

test("el desglose sigue la lectura de la vivienda seleccionada", async () => {
  render(<App />);
  const lectura = (encendido) => ({
    id: encendido ? "t3" : "t4", casa_id: "CASA_03", nombre: "Local comercial",
    timestamp: iso(ahora), fuente: "simulador_python", intervalo_s: 5,
    medicion: { consumo_w: encendido ? 850 : 0, tension_v: encendido ? 209 : 220,
      corriente_a: encendido ? 7.33 : 0,
      modelo_tension: { fuente_v: 220, caida_v: encendido ? 11 : 0, resistencia_ohm: 1.5, umbral_bajo_v: 210 },
      electrodomesticos: [
      { id: "equipo", nombre: "Equipo de prueba", potencia_nominal_w: 850,
        encendido, consumo_activo_w: encendido ? 850 : 0 },
    ] },
  });
  const taller = {
    id: "taller", casa_id: "CASA_05", nombre: "Taller mecánico",
    timestamp: iso(ahora), fuente: "simulador_python", intervalo_s: 5, evento_red: "baja_tension",
    medicion: { tension_v: 187, consumo_w: 1870, corriente_a: 11.65,
      modelo_tension: { fuente_v: 195, caida_v: 8, resistencia_ohm: 0.687, umbral_bajo_v: 185 },
      electrodomesticos: [
      { id: "compresor", nombre: "Compresor", potencia_nominal_w: 2200,
        encendido: true, consumo_activo_w: 1870 },
    ] },
  };
  await emitir([lectura(true), taller]);
  expect(screen.queryByRole("tab", { name: "Electrodomésticos" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Local comercial"));
  fireEvent.click(screen.getByRole("tab", { name: "Electrodomésticos" }));

  const panel = screen.getByRole("tabpanel", { name: "Electrodomésticos" });
  expect(within(panel).getByText("1 de 1 encendidos")).toBeInTheDocument();
  expect(within(panel).getAllByText("850 W")).toHaveLength(3); // total, nominal y activo
  expect(within(panel).getByRole("row", { name: /Equipo de prueba Encendido/ })).toBeInTheDocument();
  const modelo = within(panel).getByRole("region", { name: "Modelo eléctrico de la vivienda" });
  expect(within(modelo).getByText("Tensión de fuente")).toBeInTheDocument();
  expect(within(modelo).getByText(/Tensión baja. Umbral/)).toBeInTheDocument();

  await emitir([lectura(false), taller]);
  const equipo = within(panel).getByRole("row", { name: /Equipo de prueba Apagado/ });
  expect(within(equipo).getByText("850 W")).toBeInTheDocument();
  expect(within(equipo).getByText("0 W")).toBeInTheDocument();
  expect(within(panel).getAllByText("0 W")).toHaveLength(2); // total y activo
  expect(within(modelo).queryByText(/Tensión baja. Umbral/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByText("Taller mecánico"));
  const panelTaller = within(screen.getByRole("tabpanel", { name: "Electrodomésticos" }));
  expect(panelTaller.getByRole("heading", { name: "Taller mecánico" })).toBeInTheDocument();
  expect(panelTaller.getByText("Compresor")).toBeInTheDocument();
  expect(panelTaller.getByText(/Tensión estimada · 187 V/)).toBeInTheDocument();
  expect(panelTaller.getByText("Baja tensión")).toBeInTheDocument();
  expect(panelTaller.queryByText("Equipo de prueba")).not.toBeInTheDocument();
  const lineaTaller = within(panelTaller.getByRole("region", { name: "Modelo eléctrico de la vivienda" }));
  expect(lineaTaller.getByText(/Umbral de baja tensión · 185 V/)).toBeInTheDocument();
  expect(lineaTaller.queryByText(/Tensión baja. Umbral/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByText("Departamento pequeño"));
  expect(screen.queryByRole("tab", { name: "Electrodomésticos" })).not.toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /EN VIVO/ })).toHaveAttribute("aria-selected", "true");
});

test("control manual muestra rechazo, estado confirmado y sobrecarga", async () => {
  const anterior = global.fetch;
  let limite = 3000;
  let encendido = false;
  const lectura = () => ({
    id: "control", casa_id: "CASA_03", nombre: "Local comercial", timestamp: iso(ahora),
    medicion: { limite_w: limite, consumo_w: encendido ? 3200 : 0, electrodomesticos: [
      { id: "horno", nombre: "Horno", potencia_nominal_w: 3200,
        encendido, consumo_activo_w: encendido ? 3200 : 0 },
    ] },
  });
  global.fetch = jest.fn(async (url, opciones) => {
    if (new URL(url).port !== "8766") return anterior(url, opciones);
    if (opciones.method === "POST") {
      const orden = JSON.parse(opciones.body);
      if (orden.encendido && limite < 3200) {
        return { ok: false, json: async () => ({
          error: "El encendido superaría el límite de potencia.",
          potencia_proyectada_w: 3200, limite_w: limite, lectura: lectura(),
        }) };
      }
      if ("limite_w" in orden) limite = orden.limite_w;
      else encendido = orden.encendido;
    }
    return { ok: true, json: async () => ({ lectura: lectura() }) };
  });
  try {
    render(<App />);
    await emitir([lectura()]);
    fireEvent.click(screen.getByText("Local comercial"));
    fireEvent.click(screen.getByRole("tab", { name: "Electrodomésticos" }));
    const encender = screen.getByRole("button", { name: "Encender Horno" });
    await waitFor(() => expect(encender).toBeEnabled());
    fireEvent.click(encender);
    expect(await screen.findByText(/Proyección de 3\.200 W con un límite de 3\.000 W/)).toBeInTheDocument();
    expect(encender).toBeEnabled();

    fireEvent.change(screen.getByLabelText("Límite de potencia (W)"), { target: { value: "4000" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar límite" }));
    expect(await screen.findByText(/Límite actual · 4\.000 W/)).toBeInTheDocument();
    fireEvent.click(encender);
    const apagar = await screen.findByRole("button", { name: "Apagar Horno" });

    fireEvent.change(screen.getByLabelText("Límite de potencia (W)"), { target: { value: "3000" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar límite" }));
    expect(await screen.findByText("Sobrecarga de 200 W")).toBeInTheDocument();
    expect(apagar).toBeEnabled();
    fireEvent.click(apagar);
    await screen.findByRole("button", { name: "Encender Horno" });
    expect(screen.queryByText(/Sobrecarga de/)).not.toBeInTheDocument();
  } finally {
    global.fetch = anterior;
  }
});

test("el control automático muestra cargas en espera y el resultado del corte", async () => {
  const anterior = global.fetch;
  let modo = "manual";
  const lectura = () => ({
    id: "auto", casa_id: "CASA_03", nombre: "Local comercial", timestamp: iso(ahora),
    medicion: {
      consumo_w: modo === "manual" ? 1500 : 100,
      limite_w: 500,
      control_automatico: { modo, imposibles: [], deadline_objetivo_ms: 250, espera_reposicion_s: 15 },
      electrodomesticos: [
        { id: "aire", nombre: "Aire", prioridad: 2, deseado: true, encendido: modo === "manual", espera_s: 15 },
        { id: "heladera", nombre: "Heladera", critica: true, deseado: true, encendido: true },
      ],
    },
  });
  global.fetch = jest.fn(async (url, opciones) => {
    if (new URL(url).port !== "8766") return anterior(url, opciones);
    if (opciones.method === "POST") modo = JSON.parse(opciones.body).modo;
    const eventos = modo === "manual" ? [] : [{
      timestamp: iso(ahora), origen: "comando", acciones: [{ equipo_id: "aire", accion: "desconectar", motivos: ["potencia"] }],
      imposibles: [], antes_w: 1500, despues_w: 100, antes_v: 210, despues_v: 219,
      evaluacion_ms: 2, aplicacion_ms: 3, respuesta_ms: 6,
    }];
    return { ok: true, json: async () => ({ lectura: lectura(), eventos }) };
  });
  try {
    render(<App />);
    await emitir([lectura()]);
    fireEvent.click(screen.getByText("Local comercial"));
    fireEvent.click(screen.getByRole("tab", { name: "Electrodomésticos" }));
    const selector = screen.getByLabelText("Modo de control");
    await waitFor(() => expect(selector).toBeEnabled());
    fireEvent.change(selector, { target: { value: "automatico" } });
    expect(await screen.findByRole("button", { name: "Cancelar Aire" })).toBeInTheDocument();
    expect(screen.getByText("Desconectó Aire · límite de potencia")).toBeInTheDocument();
    expect(screen.getByText(/Evaluación 2 ms · Aplicación 3 ms · Respuesta 6 ms/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apagar Heladera" })).toBeEnabled();
  } finally {
    global.fetch = anterior;
  }
});

test("centro de notificaciones: abre, muestra el resumen inicial y marca leídas", async () => {
  render(<App />);
  await emitir();
  const campana = screen.getByRole("button", { name: /Notificaciones \(1 sin leer\)/ });
  fireEvent.click(campana);
  expect(screen.getByText(/1 dispositivo\(s\) sin datos/, { selector: ".notif-panel *" })).toBeInTheDocument();
  fireEvent.click(screen.getByText("Marcar leídas"));
  expect(screen.getByRole("button", { name: /Notificaciones \(0 sin leer\)/ })).toBeInTheDocument();
});

test("muestra acción remota de Telegram y estado compacto de electrodomésticos en tiempo real", async () => {
  render(<App />);
  const tInicial = Date.now();
  const lecturaCasa = (ledEncendido, accionRemota = null) => ({
    id: ledEncendido ? "tg-on" : "tg-off",
    casa_id: "CASA_04",
    nombre: "Vivienda Domótica",
    timestamp: iso(Date.now()),
    intervalo_s: 5,
    ...(accionRemota ? { accion_remota: accionRemota } : {}),
    medicion: {
      consumo_w: ledEncendido ? 1620 : 1500,
      tension_v: 220,
      factor_potencia: 0.95,
      frecuencia_hz: 50,
      electrodomesticos: [
        { id: "led", nombre: "Iluminación LED", potencia_nominal_w: 120, encendido: ledEncendido, consumo_activo_w: ledEncendido ? 120 : 0 },
        { id: "heladera", nombre: "Heladera", potencia_nominal_w: 1500, encendido: true, consumo_activo_w: 1500 },
      ],
    },
  });

  await emitir([lecturaCasa(true)]);
  expect(screen.queryByRole("status", { name: "Última acción remota desde Telegram" })).not.toBeInTheDocument();

  // Seleccionar CASA_04 y verificar sección compacta inicial
  fireEvent.click(screen.getByText("Vivienda Domótica", { selector: ".casa-id" }));
  expect(screen.getByText(/CASA_04 — Vivienda Domótica/)).toBeInTheDocument();
  const equiposPanel = screen.getByRole("region", { name: "Estado de electrodomésticos" });
  expect(within(equiposPanel).getByText("2/2 ON")).toBeInTheDocument();
  expect(within(equiposPanel).getByText("Iluminación LED")).toBeInTheDocument();
  expect(within(equiposPanel).getByText("120 W")).toBeInTheDocument();
  expect(within(equiposPanel).getAllByText("ON")).toHaveLength(2);

  // Llega acción remota de apagado desde Telegram
  await emitir([
    lecturaCasa(false, {
      origen: "telegram",
      accion: "apagar",
      equipos: ["Iluminación LED"],
      timestamp: iso(tInicial),
    }),
  ]);

  // Se mantiene seleccionada CASA_04 y se actualiza el banner + indicador lateral + equipos
  const banner = screen.getByRole("status", { name: "Última acción remota desde Telegram" });
  expect(banner).toHaveTextContent("Apagado desde Telegram: Iluminación LED");
  expect(banner).toHaveClass("reciente");
  expect(within(banner).getByText("RECIENTE")).toBeInTheDocument();
  expect(screen.getByText("TG")).toHaveClass("reciente");

  const equiposActualizados = screen.getByRole("region", { name: "Estado de electrodomésticos" });
  expect(within(equiposActualizados).getByText("1/2 ON")).toBeInTheDocument();
  expect(within(equiposActualizados).getByText("0 W")).toBeInTheDocument();
  expect(within(equiposActualizados).getByText("OFF")).toBeInTheDocument();
  expect(within(equiposActualizados).getByText("ON")).toBeInTheDocument();

  // Al pasar 60 segundos, el resaltado reciente se atenúa automáticamente
  await act(async () => {
    jest.advanceTimersByTime(61000);
  });
  expect(screen.getByRole("status", { name: "Última acción remota desde Telegram" })).not.toHaveClass("reciente");
  expect(screen.queryByText("RECIENTE")).not.toBeInTheDocument();
  expect(screen.getByText("TG")).not.toHaveClass("reciente");

  // Llega acción de encendido desde Telegram
  await emitir([
    lecturaCasa(true, {
      origen: "telegram",
      accion: "encender",
      equipos: ["Iluminación LED"],
      timestamp: iso(Date.now()),
    }),
  ]);
  const bannerEncendido = screen.getByRole("status", { name: "Última acción remota desde Telegram" });
  expect(bannerEncendido).toHaveTextContent("Encendido desde Telegram: Iluminación LED");
  expect(bannerEncendido).toHaveClass("reciente");
  expect(within(screen.getByRole("region", { name: "Estado de electrodomésticos" })).getByText("2/2 ON")).toBeInTheDocument();
});
