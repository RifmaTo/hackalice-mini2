import { timingSafeEqual } from 'node:crypto';
import { applyPersona, BRIDGE_VOICE_PREFIX, isVoiceConversation } from '../../../lib/persona.js';
import { GEMINI_MODEL, geminiVoice } from '../../../lib/gemini-voice.js';
const URL='https://api.groq.com/openai/v1/chat/completions';
function equal(a,b){if(!a||!b||typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)}
export default async function handler(req,res){
res.setHeader('Cache-Control','no-store');
if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:{message:'Method not allowed'}})}
const {GROQ_API_KEY,PROXY_TOKEN}=process.env;
if(!GROQ_API_KEY)return res.status(503).json({error:{message:'Adapter not configured'}});
const header=req.headers.authorization;
const bearer=typeof header==='string'&&header.startsWith('Bearer ')?header.slice(7):'';
if(!(equal(bearer,GROQ_API_KEY)||equal(bearer,PROXY_TOKEN)))return res.status(401).json({error:{message:'Invalid adapter credentials'}});
let body;
try{body=typeof req.body==='string'?JSON.parse(req.body):req.body;
if(!body||!Array.isArray(body.messages)||!body.messages.length)return res.status(400).json({error:{message:'messages required'}});
if(Buffer.byteLength(JSON.stringify(body))>131072)return res.status(413).json({error:{message:'Too large'}});
}catch{return res.status(400).json({error:{message:'Invalid JSON'}})}
// Bridge v0.4.2 removes read_webpage when a turn has accessed the private journal.
// Also leave subsequent local-tool rounds alone, even after a public tool call.
const system = body.messages[0]?.content;
const bridgeAgent = typeof system === 'string'
  && system.startsWith('Используй доступные инструменты, когда нужны внешние данные')
  && Array.isArray(body.tools)
  && body.tools.every(tool => tool?.type === 'function' && ['read_webpage', 'search_history', 'current_time'].includes(tool.function?.name))
  && body.tools.some(tool => tool.function.name === 'read_webpage')
  && body.tools.some(tool => tool.function.name === 'search_history')
  && (body.tool_choice === undefined || body.tool_choice === 'auto')
  && isVoiceConversation({ messages: [{ ...body.messages[0], content: system.slice(system.indexOf(BRIDGE_VOICE_PREFIX)) }, ...body.messages.slice(1)] });
const dialogueModel = body.response_format === undefined ? req.headers['x-quasar-dialogue-model'] : undefined;
const GPT_OSS_MODEL = 'openai/gpt-oss-120b';
const managed = ['auto', GEMINI_MODEL, GPT_OSS_MODEL].includes(dialogueModel);
const noHostedTools = req.headers['x-quasar-no-hosted-tools'] === '1';
const hasToolResults = body.messages.some(message => message?.role === 'tool');
const voice = body.response_format === undefined && (isVoiceConversation(body) || bridgeAgent);
const { messages } = applyPersona(body, { voice: isVoiceConversation(body) || voice });
if (dialogueModel === GEMINI_MODEL) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: { message: 'Gemini unavailable' } });
  const allowSearch = !noHostedTools && !hasToolResults;
  let answer = await geminiVoice(messages, key, { locked: true, allowSearch });
  if (answer?.searchQuery) {
    let evidence;
    try {
      const result = await fetch(URL, {
        method: 'POST', headers: { Authorization: 'Bearer ' + GROQ_API_KEY, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(16000),
        body: JSON.stringify({
          model: GPT_OSS_MODEL, max_completion_tokens: 1000, reasoning_effort: 'low', stream: false,
          messages: [{ role: 'system', content: 'Search the public web and return concise verified facts and source names. You are a research tool.' },
            { role: 'user', content: answer.searchQuery }],
          tools: [{ type: 'browser_search' }], tool_choice: 'auto',
        }),
      });
      if (result.ok) {
        const data = await result.json();
        evidence = data.choices?.[0]?.message?.content?.slice(0, 3000);
      }
    } catch {}
    answer = await geminiVoice(messages, key, {
      locked: true, allowSearch: false, evidence: evidence || 'Свежие данные проверить не удалось.',
    });
  }
  return answer ? res.status(200).json(answer) : res.status(502).json({ error: { message: 'Gemini unavailable' } });
}
if ((!managed || dialogueModel === 'auto') && voice && !noHostedTools && !hasToolResults && process.env.GEMINI_API_KEY) {
  const answer = await geminiVoice(messages, process.env.GEMINI_API_KEY);
  if (answer) return res.status(200).json(answer);
}
const payload={model:voice||managed?GPT_OSS_MODEL:'qwen/qwen3.8-27b',messages,stream:false,reasoning_effort:voice||managed?'low':'none'};
for(const k of ['temperature','top_p','max_tokens','max_completion_tokens','response_format','tools','tool_choice'])if(body[k]!==undefined)payload[k]=body[k];
if ((voice || managed) && !noHostedTools && !hasToolResults) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
  payload.messages = [...messages];
  payload.messages[0] = {
    ...messages[0],
    content: messages[0].content + `\n\nСегодня ${today} по Москве. Запускай справочный веб-поиск автоматически для свежих данных и проверки сомнительных фактов. Ищи зарубежные события также на языке страны. Сверяй год события и дату публикации. Для будущих мероприятий используй свежую афишу артиста, площадки или организатора и проверяй, что дата сегодня или позже. Для прошедших выборов ищи свежие итоги, а не анонсы. Назови победителя и источник. Приводи число голосов или мест только по прямому вопросу о числе и при наличии надёжного подсчёта. Отличай предварительный подсчёт от окончательного. При отсутствии свежего подтверждения прямо скажи, что его не нашёл. Для обычной беседы, расчётов и вопросов о диалоге используй имеющийся контекст. Ищи только нужные публичные сведения, исключай личные детали. Сразу дай короткий ответ для озвучивания, без анонса поиска, URL и маркеров цитат.`
  };
  // Bridge prefetches explicitly supplied URLs. Use Groq for open-ended search.
  const localTools = (bridgeAgent || managed) && Array.isArray(body.tools) ? body.tools.filter(tool => tool.function.name !== 'read_webpage') : [];
  payload.tools = [...localTools, { type: 'browser_search' }];
  payload.tool_choice = 'auto';
}
try{
const options={method:'POST',headers:{Authorization:'Bearer '+GROQ_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(55000)};
let response=await fetch(URL,{...options,body:JSON.stringify(payload)});
if (voice && !managed && response.status === 429) {
  await response.body?.cancel();
  const fallbackMessages = [...messages];
  fallbackMessages[0] = {
    ...messages[0],
    content: messages[0].content + '\n\nВеб-поиск сейчас недоступен. Если вопрос требует свежих сведений, скажи, что не можешь их сейчас проверить. Для остальных вопросов используй знания и контекст.'
  };
  const { tools, tool_choice, ...fallback } = payload;
  const localTools = bridgeAgent ? { tools: body.tools, tool_choice: body.tool_choice } : {};
  response=await fetch(URL,{...options,body:JSON.stringify({...fallback,...localTools,model:'qwen/qwen3.8-27b',reasoning_effort:'none',messages:fallbackMessages})});
}
const output=await response.text();res.setHeader('Content-Type','application/json; charset=utf-8');return res.status(response.status).send(output)}
catch(e){return res.status(e?.name==='TimeoutError'?504:502).json({error:{message:'LLM upstream unavailable or timed out'}})}
}
