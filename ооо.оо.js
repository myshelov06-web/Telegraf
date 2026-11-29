const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const F=path.join(__dirname,'data.json'),PUB=path.join(__dirname,'public');
let D={users:{},tokens:{},chats:{},msgs:{}};
try{D=JSON.parse(fs.readFileSync(F,'utf8'))}catch(e){}
let tm;const save=()=>{clearTimeout(tm);tm=setTimeout(()=>fs.writeFileSync(F,JSON.stringify(D)),300)};
const id=()=>crypto.randomBytes(8).toString('hex');
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
const clients=new Set();
const ST={'/':'index.html','/index.html':'index.html','/wallpaper.jpg':'wallpaper.jpg','/manifest.json':'manifest.json','/sw.js':'sw.js','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png'};
const push=(names,ev)=>clients.forEach(c=>{if(names.includes(c.name))c.res.write('data: '+JSON.stringify(ev)+'\n\n')});
const MIME={'.html':'text/html; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.js':'text/javascript','.json':'application/json'};
const send=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))};
const body=req=>new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>1e6)req.destroy()});req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch(e){r({})}})});

http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');
  if(!u.pathname.startsWith('/api/')){
    const n=ST[u.pathname];
    const f=n&&[__dirname,PUB].map(d=>path.join(d,n)).find(x=>fs.existsSync(x));
    if(!f){res.writeHead(404);return res.end('Not found')}
    res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});
    return fs.createReadStream(f).pipe(res);
  }
  const b=req.method==='POST'?await body(req):{};
  if(u.pathname==='/api/auth'){
    const name=String(b.name||'').trim().slice(0,30),pass=String(b.pass||'');
    if(!name||pass.length<4)return send(res,400,{error:'Введите имя и пароль (от 4 символов)'});
    let usr=D.users[name.toLowerCase()];
    if(!usr){const salt=id();usr=D.users[name.toLowerCase()]={name,salt,h:hash(pass,salt)}}
    else if(usr.h!==hash(pass,usr.salt))return send(res,401,{error:'Неверный пароль'});
    const t=id()+id();D.tokens[t]=usr.name;save();
    return send(res,200,{token:t,name:usr.name});
  }
  const me=D.tokens[u.searchParams.get('t')];
  if(!me)return send(res,401,{error:'auth'});
  if(u.pathname==='/api/events'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});
    res.write(': ok\n\n');
    const c={name:me,res};clients.add(c);
    const ping=setInterval(()=>res.write(': p\n\n'),25000);
    req.on('close',()=>{clients.delete(c);clearInterval(ping)});
    return;
  }
  if(u.pathname==='/api/chats'&&req.method==='GET'){
    return send(res,200,Object.values(D.chats).filter(c=>c.m.includes(me)).map(c=>{const l=D.msgs[c.id]||[];return{...c,last:l[l.length-1]||null}}));
  }
  if(u.pathname==='/api/chats'&&req.method==='POST'){
    const ms=[...new Set((b.members||[]).map(n=>(D.users[String(n).trim().toLowerCase()]||{}).name).filter(Boolean))].filter(n=>n!==me);
    if(!ms.length)return send(res,400,{error:'Такие пользователи не найдены'});
    const all=[me,...ms];
    let c=ms.length===1?Object.values(D.chats).find(x=>!x.g&&x.m.length===2&&all.every(n=>x.m.includes(n))):null;
    if(!c){const cid=id();c=D.chats[cid]={id:cid,g:ms.length>1,title:ms.length>1?String(b.title||'Группа').slice(0,40):'',m:all};D.msgs[cid]=[];save();push(all,{t:'chat'})}
    return send(res,200,c);
  }
  const c=D.chats[u.searchParams.get('chat')||b.chat];
  if(!c||!c.m.includes(me))return send(res,404,{error:'Чат не найден'});
  if(u.pathname==='/api/messages')return send(res,200,(D.msgs[c.id]||[]).slice(-300));
  if(u.pathname==='/api/send'){
    const text=String(b.text||'').trim().slice(0,2000);
    if(!text)return send(res,400,{error:'Пусто'});
    const msg={id:id(),from:me,text,time:Date.now()};
    D.msgs[c.id].push(msg);save();push(c.m,{t:'msg',chat:c.id,msg});
    return send(res,200,{ok:true});
  }
  send(res,404,{error:'?'});
}).listen(process.env.PORT||3000,()=>console.log('Мессенджер запущен, порт '+(process.env.PORT||3000)));
