import { useEffect, useRef, useState } from "react";

const BASE = process.env.REACT_APP_CONTROL_CARGAS_URL || "http://127.0.0.1:8766";

export function useControlCargas(casaId) {
  const [lectura, setLectura] = useState(null);
  const [disponible, setDisponible] = useState(false);
  const [pendiente, setPendiente] = useState(false);
  const [eventos, setEventos] = useState([]);
  const mutacion = useRef({ version: 0, pendiente: false });
  const url = casaId ? `${BASE}/api/casas/${casaId}/cargas` : null;

  useEffect(() => {
    if (!url) return undefined;
    const controller = new AbortController();
    let timer;
    const consultar = async () => {
      const version = mutacion.current.version;
      const vigente = () => !controller.signal.aborted && !mutacion.current.pendiente
        && version === mutacion.current.version;
      try {
        if (!vigente()) return;
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error();
        const datos = await res.json();
        if (vigente()) {
          setLectura(datos.lectura);
          setEventos(datos.eventos ?? []);
          setDisponible(true);
        }
      } catch {
        if (vigente()) setDisponible(false);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(consultar, 1000);
      }
    };
    consultar();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [url]);

  async function enviar(datos) {
    if (!url || mutacion.current.pendiente) return null;
    mutacion.current.pendiente = true;
    mutacion.current.version++;
    setPendiente(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos),
        signal: controller.signal,
      });
      const resultado = await res.json();
      if (resultado.lectura) setLectura(resultado.lectura);
      if (resultado.eventos) setEventos(resultado.eventos);
      return resultado;
    } catch {
      setDisponible(false);
      return { error: "No se pudo confirmar el comando. Se volverá a consultar el estado." };
    } finally {
      clearTimeout(timeout);
      mutacion.current.pendiente = false;
      setPendiente(false);
    }
  }

  return { lectura, disponible, pendiente, eventos, enviar };
}
