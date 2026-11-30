import paso1Img from "../assets/guide/PASO1.webp";
import paso2Img from "../assets/guide/PASO2.webp";
import paso3Img from "../assets/guide/PASO3.webp";
import paso4Img from "../assets/guide/PASO4.webp";
import paso5Img from "../assets/guide/PASO5.webp";
import paso6Img from "../assets/guide/PASO6.webp";
import tab1Img from "../assets/guide/TAB_1_NOTAS.webp";
import tab2Img from "../assets/guide/TAB_2_CICLO.webp";
import tab3Img from "../assets/guide/TAB_3_TODO.webp";
import tab4Img from "../assets/guide/TAB_4_AVISOS.webp";
import tab5Img from "../assets/guide/TAB_5_COPIAS.webp";
import tab6Img from "../assets/guide/TAB_6_INFO.webp";
import tgNewbotImg from "../assets/guide/telegram-newbot.webp";
import tgTmeImg from "../assets/guide/telegram-tme.webp";
import type { Language } from "../types/app";

export function renderInfoModalBody(container: HTMLElement, lang: Language): void {
  const isExt = typeof window !== "undefined" && window.location.protocol === "chrome-extension:";
  const videoHtml = (label: string) =>
    isExt
      ? `<p>📺 <a href="https://youtu.be/wTPf2dNtry8" target="_blank" rel="noopener noreferrer">${label}</a></p>`
      : `<div class="video-wrap">
          <iframe
            src="https://www.youtube-nocookie.com/embed/wTPf2dNtry8"
            title="IOC Tracker Chrome App Tutorial"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowfullscreen
            loading="lazy"
          ></iframe>
        </div>
        <p>📺 <a href="https://youtu.be/wTPf2dNtry8" target="_blank" rel="noopener noreferrer">${label}</a></p>`;

  if (lang === "ca") {
    container.innerHTML = `
      <h2 style="margin-top: 0;">📖 Tutorial pas a pas</h2>
      <p>Aplicació web 100% client per consultar qualificacions del Campus IOC (notes directes, mitjanes RA/AC, PAF 1/2), lliuraments pendents (To-Do), avisos importants i calcular la mitjana del teu cicle.</p>
      <p style="font-size: 0.9rem; color: var(--muted);">
        <strong>Privacitat:</strong> el teu token de Moodle es desa únicament al <code>localStorage</code> del teu navegador i només s'envia al servidor oficial del Campus IOC.
      </p>

      <details class="guide-box">
        <summary>1) Sincronització amb el Campus IOC (pas a pas)</summary>
        <h4 style="margin: 0.8rem 0 0.4rem;">A. Aconseguir el teu token del Campus IOC</h4>
        <ol>
          <li>Entra al <strong>Campus IOC</strong>, fes clic al teu <strong>nom o foto</strong> (a dalt a la dreta) i selecciona <strong>Preferències</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${paso1Img}" alt="Pas 1: Obrir Preferències" />
          </li>
          <li>Dins de <strong>Compte d'usuari</strong>, entra a <strong>Claus de seguretat</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${paso2Img}" alt="Pas 2: Entrar a Claus de seguretat" />
          </li>
          <li>A la fila <strong>Moodle mobile web service</strong>, fes clic a <strong>Reiniciar</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${paso3Img}" alt="Pas 3: Reiniciar Moodle mobile web service" />
          </li>
          <li>Copia el codi de <strong>32 caràcters</strong> que apareix a dalt prement <strong>Copiar al porta-retalls</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${paso4Img}" alt="Pas 4: Copiar el token" />
          </li>
        </ol>

        <h4 style="margin: 0.9rem 0 0.4rem;">B. Connectar l'aplicació i triar assignatures</h4>
        <ol>
          <li>Obre l'aplicació i prem la icona de <strong>Configuració (⚙️)</strong> a dalt a la dreta:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${paso5Img}" alt="Pas 5: Obrir Configuració" />
          </li>
          <li>Enganxa el teu token a <strong>Token personal de Moodle (32 caràcters)</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${paso6Img}" alt="Pas 6: Enganxar el token" />
          </li>
          <li>Marca <strong>Recordar el token en aquest navegador</strong>, prem <strong>Carregar assignatures</strong>, selecciona les teves assignatures/butlletins i prem <strong>Aplicar selecció i veure expedient</strong>.</li>
        </ol>

        <h4 style="margin: 0.9rem 0 0.4rem;">C. Estructura de la web (què trobaràs a cada pestanya)</h4>
        <ul>
          <li><strong>Expedient de Notes:</strong> desplegables per assignatura amb notes directes (EAC, EAF, tasques), mitjanes RA/AC, PAF 1/2, filtre, còpia local i impressió en <strong>PDF</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${tab1Img}" alt="Pestanya Expedient de Notes" />
          </li>
          <li><strong>Expedient del Cicle:</strong> combina els mòduls ja tancats (nota i hores opcionals) amb les notes actuals per calcular la <strong>mitjana global i ponderada del cicle</strong>:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${tab2Img}" alt="Pestanya Expedient del Cicle" />
          </li>
          <li><strong>To-Do del Campus:</strong> propers lliuraments amb indicador d'urgència i exportació JSON (MiCampus):<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${tab3Img}" alt="Pestanya To-Do del Campus" />
          </li>
          <li><strong>Avisos / Butlletí:</strong> missatges destacats (<em>Butlletins de tutoria</em>) i fòrums d'avisos per assignatura:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${tab4Img}" alt="Pestanya Avisos / Butlletí" />
          </li>
          <li><strong>Còpies desades:</strong> historial local (fins a 20 còpies) i exportació a JSON:<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${tab5Img}" alt="Pestanya Còpies desades" />
          </li>
          <li><strong>Manual / Info:</strong> guia organitzada en 3 opcions (Campus IOC, App en Chrome i Bot de Telegram):<br />
            <img class="info-step-img" loading="lazy" decoding="async" src="${tab6Img}" alt="Pestanya Manual / Info" />
          </li>
        </ul>
      </details>

      <details class="guide-box">
        <summary>2) Instal·lació com a app a Chrome (i Safari / mòbil)</summary>
        <p style="margin-top: 0.65rem;">Pots instal·lar la web com una <strong>aplicació d'escriptori independent (PWA)</strong> perquè s'obri en la seva pròpia finestra sense pestanyes del navegador, amb icona directa al Dock o a l'escriptori:</p>
        <ol>
          <li>Obre la web a <strong>Google Chrome</strong> i fes clic a la icona d'<strong>Instal·lar</strong> a la barra d'adreces (o menú <strong>⋮ &rarr; Desa i comparteix &rarr; Instal·la la pàgina com a aplicació…</strong>).</li>
          <li>A <strong>Safari (Mac)</strong>: <em>Arxiu &rarr; Afegeix al Dock</em>. Al mòbil: <em>Comparteix / Menú &rarr; Afegeix a la pantalla d'inici</em>.</li>
          <li><strong>Avantatge:</strong> conserva exactament el mateix <code>localStorage</code>, token i avisos del navegador on la instal·lis, i ocupa pràcticament zero espai.</li>
        </ol>
        ${videoHtml("Obrir vídeo tutorial a YouTube")}
      </details>

      <details class="guide-box">
        <summary>3) Sincronització amb el bot de Telegram (avisos al mòbil)</summary>
        <p style="margin-top: 0.65rem;">Rep un missatge automàtic al teu Telegram cada vegada que surti una nota nova:</p>
        <ol>
          <li><strong>Crea el teu bot:</strong> obre <strong>@BotFather</strong> a Telegram, envia <code>/newbot</code>, tria nom i usuari acabat en <code>bot</code>:<br />
            <img class="info-step-img info-tg-img" loading="lazy" decoding="async" src="${tgNewbotImg}" alt="Enviar /newbot a BotFather" />
          </li>
          <li><strong>Inicia el teu bot i copia el token:</strong> entra a l'enllaç <code>t.me/...</code> que et dona <strong>@BotFather</strong>, prem <strong>Iniciar</strong> i copia el <strong>Bot Token</strong>:<br />
            <img class="info-step-img info-tg-img" loading="lazy" decoding="async" src="${tgTmeImg}" alt="Obrir enllaç t.me i copiar token" />
          </li>
          <li><strong>Aconsegueix el teu Chat ID:</strong> obre <strong>@userinfobot</strong> a Telegram, prem <strong>Iniciar</strong> i copia el número d'<code>Id</code>.</li>
          <li><strong>Connecta'l:</strong> a <strong>Configuració (⚙️) &rarr; Avisos per Telegram</strong>, enganxa tots dos camps i prem <strong>Provar avís Telegram</strong>.</li>
          <li><strong>Com funciona:</strong> cada vegada que actualitzis les notes (o cada 15 minuts si actives <em>Auto-comprovar</em>), si surt una nota nova el bot t'enviarà un missatge a Telegram amb l'assignatura i la qualificació.</li>
        </ol>
      </details>

      <div class="info-warn-box">
        <strong>⚠️ Persistència de dades:</strong> en no utilitzar servidor ni base de dades externa, els teus mòduls tancats del cicle, còpies, token i preferències es desen únicament al <code>localStorage</code> del teu navegador i domini actuals. Fes servir <strong>Exportar cicle JSON</strong> (i <strong>Importar JSON</strong>) per guardar còpies de seguretat.
      </div>

      <section class="faq-section">
        <h3>Preguntes freqüents (FAQ)</h3>

        <details class="guide-box faq-item">
          <summary>Puc escriure-li ordres al bot de Telegram per demanar-li les notes o fer un fetch?</summary>
          <p>No en aquesta versió pública 100% client: per poder respondre ordres entrants (com <code>/notas</code>) caldria un servidor amb els teus tokens en variables d'entorn, i com que la web és oberta per a tot l'alumnat, cap dada ni token s'emmagatzema en servidors. El bot funciona enviant avisos sortints automàtics; si vols consultar al moment des del mòbil, obre la web o la PWA instal·lada.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>El bot de Telegram funciona amb el mòbil bloquejat o la web tancada?</summary>
          <p>No: en funcionar 100% al navegador del dispositiu, els navegadors congelen els temporitzadors en segon pla quan tanques la pestanya o bloqueges el mòbil. Envia els avisos mentre tinguis la web, la PWA o l'extensió oberta.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>De què avisa exactament el bot de Telegram?</summary>
          <p>Per defecte avisa de <strong>noves notes</strong>, <strong>nous butlletins/avisos</strong> i <strong>entregues urgents (&lt;48h)</strong>. A <em>Configuració (⚙️) &rarr; Avisos per Telegram</em> pots activar o desactivar cada tipus d'avís per separat.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>És una aplicació oficial del IOC?</summary>
          <p>No, és una eina no oficial feta per a l'alumnat. Funciona 100% al teu navegador i el teu token només s'envia directament al servidor oficial del Campus IOC.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>Per què no em funciona una altra clau de seguretat (com <code>mod_grouptool_administrate_groups</code>)?</summary>
          <p>Aquesta clau només dona permís per a grups de Grouptool. Has de reiniciar i copiar la clau de la fila <strong>Moodle mobile web service</strong>.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>Per què no surten assignatures ja aprovades d'altres cursos a Expedient de Notes?</summary>
          <p>L'API de Moodle només retorna les aules on continues matriculat/da. Pots afegir els mòduls ja tancats a <strong>Expedient del Cicle</strong> per calcular la mitjana global de tot el cicle.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>Per què <code>NOTA_FINAL</code> surt com <code>-</code> fins a tenir la PAF?</summary>
          <p>Per evitar que aparegui una nota artificialment baixa (com un <code>1,00</code>) quan Moodle compta les EACs o la PAF pendents com a <code>0</code>.</p>
        </details>

        <details class="guide-box faq-item">
          <summary>On es desen les meves dades i com les puc passar al mòbil o a un altre PC?</summary>
          <p>Al <code>localStorage</code> d'aquest navegador i domini. Fes servir <strong>Exportar cicle JSON</strong> i <strong>Importar JSON</strong> per guardar còpies de seguretat o moure-les entre dispositius.</p>
        </details>
      </section>
    `;
    return;
  }

  container.innerHTML = `
    <h2 style="margin-top: 0;">📖 Tutorial paso a paso</h2>
    <p>Aplicación web 100% cliente para consultar calificaciones del Campus IOC (notas directas, medias RA/AC, PAF 1/2), entregas pendientes (To-Do), avisos importantes y calcular la media de tu ciclo.</p>
    <p style="font-size: 0.9rem; color: var(--muted);">
      <strong>Privacidad:</strong> tu token de Moodle se guarda únicamente en el <code>localStorage</code> de tu navegador y solo se envía al servidor oficial del Campus IOC.
    </p>

    <details class="guide-box">
      <summary>1) Sincronización con el Campus IOC (paso a paso)</summary>
      <h4 style="margin: 0.8rem 0 0.4rem;">A. Conseguir tu token del Campus IOC</h4>
      <ol>
        <li>Entra al <strong>Campus IOC</strong>, haz clic en tu <strong>nombre o foto</strong> (arriba a la derecha) y selecciona <strong>Preferencias</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${paso1Img}" alt="Paso 1: Abrir Preferencias" />
        </li>
        <li>Dentro de <strong>Cuenta de usuario</strong>, entra en <strong>Claves de seguridad</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${paso2Img}" alt="Paso 2: Entrar en Claves de seguridad" />
        </li>
        <li>En la fila <strong>Moodle mobile web service</strong>, haz clic en <strong>Reiniciar</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${paso3Img}" alt="Paso 3: Reiniciar Moodle mobile web service" />
        </li>
        <li>Copia el código de <strong>32 caracteres</strong> que aparece arriba pulsando <strong>Copiar al portapapeles</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${paso4Img}" alt="Paso 4: Copiar el token" />
        </li>
      </ol>

      <h4 style="margin: 0.9rem 0 0.4rem;">B. Conectar la aplicación y elegir asignaturas</h4>
      <ol>
        <li>Abre la aplicación y pulsa en el icono de <strong>Ajustes (⚙️)</strong> arriba a la derecha:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${paso5Img}" alt="Paso 5: Abrir Ajustes" />
        </li>
        <li>Pega tu token en <strong>Token personal de Moodle (32 caracteres)</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${paso6Img}" alt="Paso 6: Pegar el token" />
        </li>
        <li>Marca <strong>Recordar el token en este navegador</strong>, pulsa <strong>Cargar asignaturas</strong>, selecciona tus asignaturas/boletines y pulsa <strong>Aplicar selección y ver expediente</strong>.</li>
      </ol>

      <h4 style="margin: 0.9rem 0 0.4rem;">C. Estructura de la web (qué encontrarás en cada pestaña)</h4>
      <ul>
        <li><strong>Expediente de Notas:</strong> desplegables por asignatura con notas directas (EAC, EAF, tareas), medias RA/AC, PAF 1/2, filtro, copia local e impresión en <strong>PDF</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${tab1Img}" alt="Pestaña Expediente de Notas" />
        </li>
        <li><strong>Expediente del Ciclo:</strong> combina tus módulos ya cerrados (nota y horas opcionales) con las notas actuales para calcular la <strong>media global y ponderada del ciclo</strong>:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${tab2Img}" alt="Pestaña Expediente del Ciclo" />
        </li>
        <li><strong>To-Do del Campus:</strong> próximas entregas con indicador de urgencia y exportación JSON (MiCampus):<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${tab3Img}" alt="Pestaña To-Do del Campus" />
        </li>
        <li><strong>Avisos / Boletín:</strong> mensajes destacados (<em>Boletines de tutoría</em>) y foros de avisos por asignatura:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${tab4Img}" alt="Pestaña Avisos / Boletín" />
        </li>
        <li><strong>Copias guardadas:</strong> historial local (hasta 20 copias) y exportación a JSON:<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${tab5Img}" alt="Pestaña Copias guardadas" />
        </li>
        <li><strong>Manual / Info:</strong> guía organizada en 3 opciones (Campus IOC, App en Chrome y Bot de Telegram):<br />
          <img class="info-step-img" loading="lazy" decoding="async" src="${tab6Img}" alt="Pestaña Manual / Info" />
        </li>
      </ul>
    </details>

    <details class="guide-box">
      <summary>2) Instalación como app en Chrome (y Safari / móvil)</summary>
      <p style="margin-top: 0.65rem;">Puedes instalar la web como una <strong>aplicación de escritorio independiente (PWA)</strong> para abrirla en su propia ventana sin barra ni pestañas del navegador, con acceso directo en el Dock o escritorio:</p>
      <ol>
        <li>Abre la web en <strong>Google Chrome</strong> y pulsa el icono de <strong>Instalar</strong> en la barra de direcciones (o menú <strong>⋮ &rarr; Enviar, guardar y compartir &rarr; Instalar página como aplicación…</strong>).</li>
        <li>En <strong>Safari (Mac)</strong>: <em>Archivo &rarr; Añadir al Dock</em>. En el móvil: <em>Compartir / Menú &rarr; Añadir a pantalla de inicio</em>.</li>
        <li><strong>Ventaja:</strong> conserva el mismo <code>localStorage</code>, token y notificaciones del navegador donde la instales, sin ocupar espacio extra y actualizándose sola cuando haya mejoras.</li>
      </ol>
      ${videoHtml("Abrir vídeo tutorial en YouTube")}
    </details>

    <details class="guide-box">
      <summary>3) Sincronización con el bot de Telegram (avisos en el móvil)</summary>
      <p style="margin-top: 0.65rem;">Recibe un mensaje automático en tu Telegram cada vez que salga una nota nueva:</p>
      <ol>
        <li><strong>Crea tu bot:</strong> abre <strong>@BotFather</strong> en Telegram, envía <code>/newbot</code>, elige nombre y usuario acabado en <code>bot</code>:<br />
          <img class="info-step-img info-tg-img" loading="lazy" decoding="async" src="${tgNewbotImg}" alt="Enviar /newbot a BotFather" />
        </li>
        <li><strong>Inicia tu bot y copia el token:</strong> entra al enlace <code>t.me/...</code> que te da <strong>@BotFather</strong>, pulsa <strong>Iniciar</strong> y copia el <strong>Bot Token</strong>:<br />
          <img class="info-step-img info-tg-img" loading="lazy" decoding="async" src="${tgTmeImg}" alt="Abrir enlace t.me y copiar token" />
        </li>
        <li><strong>Consigue tu Chat ID:</strong> abre <strong>@userinfobot</strong> en Telegram, pulsa <strong>Iniciar</strong> y copia el número de <code>Id</code>.</li>
        <li><strong>Conéctalo:</strong> en <strong>Ajustes (⚙️) &rarr; Avisos por Telegram</strong>, pega ambos campos y pulsa <strong>Probar aviso Telegram</strong>.</li>
        <li><strong>Cómo funciona:</strong> cada vez que actualices tus notas (o cada 15 minutos si activas <em>Auto-comprobar</em>), si sale una nota nueva tu bot te enviará un mensaje a Telegram con la asignatura y la calificación.</li>
      </ol>
    </details>

    <div class="info-warn-box">
      <strong>⚠️ Persistencia de datos:</strong> al no usar servidor ni base de datos externa, tus módulos cerrados del ciclo, copias, token y preferencias se guardan únicamente en el <code>localStorage</code> de tu navegador y dominio actuales. Usa <strong>Exportar ciclo JSON</strong> (e <strong>Importar JSON</strong>) para guardar copias de seguridad.
    </div>

    <section class="faq-section">
      <h3>Preguntas frecuentes (FAQ)</h3>

      <details class="guide-box faq-item">
        <summary>¿Puedo escribir comandos al bot de Telegram para pedirle mis notas o hacer un fetch?</summary>
        <p>No en esta versión pública 100% cliente: para responder a comandos entrantes (como <code>/notas</code>) haría falta un servidor con tus tokens en variables de entorno, y al ser una web abierta para todo el alumnado ningún token se guarda en servidores. El bot envía avisos salientes automáticos; si quieres consultar al instante desde el móvil, abre la web o la PWA instalada.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿El bot de Telegram funciona con el móvil bloqueado o la web cerrada?</summary>
        <p>No: al funcionar 100% en el navegador del dispositivo, iOS y Android congelan los temporizadores en segundo plano cuando cierras la pestaña o bloqueas el móvil. Envía los avisos mientras tengas la web, la PWA o la extensión abierta.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿De qué avisa exactamente el bot de Telegram?</summary>
        <p>Por defecto avisa de <strong>nuevas notas</strong>, <strong>nuevos boletines/avisos</strong> y <strong>entregas urgentes (&lt;48h)</strong>. En <em>Ajustes (⚙️) &rarr; Avisos por Telegram</em> puedes activar o desactivar cada tipo de aviso por separado.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿Es una aplicación oficial del IOC?</summary>
        <p>No, es una herramienta no oficial creada para el alumnado. Funciona 100% en tu navegador y tu token solo se envía directamente al servidor oficial del Campus IOC.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿Por qué no funciona otra clave de seguridad (como <code>mod_grouptool_administrate_groups</code>)?</summary>
        <p>Esa clave solo da permisos para grupos de Grouptool. Debes reiniciar y copiar la clave de la fila <strong>Moodle mobile web service</strong>.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿Por qué no salen asignaturas ya aprobadas de otros años en Expediente de Notas?</summary>
        <p>La API de Moodle solo devuelve las aulas en las que sigues matriculado/a. Puedes añadir tus módulos ya cerrados en <strong>Expediente del Ciclo</strong> para calcular la media global de todo el ciclo.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿Por qué <code>NOTA_FINAL</code> aparece como <code>-</code> hasta tener la PAF?</summary>
        <p>Para evitar mostrar una nota artificialmente baja (como un <code>1,00</code>) cuando Moodle cuenta las EACs o la PAF pendientes como <code>0</code>.</p>
      </details>

      <details class="guide-box faq-item">
        <summary>¿Dónde se guardan mis datos y cómo los paso al móvil o a otro ordenador?</summary>
        <p>En el <code>localStorage</code> de ese navegador y dominio. Usa <strong>Exportar ciclo JSON</strong> e <strong>Importar JSON</strong> para guardar copias de seguridad o moverlas entre dispositivos.</p>
      </details>
    </section>
  `;
}
