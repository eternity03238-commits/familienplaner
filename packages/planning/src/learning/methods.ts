/**
 * Methodenregister des Lerncoachs (docs/learning-coach/SPEC.md, „Ausführbare Methoden-Templates“).
 * Pure data, versioned. Every method has a source status: only `released` methods may be recommended;
 * `review` methods are complete but wait for the editorial check; `research-only` methods are listed in the handout
 * without a full explanation – they are never recommended and have no steps (no invented instructions).
 */
export const METHODS_VERSION = 1;

export type SourceStatus = "released" | "review" | "research-only";
export type GoalType = "remember" | "understand" | "apply" | "produce" | "plan" | "correct" | "focus";
export type MasterSkill = "structure" | "visualize" | "reduce" | "curiosity" | "connect";
export type MethodId =
  | "recall" | "spaced-review" | "flashcards" | "five-step-reading" | "mindmap" | "cluster" | "worked-example"
  | "self-explanation" | "keyword" | "loci" | "chain" | "body-list" | "learning-sheet" | "reverse-proofread"
  | "focus-anchor" | "project-plan" | "reflection" | "major-system" | "research-only";

export interface MethodStep { id: string; goal: string; action: string; done: string }
export interface LearningMethod {
  id: MethodId;
  title: string;
  /** One sentence for the child: what it is good for. */
  short: string;
  goals: GoalType[];
  skill: MasterSkill | null;
  minutes: number;
  material: string;
  steps: MethodStep[];
  /** How the result is checked (recall without notes, comparison …). */
  check: string;
  status: SourceStatus;
  /** Asset id in apps/web/public/learning-coach/<image>.webp (see docs/learning-coach/ASSETS.md). */
  image: string;
  alternatives: MethodId[];
}

const s = (id: string, goal: string, action: string, done: string): MethodStep => ({ id, goal, action, done });

