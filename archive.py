from pathlib import Path
import sqlite3,zipfile,os
os.chdir('/src')
with sqlite3.connect('file:data/users.db?mode=ro',uri=True) as db, sqlite3.connect('/out/users.db') as copy:
    db.backup(copy)
    assert copy.execute('pragma integrity_check').fetchone()[0]=='ok'
with zipfile.ZipFile('/out/transfer.zip','w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
    for f in Path('.').rglob('*'):
        if '.git' not in f.parts and '.idea' not in f.parts and not f.name.startswith('status-') and not f.is_symlink() and f.is_file() and f.name!='images.tar' and str(f) not in ('data/status.log','data/reload','data/users.db','data/test.json') and not f.name.endswith(('.tmp','-wal','-shm','-journal','.lock')):
            z.write(f)
    z.write('/out/users.db','data/users.db')
    z.write('/out/images.tar','images.tar')
with zipfile.ZipFile('/out/transfer.zip') as z:
    assert z.testzip() is None
