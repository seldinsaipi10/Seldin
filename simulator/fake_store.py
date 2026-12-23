"""Fake Store catalog/package validation; only temporary local directories."""
from pathlib import Path, PurePosixPath
import copy, hashlib, io, json, shutil, tarfile, tempfile
import re
MAX=4*1024*1024
def inspect(catalog,folder,firmware):
    assert catalog['schema']==2
    comp=catalog['components'][0]
    assert comp['kind']=='app' and firmware in comp['mguHmi']
    assert re.fullmatch(r'[a-z0-9_]+',comp['id'])
    assert re.fullmatch(r'\d+\.\d+\.\d+',comp['version'])
    art=comp['artifact'];name=comp['id']+'@'+comp['version']+'.tgz'
    assert art['name']==name and art['url']==name
    data=(folder/name).read_bytes()
    assert len(data)==art['size']<=MAX and hashlib.sha256(data).hexdigest()==art['sha256']
    files={}
    with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:
        total=0
        for member in archive:
            p=PurePosixPath(member.name)
            assert not p.is_absolute() and '..' not in p.parts and p.parts[0]=='package'
            assert member.isfile() or member.isdir()
            if member.isdir():continue
            assert member.size<=MAX
            total+=member.size; assert total<=MAX
            k=str(PurePosixPath(*p.parts[1:]));assert k not in files
            files[k]=archive.extractfile(member).read()
    m=json.loads(files['package.json'])
    assert m['name']==comp['id'] and m['version']==comp['version'] and firmware in m['mguHmi']
    assert m['main'] in files and not m.get('mguAppStartType') and not m.get('mguInternet')
    assert all(not f.startswith('node_modules/') and not f.endswith(('.so','component.json')) for f in files)
    return comp,files
def install(catalog,folder,root,firmware='ID7'):
    comp,files=inspect(catalog,folder,firmware)
    target=root/comp['id']
    assert not target.exists()
    stage=root/('.stage_'+comp['id'])
    assert not stage.exists()
    try:
        for name,data in files.items():
            dest=stage/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(data)
        stage.rename(target)
    finally:
        if stage.exists():shutil.rmtree(stage)
    return target
def test(folder):
    c=json.loads((folder/'catalog.json').read_text()); results=[]
    def case(name,fn):
        try:fn();results.append({'name':name,'status':'PASS'})
        except Exception as e:results.append({'name':name,'status':'FAIL','detail':repr(e)})
    with tempfile.TemporaryDirectory(prefix='fake-mgu-store-') as d:
        root=Path(d)/'installed';root.mkdir(); sentinel=root/'BMW-stock';sentinel.mkdir();(sentinel/'untouched').write_text('OEM')
        def reject(mod,platform='ID7',src=folder):
            before=sorted(root.iterdir())
            try:install(mod,src,root,platform)
            except (AssertionError,ValueError,KeyError,FileNotFoundError,tarfile.TarError):pass
            else:raise RuntimeError('invalid package installed')
            assert sorted(root.iterdir())==before
        def normal():
            p=install(c,folder,root);assert (p/'package.json').is_file()
            assert (sentinel/'untouched').read_text()=='OEM'
            shutil.rmtree(p);assert not p.exists() and (sentinel/'untouched').read_text()=='OEM'
        case('Virtuelle Installation und Deinstallation ohne OEM-Dateien zu veraendern',normal)
        case('ID8-Ziel abweisen',lambda:reject(c,'ID8'))
        wrong=copy.deepcopy(c);wrong['components'][0]['artifact']['sha256']='0'*64
        case('Falsche Pruefsumme abweisen',lambda:reject(wrong))
        wrong=copy.deepcopy(c);wrong['components'][0]['artifact']['size']+=1
        case('Falsche Paketgroesse abweisen',lambda:reject(wrong))
        wrong=copy.deepcopy(c);wrong['components'][0]['artifact']['url']='../unsafe.tgz'
        case('Pfad ausserhalb der Quelle abweisen',lambda:reject(wrong))
        wrong=copy.deepcopy(c);wrong['components'][0]['id']='../../BMW-stock'
        case('Ungueltige App-ID abweisen',lambda:reject(wrong))
        def overwrite():
            p=install(c,folder,root);reject(c);shutil.rmtree(p)
        case('Vorhandene Installation nicht blind ueberschreiben',overwrite)
        def modified_archive(kind):
            with tempfile.TemporaryDirectory() as source:
                s=Path(source);cc=copy.deepcopy(c);a=cc['components'][0]['artifact'];original=folder/a['name'];dst=s/a['name']
                with tarfile.open(original,'r:gz') as orig,tarfile.open(dst,'w:gz') as out:
                    for m in orig:
                        if m.isfile():
                            payload=orig.extractfile(m).read()
                            if kind=='manifest' and m.name=='package/package.json':
                                p=json.loads(payload);p['name']='BMW-stock';payload=json.dumps(p).encode();m.size=len(payload)
                            out.addfile(m,io.BytesIO(payload))
                        else:out.addfile(m)
                    if kind=='traversal':
                        m=tarfile.TarInfo('package/../../BMW-stock/untouched');m.size=3;out.addfile(m,io.BytesIO(b'BAD'))
                    elif kind=='symlink':
                        m=tarfile.TarInfo('package/link');m.type=tarfile.SYMTYPE;m.linkname='../../BMW-stock';out.addfile(m)
                a['sha256']=hashlib.sha256(dst.read_bytes()).hexdigest();a['size']=dst.stat().st_size
                reject(cc,src=s);assert (sentinel/'untouched').read_text()=='OEM'
        for kind,name in [('manifest','Abweichende Paketidentitaet abweisen'),('traversal','Manipulierten Archivpfad abweisen'),('symlink','Symbolischen Link im Archiv abweisen')]:
            case(name,lambda k=kind:modified_archive(k))
    return {'emulator':'Local synthetic Store, not actual BMW Store code','total':len(results),'passed':sum(c['status']=='PASS' for c in results),'failed':sum(c['status']=='FAIL' for c in results),'cases':results}
if __name__=='__main__':
    import sys
    r=test(Path(sys.argv[1]));print(json.dumps(r,indent=2));sys.exit(bool(r['failed']))
