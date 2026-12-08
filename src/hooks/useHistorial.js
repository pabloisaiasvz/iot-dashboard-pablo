import { useCallback, useEffect, useRef, useState } from "react";
import { HISTORIAL } from "../config";

const URL_HISTORIAL = new URL("historial", process.env.REACT_APP_LOCAL_API_URL || "http://127.0.0.1:8765/api/estado");

/**
 * Historial de Firestore a través del puente. Cada colección informa sus propios errores.
 */
export function useHistorial(casaId, desdeMs, hastaMs, max = HISTORIAL.limiteDefault) {
  const [estado, setEstado] = useState({
    cargando: false, lecturas: [], alertas: [], eventos: [], errores: {}, truncado: false, cargadoMs: null,
  });
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    if (!casaId || desdeMs == null || hastaMs == null) return;
    const id = ++pedido.current;
    setEstado((s) => ({ ...s, cargando: true }));

    const url = new URL(URL_HISTORIAL);
    url.search = new URLSearchParams({ casa_id: casaId, desde: new Date(desdeMs).toISOString(),
      hasta: new Date(hastaMs).toISOString(), limite: max });
    let datos;
    try {
      const respuesta = await fetch(url, { cache: "no-store" });
      datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error || "No se pudo consultar el historial de Firestore.");
    } catch (error) {
      const mensaje = error instanceof TypeError ? "El puente local no está disponible para consultar Firestore." : error.message;
      datos = { errores: { lecturas: { tipo: "otro", mensaje } } };
    }
    if (id !== pedido.current) return; // llegó una respuesta vieja: la descarto

    setEstado({
      cargando: false,
      lecturas: datos.lecturas ?? [],
      alertas: datos.alertas ?? [],
      eventos: datos.eventos ?? [],
      errores: datos.errores ?? {},
      truncado: datos.truncado ?? false,
      cargadoMs: Date.now(),
    });
  }, [casaId, desdeMs, hastaMs, max]);

  useEffect(() => { cargar(); }, [cargar]);

  return { ...estado, recargar: cargar };
}
