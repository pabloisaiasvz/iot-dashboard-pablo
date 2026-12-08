import { fmtDateTime, fmtNum } from "../utils/formato";

const ACCIONES = { desconectar: "Desconectó", posponer: "Pospuso", reponer: "Repuso" };
const MOTIVOS = { potencia: "límite de potencia", tension: "tensión baja", margen_disponible: "margen disponible" };
const RESTRICCIONES = {
  fuente_insuficiente: "La tensión de fuente está por debajo del mínimo. Desconectar equipos no puede resolverlo.",
  cargas_protegidas: "Las cargas protegidas siguen encendidas. No quedan cargas elegibles para cumplir las restricciones.",
};

export default function DecisionesCargas({ estado, eventos, equipos }) {
  const nombre = (id) => equipos.find((equipo) => equipo.id === id)?.nombre ?? id;
  return (
    <section className="panel-tension" aria-labelledby="decisiones-cargas-titulo">
      <h3 id="decisiones-cargas-titulo">Decisiones del controlador</h3>
      <p className="nota">1 = menor prioridad · Reposición desde {estado.espera_reposicion_s} s después de un corte · Objetivo de respuesta {estado.deadline_objetivo_ms} ms</p>
      {estado.imposibles.map((id) => <p className="aviso aviso-danger" key={id}>{RESTRICCIONES[id]}</p>)}
      {eventos.length === 0 ? <p className="nota">Todavía no se registraron decisiones en esta sesión.</p> : (
        <ol className="decisiones-cargas">
          {eventos.map((evento) => (
            <li key={evento.timestamp}>
              <strong>{fmtDateTime(evento.timestamp)} · {evento.origen === "muestra" ? "Lectura eléctrica" : "Orden del dashboard"}</strong>
              {evento.acciones.map((a) => (
                <p key={a.equipo_id}>{ACCIONES[a.accion]} {nombre(a.equipo_id)} · {a.motivos.map((m) => MOTIVOS[m]).join(" y ")}</p>
              ))}
              {evento.imposibles.map((id) => <p key={id}>{RESTRICCIONES[id]}</p>)}
              {evento.acciones.length === 0 && evento.imposibles.length === 0 && <p>
                {evento.solicitud?.modo ? `Modo cambiado a ${evento.solicitud.modo === "manual" ? "manual" : "automático"}.` :
                  evento.solicitud?.limite_w ? `Límite confirmado en ${fmtNum(evento.limite_w)} W.` :
                    evento.solicitud?.equipo_id ? `Solicitud confirmada para ${nombre(evento.solicitud.equipo_id)}.` : "Restricciones recuperadas."}
              </p>}
              <p className="nota">{fmtNum(evento.antes_w)} → {fmtNum(evento.despues_w)} W · {fmtNum(evento.antes_v, 2)} → {fmtNum(evento.despues_v, 2)} V</p>
              <p className="nota">Evaluación {fmtNum(evento.evaluacion_ms, 3)} ms · Aplicación {fmtNum(evento.aplicacion_ms, 3)} ms · Respuesta {fmtNum(evento.respuesta_ms, 3)} ms
                {evento.respuesta_ms > estado.deadline_objetivo_ms ? " · Fuera del objetivo" : ""}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
