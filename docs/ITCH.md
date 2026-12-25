# itch.io: Upload-Anleitung

Stand 2026-12-25. itch.io hat den automatischen Abruf seiner Hilfeseiten abgelehnt. Die Angaben zu itch.io
stammen deshalb aus Websuche-Treffern und sind **nicht an der Originalseite geprüft**. Wenn das Formular etwas
anderes sagt, gilt das Formular.

## Die Dateien

| Was | Wo |
|---|---|
| Spiel (ZIP) | `dist/itch/space-idle-botanist-itch.zip`, neu bauen mit den zwei Befehlen unten |
| Titelbild 630×500 | `docs/itch/cover-630x500.png` |
| Screenshots | `docs/itch/screenshot-*.png` |

```
python3 tools/build_prototype_data.py
python3 tools/build_itch.py
```

Das ZIP hat `index.html` ganz oben, lädt nichts von fremden Servern und enthält den Test-Knopf
„Test: skip 1 hour“ nicht.

## Schritt für Schritt

1. Auf [itch.io](https://itch.io) ein Konto anlegen und die E-Mail-Adresse bestätigen.
2. Oben rechts im Menü **Upload new project** wählen.
3. **Title:** `Space Idle Botanist`. **Short description:** die Kurzbeschreibung unten.
4. **Classification:** Games. **Kind of project:** HTML.
5. **Release status:** „In development“. Musik fehlt noch, und das Spiel wächst weiter.
6. **Pricing:** für den Start **No payments**. Später „$0 or donate“, vorher [RECHT.md](RECHT.md) lesen.
7. **Uploads:** das ZIP hochladen und **This file will be played in the browser** ankreuzen.
8. **Embed options:**
   - Embed in page, Viewport **960 × 640**
   - **Fullscreen button** an
   - **Mobile friendly** an, Orientierung „Default“
   - **Automatically start on page load** aus (Ton geht in Browsern ohnehin erst nach einem Klick)
   - **SharedArrayBuffer** aus
9. **Description:** den englischen und den deutschen Text unten einfügen, darunter Impressum und Datenschutz mit
   deinen Angaben.
10. **Genre:** Simulation. **Tags:** `idle`, `space`, `farming`, `cozy`, `isometric`, `educational`.
    **Languages:** English, German.
11. **AI generation disclosure:** **Yes**, mit **Graphics, Sound, Text & Dialog, Code**. Code, Texte,
    Übersetzung und Zeichenroutinen sind mit KI entstanden, der zweite Klangsatz mit ElevenLabs.
12. Titelbild und Screenshots hochladen.
13. **Visibility:** zuerst **Draft** speichern, auf der Seite selbst testen (PC und Handy, Ton, Sprache,
    Neuladen behält den Spielstand). Vor **Public** die Checkliste in [RECHT.md](RECHT.md) abhaken, auch die
    Sound-Frage zum GitHub-Repo.

## Seitentext

**Short description (EN)**

> Grow plants on other worlds. A cosy space idle game that a six-year-old can follow.

**Description (EN)**

> You are the botanist of a small ship. Start at Earth Base, break rocks, build machines that keep working while
> you are away, grow plants in your glass greenhouse, cross them into new species and fly on to the Moon, Mars,
> the asteroid belt, Europa and Titan.
>
> - A picture tutorial with a yellow arrow and a read-aloud voice for young players
> - Machines and plants keep going while the page is closed
> - Five looks for your station
> - Science pages on real space botany and geology, with sources
> - English and German
>
> Controls: click or tap. Or W A S D to walk, E to use, Space to jump.
> Your save stays in this browser.

**Description (DE)**

> Du bist Botaniker auf einem kleinen Schiff. Starte an der Erdbasis, klopfe Steine, baue Maschinen, die auch
> ohne dich arbeiten, ziehe Pflanzen im Gewächshaus aus Glas, kreuze sie zu neuen Arten und flieg weiter zum Mond,
> zum Mars, zum Asteroidengürtel, zu Europa und Titan.
>
> - Bilder-Tutorial mit gelbem Pfeil und Vorlesestimme für junge Spielerinnen und Spieler
> - Maschinen und Pflanzen arbeiten weiter, wenn die Seite zu ist
> - Fünf Designs für deine Station
> - Forschungsseiten zu echter Weltraum-Botanik und Geologie, mit Quellen
> - Deutsch und Englisch
>
> Steuerung: Klicken oder Tippen. Oder W A S D zum Laufen, E zum Benutzen, Leertaste zum Springen.
> Dein Spielstand bleibt in diesem Browser.

**Impressum** (Platzhalter in eckigen Klammern ersetzen)

> Impressum: [Vorname Nachname], [Straße Hausnummer], [PLZ Ort]. E-Mail: [E-Mail-Adresse]

**Datenschutz (DE)**

> Das Spiel speichert Spielstand und Einstellungen nur in deinem Browser. Es setzt keine Cookies, hat kein
> Tracking und schickt uns nichts. Zum Vorlesen nutzt es die Stimmen deines Browsers. Hat dein Gerät keine
> passende Stimme, kann der Browser den Text an seinen Anbieter schicken. Die Seite betreibt itch.io, dafür gilt
> die Datenschutzerklärung von itch.io. Verantwortlich: siehe Impressum.

**Privacy (EN)**

> The game keeps your save and settings in your browser only. It sets no cookies, has no tracking and sends us
> nothing. It reads aloud with your browser's voices. If your device has no matching voice, the browser may send
> the text to its provider. itch.io runs this page under its own privacy policy. Responsible: see Impressum.

## Geld

- Pay what you want: Du kannst 0 als Minimum lassen. itch.io nimmt standardmäßig 10 %, einstellbar.
- Für Auszahlungen verlangt itch.io Zahlungsdaten im Konto.
- In Deutschland: Name und Anschrift gehören auch ohne Geld auf die Seite. Sobald du Geld annimmst, kommen
  Gewerbe und Steuer dazu. Einzelheiten in [RECHT.md](RECHT.md), keine Rechtsberatung.
- Die ElevenLabs-Klänge wurden mit einem bezahlten Tarif erzeugt und dürfen kommerziell genutzt werden, aber nicht
  als einzelne Audiodateien weitergegeben werden.

## Bekannte Grenzen

- Der Spielstand liegt im Browser. In itch.io-Foren berichten Entwickler, dass Spielstände nach einem neuen
  Upload oder in Safari und Firefox verloren gehen können. Wir haben das nicht nachgestellt. Eine Funktion zum
  Sichern und Laden des Spielstands wäre die Absicherung.
- Die Vorlesestimme kommt vom Gerät. Fehlt dort eine deutsche Stimme, klingt Deutsch falsch oder bleibt stumm.

## Quellen (Suchtreffer, nicht geöffnet)

- [Uploading HTML5 games](https://itch.io/docs/creators/html5): höchstens 500 MB entpackt, 200 MB je Datei
- [PlayCanvas: Publishing on itch.io](https://developer.playcanvas.com/user-manual/publishing/itch-io/):
  höchstens 1000 Dateien, Pfade bis 240 Zeichen
- [Engadget: AI disclosure](https://www.engadget.com/ai/itchio-marketplace-now-requires-asset-creators-to-disclose-their-use-of-generative-ai-130031999.html)
- [itch.io Creator FAQ](https://itch.io/docs/creators/faq)
