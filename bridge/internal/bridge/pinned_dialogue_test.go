package bridge

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"quasarbridge/internal/llm"
)

func TestPinnedDialogueSurvivesNativeCommand(t *testing.T) {
	e := &Engine{LLM: completionFunc(func(ctx context.Context, messages []llm.Message, structured bool) (string, error) {
		if structured {
			t.Fatal("unexpected reclassification")
		}
		if messages[len(messages)-1].Content == "подробнее про этот план" && len(messages) != 4 {
			t.Fatalf("lost prior turns: %d messages", len(messages))
		}
		// The real client writes the provider model when the HTTP response arrives.
		return "Ответ", nil
	})}
	ctx := t.Context()
	s := e.dialogue()
	_, ticket := s.Begin(ctx)
	if !s.Commit(ctx, ticket, "первый вопрос", "план", false, "gemini-3.5-flash-lite") {
		t.Fatal("cannot seed conversation")
	}
	if r, err := e.Resolve(ctx, "который час?"); err != nil || r.Route != "yandex" {
		t.Fatal(r, err)
	}
	if r, err := e.Resolve(ctx, "подробнее про этот план"); err != nil || r.Route != "llm" {
		t.Fatal(r, err)
	}
	if model := s.View(ctx).Model; model != "gemini-3.5-flash-lite" {
		t.Fatalf("model changed: %q", model)
	}
	if _, err := e.Resolve(ctx, "начни новый разговор"); err != nil || s.View(ctx).Model != "" {
		t.Fatal("reset must clear the model", err)
	}
}

func TestDialoguePinsFirstHTTPAnswer(t *testing.T) {
	for _, model := range []string{"gemini-3.5-flash-lite", "openai/gpt-oss-120b"} {
		t.Run(model, func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				want := "auto"
				if calls > 1 {
					want = model
				}
				if got := r.Header.Get("X-Quasar-Dialogue-Model"); got != want {
					t.Errorf("call %d model %q, want %q", calls, got, want)
				}
				var body struct{ Messages []llm.Message }
				if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
					t.Error(err)
				}
				if calls > 1 && (len(body.Messages) != 4 || body.Messages[1].Content != "запомни число 7284" || body.Messages[2].Content != "запомнил") {
					t.Error("lost dialogue history")
				}
				replyModel := model
				if calls == 2 {
					replyModel = "unexpected"
				}
				fmt.Fprintf(w, `{"model":%q,"choices":[{"message":{"content":"запомнил"}}]}`, replyModel)
			}))
			defer server.Close()
			e := &Engine{LLM: &llm.Client{BaseURL: server.URL}}
			ctx := t.Context()
			if _, err := e.Fallback(ctx, "запомни число 7284"); err != nil {
				t.Fatal(err)
			}
			if r, err := e.Resolve(ctx, "который час"); err != nil || r.Route != "yandex" {
				t.Fatal(r, err)
			}
			if _, err := e.Resolve(ctx, "напомни число"); err == nil {
				t.Fatal("accepted another provider")
			}
			if r, err := e.Resolve(ctx, "какое там число"); err != nil || r.Model != model {
				t.Fatal(r, err)
			}
		})
	}
}

func TestStationLiveDialogue(t *testing.T) {
	if os.Getenv("MINI2_LIVE_DIALOGUE") != "1" {
		t.Skip("opt-in station adapter test")
	}
	e := &Engine{LLM: &llm.Client{BaseURL: os.Getenv("MINI2_ADAPTER_URL"), APIKey: os.Getenv("QUASAR_LLM_API_KEY")}}
	ctx := t.Context()
	r, err := e.Fallback(ctx, "В нашей игре код корабля 7284. Ответь одним словом: принято.")
	if err != nil || r.Model == "" {
		t.Fatal("first answer", err)
	}
	model := r.Model
	if r, err = e.Resolve(ctx, "который час"); err != nil || r.Route != "yandex" {
		t.Fatal("native route", err)
	}
	r, err = e.Resolve(ctx, "Какой код корабля я назвал? Ответь только цифрами.")
	if err != nil || r.Model != model || !strings.Contains(r.Answer, "7284") {
		t.Fatalf("code recall failed, first=%s second=%s err=%v", model, r.Model, err)
	}
	t.Logf("model=%s, native command routed, code recalled", model)
}
