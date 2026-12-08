import { useMemo } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EN_VIVO } from "../config";
import { fmtTime } from "../utils/formato";
import { tsMs } from "../utils/telemetria";
import { MetricCard } from "./Indicadores";

const eje = { fill: "var(--text-secondary)", fontSize: 10 };
const tooltip = { background: "var(--bg-panel)", border: "1px solid var(--border-color)", fontSize: 11 };

function Evolucion({ titulo, datos, unidad, unidadDerecha, series, dominio = [0, "auto"] }) {
  return (
    <div className="panel panel-tension-grafico">
      <h4 className="chart-title">{titulo}</h4>
      <ResponsiveContainer width="100%" height={205}>
        <LineChart data={datos}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
          <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={fmtTime} tick={eje} minTickGap={30} />
          <YAxis yAxisId="izq" domain={dominio} unit={unidad} tick={eje} width={49} />
          <YAxis yAxisId="der" orientation="right" unit={unidadDerecha} tick={eje} width={46} />
          <Tooltip contentStyle={tooltip} labelFormatter={fmtTime} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          {series.map(([campo, nombre, color, lado, unidades, trazos]) => (
            <Line key={campo} dataKey={campo} name={nombre} stroke={color} yAxisId={lado}
              unit={unidades} strokeDasharray={trazos} dot={{ r: 2 }} strokeWidth={2} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function PanelTension({ ultimo, lecturas }) {
  const m = ultimo.medicion;
  const modelo = m.modelo_tension;
  const datos = useMemo(() => {
    const porHora = new Map();
    for (const lectura of lecturas.slice(0, EN_VIVO.lecturasGrafico)) {
      if (lectura.medicion?.modelo_tension) porHora.set(tsMs(lectura.timestamp), lectura.medicion);
    }
    porHora.set(tsMs(ultimo.timestamp), ultimo.medicion);
    return [...porHora].filter(([t]) => t != null).sort(([a], [b]) => a - b)
      .slice(-EN_VIVO.lecturasGrafico).map(([t, medicion]) => ({
        t,
        fuente: medicion.modelo_tension.fuente_v,
        tension: medicion.tension_v,
        caida: medicion.modelo_tension.caida_v,
        umbral: medicion.modelo_tension.umbral_bajo_v,
        potencia: medicion.consumo_w,
        corriente: medicion.corriente_a,
      }));
  }, [lecturas, ultimo]);
  const baja = m.tension_v < modelo.umbral_bajo_v;

  return (
    <section className="panel-tension" aria-labelledby="modelo-tension-titulo">
      <h3 id="modelo-tension-titulo">Modelo eléctrico de la vivienda</h3>
      <p className="nota">Valores calculados · Resistencia de línea {modelo.resistencia_ohm} Ω</p>
      <div className="metrics-grid">
        <MetricCard label="Tensión de fuente" value={modelo.fuente_v} unit="V" color="var(--text-secondary)" />
        <MetricCard label="Tensión estimada" value={m.tension_v} unit="V" color={baja ? "var(--color-danger)" : "var(--color-info)"} />
        <MetricCard label="Corriente estimada" value={m.corriente_a} unit="A" color="var(--color-purple)" />
        <MetricCard label="Caída de tensión" value={modelo.caida_v} unit="V" color="var(--color-warning)" />
      </div>
      <p className={baja ? "aviso aviso-danger" : "nota"}>
        {baja ? "Tensión baja. " : ""}Umbral de baja tensión · {modelo.umbral_bajo_v} V
      </p>
      <div className="charts-grid">
        <Evolucion titulo="TENSIÓN Y CAÍDA" datos={datos} unidad=" V" unidadDerecha=" V" dominio={["dataMin - 5", "dataMax + 5"]} series={[
          ["fuente", "Fuente", "var(--text-secondary)", "izq", " V", "4 4"],
          ["tension", "Estimada", "var(--color-info)", "izq", " V"],
          ["caida", "Caída", "var(--color-warning)", "der", " V"],
          ["umbral", "Umbral", "var(--color-danger)", "izq", " V", "3 4"],
        ]} />
        <Evolucion titulo="CONSUMO Y CORRIENTE" datos={datos} unidad=" W" unidadDerecha=" A" series={[
          ["potencia", "Consumo", "var(--color-info)", "izq", " W"],
          ["corriente", "Corriente", "var(--color-purple)", "der", " A"],
        ]} />
      </div>
    </section>
  );
}
