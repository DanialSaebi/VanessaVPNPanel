from datetime import datetime
from zoneinfo import ZoneInfo
from routing import settings,compile_policy,check,outbound,dns_servers,validate_filename
from cryptography.fernet import Fernet, InvalidToken
import logging,sys
import admin_auth, releases
import os,json,time,sqlite3,secrets,hashlib,threading,socket,re,subprocess
from pathlib import Path

from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
logging.basicConfig(level=logging.INFO,format="%(asctime)s | %(levelname)s | %(message)s",datefmt="%Y-%m-%d %H:%M:%S")
def fatal(kind,error,trace):
    log.error("Panel stopped (%s at line %d)",kind.__name__,trace.tb_lineno if trace else 0)
sys.excepthook=fatal
logging.addLevelName(logging.WARNING,"WARN")
log=logging.getLogger("panel")

# Never include request fields, paths, exception text or credentials in logs.
CHANGES={
    'add':'User created','edit':'User updated','delete':'User removed',
    'kick':'Disconnect requested','reset':'Usage reset','admin':'Admin password updated',
    'path':'Panel address updated','config':'Network configuration saved',
    'filename':'Profile filename updated'
}

os.umask(0o077)
os.chdir('/data')
domain=os.environ['DOMAIN']
panel_port=int(os.environ.get('PANEL_PORT','9443'))
origin='https://'+domain+('' if panel_port==443 else f':{panel_port}')
vpn_base=int(os.environ.get('VPN_BASE','8443'))
def write(name,value):
    p=Path(name+'.tmp')
    p.write_text(value)
    p.replace(name)
if not Path('admin').exists():
    write('salt',secrets.token_hex(24))
    pw=secrets.token_urlsafe(20)
    write('initial',pw)
    write('admin',admin_auth.record(pw, 'admin'))
def sql(query,*args):
    db=sqlite3.connect('users.db')
    db.row_factory=sqlite3.Row
    try:
        with db:return [dict(r) for r in db.execute(query,args)]
    finally:db.close()
TEHRAN=ZoneInfo('Asia/Tehran')
sql("""create table if not exists users(
    username text primary key, pass text not null, vol_limit integer not null default 0,
    vol_used integer not null default 0, expire_ts integer not null default 0,
    created_ts integer not null default 0,last_connect integer default 0,
    last_disconnect integer default 0,last_ip text default '')""")
columns={r['name'] for r in sql('pragma table_info(users)')}
for column in ('duration_days','activated_ts'):
    if column not in columns:
        sql(f'alter table users add column {column} integer not null default 0')

if 'ports' not in columns:
    sql("alter table users add column ports text not null default '8443'")
if 'subscription' not in columns:
    sql('alter table users add column subscription text')
for column,kind in [('vpn_secret','blob'),('share_access','integer not null default 0')]:
    if column not in columns:
        sql(f'alter table users add column {column} {kind}')
keyfile=Path('subscription.key')
if not keyfile.exists():
    if sql('select 1 from users where vpn_secret is not null limit 1'):
        raise RuntimeError('Restore subscription.key from backup')
    write(str(keyfile),Fernet.generate_key().decode())
vault=Fernet(keyfile.read_bytes())
sql('create unique index if not exists user_sub on users(subscription)')

def panel_path():
    file=Path('panel_path')
    return file.read_text().strip() if file.exists() else ''

def configure(cfg,mode):
    config,options=compile_policy(cfg)
    write('test.json',json.dumps(config))
    subprocess.run(['/xray','run','-test','-c','test.json'],capture_output=True,check=True,timeout=10)
    write('options.conf',options)
    write('ports',' '.join(cfg['inbounds']))
    write('settings',json.dumps(cfg))
    Path('test.json').replace('current.json')
    if mode:
        try:
            if Path('reload').read_text()=='all':mode='all'
        except FileNotFoundError:pass
        write('reload',mode)

if not Path('settings').exists() and not Path('original.json').exists():
    write('setup','pending')
    configure(dict(outbounds=[dict(tag='default',link='')],dns='1.1.1.1,8.8.8.8',
                   inbounds={'8443':'Main'},rules=[],dnsRoute='',filename='VanessaVPN'),False)
elif not Path('settings').exists():
    peer=json.loads(Path('original.json').read_text())['outbounds'][0]['settings']['vnext'][0]
    link='vless://{}@{}:{}?security=tls&type=tcp&fp=chrome&alpn=h2%2Chttp%2F1.1&encryption=none'.format(peer['users'][0]['id'],peer['address'],peer['port'])
    configure(dict(outbounds=[dict(tag='default',link=link)],dns='1.1.1.1,8.8.8.8',
                   inbounds={'8443':'Main'},rules=[],dnsRoute='',filename='VanessaVPN'),False)
    Path('original.json').unlink()