export const METHODS: Record<MethodId, LearningMethod> = {
  recall: { id: "recall", title: "Abrufen", short: "Aus dem Kopf wiedergeben, dann vergleichen.", goals: ["remember", "understand"], skill: "connect", minutes: 10,
    material: "Dein Material, ein Blatt", status: "released", image: "recall", alternatives: ["flashcards", "self-explanation"],
    check: "Antwort ohne Vorlage, dann mit der Vorlage verglichen",
    steps: [s("look", "Kurz ansehen", "Sieh dir das Material zwei Minuten an.", "Du hast es einmal angesehen."),
      s("hide", "Weglegen", "Leg das Material weg oder dreh das Blatt um.", "Nichts liegt mehr offen."),
      s("answer", "Aus dem Kopf", "Schreib oder sag, was du noch weißt.", "Du hast es aufgeschrieben oder gesagt."),
      s("compare", "Vergleichen", "Vergleiche mit dem Material und markiere, was fehlt.", "Lücken sind markiert."),
      s("fix", "Verbessern", "Ergänze die Lücken mit einer anderen Farbe.", "Alles ist ergänzt.")] },
  "spaced-review": { id: "spaced-review", title: "Verteilt üben", short: "Mehrmals kurz statt einmal lang.", goals: ["remember"], skill: null, minutes: 5,
    material: "Fragen oder Karten", status: "released", image: "spaced-review", alternatives: ["flashcards", "recall"],
    check: "Selbsttest: richtig, unsicher oder falsch",
    steps: [s("test", "Selbsttest", "Beantworte deine Fragen ohne nachzusehen.", "Alle Fragen beantwortet."),
      s("rate", "Einordnen", "Sortiere: richtig, unsicher, falsch.", "Jede Frage ist eingeordnet."),
      s("next", "Nächstes Mal", "Wähle, wann du wiederholst.", "Ein Vorschlag ist bestätigt oder abgelehnt.")] },
  flashcards: { id: "flashcards", title: "Karteikarten", short: "Frage vorne, Antwort hinten – verdeckt abrufen.", goals: ["remember"], skill: "reduce", minutes: 15,
    material: "Karten oder Zettel", status: "released", image: "flashcards", alternatives: ["keyword", "recall"],
    check: "Verdeckter Abruf, gezählt: gewusst von gesamt",
    steps: [s("write", "Karten schreiben", "Schreib vorne eine klare Frage, hinten eine kurze Antwort.", "Karten sind geschrieben."),
      s("recall", "Verdeckt abrufen", "Lies die Frage und sag die Antwort, bevor du umdrehst.", "Jede Karte einmal versucht."),
      s("sort", "Sortieren", "Lege gewusste und noch nicht gewusste Karten getrennt.", "Zwei Stapel liegen da."),
      s("again", "Nochmal", "Übe nur den zweiten Stapel noch einmal.", "Der zweite Stapel ist kleiner geworden.")] },
  "five-step-reading": { id: "five-step-reading", title: "Textdetektiv", short: "In fünf Schritten einen Sachtext verstehen.", goals: ["understand"], skill: "curiosity", minutes: 20,
    material: "Der Text", status: "released", image: "reading", alternatives: ["self-explanation", "mindmap"],
    check: "Fragen ohne Vorlage beantwortet und am Text geprüft",
    steps: [s("overview", "Überblick", "Lies nur Überschrift, Bilder und fett Gedrucktes.", "Du weißt, worum es ungefähr geht."),
      s("questions", "Zwei Fragen", "Schreib zwei Fragen auf, die der Text beantworten könnte.", "Zwei Fragen stehen da."),
      s("read", "Gezielt lesen", "Lies den Text und markiere die Stelle, die eine Frage beantwortet.", "Eine Stelle ist markiert."),
      s("explain", "Aus dem Kopf", "Erkläre die Idee ohne in den Text zu schauen.", "Du hast es in eigenen Worten erklärt."),
      s("check", "Prüfen", "Vergleiche deine Erklärung mit dem Text.", "Du weißt, ob alles stimmt.")] },
  mindmap: { id: "mindmap", title: "Mindmap", short: "Das Thema in die Mitte, Äste für die Teile.", goals: ["understand", "produce", "plan"], skill: "structure", minutes: 15,
    material: "Blatt quer oder die Liste hier", status: "released", image: "mindmap", alternatives: ["cluster", "learning-sheet"],
    check: "Thema ohne Vorlage anhand der Äste erklärt",
    steps: [s("center", "Mitte", "Schreib das Thema in die Mitte.", "Das Thema steht in der Mitte."),
      s("branches", "Hauptäste", "Zeichne 3 bis 5 Äste für die wichtigsten Teile.", "Die Äste stehen."),
      s("words", "Stichwörter", "Schreib an jeden Ast zwei oder drei Stichwörter.", "Jeder Ast hat Stichwörter."),
      s("links", "Verbinden", "Zieh Linien, wo etwas zusammenhängt.", "Mindestens eine Verbindung."),
      s("explain", "Erklären", "Dreh das Blatt um und erkläre das Thema.", "Erklärt ohne Blatt.")] },
  cluster: { id: "cluster", title: "Cluster", short: "Ideen sammeln, dann ordnen.", goals: ["produce", "plan"], skill: "structure", minutes: 10,
    material: "Blatt", status: "released", image: "cluster", alternatives: ["mindmap"],
    check: "Eine Gliederung aus den gewählten Ideen",
    steps: [s("collect", "Sammeln", "Schreib alles auf, was dir zum Thema einfällt.", "Mindestens acht Ideen."),
      s("group", "Gruppen", "Kreise zusammen, was zusammengehört.", "Gruppen sind gebildet."),
      s("pick", "Auswählen", "Streiche, was nicht passt.", "Die besten Ideen sind übrig."),
      s("outline", "Gliederung", "Bring die Gruppen in eine Reihenfolge.", "Eine Gliederung steht.")] },
  "worked-example": { id: "worked-example", title: "Gelöstes Beispiel", short: "Ein Beispiel verstehen, dann selbst rechnen.", goals: ["apply", "understand"], skill: "structure", minutes: 15,
    material: "Heft oder Buch", status: "released", image: "worked-example", alternatives: ["self-explanation"],
    check: "Ähnliche Aufgabe ohne Hilfe gelöst und geprüft",
    steps: [s("read", "Beispiel ansehen", "Sieh dir ein gelöstes Beispiel an.", "Du kennst das Beispiel."),
      s("explain", "Schritte erklären", "Erkläre jeden Schritt: Warum macht man das?", "Jeder Schritt ist erklärt."),
      s("try", "Selbst lösen", "Löse eine ähnliche Aufgabe ohne Hilfe.", "Ergebnis steht da."),
      s("compare", "Vergleichen", "Prüfe dein Ergebnis.", "Du weißt, ob es stimmt.")] },
  "self-explanation": { id: "self-explanation", title: "Selbst erklären", short: "In eigenen Worten erklären, Lücken finden.", goals: ["understand"], skill: "connect", minutes: 10,
    material: "Dein Material", status: "released", image: "self-explanation", alternatives: ["recall", "five-step-reading"],
    check: "Erklärung ohne Vorlage, Lücken nachgeschlagen",
    steps: [s("explain", "Erklären", "Erkläre das Thema in eigenen Worten.", "Erklärung steht."),
      s("why", "Warum und wie", "Frag dich: Warum ist das so? Wie hängt es zusammen?", "Zwei Fragen beantwortet."),
      s("gaps", "Lücken", "Markiere, wo du unsicher warst, und schlag es nach.", "Lücken sind geklärt."),
      s("again", "Nochmal", "Erkläre es noch einmal.", "Zweite Erklärung ist vollständiger.")] },
  keyword: { id: "keyword", title: "Eselsbrücke", short: "Eine lustige Klang-Brücke für schwierige Wörter.", goals: ["remember"], skill: "visualize", minutes: 10,
    material: "Wortliste", status: "released", image: "keyword", alternatives: ["flashcards"],
    check: "Wort ohne Hinweis abgerufen",
    steps: [s("hear", "Wort hören", "Sprich das schwierige Wort laut.", "Gesprochen."),
      s("bridge", "Klang-Brücke", "Finde ein deutsches Wort, das ähnlich klingt.", "Eine Brücke gefunden."),
      s("picture", "Bild", "Stell dir ein Bild vor, das Brücke und Bedeutung verbindet.", "Das Bild ist im Kopf."),
      s("recall", "Abrufen", "Sag die Bedeutung ohne Hinweis.", "Abgerufen.")] },
  loci: { id: "loci", title: "Gedächtnis-Route", short: "Begriffe an Orten eines vertrauten Weges ablegen.", goals: ["remember"], skill: "visualize", minutes: 15,
    material: "Ein vertrauter Weg im Kopf", status: "released", image: "loci", alternatives: ["chain", "body-list"],
    check: "Reihenfolge ohne Vorlage abgerufen",
    steps: [s("route", "Route", "Wähle einen Weg, den du gut kennst.", "Route gewählt."),
      s("stations", "Stationen", "Lege feste Stationen in Reihenfolge fest.", "Stationen stehen."),
      s("images", "Bilder", "Leg an jede Station ein lebhaftes Bild für einen Begriff.", "Jede Station hat ein Bild."),
      s("walk", "Ablaufen", "Geh die Route im Kopf ab und nenne die Begriffe.", "Alle genannt.")] },
  chain: { id: "chain", title: "Kettenmethode", short: "Eine verrückte Geschichte verbindet die Begriffe.", goals: ["remember"], skill: "connect", minutes: 10,
    material: "Begriffsliste", status: "released", image: "chain", alternatives: ["loci"],
    check: "Reihenfolge ohne Vorlage erinnert",
    steps: [s("order", "Ordnen", "Bring die Begriffe in Reihenfolge.", "Geordnet."),
      s("story", "Geschichte", "Verbinde sie zu einer ungewöhnlichen Geschichte.", "Geschichte steht."),
      s("recall", "Abrufen", "Erzähl die Geschichte ohne Liste.", "Alle Begriffe erinnert.")] },
  "body-list": { id: "body-list", title: "Körperliste", short: "Begriffe an Kopf, Schulter, Hand … ablegen.", goals: ["remember"], skill: "visualize", minutes: 10,
    material: "Begriffsliste", status: "released", image: "body-list", alternatives: ["loci", "chain"],
    check: "Begriffe in Reihenfolge abgerufen",
    steps: [s("stations", "Stationen", "Kopf, Schulter, Hand, Bauch, Knie, Fuß.", "Reihenfolge klar."),
      s("link", "Verknüpfen", "Verknüpfe jeden Begriff mit einer Station.", "Verknüpft."),
      s("recall", "Abrufen", "Geh die Stationen durch und nenne die Begriffe.", "Abgerufen.")] },
  "learning-sheet": { id: "learning-sheet", title: "Lernzettel", short: "Das Wichtigste klein in eigenen Worten.", goals: ["remember", "understand"], skill: "reduce", minutes: 15,
    material: "Kleiner Zettel", status: "released", image: "learning-sheet", alternatives: ["mindmap", "recall"],
    check: "Zettel verdeckt und Inhalt rekonstruiert",
    steps: [s("pick", "Auswählen", "Wähle die 5 wichtigsten Ideen.", "Fünf Ideen."),
      s("write", "Schreiben", "Schreib sie in eigenen Worten auf einen kleinen Zettel.", "Zettel fertig."),
      s("hide", "Verdecken", "Dreh den Zettel um und sag alles auf.", "Aufgesagt."),
      s("check", "Prüfen", "Vergleiche und ergänze.", "Geprüft.")] },
  "reverse-proofread": { id: "reverse-proofread", title: "Rückwärts korrigieren", short: "Rechtschreibung Wort für Wort von hinten prüfen.", goals: ["correct"], skill: "reduce", minutes: 10,
    material: "Dein Text", status: "released", image: "proofread", alternatives: [],
    check: "Fehler gefunden und verbessert",
    steps: [s("content", "Inhalt", "Lies den Text normal: Stimmt der Inhalt?", "Inhalt geprüft."),
      s("backwards", "Rückwärts", "Lies Wort für Wort vom Ende zum Anfang.", "Alle Wörter einzeln angesehen."),
      s("fix", "Verbessern", "Verbessere, was falsch geschrieben ist.", "Verbessert."),
      s("marks", "Satzzeichen", "Prüfe die Satzzeichen extra.", "Satzzeichen geprüft.")] },
  "focus-anchor": { id: "focus-anchor", title: "Fokus-Zeit", short: "Platz vorbereiten, kurz konzentriert, dann Pause.", goals: ["focus"], skill: null, minutes: 20,
    material: "Aufgeräumter Platz", status: "released", image: "focus", alternatives: [],
    check: "Fokuszeit geschafft, kurz reflektiert (kein Leistungsnachweis)",
    steps: [s("place", "Platz", "Räum deinen Platz frei, leg das Handy weg.", "Platz ist frei."),
      s("goal", "Ziel", "Sag, was du in dieser Zeit schaffen willst.", "Ziel gesagt."),
      s("focus", "Fokus", "Arbeite, bis der Timer klingelt.", "Zeit geschafft oder bewusst beendet."),
      s("pause", "Pause", "Steh auf, trink etwas.", "Pause gemacht.")] },
  "project-plan": { id: "project-plan", title: "Projektplan", short: "Vom Abgabetag rückwärts planen, mit Puffer.", goals: ["plan"], skill: "structure", minutes: 15,
    material: "Kalender", status: "released", image: "project-plan", alternatives: ["mindmap", "cluster"],
    check: "Etappen mit Terminen und Puffer freigegeben",
    steps: [s("result", "Ergebnis", "Was soll am Ende fertig sein?", "Ergebnis beschrieben."),
      s("steps", "Etappen", "Plane die Schritte rückwärts vom Abgabetag.", "Etappen stehen."),
      s("buffer", "Puffer", "Lass vor der Abgabe einen Tag frei.", "Puffer geplant."),
      s("approve", "Freigeben", "Prüfe die Termine und übernimm sie.", "Übernommen oder angepasst.")] },
  reflection: { id: "reflection", title: "Rückblick", short: "Was hat geholfen? Was fehlt noch? Privat.", goals: ["focus"], skill: null, minutes: 3,
    material: "—", status: "released", image: "help", alternatives: [],
    check: "Freiwillig, privat – kein Nachweis",
    steps: [s("helped", "Geholfen", "Was hat dir geholfen?", "Beantwortet oder übersprungen."),
      s("missing", "Fehlt", "Was fehlt noch?", "Beantwortet oder übersprungen."),
      s("next", "Nächster Schritt", "Was machst du als Nächstes?", "Beantwortet oder übersprungen.")] },
  "major-system": { id: "major-system", title: "Major-System", short: "Zahlen in Laute übersetzen.", goals: ["remember"], skill: "connect", minutes: 0,
    material: "—", status: "research-only", image: "keyword", alternatives: [], check: "—", steps: [] },
  "research-only": { id: "research-only", title: "Weitere Methoden aus dem Vortrag", short: "WissensPAARty, Treppenlernen u. a. – werden noch geprüft.", goals: [], skill: null, minutes: 0,
    material: "—", status: "research-only", image: "methods", alternatives: [], check: "—", steps: [] },
};

export const recommendable = (m: LearningMethod) => m.status === "released";
