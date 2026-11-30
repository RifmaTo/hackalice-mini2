export default function handler(req,res){
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST')return res.status(405).json({error:'Use MCP POST'});
const q=typeof req.body==='string'?(()=>{try{return JSON.parse(req.body)}catch{return null}})():req.body;
if(!q||q.jsonrpc!=='2.0')return res.status(400).json({error:'Invalid JSON-RPC'});
if(!Object.prototype.hasOwnProperty.call(q,'id'))return res.status(202).end();
let result=null;
if(q.method==='initialize')result={protocolVersion:q.params?.protocolVersion||'2025-03-26',capabilities:{tools:{listChanged:false}},serverInfo:{name:'quasar-diagnostic-mcp',version:'0.1.0'}};
if(q.method==='tools/list')result={tools:[]};
if(q.method==='ping')result={};
if(result===null)return res.status(200).json({jsonrpc:'2.0',id:q.id,error:{code:-32601,message:'Method not found'}});
return res.status(200).json({jsonrpc:'2.0',id:q.id,result});
}