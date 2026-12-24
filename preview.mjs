import http from 'node:http';
import fs from 'node:fs/promises';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import worker from './dist/server/index.js';

const pathFor={
  '/':['index.html','text/html; charset=utf-8'],
  '/index.html':['index.html','text/html; charset=utf-8'],
  '/catalogue-initial.json':['catalogue-initial.json','application/json; charset=utf-8']
};
const files=new Map();
for(const [url,[file,contentType]] of Object.entries(pathFor)){
  files.set(url,{contentType,bytes:await fs.readFile(new URL('./dist/client/'+file,import.meta.url))});
}
for(const name of await fs.readdir(new URL('./dist/client/assets3d/',import.meta.url))){
  const contentType=name.endsWith('.js')?'text/javascript; charset=utf-8':'text/plain; charset=utf-8';
  const bytes=await fs.readFile(new URL('./dist/client/assets3d/'+name,import.meta.url));
  files.set('/assets3d/'+name,{contentType,bytes});
}
let saved=null;
const env={
  ASSETS:{async fetch(req){
    const file=files.get(new URL(req.url).pathname);
    return file?new Response(file.bytes,{headers:{'Content-Type':file.contentType}}):new Response('Introuvable',{status:404});
  }},
  CATALOGUE:{
    async get(){
      const record=saved;
      return record?{etag:record.etag,json:async()=>JSON.parse(record.value)}:null;
    },
    async put(key,value,options){
      if(options.onlyIf?.etagMatches&&options.onlyIf.etagMatches!==saved?.etag)return null;
      if(options.onlyIf?.etagDoesNotMatch==='*'&&saved)return null;
      saved={value,etag:createHash('sha256').update(value).digest('hex')};
      return {etag:saved.etag};
    }
  }
};
const server=http.createServer(async(req,res)=>{
  try{
    const origin=req.headers.origin;
    const host=req.headers.host||'localhost';
    const scheme=origin?.startsWith('https://')?'https':'http';
    const url=new URL(req.url,scheme+'://'+host);
    const canHaveBody=!['GET','HEAD'].includes(req.method);
    const request=new Request(url,{method:req.method,headers:req.headers,
      ...(canHaveBody?{body:Readable.toWeb(req),duplex:'half'}:{})});
    const result=await worker.fetch(request,env);
    res.writeHead(result.status,Object.fromEntries(result.headers));
    if(req.method==='HEAD'||!result.body)res.end();
    else Readable.fromWeb(result.body).pipe(res);
  }catch(error){res.writeHead(500).end(error.message);}
});
const option=name=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:null;
const port=Number(option('--port')||process.env.PORT)||4173;
const host=option('--host')||'127.0.0.1';
server.listen(port,host,()=>console.log('Atelier Plan prêt sur http://'+host+':'+port));
