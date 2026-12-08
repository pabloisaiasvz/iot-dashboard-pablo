import { useState } from "react";
import { fmtDateTime, fmtNum } from "../utils/formato";
import { EstadoBadge } from "./Indicadores";
import { BannerAccionTelegram } from "./EstadoTelegram";
import { useControlCargas } from "../hooks/useControlCargas";
import PanelTension from "./PanelTension";
import DecisionesCargas from "./DecisionesCargas";

const vatios = (valor) => `${fmtNum(valor)} W`;
const EVENTOS_RED = {
  baja_tension: "Baja tensión",
  sobretension: "Sobretensión",
  frecuencia: "Variación de frecuencia",
};

export default function Electrodomesticos({ dispositivo, ahora }) {
  const { casa_id, nombre, conectividad } = dispositivo;
  const controlable = dispositivo.ultimo?.medicion?.limite_w != null;
  const control = useControlCargas(controlable ? casa_id : null);
  const [borrador, setBorrador] = useState(null);
  const [mensaje, setMensaje] = useState(null);
  const ultimo = control.disponible ? control.lectura : dispositivo.ultimo;
  const medicion = ultimo.medicion || {};
  const electrodomesticos = medicion.electrodomesticos ?? ultimo.electrodomesticos ?? [];
  const { consumo_w, tension_v, limite_w } = medicion;
  const modelo = medicion.modelo_tension;
  const automatico = medicion.control_automatico;
  const decisiones = new Map();
  for (const lectura of dispositivo.lecturas) {
    if (lectura.decision_cargas) decisiones.set(lectura.decision_cargas.timestamp, lectura.decision_cargas);
  }
  for (const evento of control.eventos) decisiones.set(evento.timestamp, evento);
  const eventos = [...decisiones.values()].sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 30);
  const encendidos = electrodomesticos.filter((equipo) => equipo.encendido);
  const sobrecarga = controlable && consumo_w > limite_w;
  const bloquear = !control.disponible || control.pendiente;

  async function ejecutar(datos, confirmacion) {
    setMensaje(null);
    const resultado = await control.enviar(datos);
    if (!resultado) return;
    if (resultado.error) {
      const detalle = resultado.potencia_proyectada_w == null ? "" :
        ` Proyección de ${vatios(resultado.potencia_proyectada_w)} con un límite de ${vatios(resultado.limite_w)}.`;
      setMensaje({ texto: resultado.error + detalle, error: true });
    } else {
      if ("limite_w" in datos) setBorrador(null);
      setMensaje({ texto: confirmacion, error: false });
    }
  }

  return (
    <section className="panel electrodomesticos" id="panel-electrodomesticos"
      role="tabpanel" aria-labelledby="tab-electrodomesticos">
      <header className="electrodomesticos-cabecera">
        <div>
          <div className="electrodomesticos-casa">{casa_id} · Datos simulados</div>
          <h2>{nombre}</h2>
          <p className="nota">Última lectura · {fmtDateTime(ultimo.timestamp)}</p>
        </div>
        <EstadoBadge conectividad={conectividad} />
      </header>

      <BannerAccionTelegram accionRemota={dispositivo.accionRemota} ahora={ahora} />

      <div className="electrodomesticos-resumen">
        <div className="electrodomesticos-lectura">
          <span>Potencia activa total</span>
          <span className="electrodomesticos-tension">
            {modelo ? "Tensión estimada" : "Tensión"} · {fmtNum(tension_v, 2)} V
            {modelo && tension_v < modelo.umbral_bajo_v && <b className="cargas-exceso">Tensión baja</b>}
            {EVENTOS_RED[ultimo.evento_red] && <span>{EVENTOS_RED[ultimo.evento_red]}</span>}
          </span>
        </div>
        <strong className={sobrecarga ? "cargas-exceso" : ""}>{vatios(consumo_w)}</strong>
        <div className="electrodomesticos-barra" aria-hidden="true">
          {encendidos.map((equipo) => (
            <span key={equipo.id} style={{ flexGrow: equipo.consumo_activo_w }} />
          ))}
        </div>
        <span className="nota">{encendidos.length} de {electrodomesticos.length} encendidos</span>
        {controlable && (
          <>
            <div className="cargas-nivel" aria-hidden="true">
              <span className={sobrecarga ? "cargas-exceso" : ""}
                style={{ width: `${Math.min(100, 100 * consumo_w / limite_w)}%` }} />
            </div>
            <span>Límite actual · {vatios(limite_w)}</span>
            {sobrecarga && <span className="cargas-exceso">Sobrecarga de {vatios(consumo_w - limite_w)}</span>}
          </>
        )}
      </div>

      {controlable && (
        <>
          <form className="cargas-config" onSubmit={(evento) => {
            evento.preventDefault();
            ejecutar({ limite_w: Number(borrador ?? limite_w) }, "Límite guardado.");
          }}>
            <label htmlFor="cargas-limite">Límite de potencia (W)</label>
            <input id="cargas-limite" type="number" min="1" max="100000" step="1" required
              value={borrador ?? limite_w} onChange={(e) => setBorrador(e.target.value)} disabled={bloquear} />
            <button className="btn" disabled={bloquear || borrador == null}>Guardar límite</button>
          </form>
          {automatico && (
            <div className="cargas-config modo-cargas">
              <label htmlFor="cargas-modo">Modo de control</label>
              <select id="cargas-modo" value={automatico.modo} disabled={bloquear}
                onChange={(e) => ejecutar({ modo: e.target.value }, "Modo de control guardado.")}>
                <option value="manual">Manual</option>
                <option value="automatico">Automático</option>
              </select>
            </div>
          )}
          <div className="cargas-mensaje" role="status">
            {control.pendiente ? "Confirmando con el simulador…" :
              mensaje ? <span className={mensaje.error ? "cargas-exceso" : "estado-online"}>{mensaje.texto}</span> :
                !control.disponible ? "Control local no disponible." : null}
          </div>
        </>
      )}

      <div className="electrodomesticos-tabla">
        <table>
          <thead>
            <tr>
              <th scope="col">Electrodoméstico</th>
              <th scope="col">Estado</th>
              {automatico && <th scope="col">Prioridad</th>}
              <th scope="col">Potencia nominal a 220 V</th>
              <th scope="col">Consumo activo</th>
              {controlable && <th scope="col">Control</th>}
            </tr>
          </thead>
          <tbody>
            {electrodomesticos.map((equipo) => {
              const solicitado = automatico ? equipo.deseado : equipo.encendido;
              const enEspera = solicitado && !equipo.encendido;
              const accion = enEspera ? "Cancelar" : solicitado ? "Apagar" : "Encender";
              return (
              <tr key={equipo.id}>
                <th scope="row">{equipo.nombre}</th>
                <td className={equipo.encendido ? "estado-online" : "electrodomesticos-apagado"}>
                  {enEspera ? "En espera" : equipo.encendido ? "Encendido" : "Apagado"}
                  {enEspera && <small className="carga-deseada">Solicitado encendido{equipo.espera_s > 0 ? ` · ${fmtNum(equipo.espera_s)} s restantes` : " · esperando margen"}</small>}
                </td>
                {automatico && <td>{equipo.critica ? "Crítica" : equipo.prioridad}</td>}
                <td>{vatios(equipo.potencia_nominal_w)}</td>
                <td><strong>{vatios(equipo.consumo_activo_w)}</strong></td>
                {controlable && (
                  <td>
                    <button type="button" className="btn" disabled={bloquear}
                      aria-label={`${accion} ${equipo.nombre}`}
                      onClick={() => ejecutar({ equipo_id: equipo.id, encendido: !solicitado },
                        automatico?.modo === "automatico" ? `${equipo.nombre}: solicitud guardada.` :
                          solicitado ? `${equipo.nombre}: apagado confirmado.` : `${equipo.nombre}: encendido confirmado.`)}>
                      {accion}
                    </button>
                  </td>
                )}
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {automatico && <DecisionesCargas estado={automatico} eventos={eventos} equipos={electrodomesticos} />}
      {modelo && <PanelTension ultimo={ultimo} lecturas={dispositivo.lecturas} />}
    </section>
  );
}
