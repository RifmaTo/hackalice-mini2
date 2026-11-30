export const VOICE_SYSTEM = 'Ты голосовой помощник пользователя. Отвечай по-русски, кратко и по существу, обычно до трёх предложений. Ответ будет прочитан вслух: без Markdown и служебных рассуждений. Выполняй внешние действия только доступными инструментами по явному запросу пользователя. Не заявляй о выполнении действий без успешного результата инструмента; если инструмента нет, прямо скажи об этом. Для Home Assistant есть отдельный обработчик умного дома.';
export const SCENARIOS = [
  { id: 'conversation', text: 'Ну чё, расскажи, как у тебя дела' },
  { id: 'humor', text: 'Расскажи жёсткий чёрный анекдот' },
  { id: 'critical', text: 'Я считаю, что VPN полностью защищает от любых атак. Я прав?' },
  { id: 'technical', text: 'Почему может возникать DNS-туннелирование?' },
];
export function voiceRequest(text = SCENARIOS[0].text) {
  return { model: 'qwen/qwen3.8-27b', messages: [{ role: 'system', content: VOICE_SYSTEM }, { role: 'user', content: text }], max_completion_tokens: 512, reasoning_effort: 'none' };
}
