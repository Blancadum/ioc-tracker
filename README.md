# IOC Tracker · Detector no oficial

Aplicación web 100% cliente para consultar calificaciones del Campus IOC (notas directas, medias RA/AC, PAF 1/2), entregas pendientes (To-Do), avisos importantes y guardar copias locales del expediente.

- **Privacidad:** el token de Moodle se guarda únicamente en el `localStorage` del navegador de cada usuario y solo se envía al servidor oficial del Campus IOC.
- **Publicación:** compilable a estáticos (`dist/`) listos para GitHub Pages (con el workflow incluido en `.github/workflows/deploy.yml`), Netlify o Cloudflare Pages.

## Manual de uso (paso a paso)

### 1. Conseguir tu token del Campus IOC
1. Entra al **Campus IOC**, haz clic en tu **nombre o foto** (arriba a la derecha) y selecciona **Preferències / Preferencias**:

   ![Paso 1: Abrir Preferencias desde el menú de usuario](docs/images/PASO1.png)

2. Dentro de **Compte d'usuari / Cuenta de usuario**, entra en **Claus de seguretat / Claves de seguridad**:

   ![Paso 2: Entrar en Claves de seguridad](docs/images/PASO2.png)

3. En la fila **Moodle mobile web service**, haz clic en **Reiniciar**:

   ![Paso 3: Pulsar Reiniciar en Moodle mobile web service](docs/images/PASO3.png)

4. Copia el código de **32 caracteres** que aparece arriba pulsando **Copiar al portapapeles**:

   ![Paso 4: Copiar el token al portapapeles](docs/images/PASO4.png)

### 2. Conectar la aplicación y elegir asignaturas
1. Abre la aplicación y pulsa en el icono de **Ajustes (⚙️)** arriba a la derecha (se abrirá automáticamente si aún no hay token):

   ![Paso 5: Abrir Ajustes en la aplicación](docs/images/PASO5.png)

2. Pega tu token en **Token personal de Moodle (32 caracteres)**:

   ![Paso 6: Pegar el token en la aplicación](docs/images/PASO6.png)

3. Marca **Recordar el token en este navegador** si no quieres volver a pegarlo en futuras visitas.
4. Pulsa **Carregar assignatures / Cargar asignaturas**.
5. Selecciona qué **Asignaturas** y **Boletines/Avisos** quieres consultar y pulsa **Aplicar selecció i veure expedient / Aplicar selección y ver expediente**.

### 3. Consultar notas, tareas, avisos y copias
- **Expedient de Notes / Expediente de Notas:** muestra notas directas (EAC, EAF, tareas), medias RA/AC, notas de PAF 1/2 y `NOTA_FINAL`. Puedes filtrar por texto, mostrar solo actividades con nota, abrir/cerrar todas, guardar una copia local o imprimir en **PDF**.
- **Expedient del Cicle / Expediente del Ciclo:** añade manualmente tus módulos ya cerrados (nota y horas opcionales) para calcular la **media global del ciclo** y la **media ponderada** combinadas con tu semestre actual.
- **To-Do del Campus:** lista próximas entregas ordenadas por fecha con indicador de urgencia y botón para **Exportar To-Do JSON (MiCampus)**.
- **Avisos / Butlletí:** agrupa mensajes de los foros de avisos y boletines destacados.
- **Còpies desades / Copias guardadas:** historial local (hasta 20 copias en el navegador) y exportación a **JSON**.
- **Opciones extra (⚙️):** puedes activar **Auto-comprovar cada 15 minuts / Auto-comprobar cada 15 minutos**, **Activar avisos del navegador** (notificaciones de escritorio cuando haya notas nuevas), cambiar idioma (**CA / ES**) o tema (**🌙 / ☀️**).

> **⚠️ Persistencia de datos:** Al no usar servidor ni base de datos externa, tus módulos cerrados del ciclo, copias del expediente, token y preferencias se guardan únicamente en el `localStorage` de tu navegador y dominio actuales. Si borras los datos del navegador, usas modo incógnito o cambias de dispositivo/URL, esos datos no estarán disponibles; usa **Exportar ciclo JSON** (e **Importar JSON**) para guardar copias de seguridad.

### 4. Conectar los bots de Telegram (tutorial paso a paso)
IOC Tracker soporta **2 bots independientes** para no mezclar calificaciones con avisos del campus:

- **Bot de Notas:** únicamente avisa cuando sale una **nota nueva** y responde a comandos de notas/medias.
- **Bot de Tablón / Foros / Urgentes (opcional):** avisa de **nuevos boletines, mensajes de foros/tablones y entregas urgentes (<48h)**, y responde a comandos de avisos y To-Do.

