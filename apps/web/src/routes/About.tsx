import { href } from '../lib/router';
import { language } from '../i18n';

export function About() {
  const lang = language();
  if (lang === 'de') return <AboutDe />;
  return lang === 'fr' ? <AboutFr /> : <AboutEn />;
}

function AboutEn() {
  return (
    <article className="stack prose">
      <h1>About OpenTiles</h1>
      <p className="lead">
        OpenTiles is a free, open-source piano trainer. There is no paid tier, no advertising and no
        tracking, now or later.
      </p>
      <h2>Your privacy</h2>
      <ul>
        <li>Files you import are converted in your browser and stored only on this device.</li>
        <li>
          Note detection from the microphone runs entirely in your browser; audio is never sent
          anywhere.
        </li>
        <li>There are no analytics, cookies or third-party requests.</li>
        <li>
          Read exactly what is stored, and what the web host sees, in the{' '}
          <a href={href({ name: 'privacy', lang: 'en' })}>privacy policy</a> (
          <a href={href({ name: 'privacy', lang: 'de' })} lang="de">
            Datenschutzerklärung
          </a>
          ).
        </li>
        <li>
          Browsers can clear website data. On iPad and iPhone, add OpenTiles to your Home Screen so
          Safari keeps your library.
        </li>
      </ul>
      <h2>Music and copyright</h2>
      <p>
        The pieces listed on the home page are public domain or CC0, each with a recorded source and
        licence. Your library is private: OpenTiles has no way to share or publish its contents.
        Only import files you have the right to use for personal practice.{' '}
        <a href={href({ name: 'sheet-music' })}>Where to find free sheet music</a>.
      </p>
      <p>
        To report a catalogue piece you believe is still protected, open an issue on the project's
        GitHub page or write to the notice-and-takedown address in the{' '}
        <a href={href({ name: 'impressum', lang: 'en' })}>Impressum</a>; pieces are removed within
        48 hours while the claim is checked.
      </p>
      <h2>Piano sound</h2>
      <p>
        The piano you hear is adapted from the{' '}
        <a href="https://archive.org/details/SalamanderGrandPianoV3" rel="noreferrer">
          Salamander Grand Piano V3
        </a>{' '}
        by Alexander Holm, used under the{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/" rel="noreferrer">
          Creative Commons Attribution 3.0
        </a>{' '}
        licence. For OpenTiles the recordings were shortened, mixed to mono, evened out in level and
        converted to MP3: see <a href="samples/piano/README.md">where they come from</a> and the{' '}
        <a href="samples/piano/LICENSE.txt">licence text</a>. Until the samples have loaded, or if
        they cannot load, a simple built-in synthesiser plays instead.
      </p>
      <p>
        Scores are engraved on your device by{' '}
        <a href="https://www.verovio.org/" rel="noreferrer">
          Verovio
        </a>
        , used under the GNU LGPL-3.0 (or later).
      </p>
      <p>
        Your own sheet music (PDF) is drawn on your device by{' '}
        <a href="https://mozilla.github.io/pdf.js/" rel="noreferrer">
          pdf.js
        </a>
        , used under the{' '}
        <a href="https://www.apache.org/licenses/LICENSE-2.0" rel="noreferrer">
          Apache License 2.0
        </a>
        . Scanned pages are decoded with PDFium's JBIG2 decoder (BSD-3-Clause) and OpenJPEG
        (BSD-2-Clause): see their <a href="pdfjs/wasm/LICENSE_JBIG2">licence</a> and{' '}
        <a href="pdfjs/wasm/LICENSE_OPENJPEG">licence</a>.
      </p>
      <h2>How it was made, and what came first</h2>
      <p>
        OpenTiles was written with a large language model (LLM) working under the maintainer's
        direction. The maintainer reviews the work and is responsible for what ships.
      </p>
      <p>
        Such models learn from public code, so this one may have seen similar projects. OpenTiles
        looks and works a lot like{' '}
        <a href="https://github.com/sightread/sightread" rel="noreferrer">
          Sightread
        </a>{' '}
        (GPL-3.0, by samouri and contributors, first published in 2021), which came first. When we
        compared the source of both projects we found no shared code, assets or songs; what they
        share is the idea: falling notes over a keyboard, coloured hands, and a mode that waits for
        the right note. Sightread is a good project: please have a look at it.{' '}
        <a href="https://github.com/KunalGehlot/OpenTiles/blob/main/CREDITS.md" rel="noreferrer">
          More in CREDITS.md
        </a>
        .
      </p>
      <h2>Open source</h2>
      <p>
        The app is licensed under the GNU AGPL-3.0; catalogue metadata under CC0. Source code, plans
        and contribution guide:{' '}
        <a href="https://github.com/KunalGehlot/OpenTiles" rel="noreferrer">
          github.com/KunalGehlot/OpenTiles
        </a>
        .
      </p>
      <p>
        Want to help test microphone recognition? Try the{' '}
        <a href={href({ name: 'lab' })}>Detector Lab</a>.
      </p>
    </article>
  );
}

function AboutDe() {
  return (
    <article className="stack prose" lang="de">
      <h1>Über OpenTiles</h1>
      <p className="lead">
        OpenTiles ist ein kostenloser, quelloffener Klaviertrainer. Es gibt keine Bezahlstufe, keine
        Werbung und kein Tracking – weder jetzt noch später.
      </p>
      <h2>Deine Privatsphäre</h2>
      <ul>
        <li>
          Importierte Dateien werden in deinem Browser umgewandelt und nur auf diesem Gerät
          gespeichert.
        </li>
        <li>
          Die Notenerkennung über das Mikrofon läuft vollständig in deinem Browser; Audio wird nie
          irgendwohin gesendet.
        </li>
        <li>Es gibt keine Analysedienste, keine Cookies und keine Anfragen an Dritte.</li>
        <li>
          Was genau gespeichert wird und was der Webhoster sieht, steht in der{' '}
          <a href={href({ name: 'privacy', lang: 'de' })}>Datenschutzerklärung</a> (
          <a href={href({ name: 'privacy', lang: 'en' })} lang="en">
            privacy policy
          </a>
          ).
        </li>
        <li>
          Browser können Website-Daten löschen. Füge OpenTiles auf iPad und iPhone zum
          Home-Bildschirm hinzu, damit Safari deine Bibliothek behält.
        </li>
      </ul>
      <h2>Musik und Urheberrecht</h2>
      <p>
        Die Stücke auf der Startseite sind gemeinfrei oder CC0, jeweils mit festgehaltener Quelle
        und Lizenz. Deine Bibliothek ist privat: OpenTiles kann ihren Inhalt weder teilen noch
        veröffentlichen. Importiere nur Dateien, die du zum persönlichen Üben verwenden darfst.{' '}
        <a href={href({ name: 'sheet-music' })}>Wo du kostenlose Noten findest</a>.
      </p>
      <p>
        Wenn du meinst, dass ein Katalogstück noch geschützt ist, eröffne ein Issue auf der
        GitHub-Seite des Projekts oder schreib an die Adresse für Hinweise im{' '}
        <a href={href({ name: 'impressum', lang: 'de' })}>Impressum</a>; Stücke werden innerhalb von
        48 Stunden entfernt, solange der Hinweis geprüft wird.
      </p>
      <h2>Klavierklang</h2>
      <p>
        Das Klavier, das du hörst, beruht auf dem{' '}
        <a href="https://archive.org/details/SalamanderGrandPianoV3" rel="noreferrer">
          Salamander Grand Piano V3
        </a>{' '}
        von Alexander Holm, verwendet unter der Lizenz{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/deed.de" rel="noreferrer">
          Creative Commons Namensnennung 3.0
        </a>
        . Für OpenTiles wurden die Aufnahmen gekürzt, zu Mono gemischt, in der Lautstärke
        angeglichen und in MP3 umgewandelt: siehe <a href="samples/piano/README.md">Herkunft</a> und{' '}
        <a href="samples/piano/LICENSE.txt">Lizenztext</a> (beide auf Englisch). Bis die Klänge
        geladen sind, oder wenn sie nicht laden können, spielt ein einfacher eingebauter
        Synthesizer.
      </p>
      <p>
        Noten werden auf deinem Gerät von{' '}
        <a href="https://www.verovio.org/" rel="noreferrer">
          Verovio
        </a>{' '}
        gesetzt, verwendet unter der GNU LGPL-3.0 (oder später).
      </p>
      <p>
        Deine eigenen Noten (PDF) zeichnet{' '}
        <a href="https://mozilla.github.io/pdf.js/" rel="noreferrer">
          pdf.js
        </a>{' '}
        auf deinem Gerät, verwendet unter der{' '}
        <a href="https://www.apache.org/licenses/LICENSE-2.0" rel="noreferrer">
          Apache License 2.0
        </a>
        . Eingescannte Seiten werden mit dem JBIG2-Decoder von PDFium (BSD-3-Clause) und OpenJPEG
        (BSD-2-Clause) gelesen: siehe ihre <a href="pdfjs/wasm/LICENSE_JBIG2">Lizenz</a> und{' '}
        <a href="pdfjs/wasm/LICENSE_OPENJPEG">Lizenz</a> (auf Englisch).
      </p>
      <h2>Wie es entstanden ist, und was zuerst da war</h2>
      <p>
        OpenTiles wurde mit einem großen Sprachmodell (LLM) unter der Leitung des Maintainers
        geschrieben. Der Maintainer prüft die Arbeit und trägt die Verantwortung für das, was
        veröffentlicht wird.
      </p>
      <p>
        Solche Modelle lernen aus öffentlichem Code und kennen daher womöglich ähnliche Projekte.
        OpenTiles sieht{' '}
        <a href="https://github.com/sightread/sightread" rel="noreferrer">
          Sightread
        </a>{' '}
        (GPL-3.0, von samouri und Mitwirkenden, erstmals 2021 veröffentlicht) sehr ähnlich und
        funktioniert ähnlich; Sightread war zuerst da. Beim Vergleich des Quellcodes beider Projekte
        haben wir keinen gemeinsamen Code, keine gemeinsamen Dateien und keine gemeinsamen Stücke
        gefunden; gemeinsam ist die Idee: fallende Noten über einer Klaviatur, Farben für die Hände
        und ein Modus, der auf die richtige Note wartet. Sightread ist ein gutes Projekt – schau es
        dir an.{' '}
        <a href="https://github.com/KunalGehlot/OpenTiles/blob/main/CREDITS.md" rel="noreferrer">
          Mehr in CREDITS.md
        </a>{' '}
        (auf Englisch).
      </p>
      <h2>Open Source</h2>
      <p>
        Die App steht unter der GNU AGPL-3.0, die Katalog-Metadaten unter CC0. Quellcode, Pläne und
        Anleitung zum Mitmachen:{' '}
        <a href="https://github.com/KunalGehlot/OpenTiles" rel="noreferrer">
          github.com/KunalGehlot/OpenTiles
        </a>
        .
      </p>
      <p>
        Möchtest du beim Testen der Mikrofonerkennung helfen? Probier das{' '}
        <a href={href({ name: 'lab' })}>Detektor-Labor</a> aus.
      </p>
    </article>
  );
}

function AboutFr() {
  return (
    <article className="stack prose" lang="fr">
      <h1>À propos d’OpenTiles</h1>
      <p className="lead">
        OpenTiles est un entraîneur de piano gratuit et open source. Pas d’offre payante, pas de
        publicité, pas de pistage, ni aujourd’hui ni demain.
      </p>
      <h2>Ta vie privée</h2>
      <ul>
        <li>
          Les fichiers que tu importes sont convertis dans ton navigateur et enregistrés uniquement
          sur cet appareil.
        </li>
        <li>
          La détection des notes au micro se fait entièrement dans ton navigateur&nbsp;; le son
          n’est jamais envoyé nulle part.
        </li>
        <li>Pas de mesure d’audience, pas de cookies, pas de requêtes vers des tiers.</li>
        <li>
          Ce qui est enregistré exactement, et ce que voit l’hébergeur, est décrit dans la{' '}
          <a href={href({ name: 'privacy', lang: 'en' })} lang="en">
            privacy policy
          </a>{' '}
          (en anglais) et la{' '}
          <a href={href({ name: 'privacy', lang: 'de' })} lang="de">
            Datenschutzerklärung
          </a>{' '}
          (en allemand).
        </li>
        <li>
          Les navigateurs peuvent effacer les données des sites. Sur iPad et iPhone, ajoute
          OpenTiles à l’écran d’accueil pour que Safari garde ta bibliothèque.
        </li>
      </ul>
      <h2>Musique et droit d’auteur</h2>
      <p>
        Les morceaux de la page d’accueil sont dans le domaine public ou sous CC0, chacun avec sa
        source et sa licence. Ta bibliothèque est privée&nbsp;: OpenTiles n’a aucun moyen d’en
        partager ou d’en publier le contenu. N’importe que des fichiers que tu as le droit
        d’utiliser pour ta pratique personnelle.{' '}
        <a href={href({ name: 'sheet-music' })}>Où trouver des partitions gratuites</a>.
      </p>
      <p>
        Pour signaler un morceau du catalogue que tu penses encore protégé, ouvre une issue sur la
        page GitHub du projet ou écris à l’adresse de signalement indiquée dans l’
        <a href={href({ name: 'impressum', lang: 'en' })}>Impressum</a> (mentions légales, en
        anglais)&nbsp;; les morceaux sont retirés sous 48&nbsp;heures, le temps de vérifier la
        demande.
      </p>
      <h2>Le son du piano</h2>
      <p>
        Le piano que tu entends est adapté du{' '}
        <a href="https://archive.org/details/SalamanderGrandPianoV3" rel="noreferrer">
          Salamander Grand Piano V3
        </a>{' '}
        d’Alexander Holm, utilisé sous licence{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/deed.fr" rel="noreferrer">
          Creative Commons Attribution 3.0
        </a>
        . Pour OpenTiles, les enregistrements ont été raccourcis, mixés en mono, harmonisés en
        volume et convertis en MP3&nbsp;: voir <a href="samples/piano/README.md">leur provenance</a>{' '}
        et le <a href="samples/piano/LICENSE.txt">texte de la licence</a> (en anglais). Tant que les
        sons ne sont pas chargés, ou s’ils ne peuvent pas l’être, un synthétiseur intégré tout
        simple prend le relais.
      </p>
      <p>
        Les partitions sont gravées sur ton appareil par{' '}
        <a href="https://www.verovio.org/" rel="noreferrer">
          Verovio
        </a>
        , utilisé sous GNU LGPL-3.0 (ou ultérieure).
      </p>
      <p>
        Tes propres partitions (PDF) sont affichées sur ton appareil par{' '}
        <a href="https://mozilla.github.io/pdf.js/" rel="noreferrer">
          pdf.js
        </a>
        , utilisé sous{' '}
        <a href="https://www.apache.org/licenses/LICENSE-2.0" rel="noreferrer">
          Apache License 2.0
        </a>
        . Les pages scannées sont décodées par le décodeur JBIG2 de PDFium (BSD-3-Clause) et
        OpenJPEG (BSD-2-Clause)&nbsp;: voir leur <a href="pdfjs/wasm/LICENSE_JBIG2">licence</a> et{' '}
        <a href="pdfjs/wasm/LICENSE_OPENJPEG">licence</a> (en anglais).
      </p>
      <h2>Comment il a été fait, et qui était là avant</h2>
      <p>
        OpenTiles a été écrit avec un grand modèle de langage (LLM) travaillant sous la direction du
        mainteneur. Le mainteneur relit le travail et répond de ce qui est publié.
      </p>
      <p>
        Ces modèles apprennent à partir de code public&nbsp;: celui-ci a donc pu voir des projets
        semblables. OpenTiles ressemble beaucoup, dans son aspect comme dans son fonctionnement, à{' '}
        <a href="https://github.com/sightread/sightread" rel="noreferrer">
          Sightread
        </a>{' '}
        (GPL-3.0, par samouri et ses contributeurs, publié pour la première fois en 2021), qui était
        là avant. En comparant le code source des deux projets, nous n’avons trouvé ni code, ni
        fichiers, ni morceaux en commun&nbsp;; ce qu’ils partagent, c’est l’idée&nbsp;: des notes
        qui tombent sur un clavier, une couleur par main et un mode qui attend la bonne note.
        Sightread est un bon projet&nbsp;: va y jeter un œil.{' '}
        <a href="https://github.com/KunalGehlot/OpenTiles/blob/main/CREDITS.md" rel="noreferrer">
          Plus de détails dans CREDITS.md
        </a>{' '}
        (en anglais).
      </p>
      <h2>Open source</h2>
      <p>
        L’application est sous licence GNU AGPL-3.0&nbsp;; les métadonnées du catalogue sous CC0.
        Code source, plans et guide de contribution&nbsp;:{' '}
        <a href="https://github.com/KunalGehlot/OpenTiles" rel="noreferrer">
          github.com/KunalGehlot/OpenTiles
        </a>
        .
      </p>
      <p>
        Envie d’aider à tester la reconnaissance au micro&nbsp;? Essaie le{' '}
        <a href={href({ name: 'lab' })}>Labo du détecteur</a>.
      </p>
    </article>
  );
}
