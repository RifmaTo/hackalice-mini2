package bridge

import (
	"context"
	"strings"
	"time"

	"quasarbridge/internal/dialogue"
)

func voiceProfileStart(text string) bool {
	text = dialogue.Normalize(text)
	text = strings.TrimSpace(strings.TrimPrefix(text, "алиса"))
	text = strings.TrimLeft(text, ", ")
	for _, command := range []string{
		"запомни мой голос", "давай познакомимся", "давай знакомиться",
		"познакомься со мной", "хочу познакомиться", "настрой мой голос",
		"настрой голос", "настройка голоса", "начни знакомство",
	} {
		if text == command || text == command+" пожалуйста" {
			return true
		}
	}
	return false
}

// The whole enrollment must bypass local routing, including names and repeated
// phrases. Expire after ten minutes of silence or an explicit return command.
func (e *Engine) voiceProfileRoute(ctx context.Context, text string) (active, reset bool) {
	text = dialogue.Normalize(text)
	text = strings.TrimSpace(strings.TrimLeft(strings.TrimPrefix(text, "алиса"), ", "))
	key := dialogue.SpeakerKey(ctx)
	e.voiceProfileMu.Lock()
	defer e.voiceProfileMu.Unlock()
	if e.voiceProfiles == nil {
		e.voiceProfiles = make(map[string]time.Time)
	}
	now := time.Now()
	for speaker, until := range e.voiceProfiles {
		if !now.Before(until) {
			delete(e.voiceProfiles, speaker)
		}
	}
	if dialogue.IsReset(text) || text == "верни нейросеть" || text == "вернись к нейросети" {
		delete(e.voiceProfiles, key)
		return false, true
	}
	if voiceProfileStart(text) {
		if len(e.voiceProfiles) >= 128 {
			return false, false
		}
		e.voiceProfiles[key] = now.Add(10 * time.Minute)
	}
	if _, exists := e.voiceProfiles[key]; exists {
		e.voiceProfiles[key] = now.Add(10 * time.Minute)
		return true, false
	}
	return false, false
}

func voiceProfileQuery(text string) bool {
	text = dialogue.Normalize(text)
	text = strings.TrimSpace(strings.TrimLeft(strings.TrimPrefix(text, "алиса"), ", "))
	return text == "как меня зовут" || text == "ты меня узнаешь" ||
		text == "узнаешь мой голос" || strings.HasPrefix(text, "называй меня ")
}
