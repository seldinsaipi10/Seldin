# Frontbild für das ID7-Kartenfeld – Prüfstand

Separates Entwicklungsmodul. Ab 0.3.3 ist front.js im Diagnosepaket enthalten. Der Selbsttest nutzt nur atlas() im Speicher. attach() bleibt dem Prüfstand vorbehalten.
Kein BMW-Kameraempfänger, kein Fahrzeugdatenzugriff und kein automatischer Start.
Die Ausgabe nutzt die Methoden video, frame und drop des [Cluster-Render-Clients](https://github.com/robertnisipeanu/idrive-apps/tree/main/native/cluster-render/js).
Der Test ersetzt diesen Client durch ein Prüfobjekt. Eine Annahme durch den Client beweist keine Anzeige am Tacho.

## Lokaler Videotest

Aus diesem Ordner mit FFmpeg und Node.js ausführen.

```sh
ffmpeg -v error -re -f lavfi -i testsrc2=size=640x480:rate=15 -frames:v 45 -pix_fmt yuv420p -f rawvideo - | node test.js
```

## Übergabe am Prüfstand

attach(client, clock) erwartet eine eigene Client-Instanz und eine monotone Zeitfunktion in Millisekunden. push(frame, state) nimmt ausschließlich dekodierte Frontbilder im Format I420 oder NV12 mit 640 × 480 Pixeln an. frame enthält data (Buffer), width, height, format, view und at (Aufnahmezeit). state enthält gear, speedKmh und at aus einer unabhängigen verlässlichen Quelle. Alle Zeiten müssen dieselbe Uhr verwenden. Nur bei P und 0 km/h wird ein Bild akzeptiert. Bei Statusänderung oder Verlust der Quelle sofort stop() aufrufen. Nach einem Verbindungsabbruch ist eine neue Instanz nötig.

Ohne vertrauenswürdige Kamera- und Statusquelle nicht am Fahrzeug einsetzen. Das Modul kann Herkunft, Ausrichtung oder eingefrorene Bilder mit erneuerten Zeitstempeln nicht selbst prüfen. Der Test simuliert Status und Zeit. Keine Bestätigung der Hardwarekompatibilität.

Ab 0.3.4 muss der Aufrufer bei jeder Statusänderung sofort status(state) aufrufen, auch ohne Bild. Bei fehlendem Status, Gangwechsel, Bewegung, rückläufiger Uhr oder Verbindungsverlust endet die Sitzung. Der lokale Timer fordert nach maximal 150 ms Bildalter die Freigabe an. Das ist keine garantierte Reaktionszeit einer echten Anzeige.
