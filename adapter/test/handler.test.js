import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/v1/chat/completions.js';
import { voiceRequest } from './fixtures.js';
import { PERSONA_MARKER } from '../lib/persona.js';

function response() {
  return { headers:{}, statusCode:200, body:undefined,
    setHeader(k,v){this.headers[k.toLowerCase()]=v;}, status(n){this.statusCode=n;return this;},
    json(body){this.body=body;return this;},send(body){this.body=body;return this;}};
}
async function fixture(run) {
  const keys=['GROQ_API_KEY','PROXY_TOKEN','PERSONA_ENABLED','GEMINI_API_KEY'];
  const previous=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  const originalFetch=globalThis.fetch;
  // Synthetic values, not credentials. No real provider is contacted by unit tests.
  process.env.GROQ_API_KEY='unit-test-provider';process.env.PROXY_TOKEN='unit-test-proxy';process.env.PERSONA_ENABLED='true';
  delete process.env.GEMINI_API_KEY;
  let seen;
  globalThis.fetch=async (url,options)=>{seen={url,options,payload:JSON.parse(options.body)};return {status:200,text:async ()=>'{}'};};
  try {await run(()=>seen);} finally {globalThis.fetch=originalFetch;for(const k of keys){if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}}
}
function request(body=voiceRequest(), token='unit-test-provider') {return {method:'POST',headers:{authorization:`Bearer ${token}`},body};}

test('voice uses GPT-OSS and automatic search with existing auth and limits',()=>fixture(async seen=>{
  for(const token of ['unit-test-provider','unit-test-proxy']) {
    const body={...voiceRequest(), model:'ignored-original-behavior',temperature:.7,top_p:.9,max_tokens:123,max_completion_tokens:456};
    const before=structuredClone(body),res=response();await handler(request(body,token),res);
    assert.equal(res.statusCode,200);assert.deepEqual(body,before);
    const call=seen();assert.equal(call.url,'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(call.options.headers.Authorization,'Bearer unit-test-provider');
    assert.equal(call.payload.model,'openai/gpt-oss-120b');assert.equal(call.payload.stream,false);assert.equal(call.payload.reasoning_effort,'low');
    assert.deepEqual(call.payload.tools,[{type:'browser_search'}]);
    assert.equal(call.payload.tool_choice,'auto');
    for(const k of ['temperature','top_p','max_tokens','max_completion_tokens'])assert.equal(call.payload[k],body[k]);
    assert.ok(call.payload.messages[0].content.includes(PERSONA_MARKER));
    assert.equal(call.payload.messages.filter(x=>x.role==='system').length,1);
    assert.ok(call.options.signal instanceof AbortSignal);
    assert.equal(res.headers['cache-control'],'no-store');
  }
}));
test('disabled persona still permits automatic search for voice',()=>fixture(async seen=>{
  process.env.PERSONA_ENABLED='false';const body=voiceRequest(),res=response();await handler(request(body),res);
  assert.ok(!seen().payload.messages[0].content.includes(PERSONA_MARKER));
  assert.deepEqual(seen().payload.messages.slice(1),body.messages.slice(1));
}));
test('Gemini receives the voice persona and delegates fresh queries to native Groq search',()=>fixture(async ()=>{
  process.env.GEMINI_API_KEY='unit-test-gemini';
  const calls=[];
  globalThis.fetch=async (url,options)=>{
    const payload=JSON.parse(options.body);
    calls.push({url,payload});
    if(url.includes('generativelanguage.googleapis.com')){
      const delegate=payload.contents.at(-1).parts[0].text==='Когда концерт?';
      return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[
        delegate ? {functionCall:{name:'consult_sources'}} : {text:'Вот это пиздец.'}
      ]}}]})};
    }
    return {status:200,text:async()=>'{}'};
  };
  const chat=response();
  await handler(request(voiceRequest('Ну и денёк.')),chat);
  assert.equal(chat.body.model,'gemini-3.5-flash-lite');
  assert.equal(chat.body.choices[0].message.content,'Вот это пиздец.');
  assert.match(calls[0].payload.systemInstruction.parts[0].text,/не нужно ждать просьбы/);
  assert.equal(calls.length,1);
  await handler(request(voiceRequest('Когда концерт?')),response());
  assert.equal(calls[2].payload.model,'openai/gpt-oss-120b');
  assert.deepEqual(calls[2].payload.tools,[{type:'browser_search'}]);
  calls.length=0;
  await handler(request({...voiceRequest(),response_format:{type:'json_object'}}),response());
  assert.equal(calls.length,1);
  assert.equal(calls[0].payload.model,'qwen/qwen3.8-27b');
}));
test('JSON and tools pass through without conversational additions',()=>fixture(async seen=>{
  for(const fields of [{response_format:{type:'json_object'}},{tools:[{type:'function',function:{name:'lookup',parameters:{type:'object'}}}],tool_choice:'auto'}]){
    const body={...voiceRequest(),...fields};await handler(request(JSON.stringify(body)),response());
    assert.deepEqual(seen().payload.messages,body.messages);
    assert.equal(seen().payload.model,'qwen/qwen3.8-27b');
    for(const key of Object.keys(fields))assert.deepEqual(seen().payload[key],fields[key]);
  }
}));
test('invalid credentials and request validation retain original status codes',()=>fixture(async seen=>{
  const cases=[
    [{...request(),method:'GET'},405], [request(voiceRequest(),'incorrect'),401],
    [request('{invalid'),400], [request({messages:[]}),400],
    [request({messages:[{role:'user',content:'x'.repeat(132000)}]}),413],
  ];
  for(const [req,status] of cases){const res=response();await handler(req,res);assert.equal(res.statusCode,status);}
  assert.equal(seen(),undefined);
  delete process.env.GROQ_API_KEY;const res=response();await handler(request(),res);assert.equal(res.statusCode,503);
}));
test('upstream error response passes through unchanged',()=>fixture(async ()=>{
  globalThis.fetch=async ()=>({status:429,text:async ()=>'#{"provider":"rate-limited"}'});
  const res=response();await handler(request(),res);assert.equal(res.statusCode,429);assert.equal(res.body,'#{"provider":"rate-limited"}');
}));
test('voice falls back on GPT-OSS rate limits with search unavailable',()=>fixture(async ()=>{
  const calls=[];
  globalThis.fetch=async (_,options)=>{
    calls.push(JSON.parse(options.body));
    return {status:calls.length===1?429:200,text:async ()=>'{}'};
  };
  const res=response();
  await handler(request(),res);
  assert.equal(res.statusCode,200);
  assert.equal(calls.length,2);
  assert.equal(calls[1].model,'qwen/qwen3.8-27b');
  assert.equal(calls[1].tools,undefined);
  assert.equal(calls[1].tool_choice,undefined);
  assert.match(calls[1].messages[0].content,/Веб-поиск сейчас недоступен/);
}));
test('Bridge journal and public search coexist without re-enabling search on private rounds',()=>fixture(async seen=>{
  const body=voiceRequest();
  body.messages[0].content='Используй доступные инструменты, когда нужны внешние данные.\n'+body.messages[0].content;
  const history={type:'function',function:{name:'search_history'}};
  const web={type:'function',function:{name:'read_webpage'}};
  await handler(request({...body,tools:[web,history],tool_choice:'auto'}),response());
  assert.equal(seen().payload.model,'openai/gpt-oss-120b');
  assert.deepEqual(seen().payload.tools,[history,{type:'browser_search'}]);
  assert.ok(seen().payload.messages[0].content.includes(PERSONA_MARKER));
  await handler(request({...body,tools:[history]}),response());
  assert.equal(seen().payload.model,'qwen/qwen3.8-27b');
  assert.deepEqual(seen().payload.tools,[history]);
  await handler(request({...body,tools:[web,history],messages:[...body.messages,{role:'assistant',content:null,tool_calls:[{id:'history-call'}]},{role:'tool',tool_call_id:'history-call',content:'private fixture'},{role:'user',content:'Продолжи'}]}),response());
  assert.equal(seen().payload.model,'qwen/qwen3.8-27b');
  assert.ok(!seen().payload.tools.some(tool=>tool.type==='browser_search'));
}));
test('timeouts and network failures preserve 504/502',()=>fixture(async ()=>{
  for(const [name,status] of [['TimeoutError',504],['TypeError',502]]){
    globalThis.fetch=async ()=>{const error=new Error('synthetic');error.name=name;throw error;};
    const res=response();await handler(request(),res);assert.equal(res.statusCode,status);assert.equal(res.body.error.message,'LLM upstream unavailable or timed out');
  }
}));

