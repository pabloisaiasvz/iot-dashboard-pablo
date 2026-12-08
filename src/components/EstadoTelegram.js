import { esAccionRemotaReciente } from "../utils/dispositivos";
import { fmtHace, fmtNum, fmtTime } from "../utils/formato";

export function BannerAccionTelegram({ accionRemota, ahora }) {
  if (!accionRemota) return null;
  const reciente = esAccionRemotaReciente(accionRemota, ahora);
  const ts = accionRemota.tsMs ?? accionRemota.timestamp;

  return (
    <div
      className={`tg-banner tg-banner-${accionRemota.tipo} ${reciente ? "reciente" : ""}`}
      role="status"
      aria-label="Última acción remota desde Telegram"
    >
      <div className="tg-banner-info">
        <span className="tg-pill">TELEGRAM</span>
        <strong className="tg-banner-texto">{accionRemota.resumen}</strong>
        {reciente && <span className="tg-reciente-pill">RECIENTE</span>}
      </div>
      <div className="tg-banner-hora">
        {ts != null ? fmtTime(ts) : "—"}
        {accionRemota.tsMs != null && <span> · {fmtHace(accionRemota.tsMs, ahora)}</span>}
      </div>
    </div>
  );
}

export function ResumenElectrodomesticos({ electrodomesticos, accionRemota, ahora }) {
  if (!Array.isArray(electrodomesticos) || electrodomesticos.length === 0) return null;

  const reciente = esAccionRemotaReciente(accionRemota, ahora);
  const clavesAfectadas = new Set(reciente && accionRemota?.equiposClaves ? accionRemota.equiposClaves : []);
  const encendidos = electrodomesticos.filter((e) => e.encendido).length;

  return (
    <section className="panel equipos-compacto-panel" aria-label="Estado de electrodomésticos">
      <div className="equipos-compacto-header">
        <div className="chart-title" style={{ marginBottom: 0 }}>ELECTRODOMÉSTICOS</div>
        <span className="equipos-compacto-resumen">
          {encendidos}/{electrodomesticos.length} ON
        </span>
      </div>
      <div className="equipos-compacto-grid">
        {electrodomesticos.map((equipo) => {
          const afectadoReciente = clavesAfectadas.has(String(equipo.id).toLowerCase())
            || clavesAfectadas.has(String(equipo.nombre).toLowerCase());
          return (
            <div
              key={equipo.id}
              className={`equipo-compacto-card ${equipo.encendido ? "on" : "off"} ${afectadoReciente ? "reciente" : ""}`}
            >
              <div className="equipo-compacto-top">
                <span className="equipo-compacto-nombre" title={equipo.nombre}>{equipo.nombre}</span>
                <span className={`equipo-estado-badge ${equipo.encendido ? "on" : "off"}`}>
                  {equipo.encendido ? "ON" : "OFF"}
                </span>
              </div>
              <div className="equipo-compacto-consumo">
                {fmtNum(equipo.consumoW, 0)} W
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
