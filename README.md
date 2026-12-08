# IoT Energy Monitor — Dashboard

Dashboard en React que recibe datos en vivo del puente local `subscriber_firebase.py`
(repo `IoT-simulator`). El puente guarda las lecturas en Firestore y consulta allí el historial.

## Funcionalidades

- **En vivo:** gauges, métricas y gráficos del dispositivo seleccionado.
- **Estado online / retrasado / offline** por dispositivo, según cuánto hace que no llegan datos
  (`max(3 × intervalo, 15 s)`, o los valores que publique el puente en `sistema/puente`).
  Los dispositivos que dejan de reportar siguen en la lista gracias a la colección `dispositivos`.
- **Latencia** por etapa (cola del dispositivo, red MQTT, escritura en Firestore, entrega al
  navegador), promedio / p95 / máximo, y RTT del puente al broker.
- **Notificaciones:** campana con centro de notificaciones (filtros, marcar leídas, limpiar),
  avisos emergentes, sonido y notificaciones del navegador opcionales. Avisa de dispositivos
  offline/online, anomalías eléctricas, eventos de red, latencia alta, mensajes perdidos y caídas
  del puente / simulador / Firestore. Se agrupan (×N) para no inundar y se guardan en `localStorage`.
- **Historial por dispositivo:** rangos 15 min – 7 días o personalizado, disponibilidad, energía
  (kWh), estadísticas, gráficos con los cortes sombreados, períodos sin datos, eventos y alertas,
  tabla paginada y exportación a CSV.

## Configuración de Firestore

1. En `IoT-simulator/.env`, usá `FIRESTORE_HABILITADO=True` y `FIREBASE_KEY=firebase-key.json`.
   La clave de servicio va en `IoT-simulator` y solo la usa Python. El dashboard se conecta a
   `127.0.0.1:8765` para recibir telemetría y consultar el historial, y a `127.0.0.1:8766` para enviar comandos.
2. Los índices compuestos para el historial están en `firestore.indexes.json`.
   En el proyecto actual ya existen. En otro proyecto, se pueden desplegar con el ID correspondiente.
   ```bash
   npx firebase-tools deploy --only firestore:indexes --project iot-energy-monitor-cb06d
   ```
3. La cuenta de servicio necesita permisos de lectura y escritura de Firestore por IAM.
   Las reglas para clientes web pueden permanecer cerradas. Con `FIRESTORE_HABILITADO=False`
   se conserva la sesión local en vivo, sin persistir lecturas ni consultar el historial remoto.

Umbrales y tiempos se ajustan en `src/config.js`.

## Inicio en Windows

Instalá las dependencias una vez con `python -m pip install -r requirements.txt` en `IoT-simulator`
y `npm ci` en `iot-dashboard-pablo`. Después, ejecutá cada servicio en una terminal propia.

| Carpeta | Comando |
|---|---|
| `IoT-simulator` | `python -B subscriber_firebase.py` |
| `IoT-simulator` | `python -B simulador_iot_v2.py` |
| `iot-dashboard-pablo` | `npm start` |

Abrí [el dashboard local](http://localhost:3000). Si también usás Proteus, iniciá VSPE y la simulación,
y ejecutá `python -B bridge_proteus.py` desde `IoT-simulator`. Los pares y el ajuste `CASAS_EXCLUIDAS=1,2`
están documentados en `IoT-simulator/INTEGRACION_PROTEUS.md`.

Al terminar, detené con `Ctrl+C` el simulador y el puente de Proteus. Detené al final
`subscriber_firebase.py` para que pueda enviar las últimas escrituras de la cola antes de parar.

## Estructura

```
src/
  App.js                  orquesta datos, estado y notificaciones
  config.js               umbrales, tiempos y límites
  hooks/                  usePuenteLocal, useHistorial, useControlCargas, useNotificaciones, useAhora
  utils/                  lógica pura y testeada (telemetría, dispositivos, notificaciones)
  components/             VistaEnVivo, HistorialDispositivo, PanelLatencia, Notificaciones, Indicadores
```

## Tests

```bash
npm test
```

---

# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)