test('pinned Gemini uses public search as evidence and still writes the answer',()=>fixture(async ()=>{
  process.env.GEMINI_API_KEY='test-google';
  const calls=[];
  globalThis.fetch=async (url,options)=>{
    calls.push({url,payload:JSON.parse(options.body)});
    if(calls.length===1) return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{functionCall:{name:'consult_sources',args:{reason:'публичная афиша'}}}]}}]})};
    if(calls.length===2) return {ok:true,json:async()=>({choices:[{message:{content:'Сведения с афиши'}}]})};
    return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'Ответ Gemini'}]}}]})};
  };
  const req=request();
  req.headers['x-quasar-dialogue-model']='gemini-3.5-flash-lite';
  const res=response();
  await handler(req,res);
  assert.equal(res.body.model,'gemini-3.5-flash-lite');
  assert.equal(calls[1].payload.messages[1].content,'публичная афиша');
  assert.equal(calls[2].payload.tools,undefined);
  assert.match(JSON.stringify(calls[2].payload.contents),/Сведения с афиши/);
}));

test('pinned GPT-OSS stays selected on private turns and provider limits',()=>fixture(async ()=>{
  process.env.GEMINI_API_KEY='test-google';
  let calls=0;
  globalThis.fetch=async (url,options)=>{
    calls++;
    assert.match(url,/api\.groq\.com/);
    const payload=JSON.parse(options.body);
    assert.equal(payload.model,'openai/gpt-oss-120b');
    assert.equal(payload.tools,undefined);
    return {status:429,text:async()=>'{}'};
  };
  const req=request();
  req.headers['x-quasar-dialogue-model']='openai/gpt-oss-120b';
  req.headers['x-quasar-no-hosted-tools']='1';
  const res=response();
  await handler(req,res);
  assert.equal(res.statusCode,429);
  assert.equal(calls,1);
}));
