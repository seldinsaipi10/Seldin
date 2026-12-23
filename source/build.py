#!/usr/bin/env python3
"""Build a minimal OAP package with native RHMI labels/buttons for ID7.
No proprietary SDK: Store grafts its local donor per docs/PUBLISHING.md.
Platform manifest definitions adapted from MIT idrive7-apps kit/tools/build.py.
"""
from pathlib import Path
import json, uuid, xml.etree.ElementTree as ET, tarfile, zipfile, shutil, hashlib, struct, zlib
from mgu_platform import PLATFORM_PROXIES, PLATFORM_SERVICES
HERE=Path(__file__).resolve().parent
BASE=HERE.parent
ID='seldo_g30_frontcam_diag'
VER='0.3.5'
TITLE='FrontCam Diagnose (Test)'
DESC='Nur Pruefstand. Kein Livebild. Manuelle G30-ID7-Diagnose. Nicht am Fahrzeug getestet.'
P=BASE/'package'
OUT=BASE/'USB'/'mgu-repo'/'seldo-frontcam'
def dump(path,ob):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(ob,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def u(name): return str(uuid.uuid5(uuid.NAMESPACE_URL,'seldo-g30-frontcam-diagnose/'+name))
def label(name,text): return ('label',name,text)
def button(name,text): return ('button',name,text)
def options(prefix):
    return [button(prefix+'_YES','Ja'),button(prefix+'_NO','Nein'),button(prefix+'_UNKNOWN','Unbekannt')]
def result(name,title,rows):
    return (name,title,[label(name+'_'+str(i),v) for i,v in enumerate(rows)]+[button(name+'_BACK','Zurück zur Diagnose')])
screens=[
('MAIN',TITLE,[label('NOTICE','Keine Livekamera - Diagnoseversion'),button('TURN','Turn View im Tacho prüfen'),button('VIDEO','Video-Selbsttest ohne Kamera'),button('HARDWARE','ICAM2-Kennung vergleichen'),button('REPORT','Beispielfall G30'),button('CHECK','Neue manuelle Prüfung'),button('ABOUT','Grenzen und Sicherheit')]),
('HW','ICAM2 aus Diagnosebericht',[label('HW_Q','HWEL der Kamera manuell auswählen'),button('HW_A','0000207D'),button('HW_B','0000807D'),button('HW_C','Andere / unbekannt'),button('HW_BACK','Zurück')]),
result('VIDEO_OK','Bildformat geprüft',['I420 und NV12 zeilenweise geprüft.','Keine BMW-Videoquelle angeschlossen.','Tachoausgabe nicht geprüft.']),
result('VIDEO_FAIL','Bildformat fehlerhaft',['Videotest fehlgeschlagen.','Keine Tachoausgabe.']),
result('V1','Hinweis auf ICAM2 V1',['G30-Vergleichsfall: Recorder blieb aus.','BMW-Parkbild kann trotzdem funktionieren.','Keine Freigabe für Livebild.']),
result('V2','Hinweis auf ICAM2 V2',['G30-Vergleichsfall: Recorder funktionierte.','Kein Nachweis für dieses Fahrzeug.','Diese App zeigt kein Livebild.']),
result('UNIDENTIFIED','Version offen',['Nur HWEL des Kamerasteuergeraets nutzen.','Baujahr und Bildrate reichen nicht aus.']),
result('OBSERVED','Beispielfall G30',['BMW G30 540d - iDrive 7','P18_23w44.2-1-3','BMW Frontansicht: sichtbar','Cluster-Renderer: verbunden','Recorder OFF / 0 fps gemeldet','ICAM2-Hardware noch unbekannt']),
result('LIMITS','Sicherheit',['Nur im Stand bedienen.','Keine Kamera- oder Tacho-Steuerung.','Keine ECU-Daten werden gelesen.','Keine Live-Prüfung; keine Codierung.','Fahrzeugtest fehlt.']),
('OEM','Prüfung 1 von 3',[label('OEM_Q','Zeigt BMWs eigene Parkkamera vorne ein Bild?')]+options('OEM')),
('CLUSTER','Prüfung 2 von 3',[label('CLUSTER_Q','Steht beim Cluster-Renderer „Connected“?')]+options('CLUSTER')),
('TURN_STATUS','Turn View – manuelle Angabe',[
 label('TV_Q','Was steht bei Front camera request?'),
 button('TV_DENIED','Front view not given'),
 button('TV_ON','Front view on, aber kein Bild'),
 button('TV_OTHER','Andere Meldung oder unbekannt'),
 button('TURN_STATUS_BACK','Zurück')]),
result('NO_FRONT','Frontansicht fehlt',['Turn View erhält die Frontansicht nicht.','Connected bestätigt nur den Renderer.','Der Recorder ist dafür nicht erforderlich.','Kein Nachweis für einen Kameradefekt.']),
result('NO_OUTPUT','Kein Bild trotz Front view on',['Im Stand die Kartenansicht im Tacho prüfen.','Renderer-Status in Turn View nachsehen.','Waze im Tacho kann die Fläche belegen.','Die Meldung bestätigt keine Videobilder.']),
result('TV_UNKNOWN','Turn View',['Status in Turn View im Stand ablesen.','Front camera request und Renderer prüfen.','Recorder-Status ist davon unabhängig.']),
('RECORDER','Prüfung 3 von 3',[label('RECORDER_Q','Drive Recorder – aktuelle Anzeige'),
 button('RX_DOWN','Receiver down / not running'),
 button('RX_WAIT','Prüfung läuft / SIGNAL_UNFILLED'),
 button('RECORDER_YES','DR_ACTIVE, ECU OFF und 0 fps'),
 button('RECORDER_NO','Andere Werte'),
 button('RECORDER_UNKNOWN','Unbekannt')]),
result('RX_STOPPED','Empfänger aus',['Der Recorder empfängt derzeit nichts.','Prüfung abwarten, Status erneut lesen.','Keine Aussage über Turn View oder HWEL.']),
result('RX_PENDING','Status offen',['Noch kein verwertbarer Kamerastatus.','Prüfung abwarten, getrennt auswerten.','SIGNAL_UNFILLED ist kein OFF-Nachweis.']),
result('OEM_FAIL','Befund',['Originalkamera ohne Bild gemeldet.','BMW-Funktion zuerst prüfen lassen.']),
result('RENDER_FAIL','Befund',['Cluster-Verbindung fehlt laut Eingabe.','Keine Eingriffe am Kombiinstrument.']),
('RECORDER_FAIL','Recorder ohne Bild',[
 label('RF_SOURCE','Laut Eingabe funktioniert das BMW-Parkbild.'),
 label('RF_CLUSTER','Der Renderer meldet eine Verbindung.'),
 label('RF_STREAM','0 fps allein verrät die ICAM2-Version nicht.'),
 button('COMPARE','ICAM2 im Diagnosebericht vergleichen'),
 button('RECORDER_FAIL_BACK','Zurück zur Diagnose')]),
result('INCONCLUSIVE','Befund',['Noch nicht genug Angaben.','Kompatibilitaet nicht bestätigt.']),
result('STREAM_REPORTED','Befund',['Fehlermuster nicht bestätigt.','Das beweist keinen funktionierenden Stream.','Kein Livebild in dieser App.'])
]
# RHMI list structure from the MIT kit reference. No overlay or renderer.
def build_ui():
    xml=ET.Element('application'); ui={'schemaVersion':'1.3.0','containers':{}}; strings={'SID_TITLE':TITLE}
    ix=0; main=None
    def new():
        nonlocal ix
        ix+=1
        return str(ix)
    for name,title,rows in screens:
        stid=new()
        st=ET.SubElement(xml,'container',id=stid,type='state',widget='LT_State_Regular_ContentHidden')
        c={'type':'state','name':name,'components':{}}
        if main is None: main=stid
        else:
            ET.SubElement(st,'property',id='9',value=main)
            c['properties']={'ParentState':{'value':int(main),'type':'UInt'}}
        group=ET.SubElement(st,'layoutGroup',id=new(),name='List')
        ET.SubElement(group,'property',id='3',value='1')
        for kind,n,value in rows:
            i=new()
            widget='LT_Button_1Row' if kind=='button' else 'LT_Label_1Row'
            el=ET.SubElement(group,'component',id=i,type=kind,widget=widget)
            f=2 if kind=='button' else 0
            ET.SubElement(el,'property',id='2',value='1')
            ET.SubElement(el,'property',id='3',value=str(f))
            sid='SID_'+n;strings[sid]=value
            c['components'][i]={'type':kind,'name':n,'properties':{'Visible':{'value':1,'type':'UInt'},'Focusable':{'value':f,'type':'UInt'}},'rows':[{'Text':{'value':sid,'type':'StringId'}}]}
        t=ET.SubElement(st,'layoutGroup',id=new(),name='Titlebar'); ti=new()
        ET.SubElement(t,'component',id=ti,type='title')
        strings['SID_T_'+name]=title
        c['components'][ti]={'type':'title','name':name+'_TITLE','rows':[{'Text':{'value':'SID_T_'+name,'type':'StringId'}}]}
        ui['containers'][stid]=c
    return ET.tostring(xml,encoding='utf-8',xml_declaration=True),ui,strings
def icon():
    # Original 140px camera icon; no BMW or Turn View assets.
    n=140; rows=[]
    for y in range(n):
        row=bytearray()
        for x in range(n):
            col=(20,28,40)
            if 22<=x<=118 and 42<=y<=102: col=(41,99,150)
            if 49<=x<=80 and 34<=y<=43: col=(41,99,150)
            d=(x-70)**2+(y-72)**2
            if d<=25**2: col=(220,239,250)
            if d<=18**2: col=(16,25,40)
            if d<=8**2: col=(72,187,224)
            row.extend(col)
        rows.append(b'\x00'+row)
    def chunk(t,b):return struct.pack('>I',len(b))+t+b+struct.pack('>I',zlib.crc32(t+b)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(b''.join(rows)))+chunk(b'IEND',b'')
def build():
    if P.exists():shutil.rmtree(P)
    P.mkdir();OUT.mkdir(parents=True,exist_ok=True)
    pkg={'name':ID,'version':VER,'description':DESC,'main':'javascript/app.js','author':'Seldo','license':'MIT','mguHmi':['ID7'],'engines':{'node':'>=8.7.0'},'oapAppSettings':{'maxDiskUsage':20971520,'cpuLimit':30,'memoryThresholdKB':131072,'priority':'PRIO_LOW','visibility':'FOREGROUND','latencyClass':'FOREGROUND','loggingId':'FCDG','userLoginRequired':False,'backgroundPriority':200,'someipManifest':'manifest.json'}}
    dump(P/'package.json',pkg)
    # Platform-only interfaces. Remove ID8-only and unrelated vehicle signals.
    proxies={k:v for k,v in PLATFORM_PROXIES.items() if not any(t in k for t in ('.entrypoint2.','.remote2.','.resourcemanagement2.','PrivateEntryPoint2','.vehicle.Vehicle','EnvironmentalInformation'))}
    dump(P/'manifest.json',{'proxies':proxies,'services':PLATFORM_SERVICES})
    shutil.copy(HERE/'permissions.json',P/'permissions.json')
    shutil.copy(HERE/'LICENSE-MGU-KIT.txt',P/'LICENSE-MGU-KIT.txt')
    dump(P/'npm-shrinkwrap.json',{'name':ID,'version':VER,'lockfileVersion':1})
    dump(P/'config'/'base.json',{'rhmiLoadingEnabled':True,'entryPointLoadingEnabled':True,'settings':{ID:{}}})
    (P/'javascript').mkdir()
    for f in ('app.js','flow.js'):shutil.copy(HERE/f,P/'javascript'/f)
    shutil.copy(BASE/'bench-video'/'front.js',P/'javascript'/'front.js')
    rh=P/'rhmiData'
    dump(rh/'application.json',{'schemaVersion':'1.3.0','application':{'uuid':u('app'),'type':'OnlineApp','name':ID,'vendor':'Seldo','version':VER,'defaultLanguage':'en_GB','stringBundleUuid':u('strings'),'resourceBundleUuid':u('resources'),'entryPoints':[{'name':ID.upper()+'_ENTRY','uuid':u('entry'),'textId':'SID_TITLE','icon':'frontcam.png','insertionStateId':20974,'insertionFocusId':2,'insertionMode':'INSERT_BELOW','insertionOrder':0,'insertionPriority':0,'previewType':'NONE','bookmarkable':True,'private':False,'appearance':'DEFAULT','isGroupHeader':False,'insertionGroup':0}],'uiDescriptions':[{'applicationFilePath':'./uiDescriptions/ID7/application.xml','uiDescriptionFilePath':'./uiDescriptions/ID7/uiDescription.json','hmi':['ID7']}],'variantGroups':[{'stringsPath':'./variantGroups/Common/texts','resourcesPath':'./variantGroups/Common/images','hmi':['ID7'],'brands':['BMW']}]}})
    x,d,s=build_ui(); dr=rh/'uiDescriptions'/'ID7';dr.mkdir(parents=True)
    (dr/'application.xml').write_bytes(x);dump(dr/'uiDescription.json',d)
    for lang in ('de_DE','en_GB','en_US'):dump(rh/'variantGroups'/'Common'/'texts'/(lang+'.json'),s)
    im=rh/'variantGroups'/'Common'/'images';im.mkdir(parents=True)
    (im/'frontcam.png').write_bytes(icon());(OUT/'frontcam.png').write_bytes(icon())
    tgz=OUT/(ID+'@'+VER+'.tgz')
    import gzip
    def normalize(t):
        t.uid=t.gid=t.mtime=0
        t.uname=t.gname=''
        t.mode=0o755 if t.isdir() else 0o644
        return t
    with tgz.open('wb') as raw, gzip.GzipFile(filename='',fileobj=raw,mode='wb',mtime=0) as compressed:
        with tarfile.open(fileobj=compressed,mode='w') as f:f.add(P,arcname='package',filter=normalize)
    data=tgz.read_bytes()
    dump(OUT/'catalog.json',{'schema':2,'components':[{'id':ID,'kind':'app','title':TITLE,'description':DESC,'version':VER,'author':'Seldo','artifact':{'name':tgz.name,'size':len(data),'sha256':hashlib.sha256(data).hexdigest(),'url':tgz.name},'icon':'frontcam.png','iconSha256':hashlib.sha256(icon()).hexdigest(),'optional':True,'uninstallable':True,'mguHmi':['ID7']}]})
    print(tgz, len(data),'bytes')
if __name__=='__main__':build()
