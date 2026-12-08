import {
  agruparDispositivos, esAccionRemotaReciente, obtenerAccionRemota, obtenerElectrodomesticos,
} from "./dispositivos";

const T0 = Date.parse("2026-12-08T19:50:00.000Z");
const iso = (ms) => new Date(ms).toISOString();

describe("obtenerElectrodomesticos", () => {
  test("lee medicion.electrodomesticos y normaliza campos", () => {
    const lista = obtenerElectrodomesticos({
      ultimo: {
        medicion: {
          electrodomesticos: [
            { id: "led", nombre: "Iluminación LED", encendido: true, consumo_activo_w: 120 },
            { id: "aire", nombre: "Aire acondicionado", encendido: false, consumo_activo_w: 0 },
          ],
        },
      },
    });
    expect(lista).toEqual([
      { id: "led", nombre: "Iluminación LED", encendido: true, consumoW: 120, potenciaNominalW: null },
      { id: "aire", nombre: "Aire acondicionado", encendido: false, consumoW: 0, potenciaNominalW: null },
    ]);
  });

  test("soporta electrodomesticos en el nivel raíz y variantes de estado/consumo", () => {
    const lista = obtenerElectrodomesticos({
      ultimo: {
        electrodomesticos: [
          { nombre: "TV", estado: "ON", consumo_w: 95 },
          { nombre: "Horno", estado: "OFF", consumo: 0 },
        ],
      },
    });
    expect(lista).toEqual([
      { id: "TV", nombre: "TV", encendido: true, consumoW: 95, potenciaNominalW: null },
      { id: "Horno", nombre: "Horno", encendido: false, consumoW: 0, potenciaNominalW: null },
    ]);
  });

  test("devuelve null cuando el dispositivo no tiene electrodomesticos", () => {
    expect(obtenerElectrodomesticos({ ultimo: { medicion: { consumo_w: 500 } } })).toBeNull();
  });
});

describe("obtenerAccionRemota y esAccionRemotaReciente", () => {
  test("detecta accion_remota de telegram y resuelve nombres desde electrodomesticos", () => {
    const docs = [
      {
        id: "d2", casa_id: "CASA_01", nombre: "Casa 1", timestamp: iso(T0 + 5000),
        medicion: {
          consumo_w: 200,
          electrodomesticos: [
            { id: "iluminacion_led", nombre: "Iluminación LED", encendido: false, consumo_activo_w: 0 },
          ],
        },
      },
      {
        id: "d1", casa_id: "CASA_01", nombre: "Casa 1", timestamp: iso(T0),
        accion_remota: {
          origen: "telegram",
          accion: "apagar",
          equipos: ["iluminacion_led"],
          timestamp: iso(T0),
        },
        medicion: { consumo_w: 200 },
      },
    ];

    const [casa] = agruparDispositivos(docs);
    expect(casa.accionRemota).toMatchObject({
      origen: "telegram",
      tipo: "apagar",
      textoAccion: "Apagado desde Telegram",
      equipos: ["Iluminación LED"],
      resumen: "Apagado desde Telegram: Iluminación LED",
      tsMs: T0,
    });
    expect(esAccionRemotaReciente(casa.accionRemota, T0 + 30000)).toBe(true);
    expect(esAccionRemotaReciente(casa.accionRemota, T0 + 60000)).toBe(false);
  });

  test("ignora acciones cuyo origen no sea telegram", () => {
    const res = obtenerAccionRemota({
      ultimo: {
        timestamp: iso(T0),
        accion_remota: { origen: "dashboard", accion: "apagar", equipos: ["TV"], timestamp: iso(T0) },
      },
    });
    expect(res).toBeNull();
  });

  test("toma la accion_remota más reciente si hay varias en lecturas/registro", () => {
    const [casa] = agruparDispositivos(
      [{
        id: "d1", casa_id: "CASA_01", nombre: "Casa 1", timestamp: iso(T0 + 10000),
        medicion: {
          accion_remota: { origen: "telegram", accion: "encender", equipos: ["TV"], timestamp: iso(T0 + 10000) },
        },
      }],
      [{
        id: "CASA_01", casa_id: "CASA_01", nombre: "Casa 1", ultimo_ts: iso(T0),
        ultima_medicion: { consumo_w: 100 },
        accion_remota: { origen: "telegram", accion: "apagar", equipos: ["TV"], timestamp: iso(T0) },
      }],
    );
    expect(casa.accionRemota.tipo).toBe("encender");
    expect(casa.accionRemota.resumen).toBe("Encendido desde Telegram: TV");
  });
});
