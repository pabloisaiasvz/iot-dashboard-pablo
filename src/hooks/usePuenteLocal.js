import { useEffect, useRef, useState } from "react";

const URL_LOCAL = process.env.REACT_APP_LOCAL_API_URL || "http://127.0.0.1:8765/api/estado";

/**
 * Canal de respaldo para la vista en vivo. El subscriber conserva las últimas
 * lecturas en memoria y las expone por HTTP local, independientemente de la
 * disponibilidad y la cuota de Firestore.
 */
export function usePuenteLocal(limite, onNuevas, intervaloMs = 1000) {
  const [estado, setEstado] = useState({
    disponible: false, cargando: true, docs: [], registro: [], puente: null, simulador: null, error: null,
  });
  const callback = useRef(onNuevas);
  const llegadas = useRef(new Map());
  const inicializado = useRef(false);
  callback.current = onNuevas;

  useEffect(() => {
    let activo = true;
    let timer = null;
    let controller = null;

    const cargar = async () => {
      controller = new AbortController();
      try {
        const respuesta = await fetch(URL_LOCAL, { cache: "no-store", signal: controller.signal });
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const data = await respuesta.json();
        if (!activo) return;
        if (!data?.ok) throw new Error("Respuesta del puente inválida.");

        const ahora = Date.now();
        const fuente = Array.isArray(data.telemetria) ? data.telemetria.slice(0, limite) : [];
        const nuevas = [];
        const ids = new Set();
        const docs = fuente.map((d) => {
          const id = d.id || `local-${d.casa_id}-${d.seq}-${d.recibido_ts || d.timestamp}`;
          ids.add(id);
          const nueva = !llegadas.current.has(id);
          if (nueva) llegadas.current.set(id, { local: inicializado.current ? ahora : null, firestore: null });
          const llegada = llegadas.current.get(id);
          if (d.servidor_ts && llegada.local != null && llegada.firestore == null) llegada.firestore = ahora;
          const doc = { ...d, id, _llegadaMs: llegada.local, _llegadaFirestoreMs: llegada.firestore };
          if (nueva && inicializado.current) nuevas.push(doc);
          return doc;
        });
        for (const id of llegadas.current.keys()) if (!ids.has(id)) llegadas.current.delete(id);
        inicializado.current = true;
        setEstado({
          disponible: true,
          cargando: false,
          docs,
          registro: Array.isArray(data.registro) ? data.registro : [],
          puente: data.puente || null,
          simulador: data.simulador || null,
          error: null,
        });
        if (nuevas.length && callback.current) callback.current(nuevas);
      } catch (error) {
        if (!activo || error?.name === "AbortError") return;
        setEstado((prev) => ({ ...prev, disponible: false, cargando: false, error }));
      } finally {
        if (activo) timer = setTimeout(cargar, intervaloMs);
      }
    };

    cargar();
    return () => {
      activo = false;
      if (timer) clearTimeout(timer);
      if (controller) controller.abort();
    };
  }, [limite, intervaloMs]);

  return estado;
}
