// French strings for the app (P2-14), keyed by the English text. Informal "tu", like the German
// "du". Keep the placeholders ({n}, {title}, …) exactly as in the English key. French typography:
// a no-break space (U+00A0) before : ; ? ! and %, and inside « » (test/i18n.test.ts checks it).
export const fr: Readonly<Record<string, string>> = {
  // App shell
  Pieces: 'Morceaux',
  'My library': 'Ma bibliothèque',
  'Find sheet music': 'Partitions',
  'Detector Lab': 'Labo du détecteur',
  About: 'À propos',
  Settings: 'Réglages',
  Main: 'Menu principal',
  'Loading…': 'Chargement…',
  Legal: 'Informations légales',
  Privacy: 'Confidentialité',
  'Free and open source · no tracking · no cookies':
    'Libre et open source · sans pistage · sans cookies',
  'OpenTiles opens in its own tab.': 'OpenTiles s’ouvre dans son propre onglet.',
  'Open OpenTiles': 'Ouvrir OpenTiles',
  // Home and catalogue
  'First steps': 'Premiers pas',
  Beginner: 'Débutant',
  Elementary: 'Élémentaire',
  Intermediate: 'Intermédiaire',
  Advanced: 'Avancé',
  Melody: 'Mélodie',
  'Two hands': 'Deux mains',
  Full: 'Complet',
  'Right hand': 'Main droite',
  'Could not load the catalogue ({status}).': 'Impossible de charger le catalogue ({status}).',
  'This piece is not in the catalogue.': 'Ce morceau n’est pas dans le catalogue.',
  'Could not load the score ({status}).': 'Impossible de charger la partition ({status}).',
  'Free piano practice': 'Apprendre le piano gratuitement',
  'Pick a public-domain piece or bring your own MusicXML or MIDI file, then play it on a MIDI keyboard, an acoustic piano (microphone) or the on-screen keys. No account, no payment — your files never leave this device.':
    'Choisis un morceau du domaine public ou apporte ton propre fichier MusicXML ou MIDI, puis joue-le sur un clavier MIDI, un piano acoustique (micro) ou le clavier à l’écran. Pas de compte, rien à payer — tes fichiers ne quittent jamais cet appareil.',
  Continue: 'Continuer',
  'Start here': 'Commencer ici',
  'Level {n}': 'Niveau {n}',
  Practise: 'S’entraîner',
  'Your practice': 'Ton entraînement',
  'day streak': 'jours d’affilée',
  'min today': 'min aujourd’hui',
  'piece mastered': 'morceau maîtrisé',
  'pieces mastered': 'morceaux maîtrisés',
  'Your path through the public-domain pieces': 'Ton parcours dans les morceaux du domaine public',
  'Start at first steps and work upwards. A level is complete when every piece in it reaches {percent} %.':
    'Commence par les premiers pas et progresse vers le haut. Un niveau est terminé quand chacun de ses morceaux atteint {percent} %.',
  'Search pieces': 'Rechercher des morceaux',
  'Search by title, composer or level': 'Rechercher par titre, compositeur ou niveau',
  'No piece matches “{query}”.': 'Aucun morceau ne correspond à « {query} ».',
  '1 piece found': '1 morceau trouvé',
  '{n} pieces found': '{n} morceaux trouvés',
  'No reviewed pieces yet. Every catalogue piece is checked by a person before it appears here — you can help review pieces on GitHub.':
    'Pas encore de morceaux vérifiés. Chaque morceau du catalogue est vérifié par une personne avant d’apparaître ici — tu peux aider à les vérifier sur GitHub.',
  'Difficulty path': 'Parcours de difficulté',
  complete: 'terminé',
  '{mastered} of {total} mastered · {played} played':
    '{mastered} sur {total} maîtrisés · {played} joués',
  'Level {n} progress': 'Progression du niveau {n}',
  'Your own music': 'Ta propre musique',
  'Import a MusicXML, MuseScore, ABC or MIDI file into your private library. It is converted and stored on this device only.':
    'Importe un fichier MusicXML, MuseScore, ABC ou MIDI dans ta bibliothèque privée. Il est converti et enregistré uniquement sur cet appareil.',
  'Where to find free sheet music': 'Où trouver des partitions gratuites',
  'Open my library': 'Ouvrir ma bibliothèque',
  'Not played yet': 'Pas encore joué',
  'Best {percent} %': 'Meilleur score {percent} %',
  'Awaiting review': 'En attente de vérification',
  'Other levels of this song': 'Autres niveaux de ce morceau',
  '{title}, level {n}': '{title}, niveau {n}',
  'level {n}': 'niveau {n}',
  'Copy link to {title}': 'Copier le lien vers {title}',
  'Link copied': 'Lien copié',
  'Copy link': 'Copier le lien',
  'Link to {title}': 'Lien vers {title}',
  // Library
  'Loading the note detector…': 'Chargement du détecteur de notes…',
  'Reading the recording…': 'Lecture de l’enregistrement…',
  'Listening for notes…': 'Écoute des notes…',
  'This file is too large ({size} MB). The limit is {limit} MB.':
    'Ce fichier est trop volumineux ({size} Mo). La limite est de {limit} Mo.',
  Untitled: 'Sans titre',
  'There is not enough storage left on this device to save this piece. Delete a piece you no longer need and try again.':
    'Il ne reste plus assez d’espace sur cet appareil pour enregistrer ce morceau. Supprime un morceau dont tu n’as plus besoin et réessaie.',
  'This piece could not be saved. Your browser may be blocking storage (a private window, for example).':
    'Impossible d’enregistrer ce morceau. Ton navigateur bloque peut-être le stockage (dans une fenêtre privée, par exemple).',
  'Your own scores, stored only on this device. Nothing here can be sent to anyone: OpenTiles has no way to share or publish your files.':
    'Tes propres partitions, enregistrées uniquement sur cet appareil. Rien ici ne peut être envoyé à qui que ce soit : OpenTiles n’a aucun moyen de partager ou de publier tes fichiers.',
  'Add a score, sheet music or a recording':
    'Ajouter une partition, un PDF de partition ou un enregistrement',
  'MusicXML, MuseScore, ABC or MIDI, a PDF of the sheet music, or a recording of a piano. Pick or drop several files at once.':
    'MusicXML, MuseScore, ABC ou MIDI, un PDF de la partition ou un enregistrement de piano. Tu peux choisir ou déposer plusieurs fichiers à la fois.',
  'Import a file…': 'Importer un fichier…',
  'Which files can I import?': 'Quels fichiers puis-je importer ?',
  'MusicXML (.musicxml, .xml, .mxl), MuseScore (.mscz, .mscx), ABC (.abc) or MIDI (.mid). You can also import a recording (.wav, .mp3, .m4a, .ogg, .flac); its notes are detected on this device and are only approximate.':
    'MusicXML (.musicxml, .xml, .mxl), MuseScore (.mscz, .mscx), ABC (.abc) ou MIDI (.mid). Tu peux aussi importer un enregistrement (.wav, .mp3, .m4a, .ogg, .flac) ; ses notes sont détectées sur cet appareil et ne sont qu’approximatives.',
  'Importing a recording': 'Import d’un enregistrement',
  'Recording import progress': 'Progression de l’import de l’enregistrement',
  'Notes detected from a recording are approximate: some may be missing or wrong, and the rhythm is a guess. You can check them on the next screen.':
    'Les notes détectées dans un enregistrement sont approximatives : certaines peuvent manquer ou être fausses, et le rythme est estimé. Tu pourras les vérifier à l’écran suivant.',
  Cancel: 'Annuler',
  'To keep your library safe on iPad and iPhone, tap Share → Add to Home Screen and open OpenTiles from there. Safari may otherwise clear site data after a week without a visit.':
    'Pour garder ta bibliothèque en sécurité sur iPad et iPhone, touche Partager → Sur l’écran d’accueil et ouvre OpenTiles depuis là. Sinon, Safari peut effacer les données du site après une semaine sans visite.',
  'Search your library': 'Rechercher dans ta bibliothèque',
  'Search by title, file name or tag': 'Rechercher par titre, nom de fichier ou étiquette',
  'No piece in your library matches “{query}”.':
    'Aucun morceau de ta bibliothèque ne correspond à « {query} ».',
  'Nothing here yet.': 'Rien ici pour l’instant.',
  'Pieces you import appear here and stay on this device. They are never added to the public catalogue.':
    'Les morceaux que tu importes apparaissent ici et restent sur cet appareil. Ils ne sont jamais ajoutés au catalogue public.',
  'added {date}': 'ajouté le {date}',
  'Delete “{title}” from this device?': 'Supprimer « {title} » de cet appareil ?',
  Delete: 'Supprimer',
  'Before your first import': 'Avant ton premier import',
  'Your library is private: files stay on this device and OpenTiles has no way to share them. Please only import music you have the right to use for your own practice — for example scores you bought, wrote or transcribed yourself, or public-domain music.':
    'Ta bibliothèque est privée : les fichiers restent sur cet appareil et OpenTiles n’a aucun moyen de les partager. N’importe que de la musique que tu as le droit d’utiliser pour ton propre entraînement — par exemple des partitions que tu as achetées, écrites ou transcrites toi-même, ou de la musique du domaine public.',
  'I only import files I have the right to use for personal practice.':
    'Je n’importe que des fichiers que j’ai le droit d’utiliser pour mon entraînement personnel.',
  'Check the import': 'Vérifier l’import',
  Approximate: 'Approximatif',
  'Transcribed from a recording on this device.':
    'Transcrit à partir d’un enregistrement sur cet appareil.',
  Title: 'Titre',
  '{notes} notes in {bars} bars · right hand {right}, left hand {left}':
    '{notes} notes en {bars} mesures · main droite {right}, main gauche {left}',
  'range {low}–{high}': 'tessiture {low}–{high}',
  'Estimated from speed, rhythm, chords, hand stretch, key and hand independence':
    'Estimé d’après la vitesse, le rythme, les accords, l’écart des mains, la tonalité et l’indépendance des mains',
  'Estimated level {n} of 5': 'Niveau estimé {n} sur 5',
  Tempo: 'Tempo',
  'beats per minute': 'battements par minute',
  Transpose: 'Transposer',
  '{n} semitones': '{n} demi-tons',
  Hands: 'Mains',
  'Swap hands': 'Inverser les mains',
  'Bars to keep': 'Mesures à garder',
  'of {n}, as played': 'sur {n}, dans l’ordre de jeu',
  Tags: 'Étiquettes',
  'For example: exam, warm-up': 'Par exemple : examen, échauffement',
  'Words to find the piece by in your library, with commas between them.':
    'Des mots pour retrouver le morceau dans ta bibliothèque, séparés par des virgules.',
  'Hand split point': 'Point de séparation des mains',
  'Save to my library': 'Enregistrer dans ma bibliothèque',
  // Import messages from the shared packages
  'No notes were detected in this recording.':
    'Aucune note n’a été détectée dans cet enregistrement.',
  'This .mscz file could not be unzipped.': 'Impossible de décompresser ce fichier .mscz.',
  'No score was found inside this .mscz file.':
    'Aucune partition n’a été trouvée dans ce fichier .mscz.',
  'This does not look like a MuseScore file.':
    'Ce fichier ne ressemble pas à un fichier MuseScore.',
  'Files from MuseScore 1 are not supported. Open the file in a current MuseScore and save it again, or export it as MusicXML.':
    'Les fichiers de MuseScore 1 ne sont pas pris en charge. Ouvre le fichier dans une version récente de MuseScore et enregistre-le à nouveau, ou exporte-le en MusicXML.',
  'This MuseScore file contains no score.': 'Ce fichier MuseScore ne contient aucune partition.',
  'This MuseScore file contains no music.': 'Ce fichier MuseScore ne contient aucune musique.',
  'This does not look like ABC notation (no X: or K: field).':
    'Ce fichier ne ressemble pas à de la notation ABC (pas de champ X: ou K:).',
  'MuseScore files are opened with the MuseScore importer.':
    'Les fichiers MuseScore s’ouvrent avec l’import MuseScore.',
  'This file is empty.': 'Ce fichier est vide.',
  'Timewise MusicXML is not supported yet. Export as partwise MusicXML.':
    'Le MusicXML timewise n’est pas encore pris en charge. Exporte en MusicXML partwise.',
  'This does not look like a MusicXML score.':
    'Ce fichier ne ressemble pas à une partition MusicXML.',
  'This score has no parts.': 'Cette partition n’a aucune partie.',
  'This file is too large to open.': 'Ce fichier est trop volumineux pour être ouvert.',
  'This file could not be unzipped.': 'Impossible de décompresser ce fichier.',
  'This .mxl file could not be unzipped.': 'Impossible de décompresser ce fichier .mxl.',
  'No score was found inside this .mxl file.':
    'Aucune partition n’a été trouvée dans ce fichier .mxl.',
  'This MIDI file is cut short.': 'Ce fichier MIDI est tronqué.',
  'This MIDI file has a malformed length.': 'Ce fichier MIDI indique une longueur incorrecte.',
  'This is not a MIDI file.': 'Ce n’est pas un fichier MIDI.',
  'MIDI files with SMPTE timing are not supported.':
    'Les fichiers MIDI avec une base de temps SMPTE ne sont pas pris en charge.',
  'This MIDI file is malformed (running status).':
    'Ce fichier MIDI est mal formé (running status).',
  'No piano parts were found, so all non-drum instruments were kept.':
    'Aucune partie de piano n’a été trouvée ; tous les instruments sauf la batterie ont donc été gardés.',
  'Drums and non-piano instruments were left out.':
    'La batterie et les instruments autres que le piano ont été écartés.',
  'This MIDI file contains no notes to play.': 'Ce fichier MIDI ne contient aucune note à jouer.',
  'No XML parser is available in this environment.':
    'Aucun analyseur XML n’est disponible dans cet environnement.',
  'This file is not valid XML.': 'Ce fichier n’est pas du XML valide.',
  // Practice screen
  'This piece is not in your library on this device.':
    'Ce morceau n’est pas dans ta bibliothèque sur cet appareil.',
  'Back to pieces': 'Retour aux morceaux',
  'Microphone: {message}': 'Micro : {message}',
  'The microphone could not be started.': 'Impossible de démarrer le micro.',
  'A MIDI keyboard is connected': 'Un clavier MIDI est connecté',
  'no device connected': 'aucun appareil connecté',
  'Measure keyboard delay': 'Mesurer le délai du clavier',
  'Calibrate timing': 'Calibrer le timing',
  'Connect MIDI keyboard': 'Connecter un clavier MIDI',
  'Microphone listening': 'Micro à l’écoute',
  'Set up microphone': 'Configurer le micro',
  'Starting…': 'Démarrage…',
  'Use microphone': 'Utiliser le micro',
  Options: 'Options',
  'Keyboard size': 'Taille du clavier',
  'Fit piece': 'Adapter au morceau',
  'Custom ({n})': 'Personnalisé ({n})',
  Fingers: 'Doigts',
  Fingering: 'Doigté',
  Suggested: 'Suggéré',
  'As written': 'Comme sur la partition',
  Off: 'Désactivé',
  'The on-screen keys and the computer keys A–; always play. Pieces are moved by octaves to fit the keyboard you choose.':
    'Les touches à l’écran et les touches Q–M de l’ordinateur jouent toujours. Les morceaux sont décalés d’octaves pour tenir sur le clavier que tu choisis.',
  'All settings': 'Tous les réglages',
  Mode: 'Mode',
  Wait: 'Attente',
  Listen: 'Écouter',
  'Play along': 'Jouer avec',
  Stop: 'Arrêter',
  Play: 'Lire',
  Start: 'Démarrer',
  Restart: 'Recommencer',
  Left: 'Gauche',
  Both: 'Les deux',
  Right: 'Droite',
  'Play other hand': 'Jouer l’autre main',
  '{n} right': 'Justes : {n}',
  '{n} wrong': 'Fausses : {n}',
  'Tap to start': 'Touche pour démarrer',
  'or press a key': 'ou appuie sur une touche',
  'Sound paused by the device. Tap to bring it back.':
    'L’appareil a mis le son en pause. Touche pour le réactiver.',
  'This piece has no notes for this hand.': 'Ce morceau n’a pas de notes pour cette main.',
  'Loop a range of bars (or drag across the falling notes)':
    'Jouer des mesures en boucle (ou glisser sur les notes qui tombent)',
  Loop: 'Boucle',
  'Practice tempo': 'Tempo d’entraînement',
  'Step {step}/{count}': 'Étape {step}/{count}',
  'Falling notes and piano keyboard': 'Notes qui tombent et clavier de piano',
  'Well played!': 'Bien joué !',
  'Accuracy {percent} %': 'Précision {percent} %',
  accuracy: 'précision',
  'timing ±{ms} ms': 'timing ±{ms} ms',
  '{hit} on time, {early} early, {late} late, {missed} missed':
    '{hit} à temps, {early} en avance, {late} en retard, {missed} manquées',
  '{n} extra': '{n} en trop',
  'Hardest bars: {bars}': 'Mesures les plus difficiles : {bars}',
  'Held well: {good} of {count}': 'Bien tenues : {good} sur {count}',
  '{n} too short': '{n} trop courtes',
  '{n} too long': '{n} trop longues',
  'Play again': 'Rejouer',
  'Choose another piece': 'Choisir un autre morceau',
  // Settings model
  'Right arrow': 'Flèche droite',
  'Left arrow': 'Flèche gauche',
  'Down arrow': 'Flèche bas',
  'Up arrow': 'Flèche haut',
  'Page Down': 'Page suivante',
  'Page Up': 'Page précédente',
  Space: 'Espace',
  Enter: 'Entrée',
  '{n} keys ({low}–{high})': '{n} touches ({low}–{high})',
  '1 note moved by octaves to fit your {keys}-key keyboard.':
    '1 note décalée d’octaves pour tenir sur ton clavier de {keys} touches.',
  '{n} notes moved by octaves to fit your {keys}-key keyboard.':
    '{n} notes décalées d’octaves pour tenir sur ton clavier de {keys} touches.',
  'Moved up an octave to fit your {keys}-key keyboard':
    'Monté d’une octave pour tenir sur ton clavier de {keys} touches',
  'Moved down an octave to fit your {keys}-key keyboard':
    'Descendu d’une octave pour tenir sur ton clavier de {keys} touches',
  'Moved up {octaves} octaves to fit your {keys}-key keyboard':
    'Monté de {octaves} octaves pour tenir sur ton clavier de {keys} touches',
  'Moved down {octaves} octaves to fit your {keys}-key keyboard':
    'Descendu de {octaves} octaves pour tenir sur ton clavier de {keys} touches',
  '1 note was also moved into range.': '1 note a aussi été ramenée dans la tessiture.',
  '{n} notes were also moved into range.': '{n} notes ont aussi été ramenées dans la tessiture.',
  'Start or pause playback (not in wait mode)':
    'Démarrer ou mettre en pause la lecture (pas en mode Attente)',
  'Start the piece again': 'Recommencer le morceau',
  'Play notes from C upwards, like piano keys':
    'Jouer les notes à partir de do vers le haut, comme les touches d’un piano',
  'Move the computer-keyboard octave down / up':
    'Descendre / monter l’octave du clavier de l’ordinateur',
  'Tab / Shift+Tab': 'Tab / Maj+Tab',
  'Move between buttons and controls': 'Passer d’un bouton ou d’une commande à l’autre',
  'Pedal keys': 'Touches de la pédale',
  'Turn the page forward / back when the foot pedal is switched on':
    'Tourner la page en avant / en arrière quand la pédale est activée',
  'In the Player: back or forward 5 seconds': 'Dans le Lecteur : reculer ou avancer de 5 secondes',
  'In the Player: the piece before or after': 'Dans le Lecteur : le morceau précédent ou suivant',
  'In the Player: the music stand view on or off':
    'Dans le Lecteur : activer ou désactiver la vue pupitre',
  'In Up next: move a piece up or down': 'Dans « À suivre » : monter ou descendre un morceau',
  // Settings page
  'Settings are kept on this device.': 'Les réglages sont enregistrés sur cet appareil.',
  Language: 'Langue',
  'Privacy and legal': 'Confidentialité et informations légales',
  'About OpenTiles': 'À propos d’OpenTiles',
  'Same as this device': 'Comme cet appareil',
  On: 'Activé',
  Practice: 'Entraînement',
  'Your keyboard': 'Ton clavier',
  'The practice screen draws the keys your instrument has. A piece that goes beyond them is moved by octaves so you can still play it, and the screen says so.':
    'L’écran d’entraînement affiche les touches de ton instrument. Un morceau qui dépasse est décalé d’octaves pour que tu puisses quand même le jouer, et l’écran te l’indique.',
  'Fit the keys to each piece': 'Adapter les touches à chaque morceau',
  Custom: 'Personnalisé',
  'Lowest key': 'Touche la plus grave',
  'Fingers to show': 'Doigts à afficher',
  'Suggested fingers follow common piano fingering and keep any the score already has. They appear on the falling notes, the keys to play next and, lighter, in the score.':
    'Les doigtés suggérés suivent les doigtés de piano courants et gardent ceux déjà présents dans la partition. Ils apparaissent sur les notes qui tombent, sur les prochaines touches à jouer et, plus clairs, dans la partition.',
  'Suggested where the score has none': 'Suggérés là où la partition n’en a pas',
  'Only those written in the score': 'Seulement ceux de la partition',
  None: 'Aucun',
  'Note names': 'Noms des notes',
  'Sound could not be started in this browser, so the microphone cannot listen. Check that a sound output is connected and try again.':
    'Impossible de démarrer le son dans ce navigateur, le micro ne peut donc pas écouter. Vérifie qu’une sortie audio est branchée et réessaie.',
  'Show the name of each note at the top of the falling notes and on the keys to play. The fingers stay where they are.':
    'Afficher le nom de chaque note en haut des notes qui tombent et sur les touches à jouer. Les doigts restent à leur place.',
  'How note names are written': 'Écriture des noms de notes',
  'On the falling notes, the keys and everywhere else the app names a note. Middle C is C4 (Do4) in every style.':
    'Sur les notes qui tombent, les touches et partout où l’app nomme une note. Le do central est C4 (Do4) dans chaque style.',
  'As the language: {names}': 'Selon la langue : {names}',
  'Letters: C D E F G A B': 'Lettres : C D E F G A B',
  'German: C D E F G A H, with B for B♭': 'Allemand : C D E F G A H, avec B pour B♭',
  'Fixed do: Do Re Mi Fa Sol La Si': 'Do fixe : Do Re Mi Fa Sol La Si',
  'Black keys': 'Touches noires',
  'How the black keys are named on the falling notes and the keys: as the key signature has them, or always with sharps or flats.':
    'Comment les touches noires sont nommées sur les notes qui tombent et les touches : comme dans l’armure, ou toujours avec des dièses ou des bémols.',
  'As the key': 'Selon la tonalité',
  'Sharps (♯)': 'Dièses (♯)',
  'Flats (♭)': 'Bémols (♭)',
  'Down a semitone': 'Un demi-ton plus bas',
  'Up a semitone': 'Un demi-ton plus haut',
  'Transposed up a semitone.': 'Transposé d’un demi-ton vers le haut.',
  'Transposed down a semitone.': 'Transposé d’un demi-ton vers le bas.',
  'Transposed up {n} semitones.': 'Transposé de {n} demi-tons vers le haut.',
  'Transposed down {n} semitones.': 'Transposé de {n} demi-tons vers le bas.',
  'Number of keys': 'Nombre de touches',
  Accessibility: 'Accessibilité',
  'Large print': 'Grands caractères',
  'Bigger text, buttons and keyboard labels.': 'Texte, boutons et noms des touches plus grands.',
  Appearance: 'Apparence',
  Light: 'Clair',
  Dark: 'Sombre',
  'Secondary dark': 'Sombre (alternatif)',
  'High contrast': 'Contraste élevé',
  'Reduce motion': 'Réduire les animations',
  'Left-handed layout': 'Disposition pour gaucher',
  'Practice controls on the left.': 'Commandes d’entraînement à gauche.',
  'Foot pedal page turn': 'Tourne-page à pédale',
  'Bluetooth page-turn pedals connect like a keyboard. Choose the keys your pedal sends, or press the pedal after “Detect key”.':
    'Les pédales tourne-page Bluetooth se connectent comme un clavier. Choisis les touches que ta pédale envoie, ou appuie sur la pédale après « Détecter la touche ».',
  'Turn pages with a foot pedal': 'Tourner les pages avec une pédale',
  'Next page': 'Page suivante',
  'Previous page': 'Page précédente',
  'Keyboard shortcuts': 'Raccourcis clavier',
  Keys: 'Touches',
  'What they do': 'Ce qu’elles font',
  'Press the pedal…': 'Appuie sur la pédale…',
  'Detect key': 'Détecter la touche',
  'Crash reports': 'Rapports de plantage',
  "Off unless you switch them on. When on, an error that stops the app sends the error message and where in the app's code it happened. Titles, file names, links and email addresses are removed first, and reports are not linked to you.":
    'Désactivés tant que tu ne les actives pas. Une fois activés, une erreur qui arrête l’app envoie le message d’erreur et l’endroit du code de l’app où elle s’est produite. Les titres, noms de fichiers, liens et adresses e-mail sont retirés au préalable, et les rapports ne sont pas liés à toi.',
  Details: 'Détails',
  'Send anonymous crash reports': 'Envoyer des rapports de plantage anonymes',
  // Loop and phrases
  'Loop a section': 'Répéter un passage en boucle',
  'Loop bars': 'Mesures en boucle',
  'From bar': 'De la mesure',
  to: 'à',
  'To bar': 'À la mesure',
  'Whole piece': 'Morceau entier',
  'After every run with no wrong or missed notes, play 5 % faster, up to 100 %':
    'Après chaque passage sans fausse note ni note manquée, jouer 5 % plus vite, jusqu’à 100 %',
  'Speed up after clean runs': 'Accélérer après les passages sans faute',
  'Phrase by phrase': 'Phrase par phrase',
  Phrase: 'Phrase',
  'Previous phrase': 'Phrase précédente',
  'Phrase {n} of {count}': 'Phrase {n} sur {count}',
  'Next phrase': 'Phrase suivante',
  'Looping bars {from}–{to}': 'Mesures {from}–{to} en boucle',
  'Run {n}: {result}': 'Passage {n} : {result}',
  clean: 'sans faute',
  'tempo up to {tempo}': 'tempo porté à {tempo}',
  'That phrase is secure.': 'Cette phrase est acquise.',
  'Every phrase is secure. Try the whole piece!':
    'Toutes les phrases sont acquises. Essaie le morceau entier !',
  // Listen back and metronome
  'as played': 'tel que joué',
  polished: 'peaufiné',
  'Could not make the file: {message}': 'Impossible de créer le fichier : {message}',
  'Could not make the file.': 'Impossible de créer le fichier.',
  'Listen to your performance': 'Écouter ton jeu',
  'Listen to your performance:': 'Écouter ton jeu :',
  Version: 'Version',
  'As played': 'Tel que joué',
  Polished: 'Peaufiné',
  'Exactly what you played, wrong notes and all':
    'Exactement ce que tu as joué, fausses notes comprises',
  'Your notes and dynamics, exactly in time and held for their full length':
    'Tes notes et tes nuances, parfaitement en rythme et tenues sur toute leur durée',
  'Making the file…': 'Création du fichier…',
  'Save as WAV': 'Enregistrer en WAV',
  'Metronome on: clicks on every beat, accented on the first beat of the bar':
    'Métronome activé : un clic à chaque temps, accentué sur le premier temps de la mesure',
  'Metronome off': 'Métronome désactivé',
  Metronome: 'Métronome',
  'Click volume': 'Volume du clic',
  // Microphone set-up
  'The level is good.': 'Le niveau est bon.',
  'The piano sounds quiet. Move the device closer to the piano if notes are missed.':
    'Le piano sonne faiblement. Rapproche l’appareil du piano si des notes ne sont pas entendues.',
  'The piano is very loud for this microphone. Move the device a little further away.':
    'Le piano est très fort pour ce micro. Éloigne un peu l’appareil.',
  'The room is noisy. Notes may be missed or misheard; a quieter room helps.':
    'La pièce est bruyante. Des notes peuvent être manquées ou mal entendues ; une pièce plus calme aide.',
  'No keys were heard, so the level could not be checked.':
    'Aucune touche n’a été entendue, le niveau n’a donc pas pu être vérifié.',
  'middle C': 'le do central',
  'the low {note}': 'le {note} grave',
  'the high {note}': 'le {note} aigu',
  'Microphone set-up': 'Réglage du micro',
  'Set up the microphone': 'Régler le micro',
  'About 10 seconds: first stay quiet for 2 seconds, then play three keys when asked. This tunes note detection to your piano and room.':
    'Environ 10 secondes : reste d’abord silencieux 2 secondes, puis joue trois touches quand on te le demande. La détection des notes s’adapte ainsi à ton piano et à ta pièce.',
  Skip: 'Passer',
  'Stay quiet for 2 seconds…': 'Reste silencieux 2 secondes…',
  'Play {key} ({note}) and let it ring.': 'Joue {key} ({note}) et laisse-le résonner.',
  'Key {n} of {count}': 'Touche {n} sur {count}',
  'heard {notes}': 'entendu : {notes}',
  'Skip this key': 'Passer cette touche',
  'Skip set-up': 'Passer le réglage',
  'Optional: check the delay of the microphone. Turn the speakers up; the app plays 8 clicks and listens for them (5 seconds).':
    'Facultatif : vérifier le délai du micro. Monte le volume des haut-parleurs ; l’app joue 8 clics et les écoute (5 secondes).',
  'Check delay': 'Vérifier le délai',
  'Not now': 'Pas maintenant',
  'Listening for the clicks… keep quiet.': 'Écoute des clics… reste silencieux.',
  'Piano tuning: {cents} cents from A = 440 Hz':
    'Accord du piano : {cents} cents par rapport au la = 440 Hz',
  'Microphone delay: {ms} ms': 'Délai du micro : {ms} ms',
  'Saved for this microphone on this device.': 'Enregistré pour ce micro sur cet appareil.',
  Done: 'Terminé',
  // Keyboard timing
  'MIDI latency': 'Latence MIDI',
  'Keyboard timing': 'Synchronisation du clavier',
  'The app plays {n} clicks. Press any key on your keyboard exactly on each click. This measures the delay between your keyboard and this device, so play-along can judge your timing fairly.':
    'L’app joue {n} clics. Appuie sur une touche de ton clavier exactement à chaque clic. Cela mesure le délai entre ton clavier et cet appareil, pour que le mode Jouer avec juge ton rythme équitablement.',
  'Press any key on each click.': 'Appuie sur une touche à chaque clic.',
  '{n} key presses': '{n} appuis sur une touche',
  'Only {matched} of {n} clicks were answered. Try again and press a key on each click.':
    'Seuls {matched} clics sur {n} ont reçu une réponse. Réessaie et appuie sur une touche à chaque clic.',
  'Your keyboard is about {ms} ms behind the clicks ({matched} of {n} clicks). Play-along will allow for this on this keyboard.':
    'Ton clavier a environ {ms} ms de retard sur les clics ({matched} clics sur {n}). Le mode Jouer avec en tiendra compte pour ce clavier.',
  Save: 'Enregistrer',
  'Try again': 'Réessayer',
  // Score views
  'Pieces made from a recording have no printed score, so they are shown as falling notes.':
    'Les morceaux créés à partir d’un enregistrement n’ont pas de partition imprimée : ils sont donc affichés en notes qui tombent.',
  'The score view cannot draw MuseScore files yet, so this piece is shown as falling notes.':
    'La vue partition ne sait pas encore afficher les fichiers MuseScore : ce morceau est donc affiché en notes qui tombent.',
  'The original score file is missing, so only falling notes are shown.':
    'Le fichier de partition d’origine est manquant : seules les notes qui tombent sont affichées.',
  'This score file could not be read for the score view.':
    'Ce fichier de partition n’a pas pu être lu pour la vue partition.',
  View: 'Affichage',
  'Falling notes': 'Notes qui tombent',
  Score: 'Partition',
  'The score could not be drawn on this device. The falling-notes view still works.':
    'La partition n’a pas pu être dessinée sur cet appareil. La vue en notes qui tombent fonctionne toujours.',
  'Score, page view': 'Partition, vue par page',
  'Score, scrolling': 'Partition, défilante',
  'Drawing the score…': 'Dessin de la partition…',
  'The score is shown, but its notes could not be matched to the music, so they are not coloured.':
    'La partition est affichée, mais ses notes n’ont pas pu être associées à la musique : elles ne sont donc pas colorées.',
  'Page {n} of {count}': 'Page {n} sur {count}',
  // The learner's own sheet music (ADR 0018)
  Sheet: 'Partition PDF',
  'Your sheet music': 'Ta partition',
  'Zoom out': 'Dézoomer',
  'Zoom in': 'Zoomer',
  'Fit the page to the width': 'Ajuster la page à la largeur',
  'Opening the sheet music…': 'Ouverture de la partition…',
  'The sheet music could not be opened on this device.':
    'La partition n’a pas pu être ouverte sur cet appareil.',
  'Finding the bars…': 'Recherche des mesures…',
  'The bars of this sheet could not be found.':
    'Les mesures de cette partition n’ont pas pu être trouvées.',
  'No bars were found on this sheet, so the highlight cannot follow the music. The pages can still be read.':
    'Aucune mesure n’a été trouvée sur cette partition : la surbrillance ne peut donc pas suivre la musique. Les pages restent lisibles.',
  'Adjust bars': 'Ajuster les mesures',
  'Fix where the highlight goes': 'Corriger la position de la surbrillance',
  'Tap a bar to go to it. Tap a wrong barline to remove it. For a missing barline, tap where it belongs, then Add a barline here.':
    'Touche une mesure pour y aller. Touche une barre de mesure erronée pour la supprimer. Pour une barre manquante, touche l’endroit où elle doit être, puis « Ajouter une barre de mesure ici ».',
  'Add a barline here': 'Ajouter une barre de mesure ici',
  Undo: 'Annuler',
  'From this bar on, the highlight is': 'À partir de cette mesure, la surbrillance est',
  'a bar ahead': 'une mesure en avance',
  'a bar behind': 'une mesure en retard',
  'Find the bars again': 'Rechercher à nouveau les mesures',
  'Add the MIDI file of this piece to practise it with falling notes and feedback.':
    'Ajoute le fichier MIDI de ce morceau pour t’entraîner avec les notes qui tombent et des retours.',
  'This score was made from the MIDI file and may differ from the printed music.':
    'Cette partition a été créée à partir du fichier MIDI et peut différer de la partition imprimée.',
  // Canvas, app notices and errors
  early: 'trop tôt',
  late: 'trop tard',
  'hold longer': 'tiens plus longtemps',
  'let go': 'relâche',
  'Add OpenTiles to your Home Screen': 'Ajouter OpenTiles à l’écran d’accueil',
  'Add OpenTiles to your Home Screen.': 'Ajoute OpenTiles à ton écran d’accueil.',
  'Tap the Share button, then Add to Home Screen, and open OpenTiles from its icon. It then opens full screen, works offline and keeps your library and progress safe on this {device}. In a normal browser tab, Safari may delete them after seven days without a visit.':
    'Touche le bouton Partager, puis « Sur l’écran d’accueil », et ouvre OpenTiles depuis son icône. Il s’ouvre alors en plein écran, fonctionne hors ligne et garde ta bibliothèque et ta progression en sécurité sur cet {device}. Dans un onglet de navigateur normal, Safari peut les supprimer après sept jours sans visite.',
  'Got it': 'Compris',
  'Update available': 'Mise à jour disponible',
  'Reloading…': 'Rechargement…',
  Reload: 'Recharger',
  Dismiss: 'Fermer',
  'Something went wrong on this screen': 'Un problème est survenu sur cet écran',
  'Your pieces and settings are safe on this device. Reloading usually fixes it, for example after OpenTiles was updated while this page was open.':
    'Tes morceaux et tes réglages sont en sécurité sur cet appareil. Recharger règle généralement le problème, par exemple quand OpenTiles a été mis à jour pendant que cette page était ouverte.',
  'That passphrase or recovery code does not open this. Check it and try again.':
    'Cette phrase secrète ou ce code de récupération ne permet pas de l’ouvrir. Vérifie-le et réessaie.',
  'This file is damaged or is not an OpenTiles backup.':
    'Ce fichier est endommagé ou n’est pas une sauvegarde OpenTiles.',
  'This was made by a newer version of OpenTiles. Update the app and try again.':
    'Ceci a été créé par une version plus récente d’OpenTiles. Mets l’app à jour et réessaie.',
  'The recovery code looks mistyped: {problem}.':
    'Le code de récupération semble mal saisi : {problem}.',
  'The passphrase must be at least 8 characters long.':
    'La phrase secrète doit contenir au moins 8 caractères.',
  'The request was cancelled.': 'La requête a été annulée.',
  'Could not reach the server. Check your connection and try again.':
    'Impossible de joindre le serveur. Vérifie ta connexion et réessaie.',
  'Untitled recording': 'Enregistrement sans titre',
  'This browser has no MIDI support.': 'Ce navigateur ne prend pas en charge le MIDI.',
  'This browser does not support Web Audio.': 'Ce navigateur ne prend pas en charge Web Audio.',
  'This browser cannot render audio files.': 'Ce navigateur ne peut pas générer de fichiers audio.',
  // Find sheet music
  'Classical pieces typeset by volunteers, most of them in the public domain or under Creative Commons. Every piece has a MIDI file, so it opens in OpenTiles straight away.':
    'Des morceaux classiques gravés par des bénévoles, la plupart dans le domaine public ou sous Creative Commons. Chaque morceau a un fichier MIDI : il s’ouvre donc directement dans OpenTiles.',
  'Public-domain music transcribed by volunteers and released as CC0, published on MuseScore.com. Download MusicXML or MuseScore files.':
    'De la musique du domaine public transcrite par des bénévoles et publiée sous CC0 sur MuseScore.com. Télécharge les fichiers MusicXML ou MuseScore.',
  'The largest library of public-domain scores. Most files are scanned PDFs: OpenTiles can keep one with a piece and show it as your sheet music, but the notes come from a MIDI or score file, which some pieces also have. Check the copyright note on each file for your country.':
    'La plus grande bibliothèque de partitions du domaine public. La plupart des fichiers sont des PDF scannés : OpenTiles peut en garder un avec un morceau et l’afficher comme ta partition, mais les notes viennent d’un fichier MIDI ou de partition, que certains morceaux proposent aussi. Vérifie la mention de droits d’auteur de chaque fichier pour ton pays.',
  'mostly PDF; some MusicXML and MIDI': 'surtout du PDF ; un peu de MusicXML et de MIDI',
  'Public-domain sheet music and recordings, free to download.':
    'Partitions et enregistrements du domaine public, à télécharger gratuitement.',
  'mostly PDF': 'surtout du PDF',
  'Free choral scores, many with a piano reduction, released under open licences by their editors.':
    'Des partitions chorales gratuites, souvent avec une réduction pour piano, publiées sous licence libre par leurs éditeurs.',
  'PDF, MusicXML, MIDI (varies)': 'PDF, MusicXML, MIDI (selon les cas)',
  'Traditional Irish and folk tunes written in ABC notation, which OpenTiles imports. Melody only.':
    'Des airs traditionnels irlandais et folk écrits en notation ABC, qu’OpenTiles sait importer. Mélodie seule.',
  'A search engine for folk and traditional tunes in ABC notation.':
    'Un moteur de recherche d’airs folk et traditionnels en notation ABC.',
  'Traditional carols, with free arrangements for piano.':
    'Des chants de Noël traditionnels, avec des arrangements gratuits pour piano.',
  'PDF, MIDI': 'PDF, MIDI',
  'A large community library. Many scores are free, but the music in them is not always free: choose scores marked public domain or Creative Commons, or music that is out of copyright. Downloading needs an account.':
    'Une grande bibliothèque communautaire. Beaucoup de partitions sont gratuites, mais la musique qu’elles contiennent n’est pas toujours libre : choisis des partitions indiquées domaine public ou Creative Commons, ou de la musique qui n’est plus protégée. Le téléchargement nécessite un compte.',
  'Free scores, including pieces by living composers who chose to share them. Each score shows its licence.':
    'Des partitions gratuites, y compris d’œuvres de compositeurs vivants qui ont choisi de les partager. Chaque partition indique sa licence.',
  'PDF, MIDI (varies)': 'PDF, MIDI (selon les cas)',
  'Easy piano arrangements of classical and traditional pieces; some are free, others need a subscription.':
    'Des arrangements faciles pour piano de morceaux classiques et traditionnels ; certains sont gratuits, d’autres nécessitent un abonnement.',
  'MuseScore.com official scores': 'Partitions officielles de MuseScore.com',
  'Licensed arrangements of current songs from music publishers, with a paid subscription. You may download them for your own practice.':
    'Des arrangements sous licence de chansons actuelles, fournis par des éditeurs de musique, avec un abonnement payant. Tu peux les télécharger pour ton propre entraînement.',
  'Licensed digital sheet music for current songs, sold one piece at a time. Files are PDFs, so use them as printed music beside OpenTiles.':
    'Des partitions numériques sous licence de chansons actuelles, vendues à l’unité. Les fichiers sont des PDF : utilise-les donc comme partitions papier à côté d’OpenTiles.',
  'A large shop for printed and digital sheet music from publishers, mostly as PDF.':
    'Une grande boutique de partitions imprimées et numériques d’éditeurs, surtout en PDF.',
  'Free notation software. Open or write a score and export it as MusicXML or MIDI to practise it here.':
    'Un logiciel de notation gratuit. Ouvre ou écris une partition et exporte-la en MusicXML ou en MIDI pour t’entraîner ici.',
  'exports MusicXML, MIDI': 'exporte en MusicXML, MIDI',
  'Free optical music recognition: turns a clean PDF score into MusicXML on your own computer. Check the result, as recognition makes mistakes.':
    'Une reconnaissance optique de partitions gratuite : transforme une partition PDF propre en MusicXML sur ton propre ordinateur. Vérifie le résultat, car la reconnaissance fait des erreurs.',
  'PDF → MusicXML': 'PDF → MusicXML',
  '(opens in a new tab)': '(s’ouvre dans un nouvel onglet)',
  'Files: {formats}': 'Fichiers : {formats}',
  'OpenTiles opens MusicXML, MuseScore, MIDI and ABC files. These sites offer free and licensed sheet music in those formats. Download a file, then import it in your library.':
    'OpenTiles ouvre les fichiers MusicXML, MuseScore, MIDI et ABC. Ces sites proposent des partitions gratuites et sous licence dans ces formats. Télécharge un fichier, puis importe-le dans ta bibliothèque.',
  'These sites are run by others; OpenTiles has no connection to them and sends them nothing. Check the licence of each score, and only import music you have the right to use for your own practice.':
    'Ces sites sont gérés par des tiers ; OpenTiles n’a aucun lien avec eux et ne leur envoie rien. Vérifie la licence de chaque partition et n’importe que de la musique que tu as le droit d’utiliser pour ton propre entraînement.',
  'Public domain and free': 'Domaine public et gratuit',
  'Music whose composer died more than 70 years ago is free to use in most of Europe; in other countries the rules differ. A new arrangement of an old piece can still be protected.':
    'La musique dont le compositeur est mort il y a plus de 70 ans est libre d’utilisation dans la plupart des pays d’Europe ; ailleurs, les règles diffèrent. Un nouvel arrangement d’un morceau ancien peut tout de même être protégé.',
  'Shared under an open licence': 'Partagé sous licence libre',
  'Licensed shops': 'Boutiques sous licence',
  'For songs that are still under copyright. Buying a score gives you the right to use it yourself; it does not allow sharing it.':
    'Pour les chansons encore protégées par le droit d’auteur. Acheter une partition te donne le droit de l’utiliser toi-même ; cela ne permet pas de la partager.',
  'Turning a score into a file OpenTiles can open':
    'Transformer une partition en fichier qu’OpenTiles peut ouvrir',
  // Backup
  'Too short': 'Trop courte',
  'Use at least {n} characters. Four or five random words work well.':
    'Utilise au moins {n} caractères. Quatre ou cinq mots pris au hasard fonctionnent bien.',
  Weak: 'Faible',
  'This contains a very common word or pattern. Add a few unrelated words.':
    'Elle contient un mot ou un motif très courant. Ajoute quelques mots sans rapport entre eux.',
  Strong: 'Forte',
  'Good. Keep it somewhere safe.': 'Bien. Garde-la en lieu sûr.',
  Fair: 'Moyenne',
  'Fair. One or two more words would make it strong.':
    'Moyenne. Un ou deux mots de plus la rendraient forte.',
  'Easy to guess. Make it longer, for example four or five random words.':
    'Facile à deviner. Allonge-la, par exemple avec quatre ou cinq mots pris au hasard.',
  'Collecting your library…': 'Rassemblement de ta bibliothèque…',
  'Protecting the key with your passphrase…': 'Protection de la clé avec ta phrase secrète…',
  'Encrypting…': 'Chiffrement…',
  'Checking the passphrase and decrypting…': 'Vérification de la phrase secrète et déchiffrement…',
  'Adding to this device…': 'Ajout à cet appareil…',
  'Done.': 'Terminé.',
  'Backup progress': 'Progression de la sauvegarde',
  Backup: 'Sauvegarde',
  'Save your library, progress and settings in one encrypted file that you keep. It never leaves this device unless you move it yourself. Without the passphrase nobody can open it, not even the OpenTiles project — so write the passphrase down.':
    'Enregistre ta bibliothèque, ta progression et tes réglages dans un seul fichier chiffré que tu conserves. Il ne quitte jamais cet appareil, sauf si tu le déplaces toi-même. Sans la phrase secrète, personne ne peut l’ouvrir, pas même le projet OpenTiles — alors note bien la phrase secrète.',
  'Export backup…': 'Exporter une sauvegarde…',
  'Export an encrypted backup': 'Exporter une sauvegarde chiffrée',
  Passphrase: 'Phrase secrète',
  'Passphrase again': 'Confirmer la phrase secrète',
  'The two passphrases are different.': 'Les deux phrases secrètes sont différentes.',
  'Download backup': 'Télécharger la sauvegarde',
  Close: 'Fermer',
  'Restore from a backup…': 'Restaurer depuis une sauvegarde…',
  'Backup file': 'Fichier de sauvegarde',
  'Restore {name}': 'Restaurer {name}',
  'Made on {date}. Pieces already on this device are kept and not added twice.':
    'Créée le {date}. Les morceaux déjà présents sur cet appareil sont conservés et ne sont pas ajoutés deux fois.',
  'Recovery code': 'Code de récupération',
  'Backup passphrase': 'Phrase secrète de la sauvegarde',
  'Use a recovery code instead': 'Utiliser plutôt un code de récupération',
  Restore: 'Restaurer',
  'Restored:': 'Restauré :',
  '1 piece added': '1 morceau ajouté',
  '{n} pieces added': '{n} morceaux ajoutés',
  '{n} already here': '{n} déjà présents',
  '1 progress entry merged': '1 entrée de progression fusionnée',
  '{n} progress entries merged': '{n} entrées de progression fusionnées',
  // Sync
  Sync: 'Synchronisation',
  'Keep your library on several devices. Everything is encrypted on this device with your sync passphrase before it is uploaded; the server stores only your email address and data it cannot read.':
    'Retrouve ta bibliothèque sur plusieurs appareils. Tout est chiffré sur cet appareil avec ta phrase secrète de synchronisation avant d’être envoyé ; le serveur ne stocke que ton adresse e-mail et des données qu’il ne peut pas lire.',
  'Sign in': 'Se connecter',
  'Sign in with a passkey': 'Se connecter avec une clé d’accès',
  'Email address': 'Adresse e-mail',
  'Email me a sign-in link': 'M’envoyer un lien de connexion par e-mail',
  'We sent a link and an 8-digit code to {email}. Open the link on this device, or type the code here — on iPad, the code is easier if you added OpenTiles to the Home Screen.':
    'Nous avons envoyé un lien et un code à 8 chiffres à {email}. Ouvre le lien sur cet appareil ou saisis le code ici — sur iPad, le code est plus simple si tu as ajouté OpenTiles à l’écran d’accueil.',
  Code: 'Code',
  'Choose a sync passphrase': 'Choisir une phrase secrète de synchronisation',
  'You type it once on each new device. It never leaves this device. If you forget it and lose the recovery code, the synced copy cannot be opened by anyone.':
    'Tu la saisis une fois sur chaque nouvel appareil. Elle ne quitte jamais cet appareil. Si tu l’oublies et perds le code de récupération, personne ne pourra ouvrir la copie synchronisée.',
  'Sync passphrase': 'Phrase secrète de synchronisation',
  'Turn on sync': 'Activer la synchronisation',
  'Sign out': 'Se déconnecter',
  'Your recovery code': 'Ton code de récupération',
  'This is shown only once.': 'Il n’est affiché qu’une seule fois.',
  'Write it down or print it and keep it somewhere safe. If you forget your passphrase, this code is the only way to open your synced library. Nobody else can recover it for you.':
    'Note-le ou imprime-le et garde-le en lieu sûr. Si tu oublies ta phrase secrète, ce code est le seul moyen d’ouvrir ta bibliothèque synchronisée. Personne d’autre ne peut la récupérer pour toi.',
  Print: 'Imprimer',
  Copy: 'Copier',
  'I have written down or saved my recovery code.':
    'J’ai noté ou enregistré mon code de récupération.',
  'Sync is not set up for this account yet.':
    'La synchronisation n’est pas encore configurée pour ce compte.',
  'Unlock sync on this device': 'Déverrouiller la synchronisation sur cet appareil',
  'Signed in as {email}.': 'Connecté en tant que {email}.',
  'Signed in.': 'Connecté.',
  'Enter the sync passphrase you chose on your first device.':
    'Saisis la phrase secrète de synchronisation choisie sur ton premier appareil.',
  'Use the recovery code instead': 'Utiliser plutôt le code de récupération',
  'Unlocking…': 'Déverrouillage…',
  Unlock: 'Déverrouiller',
  'Sync is on for {email}.': 'La synchronisation est activée pour {email}.',
  'Sync is on.': 'La synchronisation est activée.',
  'Syncing…': 'Synchronisation…',
  'Not synced yet.': 'Pas encore synchronisé.',
  'Last attempt failed: {error}': 'La dernière tentative a échoué : {error}',
  'Last synced {date}.': 'Dernière synchronisation le {date}.',
  'Sync now': 'Synchroniser maintenant',
  'Sync automatically while OpenTiles is open':
    'Synchroniser automatiquement tant qu’OpenTiles est ouvert',
  'Add a passkey for faster sign-in': 'Ajouter une clé d’accès pour se connecter plus vite',
  'Passkey added.': 'Clé d’accès ajoutée.',
  'Sign out on this device': 'Se déconnecter sur cet appareil',
  'Delete sync account': 'Supprimer le compte de synchronisation',
  'This deletes your account and every encrypted copy on the server, at once. Your library on this device stays. Type “{word}” to confirm.':
    'Cela supprime immédiatement ton compte et toutes les copies chiffrées sur le serveur. Ta bibliothèque sur cet appareil reste. Saisis « {word} » pour confirmer.',
  delete: 'supprimer',
  Confirm: 'Confirmer',
  'Delete account and server data': 'Supprimer le compte et les données du serveur',
  'This copy of OpenTiles has no sync service.':
    'Cette copie d’OpenTiles n’a pas de service de synchronisation.',
  'Signing in…': 'Connexion…',
  'Back to Settings': 'Retour aux réglages',
  // Detector Lab
  'Listening for 8 clicks… keep the room quiet.': 'Écoute de 8 clics… garde la pièce silencieuse.',
  'No clicks were heard. Turn the volume up and try again.':
    'Aucun clic n’a été entendu. Monte le volume et réessaie.',
  'Speaker → microphone → detector onset: median {ms} ms over {n}/8 clicks (output + input latency).':
    'Haut-parleur → micro → attaque détectée : médiane de {ms} ms sur {n}/8 clics (latence de sortie + d’entrée).',
  'Running…': 'En cours…',
  '{perHop} ms per 5.3 ms hop on average ({ms} ms for {seconds} s of audio, {events} events). Target ≤ 2 ms on an older iPad.':
    '{perHop} ms en moyenne par pas de 5,3 ms ({ms} ms pour {seconds} s d’audio, {events} événements). Objectif : ≤ 2 ms sur un iPad ancien.',
  'Try the microphone note recognition on a real piano: tell it which notes you are about to play, play them (or something else) and watch what it decides. Everything runs on this device.':
    'Essaie la reconnaissance des notes par le micro sur un vrai piano : indique-lui les notes que tu vas jouer, joue-les (ou autre chose) et regarde ce qu’elle décide. Tout se passe sur cet appareil.',
  '1. Microphone': '1. Micro',
  'Tuned for': 'Réglé pour',
  'Wait mode leans towards accepting, so a right note never holds you up.':
    'Le mode Attente penche vers l’acceptation, pour qu’une note juste ne te bloque jamais.',
  'Play along leans towards precision, so a wrong note never scores.':
    'Le mode Jouer avec penche vers la précision, pour qu’une fausse note ne compte jamais.',
  '2. The notes you will play': '2. Les notes que tu vas jouer',
  'Note names with their octave, such as C4 for middle C; several at once for a chord.':
    'Des noms de notes avec leur octave, comme C4 pour le do central ; plusieurs à la fois pour un accord.',
  Examples: 'Exemples',
  'Start the microphone first.': 'Démarre d’abord le micro.',
  'Listening for {notes} (set {n})': 'Écoute de {notes} (série {n})',
  'Set the notes to start listening.': 'Définis les notes pour commencer l’écoute.',
  '3. Sensitivity': '3. Sensibilité',
  'Each slider is a score from 0 to 1 that a note must reach. The starting values suit the mode above; changes last until you leave this page.':
    'Chaque curseur est un score de 0 à 1 qu’une note doit atteindre. Les valeurs de départ conviennent au mode ci-dessus ; les changements durent jusqu’à ce que tu quittes cette page.',
  'Accept a played note': 'Accepter une note jouée',
  'Lower accepts an expected note more readily; higher needs it clearer. (accept)':
    'Plus bas accepte plus facilement une note attendue ; plus haut l’exige plus nette. (accept)',
  'Call a note wrong': 'Déclarer une note fausse',
  'How clear a note you were not asked for must be before it counts as wrong. (wrong)':
    'À quel point une note non demandée doit être nette avant de compter comme fausse. (wrong)',
  'Wrong-note margin': 'Marge des fausses notes',
  'How much stronger a neighbouring wrong note must sound than the expected one. (wrongMargin)':
    'De combien une fausse note voisine doit sonner plus fort que la note attendue. (wrongMargin)',
  'The octave below': 'L’octave inférieure',
  'How clearly the note an octave lower must sound before it counts as played instead of the expected one. (octaveBelow)':
    'À quel point la note une octave plus bas doit sonner nettement avant de compter comme jouée à la place de la note attendue. (octaveBelow)',
  'Back to the starting values': 'Revenir aux valeurs de départ',
  'Room noise': 'Bruit de la pièce',
  'Two seconds of quiet, so the detector knows what to ignore.':
    'Deux secondes de silence, pour que le détecteur sache quoi ignorer.',
  Tuning: 'Accord',
  'After a few notes have been accepted: how far this piano is from A = 440 Hz.':
    'Après quelques notes acceptées : l’écart de ce piano par rapport au la = 440 Hz.',
  '4. What it decided': '4. Ses décisions',
  '5. Test recordings and timing': '5. Enregistrements de test et mesures de temps',
  'Records exactly what the detector hears, as a WAV file saved to this device, for the test set. Only record public-domain or your own music.':
    'Enregistre exactement ce que le détecteur entend, dans un fichier WAV sur cet appareil, pour le jeu de test. N’enregistre que de la musique du domaine public ou la tienne.',
  'Stop microphone': 'Arrêter le micro',
  'Start microphone': 'Démarrer le micro',
  'Wait mode': 'Mode Attente',
  'Input level': 'Niveau d’entrée',
  '{rate} Hz · base latency {ms} ms': '{rate} Hz · latence de base {ms} ms',
  'Expected notes': 'Notes attendues',
  Set: 'Définir',
  'Measure room noise (2 s)': 'Mesurer le bruit de la pièce (2 s)',
  'noise {db} dB per bin': 'bruit {db} dB par bande',
  'Estimate tuning': 'Estimer l’accord',
  '{cents} cents from A = 440 Hz': '{cents} cents par rapport au la = 440 Hz',
  Apply: 'Appliquer',
  '{accepted} accepted · {rejected} rejected · {wrong} wrong notes · {onsets} onsets':
    '{accepted} acceptées · {rejected} rejetées · {wrong} fausses notes · {onsets} attaques',
  'decision {ms} ms after onset (median)': 'décision {ms} ms après l’attaque (médiane)',
  'Nothing yet.': 'Rien pour l’instant.',
  Clear: 'Effacer',
  'Stop recording': 'Arrêter l’enregistrement',
  Record: 'Enregistrer',
  'Save {name}': 'Enregistrer {name}',
  'Latency test (speaker clicks)': 'Test de latence (clics du haut-parleur)',
  'Benchmark detector speed': 'Mesurer la vitesse du détecteur',
  // Document
  'OpenTiles — free piano practice': 'OpenTiles — s’entraîner au piano gratuitement',
  // MIDI help
  'MIDI keyboards only work on a secure page. Open OpenTiles over https, or as localhost on this computer.':
    'Les claviers MIDI ne fonctionnent que sur une page sécurisée. Ouvre OpenTiles en https, ou en localhost sur cet ordinateur.',
  'This browser cannot connect to MIDI keyboards. Use Chrome, Edge or Firefox, or the microphone.':
    'Ce navigateur ne peut pas se connecter aux claviers MIDI. Utilise Chrome, Edge ou Firefox, ou le micro.',
  'The browser did not allow MIDI for this site. Click the icon at the left of the address bar, allow MIDI devices (Chrome lists them under Site settings), then press Connect again.':
    'Le navigateur n’a pas autorisé le MIDI pour ce site. Clique sur l’icône à gauche de la barre d’adresse, autorise les appareils MIDI (Chrome les liste dans Paramètres des sites), puis appuie à nouveau sur Connecter.',
  'Your browser is asking whether this site may use MIDI devices. Choose Allow in the box by the address bar. If you closed it, press Connect again, or click the icon at the left of the address bar and allow MIDI devices.':
    'Ton navigateur demande si ce site peut utiliser des appareils MIDI. Choisis Autoriser dans la fenêtre près de la barre d’adresse. Si tu l’as fermée, appuie à nouveau sur Connecter ou clique sur l’icône à gauche de la barre d’adresse et autorise les appareils MIDI.',
  'Firefox is asking whether this site may use MIDI devices (on a website it offers a small “site permission” add-on). Accept it in the box by the address bar. If you don’t see the box, click the icon at the left of the address bar.':
    'Firefox demande si ce site peut utiliser des appareils MIDI (sur un site web, il propose un petit module « d’autorisation de site »). Accepte-le dans la fenêtre près de la barre d’adresse. Si tu ne vois pas la fenêtre, clique sur l’icône à gauche de la barre d’adresse.',
  'Waiting for the browser…': 'En attente du navigateur…',
  'MIDI keyboard': 'Clavier MIDI',
  'Plug in your keyboard and switch it on; it appears here by itself.':
    'Branche ton clavier et allume-le ; il apparaît ici tout seul.',
  // MIDI help (iPad and Safari)
  'Web pages on iPad and iPhone cannot read MIDI keyboards: Safari and every other browser there use Apple’s WebKit engine, which has no Web MIDI. App Store apps such as Flowkey use Apple’s CoreMIDI instead, and so does the OpenTiles iPad app. In the browser, use the microphone: it listens to your piano. Many digital pianos also work as a USB audio interface: plugged in, they play the iPad’s sound, the app’s notes included, through their own speakers.':
    'Les pages web sur iPad et iPhone ne peuvent pas lire les claviers MIDI : Safari et tous les autres navigateurs y utilisent le moteur WebKit d’Apple, qui n’a pas Web MIDI. Les apps de l’App Store comme Flowkey utilisent à la place CoreMIDI d’Apple, tout comme l’app OpenTiles pour iPad. Dans le navigateur, utilise le micro : il écoute ton piano. Beaucoup de pianos numériques servent aussi d’interface audio USB : une fois branchés, ils jouent le son de l’iPad, notes de l’app comprises, sur leurs propres haut-parleurs.',
  'Safari cannot read MIDI keyboards: its WebKit engine has no Web MIDI (native apps use Apple’s CoreMIDI instead). Open OpenTiles in Chrome, Edge or Firefox on this Mac, or use the microphone.':
    'Safari ne peut pas lire les claviers MIDI : son moteur WebKit n’a pas Web MIDI (les apps natives utilisent à la place CoreMIDI d’Apple). Ouvre OpenTiles dans Chrome, Edge ou Firefox sur ce Mac, ou utilise le micro.',
  // MIDI keyboard settings
  'Firefox did not give this page access to MIDI. Firefox only sees keyboards that were connected and switched on when it started: connect the keyboard, quit Firefox completely and open it again, then click “Connect MIDI keyboard” and allow access. On a website (not localhost) Firefox also asks to add a small “site permission” add-on: accept it. If you declined before, allow MIDI again under Settings → Privacy & Security → Permissions.':
    'Firefox n’a pas donné à cette page l’accès au MIDI. Firefox ne voit que les claviers branchés et allumés à son démarrage : branche le clavier, quitte complètement Firefox et rouvre-le, puis clique sur « Connecter un clavier MIDI » et autorise l’accès. Sur un site web (pas en localhost), Firefox demande aussi d’ajouter un petit module « d’autorisation de site » : accepte-le. Si tu as refusé auparavant, autorise à nouveau le MIDI dans Paramètres → Vie privée et sécurité → Permissions.',
  'Firefox found no MIDI keyboard. It only sees keyboards that were connected and switched on when it started: quit Firefox completely, check the keyboard is on, and open Firefox again.':
    'Firefox n’a trouvé aucun clavier MIDI. Il ne voit que les claviers branchés et allumés à son démarrage : quitte complètement Firefox, vérifie que le clavier est allumé et rouvre Firefox.',
  'No MIDI keyboard found. Connect it and switch it on; it appears here by itself.':
    'Aucun clavier MIDI trouvé. Branche-le et allume-le ; il apparaît ici tout seul.',
  'App’s notes play on': 'Les notes de l’app jouent sur',
  'This device': 'Cet appareil',
  'My keyboard': 'Mon clavier',
  Automatic: 'Automatique',
  'the keyboard when it is connected': 'le clavier quand il est branché',
  'Automatic: the keyboard when it is connected': 'Automatique : le clavier quand il est branché',
  'Play my MIDI keys on this device': 'Jouer mes touches MIDI sur cet appareil',
  'The notes you play on the keyboard also sound from this computer or tablet: for a keyboard without speakers, or to listen in headphones on this device. Turn the keyboard’s own volume down if you hear both.':
    'Les notes que tu joues sur le clavier sonnent aussi sur cet ordinateur ou cette tablette : pour un clavier sans haut-parleurs, ou pour écouter au casque sur cet appareil. Baisse le volume du clavier si tu entends les deux.',
  'Listen mode, the other hand, listening back and the Player; also under “Plays on”. “Automatic” plays them with the keyboard’s own sound whenever it is connected, and on this device otherwise; the metronome stays on this device.':
    'Le mode Écoute, l’autre main, la réécoute et le Lecteur ; aussi sous « Joue sur ». « Automatique » les joue avec le son du clavier dès qu’il est branché, et sur cet appareil sinon ; le métronome reste sur cet appareil.',
  'This keyboard sends the app’s notes back (MIDI thru). OpenTiles ignores those copies, so they don’t count as yours.':
    'Ce clavier renvoie les notes de l’app (MIDI thru). OpenTiles ignore ces copies, pour qu’elles ne comptent pas comme les tiennes.',
  // Touch (P6-11)
  'How the app plays': 'Comment l’app joue',
  Touch: 'Toucher',
  'For pieces whose file has no loudness of its own, such as the catalogue: natural brings out the melody and the strong beats, even plays every note alike. MIDI files keep their own.':
    'Pour les morceaux dont le fichier n’a pas de nuances propres, comme ceux du catalogue : « naturel » fait ressortir la mélodie et les temps forts, « égal » joue toutes les notes de la même façon. Les fichiers MIDI gardent les leurs.',
  Natural: 'Naturel',
  Even: 'Égal',
  // The iPad app (P6-12)
  'Bluetooth MIDI keyboard': 'Clavier MIDI Bluetooth',
  'On the iPad, a Bluetooth MIDI keyboard is paired here, not in the iPad’s own Bluetooth settings. Once paired it works like a keyboard plugged in by USB.':
    'Sur l’iPad, un clavier MIDI Bluetooth s’associe ici, et non dans les réglages Bluetooth de l’iPad. Une fois associé, il fonctionne comme un clavier branché en USB.',
  'Pair a Bluetooth MIDI keyboard': 'Associer un clavier MIDI Bluetooth',
  // The Player (P6-06, P6-07)
  Player: 'Lecteur',
  Playback: 'Commandes de lecture',
  Shuffle: 'Lecture aléatoire',
  'Previous piece': 'Morceau précédent',
  Pause: 'Pause',
  'Next piece': 'Morceau suivant',
  Repeat: 'Répéter',
  'Repeat this piece': 'Répéter ce morceau',
  'Your keyboard was disconnected.': 'Ton clavier a été déconnecté.',
  'Play on this device': 'Jouer sur cet appareil',
  'This piece could not be loaded.': 'Ce morceau n’a pas pu être chargé.',
  'Stopped while you practise.': 'En pause pendant que tu t’entraînes.',
  'Open the Player': 'Ouvrir le Lecteur',
  'Now playing': 'En cours de lecture',
  'Everything you can play, the catalogue and your library, played on this device or your keyboard.':
    'Tout ce que tu peux jouer, le catalogue et ta bibliothèque, joué sur cet appareil ou sur ton clavier.',
  'All music': 'Toute la musique',
  'Search all music': 'Rechercher dans toute la musique',
  Show: 'Afficher',
  All: 'Tout',
  Catalogue: 'Catalogue',
  'Sort by': 'Trier par',
  Composer: 'Compositeur',
  'Recently added': 'Ajoutés récemment',
  'Recently played': 'Joués récemment',
  Length: 'Durée',
  'Nothing matches.': 'Aucun résultat.',
  'Import a piece': 'Importer un morceau',
  'Up next': 'À suivre',
  'Nothing more to play.': 'Plus rien à jouer.',
  'Move {title}': 'Déplacer {title}',
  'Drag, or use ↑ and ↓': 'Fais glisser, ou utilise ↑ et ↓',
  'Play now': 'Jouer maintenant',
  'Remove {title} from Up next': 'Retirer {title} de « À suivre »',
  '{title}: place {n} in Up next': '{title} : position {n} dans « À suivre »',
  // The music room and the programme (P6-06, player-piano.md)
  'Let it play': 'Laisser jouer',
  'Play all': 'Tout jouer',
  Traditional: 'Traditionnel',
  'Other pieces': 'Autres morceaux',
  'Show hands': 'Montrer les mains',
  'Play expressively': 'Jouer avec expression',
  'Practise this': 'Travailler ce morceau',
  'Listen in the Player': 'Écouter dans le Lecteur',
  'Listen to {title} in the Player': 'Écouter {title} dans le Lecteur',
  'Shape each phrase, and use the sustain pedal where the piece has none':
    'Façonner chaque phrase et utiliser la pédale de sustain là où le morceau n’en indique pas',
  'Playback options': 'Options de lecture',
  'HDR highlights': 'Reflets HDR',
  'Play on your piano': 'Jouer sur ton piano',
  'Music stand view': 'Vue pupitre',
  'Leave the music stand view': 'Quitter la vue pupitre',
  'Next: {title}': 'Ensuite : {title}',
  'Open the music room': 'Ouvrir le salon de musique',
  '{at} of {total}': '{at} sur {total}',
  Position: 'Position',
  // Plays on (P6-01)
  'Plays on': 'Joue sur',
  Connect: 'Connecter',
  'The app’s notes play on {name}': 'Les notes de l’app sont jouées sur {name}',
  'The app’s notes play on this device': 'Les notes de l’app sont jouées sur cet appareil',
  'Your keyboard’s MIDI output': 'La sortie MIDI de ton clavier',
  'The metronome and count-in stay on this device.':
    'Le métronome et le décompte restent sur cet appareil.',
  'This browser cannot play on a MIDI keyboard, so the app’s notes play on this device.':
    'Ce navigateur ne peut pas jouer sur un clavier MIDI, donc les notes de l’app sont jouées sur cet appareil.',
  'Your keyboard isn’t connected, so the app’s notes play on this device.':
    'Ton clavier n’est pas connecté, donc les notes de l’app sont jouées sur cet appareil.',
  'No MIDI keyboard is connected, so the app’s notes play on this device. Plug it in and switch it on; the notes move to it by themselves.':
    'Aucun clavier MIDI n’est connecté, donc les notes de l’app sont jouées sur cet appareil. Branche-le et allume-le ; les notes basculent dessus toutes seules.',
  'Your keyboard sends notes but offers no MIDI output here, so the app’s notes play on this device.':
    'Ton clavier envoie des notes mais ne propose pas de sortie MIDI ici, donc les notes de l’app sont jouées sur cet appareil.',
  'Choose which MIDI output is your keyboard under “Plays on”; until then the app’s notes play on this device.':
    'Choisis sous « Joue sur » quelle sortie MIDI est ton clavier ; d’ici là, les notes de l’app sont jouées sur cet appareil.',
  'Here the app’s notes play on this device. Many digital pianos also work as a USB audio interface: plugged into the iPad or iPhone, they play its sound, the app’s notes included, through their own speakers.':
    'Ici, les notes de l’app sont jouées sur cet appareil. Beaucoup de pianos numériques font aussi office d’interface audio USB : branchés à l’iPad ou à l’iPhone, ils diffusent son son, notes de l’app comprises, par leurs propres haut-parleurs.',
  'Here the app’s notes play on this device. To play them on a MIDI keyboard, open OpenTiles in Chrome, Edge or Firefox.':
    'Ici, les notes de l’app sont jouées sur cet appareil. Pour les jouer sur un clavier MIDI, ouvre OpenTiles dans Chrome, Edge ou Firefox.',
  'Here the app’s notes play on this device: this browser cannot reach MIDI keyboards.':
    'Ici, les notes de l’app sont jouées sur cet appareil : ce navigateur n’a pas accès aux claviers MIDI.',
  'Test your keyboard': 'Tester ton clavier',
  'Connect the keyboard and switch it on, then press Test and play a key. The note shows here, so you can see that this browser hears it.':
    'Connecte le clavier et allume-le, puis appuie sur Tester et joue une touche. La note s’affiche ici : tu vois ainsi que ce navigateur l’entend.',
  'Test again': 'Tester à nouveau',
  Test: 'Tester',
  'Play a test note on it': 'Y jouer une note de test',
  'Keyboards: {names}': 'Claviers : {names}',
  'none found': 'aucun trouvé',
  'Last note: {note}': 'Dernière note : {note}',
  'none yet — play a key': 'aucune pour l’instant — joue une touche',
  'Play the app’s notes on': 'Jouer les notes de l’app sur',
  'The connected keyboard': 'Le clavier connecté',
  'Overview of the piece': 'Vue d’ensemble du morceau',
  'Live stats': 'Statistiques en direct',
  perfect: 'parfait',
  good: 'bien',
  missed: 'manqué',
  wrong: 'faux',
  streak: 'série',
  'best {n}': 'record {n}',
  'Tap a bar to go there; drag along the strip to loop bars.':
    'Touche une mesure pour y aller ; fais glisser le long de la bande pour boucler des mesures.',
  'Bar {bar}: {n} mistakes': 'Mesure {bar} : {n} erreurs',
  'Loop starts at bar': 'La boucle commence à la mesure',
  'Loop ends at bar': 'La boucle finit à la mesure',
  'Sight-reading': 'Déchiffrage',
  'Bass clef': 'Clé de fa',
  'Both clefs': 'Les deux clés',
  'Treble clef': 'Clé de sol',
  'E♭ major': 'Mi♭ majeur',
  'B♭ major': 'Si♭ majeur',
  'F major': 'Fa majeur',
  'C major': 'Do majeur',
  'G major': 'Sol majeur',
  'D major': 'Ré majeur',
  'A major': 'La majeur',
  'Read each note from the staff and play it. Every drill is new, made on this device. The falling notes stay hidden, and so do the keys to press unless you ask for them.':
    'Lis chaque note sur la portée et joue-la. Chaque exercice est nouveau, créé sur cet appareil. Les notes qui tombent restent cachées, tout comme les touches à jouer, sauf si tu demandes à les voir.',
  'Your drill': 'Ton exercice',
  Clef: 'Clé',
  Key: 'Tonalité',
  Notes: 'Notes',
  'How far from middle C the notes go.': 'Jusqu’où les notes s’éloignent du do central.',
  'Around middle C': 'Autour du do central',
  'The whole staff': 'Toute la portée',
  'With ledger lines': 'Avec lignes supplémentaires',
  Drill: 'Exercice',
  'Single notes jump anywhere; phrases move mostly by step, like a tune.':
    'Les notes isolées sautent n’importe où ; les phrases avancent surtout par degrés conjoints, comme une mélodie.',
  'Single notes': 'Notes isolées',
  'Short phrases': 'Phrases courtes',
  Accidentals: 'Altérations',
  'Sharps, flats and naturals outside the key. Each one holds to the end of its bar.':
    'Dièses, bémols et bécarres hors de la tonalité. Chacun vaut jusqu’à la fin de sa mesure.',
  'Only the key’s': 'Seulement celles de la tonalité',
  'A few': 'Quelques-unes',
  Many: 'Beaucoup',
  Rhythm: 'Rythme',
  'Crotchets are read at your own pace. Rhythms are played along at a tempo, after a count-in, and judged on time.':
    'Les noires se lisent à ton allure. Les rythmes se jouent à un tempo donné, après un décompte, et c’est la précision du temps qui compte.',
  'Crotchets, at your pace': 'Noires, à ton allure',
  'Minims and semibreves': 'Blanches et rondes',
  'With quavers': 'Avec des croches',
  'With dotted notes and ties': 'Avec des notes pointées et des liaisons',
  '{bpm} beats a minute': '{bpm} battements par minute',
  'Note names under the notes': 'Nom des notes sous les notes',
  'Written as Settings → How note names are written says.':
    'Écrits comme indiqué dans Réglages → Écriture des noms de notes.',
  'Show the key to press': 'Montrer la touche à jouer',
  'A first step: the key lights up, as in the other pieces.':
    'Pour commencer : la touche s’allume, comme dans les autres morceaux.',
  Endless: 'Sans fin',
  'The next drill starts as soon as one ends.':
    'L’exercice suivant commence dès que le précédent se termine.',
  'Start a drill': 'Commencer un exercice',
  '{n} notes a minute': '{n} notes par minute',
  '{percent} % at the first try': '{percent} % du premier coup',
  'Next drill': 'Exercice suivant',
  'Change the drill': 'Modifier l’exercice',
  'The next drill starts in a moment.': 'L’exercice suivant commence dans un instant.',
  // Sheet-music PDFs kept with a piece (P5-15, ADR 0018).
  'A PDF (.pdf) is kept as the sheet music of a piece: pick it together with the MIDI or score file of the same name, or add it to a piece later. OpenTiles shows your PDF but does not read notes from it, so a PDF on its own can be read but not practised.':
    'Un PDF (.pdf) est gardé comme partition d’un morceau : choisis-le avec le fichier MIDI ou de partition du même nom, ou ajoute-le plus tard à un morceau. OpenTiles affiche ton PDF mais n’en lit pas les notes : un PDF seul peut donc être lu, mais pas travaillé.',
  'Is this PDF the sheet music of this piece?': 'Ce PDF est-il la partition de ce morceau ?',
  'The names differ: “{notes}” and “{sheet}”.':
    'Les noms sont différents : « {notes} » et « {sheet} ».',
  'Yes, one piece': 'Oui, un seul morceau',
  'No, two pieces': 'Non, deux morceaux',
  'Sheet only — add the MIDI file to practise':
    'Partition seule — ajoute le fichier MIDI pour t’entraîner',
  Open: 'Ouvrir',
  'Replace sheet music': 'Remplacer la partition',
  Replace: 'Remplacer',
  'Remove sheet music': 'Retirer la partition',
  Remove: 'Retirer',
  'Remove the sheet music from “{title}”?': 'Retirer la partition de « {title} » ?',
  'Add sheet music (PDF)': 'Ajouter une partition (PDF)',
  'Sheet music: {name}': 'Partition : {name}',
  'Leave out the sheet music': 'Ne pas garder la partition',
  'Piece {n} of {total}': 'Morceau {n} sur {total}',
  'This PDF has no notes OpenTiles can follow. You can read it now, and practise it once you add the MIDI or score file of the same piece.':
    'Ce PDF ne contient pas de notes qu’OpenTiles peut suivre. Tu peux le lire dès maintenant, et le travailler une fois que tu auras ajouté le fichier MIDI ou de partition du même morceau.',
  'Choose a MIDI or score file. A recording cannot be paired with sheet music.':
    'Choisis un fichier MIDI ou de partition. Un enregistrement ne peut pas être associé à une partition.',
  'Add the MIDI or score file': 'Ajouter le fichier MIDI ou de partition',
  'This PDF is too large ({size} MB). The limit is {limit} MB.':
    'Ce PDF est trop volumineux ({size} Mo). La limite est de {limit} Mo.',
  '“{name}” is not a PDF file, so it cannot be kept as sheet music.':
    '« {name} » n’est pas un fichier PDF et ne peut donc pas être gardé comme partition.',
  'sheet music added to {n} of them': 'partition ajoutée à {n} d’entre eux',
  // Updating a library piece from a newer file or its own file read again (P5-13).
  Update: 'Mettre à jour',
  'Update the notes of {title}': 'Mettre à jour les notes de {title}',
  'Update “{title}”': 'Mettre à jour « {title} »',
  'Read the file it was imported from again with today’s OpenTiles, which may read more from it, or choose a newer MIDI or score file of the piece, such as one you corrected in your notation program.':
    'Relis le fichier dont il a été importé avec l’OpenTiles d’aujourd’hui, qui peut en lire davantage, ou choisis un fichier MIDI ou de partition plus récent du morceau, par exemple un fichier que tu as corrigé dans ton logiciel de notation.',
  'Choose a newer MIDI or score file of the piece, such as one you corrected in your notation program.':
    'Choisis un fichier MIDI ou de partition plus récent du morceau, par exemple un fichier que tu as corrigé dans ton logiciel de notation.',
  'Its progress, tags and sheet music stay, and you can check the notes before anything changes.':
    'Sa progression, ses étiquettes et sa partition restent, et tu peux vérifier les notes avant que quoi que ce soit ne change.',
  'Read the kept file again': 'Relire le fichier gardé',
  'Choose a newer file…': 'Choisir un fichier plus récent…',
  'This updates “{title}” in your library. Its progress, tags and sheet music stay.':
    'Cela met à jour « {title} » dans ta bibliothèque. Sa progression, ses étiquettes et sa partition restent.',
  'This updates “{title}” in your library. Its progress and tags stay.':
    'Cela met à jour « {title} » dans ta bibliothèque. Sa progression et ses étiquettes restent.',
  'This updates “{title}” in your library. Its progress and tags stay; the PDF you picked replaces its sheet music.':
    'Cela met à jour « {title} » dans ta bibliothèque. Sa progression et ses étiquettes restent ; le PDF que tu as choisi remplace sa partition.',
  'The bars you chose to keep before (bars {from} to {to}) may not be the same bars in this file, so every bar is kept. You can choose them again below.':
    'Les mesures que tu avais gardées (mesures {from} à {to}) ne sont peut-être pas les mêmes dans ce fichier, donc toutes les mesures sont gardées. Tu peux les choisir à nouveau ci-dessous.',
  'Update the piece': 'Mettre à jour le morceau',
  '“{title}” in your library was imported from a file of this name.':
    '« {title} » dans ta bibliothèque a été importé depuis un fichier de ce nom.',
  'Update that piece': 'Mettre à jour ce morceau',
  'Add as a new piece': 'Ajouter comme nouveau morceau',

  // Chord drills (P7-04 to P7-12).
  Drills: 'Exercices',
  'C, F and G major; A, D and E minor': 'Do, Fa et Sol majeur ; la, ré et mi mineur',
  'Major and minor on every white key': 'Majeur et mineur sur chaque touche blanche',
  'All twelve roots': 'Les douze fondamentales',
  'First and second inversions': 'Premier et deuxième renversements',
  'Diminished, augmented and suspended': 'Diminués, augmentés et suspendus',
  'Seventh chords': 'Accords de septième',
  'Seventh inversions, add9 and sixths': 'Renversements de septième, add9 et sixtes',
  'The left hand plays root and fifth': 'La main gauche joue fondamentale et quinte',
  'My own set': 'Ma sélection',
  Major: 'Majeur',
  Minor: 'Mineur',
  Diminished: 'Diminué',
  Augmented: 'Augmenté',
  'Suspended second (sus2)': 'Seconde suspendue (sus2)',
  'Suspended fourth (sus4)': 'Quarte suspendue (sus4)',
  'Major seventh (maj7)': 'Septième majeure (maj7)',
  'Dominant seventh (7)': 'Septième de dominante (7)',
  'Minor seventh (m7)': 'Septième mineure (m7)',
  'Half-diminished (m7♭5)': 'Demi-diminué (m7♭5)',
  'Diminished seventh (dim7)': 'Septième diminuée (dim7)',
  'Added ninth (add9)': 'Neuvième ajoutée (add9)',
  'Sixth (6)': 'Sixte (6)',
  'Minor sixth (m6)': 'Mineur sixte (m6)',
  'a note missing': 'une note manquante',
  'a note not in the chord': 'une note hors de l’accord',
  'the wrong third or fifth': 'la mauvaise tierce ou quinte',
  'the wrong inversion': 'le mauvais renversement',
  Chords: 'Accords',
  'Level {n}: {name}': 'Niveau {n} : {name}',
  'All drills': 'Tous les exercices',
  'Find each chord and press all its notes together. Every drill is new, made on this device. Your results stay here.':
    'Trouve chaque accord et appuie sur toutes ses notes ensemble. Chaque exercice est nouveau, créé sur cet appareil. Tes résultats restent ici.',
  'Your chords': 'Tes accords',
  Level: 'Niveau',
  'Each level adds to the ones before it.': 'Chaque niveau s’ajoute aux précédents.',
  Roots: 'Fondamentales',
  Inversions: 'Renversements',
  'Triads and seventh chords also come with another note at the bottom.':
    'Les accords parfaits et de septième viennent aussi avec une autre note à la basse.',
  'Left hand': 'Main gauche',
  'Both hands': 'Les deux mains',
  'Left hand plays': 'La main gauche joue',
  'The root': 'La fondamentale',
  'Root and fifth': 'Fondamentale et quinte',
  'The chord, lower': 'L’accord, plus grave',
  'The left hand plays the root and fifth under each chord.':
    'La main gauche joue la fondamentale et la quinte sous chaque accord.',
  'The left hand plays the root under each chord.':
    'La main gauche joue la fondamentale sous chaque accord.',
  'Sheet, no help': 'Partition, sans aide',
  'Falling keys': 'Touches qui tombent',
  'Chord names': 'Noms d’accords',
  'Only the name is shown; the notes appear once you have played them.':
    'Seul le nom est affiché ; les notes apparaissent une fois que tu les as jouées.',
  Shown: 'Affichés',
  Hidden: 'Cachés',
  'Name only': 'Nom seulement',
  'A first step: the keys light up, as in the other pieces.':
    'Pour commencer : les touches s’allument, comme dans les autres morceaux.',
  'Keys lit': 'Touches allumées',
  'How much the keyboard shows as the chord arrives.':
    'Ce que le clavier montre quand l’accord arrive.',
  'As the level says': 'Selon le niveau',
  'Every key of the chord': 'Toutes les touches de l’accord',
  'The root only': 'La fondamentale seulement',
  Pace: 'Rythme',
  'The next chord comes when the last one is right.':
    'L’accord suivant arrive quand le précédent est juste.',
  'A chord every bar of four beats, after a count-in.':
    'Un accord par mesure à quatre temps, après un décompte.',
  'Wait for me': 'M’attendre',
  'At a tempo': 'En mesure',
  'Beats a minute': 'Battements par minute',
  '60 is a chord every four seconds.': '60, c’est un accord toutes les quatre secondes.',
  'Speed up as I improve': 'Accélérer quand je progresse',
  'Five beats a minute faster after three rounds with 90 % right at the first try; slower after a round under 60 %.':
    'Cinq battements par minute de plus après trois séries à 90 % de réussite du premier coup ; plus lent après une série sous 60 %.',
  'Strict chords': 'Accords stricts',
  'All notes of a chord within 60 ms instead of 120 ms.':
    'Toutes les notes d’un accord en moins de 60 ms au lieu de 120 ms.',
  'Chords a round': 'Accords par série',
  'The next round starts as soon as one ends.':
    'La série suivante commence dès que la précédente se termine.',
  'Keep the hand close': 'Garder la main proche',
  'Each chord comes in the inversion nearest the last one, as when playing a song.':
    'Chaque accord arrive dans le renversement le plus proche du précédent, comme quand on joue une chanson.',
  'Practise my weak chords': 'Travailler mes accords faibles',
  'More often: {chords}.': 'Plus souvent : {chords}.',
  '{chord} {percent} %': '{chord} {percent} %',
  'Chords under 80 % right at the first try come more often, once you have played a few rounds.':
    'Les accords réussis du premier coup moins de 80 % du temps reviennent plus souvent, une fois que tu as joué quelques séries.',
  'Start chords': 'Commencer les accords',
  'Short exercises made on this device, new every time. Choose what to practise.':
    'De courts exercices créés sur cet appareil, nouveaux à chaque fois. Choisis ce que tu veux travailler.',
  'Read single notes or short phrases from the staff.':
    'Lis des notes isolées ou de courtes phrases sur la portée.',
  'Random chords to find and press, on the sheet or as falling keys.':
    'Des accords au hasard à trouver et à jouer, sur la partition ou en touches qui tombent.',
  'Chord {step}/{count}': 'Accord {step}/{count}',
  '{n} of {count} at the first try': '{n} sur {count} du premier coup',
  'Shows the chord on the sheet; it counts as a miss.':
    'Affiche l’accord sur la partition ; il compte comme raté.',
  'Show me': 'Montre-moi',
  'Four-note chords work best with a MIDI keyboard or the on-screen keys.':
    'Les accords de quatre notes fonctionnent mieux avec un clavier MIDI ou les touches à l’écran.',
  'first try': 'premier coup',
  '{n} chords a minute': '{n} accords par minute',
  '{n} of {count} chords together and on time': '{n} accords sur {count} ensemble et en mesure',
  'Your last rounds: {percent} % at the first try':
    'Tes dernières séries : {percent} % du premier coup',
  '{cause}, {n}×': '{cause}, {n}×',
  'Next round: {bpm} beats a minute, a step faster.':
    'Série suivante : {bpm} battements par minute, un cran plus vite.',
  'Next round: {bpm} beats a minute, a step slower.':
    'Série suivante : {bpm} battements par minute, un cran plus lent.',
  'Next round': 'Série suivante',
  'Change the chords': 'Modifier les accords',
  'The next round starts in a moment.': 'La série suivante commence dans un instant.',

  // Scale drills (P7-19 to P7-21)
  Scales: 'Gammes',
  'Scales in every key with their fingering, from the sheet or from memory.':
    'Des gammes dans toutes les tonalités avec leur doigté, sur partition ou de mémoire.',
  'Play each scale up and back down, with the fingers written over the notes. Every drill is new, made on this device. Your results stay here.':
    'Joue chaque gamme en montant puis en redescendant, avec les doigtés écrits au-dessus des notes. Chaque exercice est nouveau, créé sur cet appareil. Tes résultats restent ici.',
  'Your scales': 'Tes gammes',
  Keynotes: 'Toniques',
  'Note values': 'Valeurs de notes',
  '{tonic} major': '{tonic} majeur',
  '{tonic} natural minor': '{tonic} mineur naturel',
  '{tonic} harmonic minor': '{tonic} mineur harmonique',
  '{tonic} melodic minor': '{tonic} mineur mélodique',
  '{tonic} Dorian': '{tonic} dorien',
  '{tonic} Phrygian': '{tonic} phrygien',
  '{tonic} Lydian': '{tonic} lydien',
  '{tonic} Mixolydian': '{tonic} mixolydien',
  '{tonic} Locrian': '{tonic} locrien',
  '{tonic} major pentatonic': '{tonic} pentatonique majeure',
  '{tonic} minor pentatonic': '{tonic} pentatonique mineure',
  '{tonic} blues': '{tonic} blues',
  '{tonic} chromatic': '{tonic} chromatique',
  'C, G and F major; A minor': 'Do, Sol et Fa majeur ; la mineur',
  'Up to two sharps or flats, with harmonic minors':
    'Jusqu’à deux dièses ou bémols, avec les mineures harmoniques',
  'All twelve major scales': 'Les douze gammes majeures',
  'Every minor: natural, harmonic, melodic':
    'Toutes les mineures : naturelle, harmonique, mélodique',
  'Two octaves': 'Deux octaves',
  'Hands together': 'Mains ensemble',
  'Modes, pentatonics and blues': 'Modes, pentatoniques et blues',
  'Chromatic and contrary motion': 'Chromatique et mouvement contraire',
  'Natural minor': 'Mineur naturel',
  'Harmonic minor': 'Mineur harmonique',
  'Melodic minor': 'Mineur mélodique',
  Dorian: 'Dorien',
  Phrygian: 'Phrygien',
  Lydian: 'Lydien',
  Mixolydian: 'Mixolydien',
  Locrian: 'Locrien',
  'Major pentatonic': 'Pentatonique majeure',
  'Minor pentatonic': 'Pentatonique mineure',
  Blues: 'Blues',
  Chromatic: 'Chromatique',
  "the key's sharp or flat": 'le dièse ou bémol de la tonalité',
  'the wrong form of minor': 'la mauvaise forme de mineur',
  'a note skipped': 'une note sautée',
  'a wrong note': 'une fausse note',
  'hands not together': 'mains pas ensemble',
  'shown on request': 'affichée sur demande',
  'Very even': 'Très régulier',
  'Uneven where the thumb passes': 'Irrégulier au passage du pouce',
  'Uneven at the turn': 'Irrégulier au demi-tour',
  Uneven: 'Irrégulier',
  'Shows the scale on the sheet; it counts as a miss.':
    'Affiche la gamme sur la partition ; elle compte comme ratée.',
  'Hands together work best with a MIDI keyboard or the on-screen keys.':
    'Les mains ensemble fonctionnent mieux avec un clavier MIDI ou les touches à l’écran.',
  '{n} of {count} scales clean and on time': '{n} gammes sur {count} propres et en mesure',
  '{n} of {count} scales at the first try': '{n} gammes sur {count} du premier coup',
  'Change the scales': 'Modifier les gammes',
  'Both hands start on the same key and move apart, then come back.':
    'Les deux mains partent de la même touche, s’écartent, puis reviennent.',
  'Contrary motion': 'Mouvement contraire',
  Octaves: 'Octaves',
  'One octave': 'Une octave',
  'The name and the key signature; the notes appear once you have played them.':
    'Le nom et l’armure ; les notes apparaissent une fois que tu les as jouées.',
  'Name only, from memory': 'Nom seulement, de mémoire',
  'Show the fingers': 'Montrer les doigtés',
  'The finger for each note, as scale books write it.':
    'Le doigt pour chaque note, comme l’écrivent les recueils de gammes.',
  'How much the keyboard shows as each note arrives.':
    'Ce que le clavier montre quand chaque note arrive.',
  'Every note': 'Chaque note',
  'The keynote only': 'La tonique seulement',
  'The next note comes when the last one is right.':
    'La note suivante arrive quand la précédente est juste.',
  'One note a beat (or two, in quavers), after a count-in.':
    'Une note par temps (ou deux, en croches), après un décompte.',
  'Crotchets, one a beat': 'Noires, une par temps',
  'Quavers, two a beat': 'Croches, deux par temps',
  'Scales a round': 'Gammes par série',
  'Practise my weak scales': 'Travailler mes gammes faibles',
  'More often: {scales}.': 'Plus souvent : {scales}.',
  '{scale} {percent} %': '{scale} {percent} %',
  'Scales under 80 % right at the first try come more often, once you have played a few rounds.':
    'Les gammes réussies du premier coup moins de 80 % du temps reviennent plus souvent, une fois que tu as joué quelques séries.',
  'Start scales': 'Commencer les gammes',
  // Library preview and collections (P5-08).
  Preview: 'Aperçu',
  'Preview {title}': 'Aperçu de {title}',
  'The notes of {title}': 'Les notes de {title}',
  'Time signature': 'Chiffrage',
  Bars: 'Mesures',
  Range: 'Ambitus',
  'Sheet music': 'Partition PDF',
  Collections: 'Collections',
  'Your best': 'Ton meilleur score',
  '{percent} %, last practised on {date}': '{percent} %, dernière séance le {date}',
  'Not practised yet': 'Pas encore travaillé',
  '{note} major': '{note} majeur',
  '{note} minor': '{note} mineur',
  'All pieces': 'Tous les morceaux',
  'Rename collection': 'Renommer la collection',
  'Delete collection': 'Supprimer la collection',
  'Delete the collection “{name}”? Its pieces stay in your library.':
    'Supprimer la collection « {name} » ? Ses morceaux restent dans ta bibliothèque.',
  'Collection name': 'Nom de la collection',
  'Put “{title}” in a collection': 'Mettre « {title} » dans une collection',
  'In these collections': 'Dans ces collections',
  'New collection': 'Nouvelle collection',
  'For example: This week': 'Par exemple : Cette semaine',
  Add: 'Ajouter',
  'In {names}': 'Dans {names}',
  '{major} or {minor}': '{major} ou {minor}',
  'Collections for {title}': 'Collections pour {title}',
  'The collection could not be changed on this device.':
    'La collection n’a pas pu être modifiée sur cet appareil.',
};