#### Paso 1 · Crea tu(s) bot(s) en `@BotFather`
1. Busca **`@BotFather`** en Telegram (el oficial verificado) y pulsa **Iniciar**.
2. Envía el comando `/newbot`:

   ![Enviar /newbot a BotFather](docs/images/telegram-newbot.jpeg)

3. Elige un nombre visible (ej. `IOC Notas` o `IOC Tablón`) y un usuario acabado en `bot` (ej. `mi_ioc_notas_bot`, `mi_ioc_avisos_bot`).
4. Copia el **Bot Token** que te devuelve (ej. `123456789:AAH...`).
5. **Importante:** abre el enlace de tu nuevo bot (`t.me/tu_bot`) y pulsa **Iniciar** (`/start`) para que pueda enviarte mensajes:

   ![Abrir enlace t.me del bot y copiar el token](docs/images/telegram-tme.jpeg)

*(Si quieres separar notas y tablón/avisos, repite `/newbot` una segunda vez para crear el segundo bot).*

#### Paso 2 · Consigue tu Chat ID (o deja que se detecte solo)
- Busca **`@userinfobot`** en Telegram, pulsa **Iniciar** y copia el número que aparece en **`Id`** (también puedes dejarlo vacío y pulsar **Probar aviso Telegram** tras enviarle un `hola` a tu bot para que se detecte automáticamente).

#### Paso 3 · Configúralos en IOC Tracker
1. En la web, abre **Configuración (⚙️) → Avisos por Telegram (opcional)**.
2. Pega el token del primer bot en **Bot Token Notas (solo notas)**.
3. *(Opcional)* Pega el token del segundo bot en **Token bot Tablón / Foros / Urgentes**.
4. Pega tu **Chat ID** y pulsa **Probar aviso Telegram** para comprobar que llegan los mensajes de prueba.
5. Pulsa **☁️ Activar 24/7 en servidor** para que el worker vigile el Campus IOC cada 15 minutos incluso con el ordenador apagado y registre los webhooks bidireccionales.

#### Paso 4 · Comandos bidireccionales en Telegram
Una vez activado el vigilante 24/7, puedes escribir directamente a cada bot:

- **En el Bot de Notas:**
  - `/notas` — Muestra tus notas actuales por módulo (abreviados: `DESP`, `INT`, `DIG`, `IPO`...) y su media.
  - `/media` — Muestra la media provisional del semestre y el estado de cada módulo.
  - `/estado` — Comprueba si el vigilante 24/7 está activo y la última revisión.
  - `/ayuda` — Lista los comandos disponibles.

- **En el Bot de Tablón / Foros / Urgentes:**
  - `/avisos` — Muestra los últimos boletines y mensajes de foros con el texto completo y enlaces.
  - `/todo` — Lista las próximas entregas y encuestas (con fecha de cierre y aviso `⏰ URGENTE` si faltan menos de 48h).
  - `/resumen` — Resumen rápido de los últimos tablones y foros.
  - `/estado` — Comprueba el estado del vigilante 24/7.
  - `/ayuda` — Lista los comandos disponibles.

## Estructura de la web

La interfaz se organiza en una cabecera rápida (actualizar `↻`, información `i`, ajustes `⚙️`, idioma `CA/ES` y modo oscuro `🌙/☀️`), dos tarjetas superiores con la **media del semestre** y la **media del ciclo**, y **6 pestañas** principales:

1. **Expedient de Notes:** desplegables por asignatura con notas directas (`EAC`, `EAF`, `Tasques`), medias `RA/AC`, `PAF 1/2`, buscador, copia local e impresión en PDF.
   ![Expedient de Notes](docs/images/TAB_1_NOTAS.png)
2. **Expedient del Cicle:** combina tus módulos ya cerrados (nota y horas opcionales) con los del semestre actual para calcular la media global y ponderada del ciclo, con copia JSON.
   ![Expedient del Cicle](docs/images/TAB_2_CICLO.png)
3. **To-Do del Campus:** calendario de próximas entregas ordenadas por fecha con etiqueta de urgencia (`En X dies`) y exportación JSON para MiCampus.
   ![To-Do del Campus](docs/images/TAB_3_TODO.png)
4. **Avisos / Butlletí:** bloque fijado arriba (`★ Avisos importants` con los boletines de tutoría) y foros de avisos agrupados por asignatura.
   ![Avisos / Butlletí](docs/images/TAB_4_AVISOS.png)
5. **Còpies desades:** historial local de instantáneas guardadas en el navegador (hasta 20 copias) con exportación a JSON.
   ![Còpies desades](docs/images/TAB_5_COPIAS.png)
6. **Manual / Info:** guía integrada estructurada en 3 bloques (sincronización con el Campus IOC, instalación como app en Chrome y bot de Telegram).
   ![Manual / Info](docs/images/TAB_6_INFO.png)

