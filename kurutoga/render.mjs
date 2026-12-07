// usage: node render.mjs out.mp4 [w h fps] [--frames=t1,t2..] [--dur=durations.json]
import { createRequire } from 'module'; const require = createRequire(import.meta.url); const { chromium } = require('/opt/node22/lib/node_modules/playwright');
import http from 'http'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process';
const args = process.argv.slice(2);
const out = args[0]; const W = +(args[1]||1080), H = +(args[2]||1920), FPS = +(args[3]||30);
const opt = Object.fromEntries(args.filter(a=>a.startsWith('--')).map(a=>a.slice(2).split('=')));
const root = path.resolve('web');
const types = {'.js':'text/javascript','.html':'text/html','.woff2':'font/woff2'};
const srv = http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(!fs.existsSync(f)){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);}).listen(0);
const port = srv.address().port;
const b = await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const pg = await b.newPage({viewport:{width:W,height:H}});
pg.on('console',m=>{if(m.type()==='error')console.log('PAGE',m.text())}); pg.on('pageerror',e=>console.log('PAGEERR',e.message));
if (opt.dur) await pg.addInitScript(`window.DUR=${fs.readFileSync(opt.dur,'utf8')}`);
await pg.goto(`http://localhost:${port}/index.html?w=${W}&h=${H}${opt.ov?'&ov=1':''}`);
const total = await pg.evaluate(()=>window.ready);
console.log('TOTAL', total);
if (opt.events) { fs.writeFileSync(opt.events, JSON.stringify(await pg.evaluate(()=>window.events()), null, 1)); }
if (opt.ov) {
  const ev = await pg.evaluate(()=>window.events()); fs.mkdirSync(out,{recursive:true});
  for (const c of ev.clips) { const d=`${out}/${c.slot}`; fs.mkdirSync(d,{recursive:true}); let i=0;
    for (let f=Math.round(c.s*FPS); f<Math.round(c.e*FPS); f++,i++) { await pg.evaluate(t=>window.renderAt(t), f/FPS); await pg.screenshot({path:`${d}/${String(i).padStart(4,'0')}.png`, omitBackground:true}); } }
  await b.close(); srv.close(); process.exit(0);
}
if (opt.frames) {
  for (const t of opt.frames.split(',')) { await pg.evaluate(t=>window.renderAt(+t), t); await pg.screenshot({path:`${out}_${t}.png`}); }
} else {
  const n = Math.ceil(total*FPS);
  const ff = spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p',out],{stdio:['pipe','inherit','inherit']});
  const t0=Date.now();
  for (let i=0;i<n;i++){ await pg.evaluate(t=>window.renderAt(t), i/FPS); const buf=await pg.screenshot({type:'jpeg',quality:93}); if(!ff.stdin.write(buf)) await new Promise(r=>ff.stdin.once('drain',r)); if(i%150==0)console.log(i,'/',n,((Date.now()-t0)/1000).toFixed(0)+'s'); }
  ff.stdin.end(); await new Promise(r=>ff.on('close',r));
}
await b.close(); srv.close();
