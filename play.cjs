// Local static server for a checkout or extracted release. No packages required.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const types = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.txt':'text/plain', '.pak':'application/octet-stream', '.gz':'application/gzip'};
const files = new Map();
function record(dir){
  for(const e of fs.readdirSync(path.join(__dirname,dir),{withFileTypes:true})){
    const name=dir+'/'+e.name;
    if(e.isDirectory())record(name);
    else if(e.isFile()&&types[path.extname(name)])files.set('/'+name,name);
  }
}
for(const folder of ['vendor','assets','game']) record(folder);
for(const name of ['index.html','style.css','THREE-LICENSE.txt']) files.set('/'+name,name);
files.set('/','index.html');
const server=http.createServer((req,res)=>{
  const name=files.get(req.url.split('?')[0]);
  if(!name||!['GET','HEAD'].includes(req.method)){res.writeHead(404);return res.end()}
  const file=path.join(__dirname,name);
  fs.stat(file,(err,stat)=>{
    if(err){res.writeHead(404);return res.end()}
    res.writeHead(200,{'Content-Type':types[path.extname(name)],'Content-Length':stat.size,'Cache-Control':'no-cache'});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  });
});
server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/';
  console.log('The Outbreak is ready at '+url+'\nKeep this window open while playing. Press Ctrl+C to stop.');
  if(process.argv.includes('--open')&&process.platform==='win32'){
    require('node:child_process').execFile('explorer.exe',[url]);
  }
});
