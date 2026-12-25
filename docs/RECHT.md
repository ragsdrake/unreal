# Rechtliches und Plattformwahl

Stand 2026-12-25. Das ist eine Recherche, **keine Rechts- oder Steuerberatung**. „Meine Einschätzung“ heißt: aus
der Regel gefolgert, steht so in keiner Quelle.

## Ergebnis

1. **itch.io zuerst.** CrazyGames passt derzeit nicht: Die Seite ist ab 13, das Spiel ist auf Kinder ausgelegt.
2. **Vor „Public“:** die Sound-Frage im Repo lösen, Name und Anschrift auf die Spielseite, Datenschutzhinweis dazu.
3. **Ohne Geld starten** („No payments“). Spenden erst, wenn Gewerbe und Steuer geklärt sind.

## itch.io oder CrazyGames

| | itch.io | CrazyGames |
|---|---|---|
| Publikum | für dieses Spiel kein Hindernis bekannt | ab 13, höchstens PEGI 12. Inhalte für Kinder sind ein Ablehnungsgrund |
| Freischaltung | du stellst selbst online | 7 bis 21 Tage Basic Launch ohne Einnahmen, dann nur bei Auswahl Full Launch |
| Geld | Spenden oder Kauf, Anteil von itch.io 10 % (einstellbar) | Werbeanteil, Höhe nicht veröffentlicht, Auszahlung ab 100 € |
| Aufwand | ZIP ist fertig | für Geld: deren SDK, Speichern über ihr Data-Modul, nur ihre Werbung |
| Bindung | keine Exklusivität, Bedingungen zur Haftung nicht geprüft | 1 Jahr ab Full Launch, verlängert sich, 1 Monat Kündigungsfrist |
| Haftung | nicht geprüft | du garantierst alle Rechte und stellst sie bei Rechteklagen frei |

Aus dem CrazyGames-Vertrag (Stand 18.08.2025):

- Belgisches Recht, Gerichtsstand Antwerpen.
- Sie dürfen das Spiel jederzeit entfernen und für eigene Werbung verwenden. Nach Vertragsende darf ein Spiel mit
  SDK noch bis zu 1 Jahr online bleiben.
- Ihre Haftung ist auf die Vergütung der letzten 12 Monate begrenzt, deine Freistellung hat keine solche Grenze.
- Werbung für eigene oder fremde Webseiten im Spiel braucht ihre Zustimmung. Die Quellenlinks in den
  Forschungskarten müssten dort vermutlich reiner Text werden (meine Einschätzung).
- Nicht exklusiv. Freiwillig 2 Monate exklusiv für 50 % mehr Vergütung.

**CrazyGames später** lohnt nur mit einer Fassung ab 13, eingebautem SDK und geklärter Rechtefrage (unten).

## Pflichten in Deutschland

### Name und Anschrift

- § 18 Abs. 1 MStV: Wer ein Online-Angebot betreibt, das nicht ausschließlich persönlichen oder familiären Zwecken
  dient, muss Name und Anschrift zeigen. Das gilt **auch ohne Einnahmen**.
- § 5 DDG: Bei geschäftsmäßigen Angeboten, in der Regel gegen Entgelt, kommt unter anderem die E-Mail-Adresse
  dazu. Spenden oder Werbung sprechen dafür.
- Die Anschrift ist dann öffentlich. Es gibt Dienste für Ersatzadressen, ob sie ausreichen, habe ich nicht geprüft.
- Nur für die Familie: Seite auf **Restricted** mit Passwort. Dann greift die Ausnahme vermutlich (meine
  Einschätzung).

### Datenschutz

- Das Spiel speichert Spielstand und Einstellungen nur im Browser. Keine Cookies, kein Tracking, keine fremden
  Server (im Browsertest des ZIP geprüft).
- § 25 Abs. 2 Nr. 2 TDDDG erlaubt Speichern ohne Einwilligung, wenn es für den gewünschten Dienst unbedingt
  erforderlich ist. Für den Spielstand halte ich das für erfüllt, also kein Cookie-Banner (meine Einschätzung).
  Mit Werbung oder Statistik ändert sich das.
- Vorlesen: Das Spiel nimmt zuerst eine Stimme vom Gerät. Gibt es dort keine, kann der Browser den Text an seinen
  Anbieter schicken. Das steht im Hinweistext.
- Wenn du bei Spenden E-Mail-Adressen der Spender bekommst, bist du für diese Daten verantwortlich und brauchst
  eine vollständige Datenschutzerklärung.

### Kinder

Werbung darf Kinder nicht direkt zum Kaufen auffordern, auch nicht dazu, die Eltern zu drängen (UWG Anhang Nr. 28).
Also keine Spendenaufrufe im Spiel und keine an Kinder. Das Spiel hat kein Echtgeld.

### Sobald Geld kommt

