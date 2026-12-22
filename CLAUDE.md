# CLAUDE.md

## Qué es
Supplier Radar: seguimiento de documentos y contratos de proveedores sobre Google Workspace (Sheets, Gmail y Drive), con una demo web de datos ficticios. Sin dependencias de npm ni herramientas de pago.

- `src/core/`: la lógica (de quién es un correo, qué documento es, estado por fechas, mensajes). La usan igual las pruebas, la demo y Apps Script.
- `apps-script/`: el adaptador para Google Sheets. Los `core_*.js` son copias de `src/core`.
- `demo/`: la demo del navegador. `src/data/sample.js` tiene los datos de ejemplo.
- `docs/`: cómo funciona, en español y en inglés.

## Cómo se corre
Sirve la raíz del repo (por ejemplo `npx http-server .`) y abre `/demo/`. Pide Node 22 o superior.

## Cómo se prueba
- `npm test` corre todo.
- Si cambias algo en `src/core`, corre `npm run build:gas` y guarda también las copias: una prueba lo exige.
- Un texto nuevo va en español y en inglés (`src/core/messages.js` y `demo/app.js`).

## Qué no tocar
- Un cambio de cuenta bancaria, un remitente sin verificar o un dominio parecido nunca se aplican sin confirmar por teléfono.
- La edad de un documento se mide el día en que llegó, no hoy.
- El texto leído de un documento no se guarda: solo el tipo, la fecha, el estado y si el NIT coincide.
- `demo/vendor/` son librerías de terceros: se cambian solo para actualizarlas, con su licencia en `demo/vendor/README.md`.
- Datos de ejemplo siempre ficticios. Nada de claves, teléfonos ni direcciones.