## Arquitectura

```text
src/
├── config/      # URLs, claves de almacenamiento y límites
├── types/       # Tipos TypeScript para Moodle API y dominio
├── i18n/        # Traducciones tipadas (ca / es)
├── services/    # Cliente Moodle REST, Storage, Exportación y Notificaciones
├── domain/      # Lógica pura: parsing de notas, agrupación RA/EAC, expediente y campus
├── state/       # Store reactivo centralizado
├── ui/          # Renderizadores modulares por pestaña y selector
├── styles/      # Tokens, estilos base, componentes y print/PDF
└── main.ts      # Punto de entrada y wiring de eventos
tests/           # Tests unitarios con Vitest + jsdom
```

## Desarrollo

```bash
npm install
npm run dev        # Servidor de desarrollo Vite
npm run test       # Ejecutar suite de tests (Vitest)
npm run typecheck  # Comprobación estricta de TypeScript
npm run build      # Typecheck + build de producción en dist/
npm run build:ext  # Typecheck + build de extensión de Chrome en dist-extension/
```

## Instalar como aplicación o acceso directo (PWA)

Al estar configurada como **PWA**, puedes instalar **IOC Tracker** como aplicación independiente (sin barra de navegador) en cualquier dispositivo:

- **Chrome / Edge (escritorio):**
  1. Abre la web publicada en Google Chrome.
  2. Haz clic en el icono de **Instalar IOC Tracker** en la parte derecha de la barra de direcciones (o abre el menú **⋮ → Enviar, guardar y compartir → Instalar página como aplicación…**).
  3. Confirma pulsando **Instalar** para tenerla como app independiente y acceso directo en tu escritorio/Dock.
- **Safari (Mac):** menú **Archivo → Añadir al Dock**.
- **iOS (Safari) / Android (Chrome):** **Compartir / Menú → Añadir a pantalla de inicio / Instalar aplicación**.

[![Ver vídeo: Cómo instalar IOC Tracker como app en Chrome](https://img.youtube.com/vi/wTPf2dNtry8/hqdefault.jpg)](https://youtu.be/wTPf2dNtry8)

📺 **[Ver tutorial en YouTube (Instalar IOC Tracker como app en Chrome)](https://youtu.be/wTPf2dNtry8)**

## Instalar como extensión de Chrome

1. Ejecuta `npm run build:ext` para generar la carpeta `dist-extension/` (Manifest V3, sin scripts remotos y con permisos para `https://ioc.xtec.cat/*`).
2. Abre `chrome://extensions` en Google Chrome y activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y selecciona la carpeta `dist-extension/`.
4. Haz clic en el icono de **IOC Tracker** en la barra de Chrome para abrirlo en el panel lateral (*Side Panel*).

## Publicar en GitHub Pages

Este repositorio incluye [.github/workflows/deploy.yml](.github/workflows/deploy.yml) para compilar y publicar automáticamente `dist/` en GitHub Pages al hacer push a `main`:

1. Sube el código a GitHub (`git add . && git commit -m "..." && git push`).
2. En tu repositorio de GitHub ve a **Settings → Pages**.
3. En **Build and deployment → Source**, selecciona **GitHub Actions**.

## Autora

Creado por **Blanca de Uña Martín** · [LinkedIn](https://www.linkedin.com/in/blancadum/)

## Preguntas frecuentes (FAQ)

- **¿Es una aplicación oficial del IOC?** No. Es una herramienta no oficial para el alumnado; funciona 100% en tu navegador y tu token solo se envía a `ioc.xtec.cat`.
- **¿Por qué no funciona `mod_grouptool_administrate_groups`?** Esa clave solo sirve para grupos de Grouptool; debes copiar la de **`Moodle mobile web service`**.
- **¿Por qué no aparecen asignaturas aprobadas de otros años?** Moodle solo devuelve por API las aulas donde sigues matriculado/a. Añádelas una vez en **Expediente del Ciclo** para calcular tu media global.
- **¿Por qué `NOTA_FINAL` muestra `-` hasta hacer la PAF?** Para no mostrar medias irreales cuando Moodle cuenta entregas o PAF pendientes como `0`.
- **¿Cómo paso mis datos del ordenador al móvil?** Con **Exportar ciclo JSON** e **Importar JSON** en la pestaña **Expediente del Ciclo**.
- **¿Los bots de Telegram funcionan con el navegador cerrado?** Sí, si activas **☁️ Activar 24/7 en servidor** en Configuración (el worker del servidor revisa el Campus IOC cada 15 minutos y responde a los comandos de Telegram por webhook). Si solo usas la extensión o web sin servidor, avisa mientras la pestaña o app esté abierta.