def setup_error(data, link_only=False):
    link = data.get('link')
    if not isinstance(link, str):
        return 'link'
    if link.strip():
        try:
            parsed = outbound(link.strip())
            if link_only:
                subprocess.run(['/xray', 'run', '-test', '-c', 'stdin:'],
                               input=json.dumps({'outbounds':[parsed]}).encode(),
                               capture_output=True, check=True, timeout=10)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            return 'xray'
        except (ValueError, TypeError, AttributeError):
            return 'link'
    if link_only:
        return
    password = data.get('password')
    if not isinstance(password, str) or not 14 <= len(password) <= 128:
        return 'password'
    try:
        dns_servers(data['dns'].strip() or '1.1.1.1,8.8.8.8')
    except (ValueError, KeyError, AttributeError):
        return 'dns'
    try:
        validate_filename(data['filename'].strip() or 'VanessaVPN')
    except (ValueError, KeyError, AttributeError):
        return 'filename'


def finish_setup(data):
    password=data['password']
    new_hash=admin_auth.record(password, admin_auth.credentials()[0])
    cfg=settings()
    cfg['outbounds']=[dict(tag='default',link=data['link'].strip())]
    cfg['dns']=data['dns'].strip() or '1.1.1.1,8.8.8.8'
    cfg['filename']=data['filename'].strip() or 'VanessaVPN'
    configure(cfg,'all')
    write('admin',new_hash)
    Path('initial').unlink(missing_ok=True)
    Path('setup').unlink()
    sessions.clear()
    log.info("Setup complete")

def manage(cmd):
    for port in settings()['inbounds']:
        try:
            with socket.socket(socket.AF_UNIX) as sock:
                sock.settimeout(1)
                sock.connect(f'control-{port}.sock')
                sock.sendall((cmd+'\nquit\n').encode())
                sock.makefile().read()
        except OSError:log.warning("VPN control socket unavailable on port %s",port if re.fullmatch(r"[0-9]{4}",port) else "unknown")

def live():
    rows={}
    healthy=True
    for port in settings()['inbounds']:
        try:
            path=Path(f'status-{port}.log')
            if time.time()-path.stat().st_mtime>10:raise ValueError()
            for line in path.read_text().splitlines()[3:]:
                if line=='ROUTING TABLE':break
                name,addr,a,b,*_=line.split(',')
                rows[name]=rows.get(name,0)+int(a)+int(b)
            else:healthy=False
        except (OSError,ValueError):healthy=False
    return rows,healthy

def blocked(r,n):
    return not r['ports'] or (r['expire_ts'] and r['expire_ts']<=time.time()) or (r['vol_limit'] and r['vol_used']+n>=r['vol_limit'])
def enforce():
    failing=False
    while True:
        time.sleep(4)
        try:
            for name,n in live()[0].items():
                row=sql('select * from users where username=?',name)
                if re.fullmatch('[A-Za-z0-9_-]+',name) and (not row or blocked(row[0],n)):manage('kill '+name)
            if failing:log.info("Quota checks resumed")
            failing=False
        except Exception:
            if not failing:log.error("Quota check failed")
            failing=True