- **Gewerbe:** Eine dauerhafte Tätigkeit mit Gewinnabsicht wird bei Beginn angemeldet, auch nebenberuflich.
  Freiberuflich (Informatik, Kunst) ist möglich, das entscheidet das Finanz- oder Gewerbeamt. Spieleentwicklung
  ist nicht ausdrücklich genannt, also dort oder bei der IHK fragen.
- **Umsatzsteuer:** Kleinunternehmer (§ 19 UStG) bis 25.000 € Umsatz im Vorjahr und 100.000 € im laufenden Jahr.
- **Gewinne** gehören in die Einkommensteuererklärung.
- **itch.io-Auszahlung:** amerikanischer Steuerfragebogen. Ohne Steuer-ID werden laut Forum 30 % einbehalten, mit
  deutscher Steuer-ID sollte das Abkommen für Lizenzgebühren 0 % vorsehen (nur Suchtreffer, nicht geprüft).
- **Angestellt:** Arbeitsvertrag auf Nebentätigkeit prüfen. **Arbeitslosen- oder Bürgergeld:** vorher melden.

## Rechte am Material

- **ElevenLabs-Klänge:** mit bezahltem Tarif erzeugt, kommerzielle Nutzung in Spielen erlaubt. Sie dürfen nur
  zusammen mit anderem Material weitergegeben werden, **nicht als einzelne Audiodateien**. Im Spiel passt das.
  Das GitHub-Repo ist aber öffentlich und enthält die einzelnen MP3-Dateien. Lösung: Repo auf privat stellen
  (GitHub → Settings → General → Danger Zone → Change visibility). Nur Löschen reicht nicht, weil die Dateien in
  der Versionsgeschichte bleiben.
- **Code, Texte, Grafik** sind mit KI entstanden. Das Urheberrecht schützt nur persönliche geistige Schöpfungen
  (§ 2 Abs. 2 UrhG). Reine KI-Teile sind womöglich nicht geschützt: Andere könnten sie kopieren, und eine
  Garantie über alle Rechte, wie CrazyGames sie verlangt, ist heikel (meine Einschätzung).
- **Schriften:** SIL Open Font License, Lizenztexte liegen im ZIP.
- **Namen:** NASA, ISS und andere kommen nur als Tatsachen mit Quelle vor, ohne Logos.
- **Spielname:** Die Websuche fand kein gleichnamiges Spiel, aber „Space Tech Botanist“ auf itch.io.
  Markenregister sind **nicht** geprüft: selbst in DPMAregister und TMview suchen.
- **EU-KI-Verordnung, Art. 50:** Für Klötzchengrafik ohne echte Personen und ohne Nachrichtentexte sehe ich keine
  eigene Kennzeichnungspflicht (meine Einschätzung). itch.io verlangt die KI-Angabe trotzdem.

## Checkliste vor „Public“

- [ ] Repo auf privat
- [ ] Name, Anschrift und E-Mail in die Seitenbeschreibung (Vorlage in [ITCH.md](ITCH.md))
- [ ] Datenschutzhinweis dazu
- [ ] Pricing: „No payments“
- [ ] AI generation disclosure: „Yes“
- [ ] Als Draft auf PC und Handy getestet

## Quellen

Gelesen. Die amtliche Seite gesetze-im-internet.de war nicht erreichbar, die Gesetze stammen von privaten
Gesetzesportalen.

- [CrazyGames Developer Terms](https://files.crazygames.com/documents/developer_terms_20250818.pdf),
  [Gameplay](https://docs.crazygames.com/requirements/gameplay/), [FAQ](https://docs.crazygames.com/faq/),
  [Technik](https://docs.crazygames.com/requirements/technical/)
- [§ 18 MStV](https://lxgesetze.de/mstv/18), [§ 5 DDG](https://lxgesetze.de/ddg/5),
  [§ 25 TDDDG](https://lxgesetze.de/tdddg/25), [§ 19 UStG](https://dejure.org/gesetze/UStG/19.html),
  [UWG Anhang](https://dejure.org/gesetze/UWG/Anhang.html)
- [Existenzgründungsportal: Unternehmensanmeldung](https://www.existenzgruendungsportal.de/Navigation/DE/So-gehts/Unternehmensanmeldung/unternehmensanmeldung)
- [ElevenLabs Sound Effects Terms](https://elevenlabs.io/sound-effects-terms),
  [EU-Nutzungsbedingungen](https://elevenlabs.io/terms-of-use-eu)
- [AI Act Art. 50](https://artificialintelligenceact.eu/article/50/)

Nur Suchtreffer: [itch.io Zahlungen](https://itch.io/docs/creators/payments),
[Forum zur Quellensteuer](https://itch.io/t/3934394/question-about-the-30-withholding-rate-for-non-us-creators),
[Space Tech Botanist](https://steveofstevesgames.itch.io/space-tech-botanist).
