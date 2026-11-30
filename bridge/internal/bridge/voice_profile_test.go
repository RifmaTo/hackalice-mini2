package bridge

import (
	"context"
	"testing"

	"quasarbridge/internal/dialogue"
	"quasarbridge/internal/llm"
)

func TestVoiceEnrollmentKeepsAllRepliesInYandex(t *testing.T) {
	e := &Engine{LLM: completionFunc(func(context.Context, []llm.Message, bool) (string, error) {
		t.Fatal("enrollment reached LLM")
		return "", nil
	})}
	ctx := dialogue.WithSpeaker(t.Context(), "speaker-one")
	for _, text := range []string{"Алиса, запомни мой голос", "Максим", "Да", "За окном идёт дождь", "Готово"} {
		r, err := e.Resolve(ctx, text)
		if err != nil || r.Route != "yandex" {
			t.Fatalf("%q: %+v %v", text, r, err)
		}
	}
	if r, err := e.Resolve(ctx, "Верни нейросеть"); err != nil || r.Answer != "Начинаем новый разговор." {
		t.Fatal(r, err)
	}
	if active, _ := e.voiceProfileRoute(ctx, "Да"); active {
		t.Fatal("enrollment did not exit")
	}
}
