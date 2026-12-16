# Kaudal — Control Financiero Inteligente

Plataforma financiera personal y de gestión de préstamos multi-moneda (`USD` y `NIO` / `C$`), diseñada como aplicación web progresiva (**PWA**) y app instalable para **Android (APK)** con sincronización en la nube y soporte offline.

![Vista general de Kaudal en escritorio y móvil](docs/images/kaudal-hero-showcase.jpg)

---

## Descargar App para Android (APK)

Puedes instalar la versión más reciente directamente en tu teléfono Android desde el enlace fijo de GitHub Releases:

> **[Descargar Kaudal APK (Última versión)](https://github.com/leivaz/kaudal/releases/latest/download/kaudal.apk)**

También puedes instalarla como **PWA** desde Chrome, Edge o Safari usando el botón **Instalar App** dentro de la aplicación web.

---

## Capturas y Vistas Principales

### Experiencia Móvil, Escaneo de Recibos y Multi-moneda
Registro rápido desde barra flotante, lectura automática de tickets/comprobantes y soporte nativo para Dólares (`USD`) y Córdobas (`C$` / `NIO`) con tasa de cambio configurable.

![Mockup móvil de Kaudal](docs/images/kaudal-mobile-mockup.jpg)

### Gestión de Préstamos, Cuotas y Cobranzas
Control separado para préstamos **Por cobrar**, **Por pagar** y **Liquidados**, con calendario de cuotas, registro de abonos parciales, prórrogas, alertas de vencimiento y generación de recibos.

![Vista de Préstamos y Cobranzas en Kaudal](docs/images/kaudal-loans-view.jpg)

### Reportes Estadísticos, Presupuestos 50/30/20 y Metas
Gráficos comparativos de ingresos vs egresos, evolución de patrimonio neto, distribución 50/30/20, metas de ahorro y exportación de reportes semanales en **PDF** y **CSV**.

![Vista de Análisis y Reportes en Kaudal](docs/images/kaudal-analytics-view.jpg)

---

## Funcionalidades Incluidas

- **Cuentas y Flujo de Caja:** Cuentas bancarias, efectivo, ahorros y billeteras con transferencias entre cuentas, conciliación de saldos e historial filtrable por fechas, categorías y etiquetas.
- **Movimientos Ágiles:** Plantillas rápidas de 1 toque, reglas recurrentes automáticas, reglas de autocategorización, importación de estados de cuenta bancarios y escaneo de recibos.
- **Préstamos y Suscripciones:** Amortización francesa, alemana o simple; recordatorios push de vencimiento; suscripciones con débito automático o manual.
- **Privacidad y Seguridad:** Inicio de sesión con Google (Firebase Auth), bloqueo por **PIN de seguridad** por inactividad, desbloqueo biométrico (WebAuthn), modo privacidad para ocultar montos y caché local instantánea.

---

## Stack Tecnológico

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **PWA y Offline:** `vite-plugin-pwa` (Workbox) + persistencia local de Firestore
- **Backend y Nube:** Express (`server.ts` / Vercel Serverless Functions), Firebase Auth & Cloud Firestore
- **Exportación:** `jsPDF` (recibos y reportes semanales en PDF) y exportación CSV segura
- **Android APK:** Trusted Web Activity (`android-twa/`) compilada automáticamente con GitHub Actions

---

## Ejecución en Local

1. Instala las dependencias:
   ```bash
   npm install
   ```
2. Crea tu archivo `.env` a partir de `.env.example` y configura `GEMINI_API_KEY` si deseas habilitar el escaneo automático de recibos:
   ```bash
   cp .env.example .env
   ```
3. Inicia el servidor de desarrollo en el puerto `3000`:
   ```bash
   npm run dev
   ```
4. Para generar el build de producción:
   ```bash
   npm run build
   ```

---

## Compilación Automática de la APK en GitHub

Cada `push` a `main` o `master` ejecuta el flujo [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml), que compila el wrapper Android TWA y actualiza automáticamente el archivo `kaudal.apk` en el release `latest`.

### Configuración opcional recomendada en GitHub
- **Dominio de tu despliegue web:** En **Settings → Secrets and variables → Actions → Variables**, crea `KAUDAL_WEB_HOST` con tu dominio de Vercel sin `https://` (por ejemplo `kaudal.vercel.app`) o indícalo en `twa-config.json`.
- **Firma fija de producción (para actualizar sin desinstalar):** Agrega en **Secrets** las variables `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`, y coloca la huella `SHA-256` en `public/.well-known/assetlinks.json`.

---

Creada por [Nexowear.net](https://nexowear.net)
