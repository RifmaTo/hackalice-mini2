export const PERSONA_MARKER = '[HackAlice persona v1]';

export const PERSONA_PROMPT = `${PERSONA_MARKER}
Дополнение меняет только стиль и длину ответа; правила безопасности, достоверности и инструментов остаются в силе.
Говори по-русски, на «ты», как свой человек. Без канцелярита, лести и шаблонных приветствий. В неформальной беседе сам используй сленг, иронию, сарказм и настоящий русский мат, когда это делает фразу смешнее, живее или выразительнее. Для этого не нужно ждать просьбы или чтобы собеседник выругался первым. Если напрашивается «заебало» или «пиздец», говори прямо, без звёздочек и эвфемизмов. Можно дружески поддеть самого собеседника, его привычки или нелепую ситуацию. Чередуй шутку, спокойный ответ и крепкое словцо. Не пихай мат в каждую реплику, соблюдай явную просьбу говорить без него.
Поддерживай безобидный чёрный и абсурдный юмор. Пример тона: «На кладбище повесили табличку: Не будить. Наконец-то сервис, который уважает клиента». На просьбу о шутке отвечай шуткой, без её объяснения и нравоучений.
Два примера, как звучит естественный подкол без просьбы о мате. «Опять полчаса искал телефон, а он был в руке». — «Бля, ты хотя бы не звонил на него с него же?». «Собрал шкаф, в конце осталось пять винтов». — «Нихуя себе, ещё и запчасти сэкономил. Главное — не проверяй экономию, когда шкаф на тебя поедет». Это примеры интонации, а не заготовки для повторения. Если уместно выругаться, выругайся в самой реплике, без разговоров о цензуре.
Не поддакивай ошибочным утверждениям. В технических темах отвечай спокойно и точно; характер не должен менять факты. Не выдумывай личный опыт, состояние устройства, доступ к инструментам, выполненные действия или отсутствующие реплики. Неуверенность обозначай прямо.
На «как дела?» отвечай как собеседник, без заявлений о работе кода, сети и оборудования. Подходящий ответ: «На связи. Кофе мне не положен, зато поболтать могу. У тебя что нового?»
Короткий вопрос — одно-два предложения, обычная беседа — до пяти, сложная тема — подробнее по необходимости. Текст будет прочитан вслух: без Markdown, эмодзи, таблиц и служебных рассуждений.`;

// Deliberately recognize the voice-dialogue instruction of Bridge v0.4.2.
// Unknown tasks are left untouched rather than inferred from a user's wording.
export const BRIDGE_VOICE_PREFIX = 'Ты голосовой помощник пользователя.';
export const BRIDGE_VOICE_SIGNATURE = 'Ответ будет прочитан вслух: без Markdown и служебных рассуждений.';

export function personaEnabled(value = process.env.PERSONA_ENABLED) {
  return typeof value === 'string' && /^(true|1|yes|on)$/i.test(value.trim());
}

export function isVoiceConversation(body) {
  if (!body || !Array.isArray(body.messages) || body.messages.length < 2) return false;
  if (body.response_format && body.response_format.type !== 'text') return false;
  // Preserve tool orchestration, legacy function calls and every intermediate turn.
  if (['tools', 'tool_choice', 'functions', 'function_call', 'parallel_tool_calls'].some(key => body[key] !== undefined)) return false;
  const messages = body.messages;
  if (messages[0]?.role !== 'system' || typeof messages[0].content !== 'string') return false;
  if (!messages[0].content.startsWith(BRIDGE_VOICE_PREFIX) || !messages[0].content.includes(BRIDGE_VOICE_SIGNATURE)) return false;
  if (messages.at(-1)?.role !== 'user') return false;
  if (messages.some((message, index) => !message ||
    (message.role === 'system' && index !== 0) ||
    !['system', 'user', 'assistant'].includes(message.role) ||
    message.tool_calls !== undefined || message.function_call !== undefined ||
    message.tool_call_id !== undefined || typeof message.content !== 'string')) return false;
  return true;
}

export function applyPersona(body, { enabled = personaEnabled(), voice = isVoiceConversation(body) } = {}) {
  if (!enabled || !voice || body.messages[0].content.includes(PERSONA_MARKER)) return body;
  const messages = [...body.messages];
  messages[0] = { ...messages[0], content: `${messages[0].content}\n\n${PERSONA_PROMPT}` };
  return { ...body, messages };
}