sessions={}
attempts={}
lock=threading.Lock()
def profile(port):
    check(port in settings()["inbounds"])
    return f"""client
dev tun
proto tcp-client
remote {domain} {vpn_base+int(port)-8443}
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
{Path('pki/shared.crt').read_text().strip()}
</cert>
<key>
{Path('pki/shared.key').read_text().strip()}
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
        check(admin_auth.verify(d['old'], admin_auth.credentials()[0]) and 14<=len(d['password'])<=128)
        write('admin',admin_auth.record(d['password'], admin_auth.credentials()[0]))
        Path('initial').unlink(missing_ok=True)
        sessions.clear()
        return
    if op=='filename':
        cfg=settings()
        check(re.fullmatch(r'[A-Za-z0-9_-][A-Za-z0-9_. -]{0,62}', d['filename']))
        cfg['filename']=d['filename']
        write('settings',json.dumps(cfg))
        return
    if op=='config':
        prev=settings()
        cfg={key:d[key] for key in ('outbounds','rules','inbounds','dns','dnsRoute','filename')}
        cfg['groups']=d.get('groups',prev['groups'])
        mode='all' if cfg['dns']!=prev['dns'] or cfg['inbounds'].keys()!=prev['inbounds'].keys() else 'proxy'
        configure(cfg,mode)
        for port in prev['inbounds'].keys()-cfg['inbounds'].keys():
            sql("update users set ports=trim(replace(','||ports||',',?,','),',')",','+port+',')
        return
    name=d['name']
    check(re.fullmatch('[A-Za-z0-9_-]{1,32}',name))
    if op=='delete':sql('delete from users where username=?',name)
    elif op=='reset':sql('update users set vol_used=0 where username=?',name)
    elif op in ('add','edit'):
        members=d['ports']
        check(isinstance(members,list) and set(members)<=settings()['inbounds'].keys())
        ports=','.join(sorted(set(members)))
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
            sql('insert into users(username,pass,vol_limit,expire_ts,created_ts,duration_days,ports,vpn_secret) values(?,?,?,?,?,?,?,?)',name,hashed,limit,exp,int(time.time()),days,ports,vault.encrypt(pw.encode()))
        else:
            previous=sql('select ports from users where username=?',name)[0]['ports']
            sql("""update users set ports=?,pass=coalesce(?,pass),
                   vpn_secret=coalesce(?,vpn_secret),
                   subscription=case when ? and share_access then null else subscription end, vol_limit=?, duration_days=?,
                   activated_ts=case when ?=0 then 0 else activated_ts end,
                   expire_ts=case when ?>0 and activated_ts>0 then activated_ts+?*86400 else ? end
                   where username=?""",ports,hashed if pw else None,vault.encrypt(pw.encode()) if pw else None,bool(pw),limit,days,days,days,days,exp,name)
            if not pw and previous==ports:return
    else:check(op=='kick')
    if op in ('delete','edit','kick'):manage('kill '+name)
PAGES={'overview','users','subscriptions','domain-groups','inbounds','outbounds','routing','dns','settings','panel-path','security','updates'}

class PanelServer(ThreadingHTTPServer):
    def handle_error(self,request,client_address):
        import sys
        error=sys.exc_info()[0]
        if not issubclass(error,(ConnectionError,TimeoutError)):
            log.error("Request failed (%s)",error.__name__)

class Handler(BaseHTTPRequestHandler):
    timeout=8
    def log_message(self,*a):pass
    def send(self,data={},code=200,cookie=None,mime='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',mime)
        if mime=='application/x-openvpn-profile':
            self.send_header('Content-Disposition',f'attachment; filename="{settings()["filename"]}.ovpn"')
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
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
        path=self.path.partition('?')[0]
        if path in ('/favicon.svg','/favicon.ico'):
            return self.send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#090d12"/><path fill="#66f3ca" d="M2 5h10l10 18-5 11Z"/><path fill="#2fc69f" d="M18 37 29 5h9L23 37Z"/><path fill="#abffe7" d="M16 5h9l-4 10Z"/></svg>',mime='image/svg+xml')
        match=re.fullmatch(r'/sub/([A-Za-z0-9_-]{43})(?:/(status|password|profile/([0-9]{4})))?',path)
        if match:
            token,action,port=match.groups()
            rows=sql("""select username,vol_limit,vol_used,expire_ts,duration_days,ports,
                     share_access,vpn_secret,last_connect from users where subscription=?""",
                     hashlib.sha256(token.encode()).hexdigest())
            if not rows:return self.send({},404)
            if not action:return self.send(Path('/account.html').read_text(),mime='text/html; charset=utf-8')
            r=rows[0]
            online,healthy=live()
            n=online.get(r['username'],0)
            cfg=settings()
            allowed={k:v for k,v in cfg['inbounds'].items() if k in r['ports'].split(',')}
            enabled=bool(r['share_access'] and allowed and not blocked(r,n))
            if action=='password':
                if not enabled or not r['vpn_secret']:return self.send({},403)
                try:return self.send(dict(password=vault.decrypt(r['vpn_secret']).decode()))
                except InvalidToken:return self.send({},403)
            if port:
                if not enabled or port not in allowed:return self.send({},403)
                return self.send(profile(port),mime='application/x-openvpn-profile')
            status='Suspended' if not allowed else 'Expired' if r['expire_ts'] and r['expire_ts']<=time.time() else 'Quota reached' if blocked(r,n) else ('Online' if r['username'] in online else 'Available' if healthy else 'Status unavailable')
            return self.send(dict(username=r['username'],status=status,used=r['vol_used']+n,
                                  limit=r['vol_limit'],expiry=r['expire_ts'],days=r['duration_days'],
                                  last=r['last_connect'],filename=cfg['filename'],vpnBase=vpn_base,ports=allowed if enabled else {}))
        if not self.route():return
        if self.path=='/' or self.path[1:] in PAGES:return self.send(Path('/index.html').read_text(),mime='text/html; charset=utf-8')
        if sessions.get(self.token(),0)<time.time():return self.send({},401)
        if self.path=='/connection':
            return self.send(settings())
        if self.path!='/state':return self.send({},404)
        online,healthy=live()
        users=sql('select username,vol_limit,vol_used,expire_ts,duration_days,activated_ts,last_connect,last_ip,ports,vpn_secret is not null as can_share from users order by username')
        for r in users:
            n=(online or {}).get(r['username'])
            r['active']=n is not None
            r['blocked']=bool(blocked(r,n or 0))
            r['vol_used']+=n or 0
        cfg=settings()
        cfg['revision']=str(Path('settings').stat().st_mtime_ns)
        del cfg['outbounds'],cfg['rules'],cfg['groups']
        self.send(dict(**cfg,release=releases.info(),adminName=admin_auth.credentials()[0],setup=Path('setup').exists(),vpnBase=vpn_base,path=panel_path()+"/",now=int(time.time()),domain=domain,users=users,up=healthy,initial=Path('initial').exists()))
    def do_POST(self):
        if not self.route():return
        if self.headers.get('Origin')!=origin or self.headers.get('Content-Type')!='application/json':return self.send({},403)
        try:
            size=int(self.headers['Content-Length'])
            check(0<size<=131072)
            d=json.loads(self.rfile.read(size))
            with lock:
                now=time.time()
                if self.path=='/login':
                    ip=self.headers.get('X-Forwarded-For')
                    for key in list(attempts):
                        if attempts[key][-1]<now-300:del attempts[key]
                    tries=attempts[ip]=[t for t in attempts.get(ip,[]) if t>now-300]
                    if len(tries)>=6:return self.send({},429)
                    if not admin_auth.verify(d['password'], d['name']):
                        tries.append(now)
                        log.warning("Admin sign-in rejected" if len(tries)<6 else "Admin sign-in rate limit reached")
                        return self.send({},401)
                    attempts.pop(ip,None)
                    for key in list(sessions):
                        if sessions[key]<now:del sessions[key]
                    token=secrets.token_urlsafe(32)
                    sessions[token]=now+28800
                    log.info("Admin signed in")
                    return self.send(cookie=token)
                if sessions.get(self.token(),0)<now:return self.send({},401)
                if self.path in ('/setup-link', '/setup'):
                    check(Path('setup').exists() and isinstance(d, dict))
                    link_only = self.path == '/setup-link'
                    field = setup_error(d, link_only)
                    if field:
                        return self.send(dict(field=field), 400)
                    if link_only:
                        return self.send()
                    try:
                        finish_setup(d)
                    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                        log.warning("Setup configuration failed Xray validation")
                        return self.send(dict(field='xray'), 422)
                    return self.send(cookie='')
                if Path('setup').exists() and self.path!='/logout':
                    return self.send({},409)
                if self.path=='/check-releases':
                    return self.send(releases.info(force=True))
                if self.path=='/install-release':
                    try:
                        accepted=releases.submit(d['version'])
                    except OSError:
                        return self.send({},503)
                    if not accepted:return self.send({},409)
                    log.info("Administrator requested release %s",d['version'])
                    return self.send({},202)
                if self.path=='/profile':
                    return self.send(profile(d.get('port','8443')),mime='application/x-openvpn-profile')
                if self.path=='/subscription':
                    token=secrets.token_urlsafe(32)
                    key=None if d.get('revoke') else hashlib.sha256(token.encode()).hexdigest()
                    access=bool(key and d.get('access') is True)
                    check(sql('update users set subscription=?,share_access=? where username=? and (not ? or vpn_secret is not null) returning username',key,access,d['name'],access))
                    log.info("Subscription revoked" if not key else "Full subscription created" if access else "Status subscription created")
                    return self.send(dict(url=f'{origin}/sub/{token}' if key else ''))
                if self.path=='/logout':
                    log.info("Admin signed out")
                    sessions.pop(self.token(),None)
                    return self.send(cookie='')
                check(self.path=='/change')
                change(d)
                log.info(CHANGES[d['op']])
                self.send()
        except (ConnectionError,TimeoutError):
            return
        except (ValueError,TypeError,KeyError,IndexError,sqlite3.IntegrityError):
            log.warning("Request rejected (invalid input or conflicting record)")
            self.send({},400)
        except subprocess.CalledProcessError:
            log.error("Configuration or password command failed")
            self.send({},400)
        except Exception as error:
            log.error("Operation failed (%s)",type(error).__name__)
            self.send({},500)
threading.Thread(target=enforce,daemon=True).start()
server=PanelServer(('0.0.0.0',8080),Handler)
log.info("Panel ready")
server.serve_forever()
