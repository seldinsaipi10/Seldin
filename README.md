# SELDO FrontCam Diagnose – v0.3.2

**Experimenteller Quellcode, nur für lokale Simulation. Keine Hardwarefreigabe. Nicht am Fahrzeug installieren.**

Zielplattform: BMW 540d G30, Baujahr 2019, MGU-high / iDrive 7. Firmware-Referenz P18_23w44.2-1-3.

Diese Version enthält eine manuelle Diagnose und einen synthetischen MGU-/RHMI-/Store-Test. Sie liefert **kein Live-Kamerabild im Kombiinstrument**, verwendet keine Kamera- oder Kombi-Steuerbefehle und kommuniziert im App-Code nicht mit dem Fahrzeugnetz. Die echte SDK-/Platform-Integration, Berechtigungen, Kameras und Hardware wurden nicht geprüft. Die Simulation beweist weder Kompatibilität noch Risikofreiheit. Der öffentliche [HTTPS-Testkatalog](https://raw.githubusercontent.com/seldinsaipi10/Seldin/main/test-032/catalog.json) enthält ausschließlich die optionale Diagnoseversion für Prüfstände. Der Abruf auf einer realen MGU wurde nicht getestet.

Der manuelle ICAM2-Vergleich nutzt die HWEL aus einem vorhandenen Bericht. Die Einordnung beruht auf [einem G30-Vergleichsfall](https://github.com/IterioDev/car-apps/issues/43#issuecomment-7344102620). Ein passendes Baujahr allein identifiziert das Steuergerät nicht. Die App liest es nicht aus. Python 3.10+ und Node.js 18+ sind für die lokalen Tests empfohlen. Beim Build wird das lokale Verzeichnis `package/` ersetzt.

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

Erneut geprüft am 23.12.2026: 49/49 synthetische Laufzeitszenarien, 10/10 Fake-Store-Szenarien, 10/10 Offline-Preflight-Tests und Paketstrukturtest bestanden. Ein zuvor fehlendes synthetisches Testfixture wurde ergänzt. Aktuelle Ergebnisse in `simulator/runtime-032.json` und `simulator/store-032.json`. `simulator/PRUEFBERICHT.txt` dokumentiert die frühere Version 0.3.1.

## Referenzen

- MGU-Store-Format: https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md
- MIT-Plattformreferenz: https://github.com/cauliflowermossgrape/idrive7-apps/tree/66dc2c7760854c1abd5b37b4bb08a185a5013789
- Lizenz der referenzierten Plattformdefinitionen: `source/LICENSE-MGU-KIT.txt`.

Unabhängiges Projekt; nicht von BMW freigegeben oder Turn View. Kein Original-SDK wird ausgeliefert.
