import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPersona, personaEnabled, PERSONA_PROMPT, PERSONA_MARKER } from '../lib/persona.js';
import { voiceRequest, SCENARIOS } from './fixtures.js';

for (const scenario of SCENARIOS) {
  test(`persona applies to ${scenario.id} without changing the user turn`, () => {
    const request = voiceRequest(scenario.text);
    const snapshot = structuredClone(request);
    const result = applyPersona(request, { enabled: true });
    assert.notEqual(result, request);
    assert.notEqual(result.messages, request.messages);
    assert.deepEqual(request, snapshot);
    assert.equal(result.messages[1].content, scenario.text);
    assert.ok(result.messages[0].content.endsWith(PERSONA_PROMPT));
    assert.equal(result.messages.filter(x => x.role === 'system').length, 1);
    const { messages: _, ...rest } = result;
    const { messages: __, ...original } = request;
    assert.deepEqual(rest, original);
  });
}
test('switch is opt-in and handles explicit config values', () => {
  for (const value of ['true', '1', 'YES', ' On ']) assert.equal(personaEnabled(value), true);
  for (const value of ['', 'false', '0', 'off', 'disabled', null]) assert.equal(personaEnabled(value), false);
  const request = voiceRequest();
  assert.equal(applyPersona(request, { enabled: false }), request);
});
test('repeated application is idempotent', () => {
  const once = applyPersona(voiceRequest(), { enabled: true });
  assert.equal(applyPersona(once, { enabled: true }), once);
  assert.equal(once.messages[0].content.split(PERSONA_MARKER).length, 2);
});
test('dialogue history is preserved, including assistant messages', () => {
  const request = voiceRequest('И что дальше?');
  request.messages.splice(1, 0, { role: 'user', content: 'Обсудим железо' }, { role: 'assistant', content: 'Давай начнём с процессора.' });
  const result = applyPersona(request, { enabled: true });
  assert.deepEqual(result.messages.slice(1), request.messages.slice(1));
});
for (const format of [{type:'json_object'}, {type:'json_schema',json_schema:{name:'result',schema:{type:'object'}}}]) {
  test(`structured ${format.type} request is untouched`, () => {
    const request = { ...voiceRequest(), response_format: format };
    assert.equal(applyPersona(request, { enabled: true }), request);
  });
}
test('classifier without response_format is untouched', () => {
  const request = { messages: [{role:'system',content:'Выбери обработчик. Верни только JSON: {"route":"yandex"}.'},{role:'user',content:'Включи музыку'}] };
  assert.equal(applyPersona(request, { enabled: true }), request);
});
for (const field of ['tools','tool_choice','functions','function_call','parallel_tool_calls']) {
  test(`technical field ${field} bypasses persona`, () => {
    const request = {...voiceRequest(), [field]: field === 'tools' ? [] : 'auto'};
    assert.equal(applyPersona(request, { enabled: true }), request);
  });
}
test('complete multi-step tool history and call IDs are untouched', () => {
  const request = voiceRequest();
  request.messages.push({role:'assistant',content:'',tool_calls:[{id:'call-42',type:'function',function:{name:'lookup',arguments:'{}'}}]}, {role:'tool',tool_call_id:'call-42',content:'{"ok":true}'}, {role:'user',content:'Итог?'});
  const before = structuredClone(request);
  assert.equal(applyPersona(request,{enabled:true}),request);
  assert.deepEqual(request,before);
});
test('unknown systems, multiple systems, developer roles and content parts are untouched', () => {
  const variants = [
    {messages:[{role:'user',content:'Привет'}]},
    {messages:[{role:'system',content:'Return a SQL statement only.'},{role:'user',content:'select'}]},
    {...voiceRequest(), messages:[...voiceRequest().messages,{role:'system',content:'Another instruction'}]},
    {...voiceRequest(), messages:[...voiceRequest().messages,{role:'developer',content:'technical'}]},
    {...voiceRequest(), messages:[voiceRequest().messages[0],{role:'user',content:[{type:'text',text:'Привет'}]}]},
  ];
  for (const request of variants) assert.equal(applyPersona(request,{enabled:true}),request);
});
