import paso1Img from "../../docs/images/PASO1.png";
import paso2Img from "../../docs/images/PASO2.png";
import paso3Img from "../../docs/images/PASO3.png";
import paso4Img from "../../docs/images/PASO4.png";
import paso5Img from "../../docs/images/PASO5.png";
import paso6Img from "../../docs/images/PASO6.png";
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
      <p>Aplicació web 100% client per consultar qualificacions del Campus IOC (notes directes, mitjanes RA/AC, PAF 1/2), lliuraments pendents (To-Do), avisos importants i calcular la mitjana del teu cicle.</p>
      <ul>
        <li><strong>Privacitat:</strong> el token de Moodle es desa únicament al <code>localStorage</code> del teu navegador i només s'envia al servidor oficial del Campus IOC.</li>
      </ul>

      <h3>1. Aconseguir el teu token del Campus IOC</h3>
      <ol>
        <li>Entra al <strong>Campus IOC</strong>, fes clic al teu <strong>nom o foto</strong> (a dalt a la dreta) i selecciona <strong>Preferències</strong>:<br />
          <img class="info-step-img" src="${paso1Img}" alt="Pas 1: Obrir Preferències" />
        </li>
        <li>Dins de <strong>Compte d'usuari</strong>, entra a <strong>Claus de seguretat</strong>:<br />
          <img class="info-step-img" src="${paso2Img}" alt="Pas 2: Entrar a Claus de seguretat" />
        </li>
        <li>A la fila <strong>Moodle mobile web service</strong>, fes clic a <strong>Reiniciar</strong>:<br />
          <img class="info-step-img" src="${paso3Img}" alt="Pas 3: Reiniciar Moodle mobile web service" />
        </li>
        <li>Copia el codi de <strong>32 caràcters</strong> que apareix a dalt prement <strong>Copiar al porta-retalls</strong>:<br />
          <img class="info-step-img" src="${paso4Img}" alt="Pas 4: Copiar el token" />
        </li>
      </ol>

      <h3>2. Connectar l'aplicació i triar assignatures</h3>
      <ol>
        <li>Obre l'aplicació i prem la icona de <strong>Configuració (⚙️)</strong> a dalt a la dreta:<br />
          <img class="info-step-img" src="${paso5Img}" alt="Pas 5: Obrir Configuració" />
        </li>
        <li>Enganxa el teu token a <strong>Token personal de Moodle (32 caràcters)</strong>:<br />
          <img class="info-step-img" src="${paso6Img}" alt="Pas 6: Enganxar el token" />
        </li>
        <li>Marca <strong>Recordar el token en aquest navegador</strong>, prem <strong>Carregar assignatures</strong>, selecciona les teves assignatures/butlletins i prem <strong>Aplicar selecció i veure expedient</strong>.</li>
      </ol>

      <h3>3. Pestanyes i opcions</h3>
      <ul>
        <li><strong>Expedient de Notes:</strong> notes directes (EAC, EAF, tasques), mitjanes RA/AC, PAF 1/2, filtre, còpia local i impressió en <strong>PDF</strong>.</li>
        <li><strong>Expedient del Cicle:</strong> afegeix manualment els teus mòduls ja tancats (nota i hores opcionals) per calcular la <strong>mitjana global del cicle</strong> i la <strong>mitjana ponderada</strong> juntament amb el semestre actual.</li>
        <li><strong>To-Do del Campus:</strong> propers lliuraments amb indicador d'urgència i exportació JSON (MiCampus).</li>
        <li><strong>Avisos / Butlletí:</strong> missatges dels fòrums d'avisos i butlletins destacats.</li>
        <li><strong>Còpies desades:</strong> historial local (fins a 20 còpies) i exportació a JSON.</li>
      </ul>

      <h3>4. Instal·lar com a app a Chrome o al mòbil</h3>
      <ol>
        <li>Obre la web a <strong>Google Chrome</strong> i fes clic a la icona d'<strong>Instal·lar</strong> a la barra d'adreces (o menú <strong>⋮ &rarr; Desa i comparteix &rarr; Instal·la la pàgina com a aplicació…</strong>).</li>
        <li>A <strong>Safari (Mac)</strong>: <em>Arxiu &rarr; Afegeix al Dock</em>. Al mòbil: <em>Comparteix / Menú &rarr; Afegeix a la pantalla d'inici</em>.</li>
      </ol>
      ${videoHtml("Obrir vídeo tutorial a YouTube")}

      <h3>5. Avisos per Telegram (tutorial pas a pas)</h3>
      <ol>
        <li><strong>Crea el teu bot:</strong> obre <strong>@BotFather</strong> a Telegram, envia <code>/newbot</code>, tria nom i usuari acabat en <code>bot</code>, i copia el <strong>Bot Token</strong>. Després entra al teu nou bot i prem <strong>Iniciar</strong>.</li>
        <li><strong>Aconsegueix el teu Chat ID:</strong> obre <strong>@userinfobot</strong> a Telegram, prem <strong>Iniciar</strong> i copia el número d'<code>Id</code>.</li>
        <li><strong>Connecta'l:</strong> a <strong>Configuració (⚙️) &rarr; Avisos per Telegram</strong>, enganxa tots dos camps i prem <strong>Provar avís Telegram</strong>.</li>
        <li><strong>Com funciona:</strong> cada vegada que actualitzis les notes (o cada 15 minuts si actives <em>Auto-comprovar</em>), si surt una nota nova el bot t'enviarà un missatge a Telegram amb l'assignatura i la qualificació.</li>
      </ol>

      <div class="info-warn-box">
        <strong>⚠️ Persistència de dades:</strong> en no utilitzar servidor ni base de dades externa, els teus mòduls tancats del cicle, còpies, token i preferències es desen únicament al <code>localStorage</code> del teu navegador i domini actuals. Fes servir <strong>Exportar cicle JSON</strong> (i <strong>Importar JSON</strong>) per guardar còpies de seguretat.
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <p>Aplicación web 100% cliente para consultar calificaciones del Campus IOC (notas directas, medias RA/AC, PAF 1/2), entregas pendientes (To-Do), avisos importantes y calcular la media de tu ciclo.</p>
    <ul>
      <li><strong>Privacidad:</strong> el token de Moodle se guarda únicamente en el <code>localStorage</code> de tu navegador y solo se envía al servidor oficial del Campus IOC.</li>
    </ul>

    <h3>1. Conseguir tu token del Campus IOC</h3>
    <ol>
      <li>Entra al <strong>Campus IOC</strong>, haz clic en tu <strong>nombre o foto</strong> (arriba a la derecha) y selecciona <strong>Preferencias</strong>:<br />
        <img class="info-step-img" src="${paso1Img}" alt="Paso 1: Abrir Preferencias" />
      </li>
      <li>Dentro de <strong>Cuenta de usuario</strong>, entra en <strong>Claves de seguridad</strong>:<br />
        <img class="info-step-img" src="${paso2Img}" alt="Paso 2: Entrar en Claves de seguridad" />
      </li>
      <li>En la fila <strong>Moodle mobile web service</strong>, haz clic en <strong>Reiniciar</strong>:<br />
        <img class="info-step-img" src="${paso3Img}" alt="Paso 3: Reiniciar Moodle mobile web service" />
      </li>
      <li>Copia el código de <strong>32 caracteres</strong> que aparece arriba pulsando <strong>Copiar al portapapeles</strong>:<br />
        <img class="info-step-img" src="${paso4Img}" alt="Paso 4: Copiar el token" />
      </li>
    </ol>

    <h3>2. Conectar la aplicación y elegir asignaturas</h3>
    <ol>
      <li>Abre la aplicación y pulsa en el icono de <strong>Ajustes (⚙️)</strong> arriba a la derecha:<br />
        <img class="info-step-img" src="${paso5Img}" alt="Paso 5: Abrir Ajustes" />
      </li>
      <li>Pega tu token en <strong>Token personal de Moodle (32 caracteres)</strong>:<br />
        <img class="info-step-img" src="${paso6Img}" alt="Paso 6: Pegar el token" />
      </li>
      <li>Marca <strong>Recordar el token en este navegador</strong>, pulsa <strong>Cargar asignaturas</strong>, selecciona tus asignaturas/boletines y pulsa <strong>Aplicar selección y ver expediente</strong>.</li>
    </ol>

    <h3>3. Pestañas y opciones</h3>
    <ul>
      <li><strong>Expediente de Notas:</strong> notas directas (EAC, EAF, tareas), medias RA/AC, PAF 1/2, filtro, copia local e impresión en <strong>PDF</strong>.</li>
      <li><strong>Expediente del Ciclo:</strong> añade manualmente tus módulos ya cerrados (nota y horas opcionales) para calcular la <strong>media global del ciclo</strong> y la <strong>media ponderada</strong> junto con tu semestre actual.</li>
      <li><strong>To-Do del Campus:</strong> próximas entregas con indicador de urgencia y exportación JSON (MiCampus).</li>
      <li><strong>Avisos / Boletín:</strong> mensajes de los foros de avisos y boletines destacados.</li>
      <li><strong>Copias guardadas:</strong> historial local (hasta 20 copias) y exportación a JSON.</li>
    </ul>

    <h3>4. Instalar como app en Chrome o en el móvil</h3>
    <ol>
      <li>Abre la web en <strong>Google Chrome</strong> y pulsa el icono de <strong>Instalar</strong> en la barra de direcciones (o menú <strong>⋮ &rarr; Enviar, guardar y compartir &rarr; Instalar página como aplicación…</strong>).</li>
      <li>En <strong>Safari (Mac)</strong>: <em>Archivo &rarr; Añadir al Dock</em>. En el móvil: <em>Compartir / Menú &rarr; Añadir a pantalla de inicio</em>.</li>
    </ol>
    ${videoHtml("Abrir vídeo tutorial en YouTube")}

    <h3>5. Avisos por Telegram (tutorial paso a paso)</h3>
    <ol>
      <li><strong>Crea tu bot:</strong> abre <strong>@BotFather</strong> en Telegram, envía <code>/newbot</code>, elige nombre y usuario acabado en <code>bot</code>, y copia el <strong>Bot Token</strong>. Después entra a tu nuevo bot y pulsa <strong>Iniciar</strong>.</li>
      <li><strong>Consigue tu Chat ID:</strong> abre <strong>@userinfobot</strong> en Telegram, pulsa <strong>Iniciar</strong> y copia el número de <code>Id</code>.</li>
      <li><strong>Conéctalo:</strong> en <strong>Ajustes (⚙️) &rarr; Avisos por Telegram</strong>, pega ambos campos y pulsa <strong>Probar aviso Telegram</strong>.</li>
      <li><strong>Cómo funciona:</strong> cada vez que actualices tus notas (o cada 15 minutos si activas <em>Auto-comprobar</em>), si sale una nota nueva tu bot te enviará un mensaje a Telegram con la asignatura y la calificación.</li>
    </ol>

    <div class="info-warn-box">
      <strong>⚠️ Persistencia de datos:</strong> al no usar servidor ni base de datos externa, tus módulos cerrados del ciclo, copias, token y preferencias se guardan únicamente en el <code>localStorage</code> de tu navegador y dominio actuales. Usa <strong>Exportar ciclo JSON</strong> (e <strong>Importar JSON</strong>) para guardar copias de seguridad.
    </div>
  `;
}
