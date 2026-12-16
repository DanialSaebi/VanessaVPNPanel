from datetime import datetime
from zoneinfo import ZoneInfo
import os,json,time,sqlite3,secrets,hashlib,hmac,threading,socket,re,uuid,subprocess,ipaddress
from pathlib import Path
from urllib.parse import urlsplit,parse_qsl
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
os.umask(0o077)
os.chdir('/data')
domain=os.environ['DOMAIN']
def write(name,value):
    p=Path(name+'.tmp')
    p.write_text(value)
    p.replace(name)
def digest(p):
    return hashlib.scrypt(p.encode(),salt=Path('salt').read_bytes(),n=32768,r=8,p=1,maxmem=67108864).hex()
if not Path('admin').exists():
    write('salt',secrets.token_hex(24))
    pw=secrets.token_urlsafe(20)
    write('initial',pw)
    write('admin',digest(pw))
def sql(query,*args):
    db=sqlite3.connect('users.db')
    db.row_factory=sqlite3.Row
    try:
        with db:return [dict(r) for r in db.execute(query,args)]
    finally:db.close()
TEHRAN=ZoneInfo('Asia/Tehran')
columns={r['name'] for r in sql('pragma table_info(users)')}
for column in ('duration_days','activated_ts'):
    if column not in columns:
        sql(f'alter table users add column {column} integer not null default 0')

if 'cert_id' not in columns:
    sql('alter table users add column cert_id text')

def panel_path():
    file=Path('panel_path')
    return file.read_text().strip() if file.exists() else ''

def check(ok):
    if not ok: raise ValueError()
def configure(link,dns,mode=True):
    u=urlsplit(link.strip())
    q=dict(parse_qsl(u.query,strict_parsing=True))
    check(u.scheme=='vless' and u.port and not u.password and not u.path and re.fullmatch('[a-z0-9.-]{1,253}',u.hostname))
    check(set(q)<=set('type security encryption sni alpn fp'.split()) and q.get('type','tcp')=='tcp' and q.get('security')=='tls' and q.get('encryption','none')=='none')
    host=q.get('sni') or u.hostname
    check(re.fullmatch('[a-zA-Z0-9.-]{1,253}',host))
    tls=dict(serverName=host,fingerprint=q.get('fp','chrome'))
    if q.get('alpn'):
        tls['alpn']=q['alpn'].split(',')
        check(set(tls['alpn'])<={'http/1.1','h2'})
    check(tls['fingerprint'] in 'chrome firefox safari ios android edge random'.split())
    peer=dict(address=u.hostname,port=u.port,users=[dict(id=str(uuid.UUID(u.username)),encryption='none')])
    out=dict(protocol='vless',settings=dict(vnext=[peer]),streamSettings=dict(network='tcp',security='tls',tlsSettings=tls))
    cfg=dict(log=dict(loglevel='warning'),inbounds=json.loads(Path('inbounds.json').read_text()),outbounds=[out])
    servers=[str(ipaddress.IPv4Address(x.strip())) for x in dns.split(',')]
    check(1<=len(servers)<=3)
    write('test.json',json.dumps(cfg))
    subprocess.run(['/xray','run','-test','-c','test.json'],capture_output=True,check=True,timeout=5)
    Path('test.json').replace('current.json')
    write('options.conf',''.join(f'push "dhcp-option DNS {s}"\n' for s in servers))
    write('settings',json.dumps(dict(link=link,dns=dns,target=f'{u.hostname}:{u.port}')))
    if mode:write('reload',mode)
if not Path('settings').exists():
    peer=json.loads(Path('original.json').read_text())['outbounds'][0]['settings']['vnext'][0]
    configure('vless://{}@{}:{}?security=tls&type=tcp&fp=chrome&alpn=h2%2Chttp%2F1.1&encryption=none'.format(peer['users'][0]['id'],peer['address'],peer['port']),'1.1.1.1,8.8.8.8',False)
    Path('original.json').unlink()
def manage(cmd):
    with socket.socket(socket.AF_UNIX) as s:
        s.settimeout(2)
        s.connect('control.sock')
        s.sendall((cmd+'\nquit\n').encode())
        return s.makefile().read()
