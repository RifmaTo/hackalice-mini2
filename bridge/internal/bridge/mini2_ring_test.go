package bridge

import "testing"

func TestMini2RingColor(t *testing.T) {
	for _, tt := range []struct {
		name, model   string
		current, want ringRGB
	}{
		{"Gemini", "gemini", ringRGB{50, 0, 180}, ringRGB{180, 0, 0}},
		{"GPT-OSS", "gpt-oss", ringRGB{50, 0, 180}, ringRGB{180, 162, 0}},
		{"other", "", ringRGB{50, 0, 180}, ringRGB{50, 0, 180}},
		{"dark", "gemini", ringRGB{}, ringRGB{}},
		{"native red", "gpt-oss", ringRGB{255, 0, 0}, ringRGB{255, 0, 0}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			if got := mini2RingColor(tt.current, tt.model); got != tt.want {
				t.Fatalf("got %v, want %v", got, tt.want)
			}
		})
	}
}
