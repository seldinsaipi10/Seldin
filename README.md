# SELDO FrontCam Diagnose – v0.3.5

**Experimenteller Quellcode, nur für lokale Simulation. Keine Hardwarefreigabe. Nicht am Fahrzeug installieren.**

Zielplattform: BMW 540d G30, Baujahr 2019, MGU-high / iDrive 7. Firmware-Referenz P18_23w44.2-1-3.

Diese Version enthält eine manuelle Diagnose und einen synthetischen MGU-/RHMI-/Store-Test. Sie liefert **kein Live-Kamerabild im Kombiinstrument**, verwendet keine Kamera- oder Kombi-Steuerbefehle und kommuniziert im App-Code nicht mit dem Fahrzeugnetz. Die echte SDK-/Platform-Integration, Berechtigungen, Kameras und Hardware wurden nicht geprüft. Die Simulation beweist weder Kompatibilität noch Risikofreiheit. Der öffentliche [HTTPS-Testkatalog](https://raw.githubusercontent.com/seldinsaipi10/Seldin/main/test-033/catalog.json) enthält ausschließlich die optionale Diagnoseversion für Prüfstände. Der Abruf auf einer realen MGU wurde nicht getestet.

Der manuelle ICAM2-Vergleich nutzt die HWEL aus einem vorhandenen Bericht. Die Einordnung beruht auf [einem G30-Vergleichsfall](https://github.com/IterioDev/car-apps/issues/43#issuecomment-7344102620). Ein passendes Baujahr allein identifiziert das Steuergerät nicht. Die App liest es nicht aus. Python 3.10+ und Node.js 18+ sind für die lokalen Tests empfohlen. Beim Build wird das lokale Verzeichnis `package/` ersetzt.

## Änderungen in 0.3.5

„Turn View im Tacho prüfen“ wertet die manuell ausgewählte Frontkamera-Meldung unabhängig vom Recorder aus. Die Recorder-Prüfung unterscheidet einen gestoppten Empfänger, unvollständige Signale und OFF bei einer aktiven Anfrage. Der Offline-Parser markiert widersprüchliche Beobachtungen als unklar. Pro Prüfung nur einen Zeitpunkt verwenden. [Turn View und Drive Recorder](https://github.com/IterioDev/car-apps#readme) nutzen getrennte Empfänger.

## Änderungen in 0.3.4

Die Adresse test-033 bleibt für bestehende Quellen erhalten. Bei „Recorder ohne Bild“ führt eine Schaltfläche direkt zum manuellen ICAM2-Vergleich. Eingaben aus einer inzwischen verlassenen Ansicht werden verworfen. Der Prüfstand unterstützt nun getrennte Statusereignisse und beendet die Sitzung bei Bewegung, Statusverlust oder einem Wechsel des Kartenlayouts.

## Videoprüfung

„Video-Selbsttest ohne Kamera“ prüft die Zeilen eines künstlichen Bildes in I420 und NV12 im Speicher. Das mitgelieferte Modul verarbeitet I420 und NV12. Die App verbindet sich weder mit einem Kameradienst noch mit dem Kombi-Renderer. Der [Videotest](bench-video/README.md) lief mit 45 künstlichen Bildern, einem simulierten Ausgabeziel und dem aus dem Archiv entpackten Modul. Testumgebung Node 24, Python 3.12. Keine Aussage über die BMW-Laufzeit. Der separate Offline-Parser unterscheidet nun verneinte Verbindungen, Dezimalkommas und gemischte Bildraten.

## Lokale Tests

Benötigt Python 3 und Node.js. Die Build-Artefakte sind ausschließlich für die anschließenden lokalen Paket- und Simulatortests vorgesehen.

```bash
python3 source/build.py
node source/test.js
python3 source/test_package.py
python3 source/test_preflight.py
node simulator/fake_mgu.js package
python3 simulator/fake_store.py USB/mgu-repo/seldo-frontcam
```

Erneut geprüft am 23.12.2026: 61/61 synthetische Laufzeitszenarien, 10/10 Fake-Store-Szenarien, 18/18 Offline-Preflight-Tests und Paketstrukturtest bestanden. Ein zuvor fehlendes synthetisches Testfixture wurde ergänzt. Aktuelle Ergebnisse in `simulator/runtime-035.json` und `simulator/store-035.json`. `simulator/PRUEFBERICHT.txt` dokumentiert die frühere Version 0.3.1.

## Referenzen

- MGU-Store-Format: https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md
- MIT-Plattformreferenz: https://github.com/cauliflowermossgrape/idrive7-apps/tree/66dc2c7760854c1abd5b37b4bb08a185a5013789
- Lizenz der referenzierten Plattformdefinitionen: `source/LICENSE-MGU-KIT.txt`.

Unabhängiges Projekt; nicht von BMW freigegeben oder Turn View. Kein Original-SDK wird ausgeliefert.