def live():
    rows={}
    try:
        if time.time()-os.stat('status.log').st_mtime>10:return None
        for line in Path('status.log').read_text().splitlines()[3:]:
            if line=='ROUTING TABLE':break
            name,addr,a,b,*_=line.split(',')
            rows[name]=int(a)+int(b)
        else:return None
        return rows
    except (OSError,ValueError):return None
def blocked(r,n):
    return (r['expire_ts'] and r['expire_ts']<=time.time()) or (r['vol_limit'] and r['vol_used']+n>=r['vol_limit'])
def enforce():
    while True:
        time.sleep(4)
        try:
            for name,n in (live() or {}).items():
                row=sql('select * from users where username=?',name)
                if re.fullmatch('[A-Za-z0-9_-]+',name) and (not row or blocked(row[0],n)):manage('kill '+name)
        except Exception:print('quota check failed')
sessions={}
attempts={}
lock=threading.Lock()
def profile(name):
    import tempfile
    check(re.fullmatch('[A-Za-z0-9_-]{1,32}',name))
    sql('update users set cert_id=? where username=? and cert_id is null',secrets.token_hex(16),name)
    rows=sql('select cert_id from users where username=?',name)
    check(rows)
    identity=rows[0]['cert_id']
    check(re.fullmatch('[0-9a-f]{32}',identity))
    with tempfile.TemporaryDirectory() as tmp:
        key=Path(tmp)/'client.key'
        ext=Path(tmp)/'extensions'
        ext.write_text('basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth\n')
        csr=subprocess.check_output(['openssl','req','-new','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
            '-noenc','-keyout',str(key),'-subj','/CN='+identity],stderr=subprocess.PIPE,timeout=10)
        cert=subprocess.check_output(['openssl','x509','-req','-sha256','-CA','pki/ca.crt','-CAkey','pki/ca.key',
            '-set_serial',str(secrets.randbits(159) or 1),'-days','825','-extfile',str(ext)],input=csr,stderr=subprocess.PIPE,timeout=10)
        return f"""client
dev tun
proto tcp-client
remote {domain} 8443
resolv-retry infinite
persist-key
persist-tun
auth-user-pass
remote-cert-tls server
tls-version-min 1.2
<ca>
{Path('pki/ca.crt').read_text().strip()}
</ca>
<cert>
{cert.decode().strip()}
</cert>
<key>
{key.read_text().strip()}
</key>
"""

def change(d):
    op=d['op']
    if op=='path':
        path=d['path'].strip().strip('/')
        check(len(path)<=128 and (not path or re.fullmatch(r'[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*',path)))
        write('panel_path','/'+path if path else '')
        return
    if op=='admin':
        check(hmac.compare_digest(digest(d['old']),Path('admin').read_text()) and 14<=len(d['password'])<=128)
        write('admin',digest(d['password']))
        Path('initial').unlink(missing_ok=True)
        sessions.clear()
        return
    if op=='config':
        prev=json.loads(Path('settings').read_text())
        configure(d['link'].strip() or prev['link'],d['dns'],'all' if d['dns']!=prev['dns'] else 'proxy')
        return
    name=d['name']
    check(re.fullmatch('[A-Za-z0-9_-]{1,32}',name))
    if op=='delete':sql('delete from users where username=?',name)
    elif op=='reset':sql('update users set vol_used=0 where username=?',name)
    elif op in ('add','edit'):
        limit=int(float(d['limit'] or 0)*2**30)
        mode=d['mode']
        check(mode in ('fixed','days','none'))
        days=exp=0
        if mode=='days':
            check(re.fullmatch('[0-9]{1,5}',d['days']))
            days=int(d['days'])
            check(1<=days<=36500)
        elif mode=='fixed':
            stamp=datetime.strptime(d['expiry'],'%Y-%m-%dT%H:%M:%S')
            exp=int(stamp.replace(tzinfo=TEHRAN).timestamp())
            check(exp>0)
        check(0<=limit<2**62 and 0<=exp<253402300800)
        pw=d['password']
        if pw:
            check(re.fullmatch('[!-~]{10,100}',pw))
            hashed=subprocess.check_output(['openssl','passwd','-6','-stdin'],input=pw.encode()).decode().strip()
        if op=='add':
            check(pw)
            sql('insert into users(username,pass,vol_limit,expire_ts,created_ts,duration_days) values(?,?,?,?,?,?)',name,hashed,limit,exp,int(time.time()),days)
        else:
            sql("""update users set pass=coalesce(?,pass), vol_limit=?, duration_days=?,
                   activated_ts=case when ?=0 then 0 else activated_ts end,
                   expire_ts=case when ?>0 and activated_ts>0 then activated_ts+?*86400 else ? end
                   where username=?""",hashed if pw else None,limit,days,days,days,days,exp,name)
            if not pw:return
    else:check(op=='kick')
    if op in ('delete','edit','kick'):manage('kill '+name)
