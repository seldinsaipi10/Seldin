import json,tarfile,hashlib,xml.etree.ElementTree as ET
from pathlib import Path
base=Path(__file__).resolve().parents[1]
folder=base/'USB'/'mgu-repo'/'seldo-frontcam'
cat=json.loads((folder/'catalog.json').read_text())
app=cat['components'][0]; art=app['artifact']; p=folder/art['name']
assert len(p.read_bytes())==art['size']
assert hashlib.sha256(p.read_bytes()).hexdigest()==art['sha256']
with tarfile.open(p) as t:
    assert all(not x.issym() and not x.islnk() and '..' not in Path(x.name).parts for x in t)
    def read(name):return t.extractfile('package/'+name).read()
    pkg=json.loads(read('package.json'))
    assert pkg['name']==app['id'] and pkg['version']==app['version'] and pkg['mguHmi']==['ID7']
    assert not pkg.get('mguAppStartType') and not pkg.get('mguInternet')
    assert not any('node_modules' in n or n.endswith('.so') or n.endswith('component.json') for n in t.getnames())
    assert pkg['main']=='javascript/app.js'
    assert read('javascript/front.js')==(base/'bench-video/front.js').read_bytes()
    assert read('javascript/app.js')==(base/'source/app.js').read_bytes()
    assert app['optional'] and not app.get('requires')
    assert hashlib.sha256((folder/app['icon']).read_bytes()).hexdigest()==app['iconSha256']
    manifest=json.loads(read('manifest.json'))
    assert not any(any(s in k.lower() for s in ('camera','icam','kombi','diag','parking','vehicle.vehicle')) for k in manifest['proxies'])
    desc=json.loads(read('rhmiData/application.json'))
    assert desc['application']['name']==pkg['name']
    assert all(x['hmi']==['ID7'] for x in desc['application']['uiDescriptions'])
    xml=ET.fromstring(read('rhmiData/uiDescriptions/ID7/application.xml'))
    ui=json.loads(read('rhmiData/uiDescriptions/ID7/uiDescription.json'))
    strings=json.loads(read('rhmiData/variantGroups/Common/texts/de_DE.json'))
    assert {x.attrib['id'] for x in xml.findall('container')}==set(ui['containers'])
    seen=set()
    for c in ui['containers'].values():
        for i,v in c['components'].items():
            assert v['name'] not in seen;seen.add(v['name'])
            assert xml.find(".//component[@id='%s']"%i) is not None
            for row in v.get('rows',[]):
                for cell in row.values():assert cell['type']!='StringId' or cell['value'] in strings
    assert read('rhmiData/variantGroups/Common/images/frontcam.png').startswith(b'\x89PNG')
print('PASS: catalog SHA-256, tar safety, ID7 OAP metadata, manifests, no camera/cluster interfaces, RHMI resources and icon')