class Handler(BaseHTTPRequestHandler):
    timeout=8
    def log_message(self,*a):pass
    def send(self,data={},code=200,cookie=None,mime='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',mime)
        if mime=='application/x-openvpn-profile':
            self.send_header('Content-Disposition','attachment; filename="VanessaVPN.ovpn"')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
        if cookie is not None:self.send_header('Set-Cookie',f'__Host-session={cookie}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age={28800 if cookie else 0}')
        self.end_headers()
        self.wfile.write((data if isinstance(data,str) else json.dumps(data)).encode())
    def token(self):
        return dict(x.strip().partition('=')[::2] for x in self.headers.get('Cookie','').split(';')).get('__Host-session','')
    def route(self):
        prefix=panel_path()
        path=self.path.partition('?')[0]
        if prefix and path==prefix and self.command=='GET':
            self.send_response(302)
            self.send_header('Location',prefix+'/')
            self.send_header('Cache-Control','no-store')
            self.end_headers()
            return False
        if not path.startswith(prefix+'/'):
            self.send({},404)
            return False
        self.path=path[len(prefix):]
        return True

    def do_GET(self):
        if not self.route():return
        if self.path=='/':return self.send(Path('/index.html').read_text(),mime='text/html; charset=utf-8')
        if sessions.get(self.token(),0)<time.time():return self.send({},401)
        if self.path=='/connection':
            return self.send(json.loads(Path('settings').read_text()))
        if self.path!='/state':return self.send({},404)
        online=live()
        users=sql('select username,vol_limit,vol_used,expire_ts,duration_days,activated_ts,last_connect,last_ip from users order by username')
        for r in users:
            n=(online or {}).get(r['username'])
            r['active']=n is not None
            r['blocked']=bool(blocked(r,n or 0))
            r['vol_used']+=n or 0
        cfg=json.loads(Path('settings').read_text())
        del cfg['link']
        self.send(dict(**cfg,path=panel_path()+"/",now=int(time.time()),domain=domain,users=users,up=online is not None,initial=Path('initial').exists()))
    def do_POST(self):
        if not self.route():return
        if self.headers.get('Origin')!='https://'+domain+':9443' or self.headers.get('Content-Type')!='application/json':return self.send({},403)
        try:
            size=int(self.headers['Content-Length'])
            check(0<size<=8192)
            d=json.loads(self.rfile.read(size))
            with lock:
                now=time.time()
                if self.path=='/login':
                    ip=self.headers.get('X-Forwarded-For')
                    for key in list(attempts):
                        if attempts[key][-1]<now-300:del attempts[key]
                    tries=attempts[ip]=[t for t in attempts.get(ip,[]) if t>now-300]
                    if len(tries)>=6:return self.send({},429)
                    if not hmac.compare_digest(digest(d['password']),Path('admin').read_text()) or d['name']!='admin':
                        tries.append(now)
                        return self.send({},401)
                    attempts.pop(ip,None)
                    for key in list(sessions):
                        if sessions[key]<now:del sessions[key]
                    token=secrets.token_urlsafe(32)
                    sessions[token]=now+28800
                    return self.send(cookie=token)
                if sessions.get(self.token(),0)<now:return self.send({},401)
                if self.path=='/profile':
                    return self.send(profile(d['name']),mime='application/x-openvpn-profile')
                if self.path=='/logout':
                    sessions.pop(self.token(),None)
                    return self.send(cookie='')
                check(self.path=='/change')
                change(d)
                self.send()
        except Exception:self.send({},400)
threading.Thread(target=enforce,daemon=True).start()
ThreadingHTTPServer(('0.0.0.0',8080),Handler).serve_forever()
