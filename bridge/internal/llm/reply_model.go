package llm

import "context"

type replyModelKey struct{}
type dialogueModelKey struct{}

func WithDialogueModel(ctx context.Context, model string) context.Context {
	if model == "" {
		model = "auto"
	}
	return context.WithValue(ctx, dialogueModelKey{}, model)
}

// WithReplyModel records the model returned by the last successful chat
// completion in the current synchronous answer pipeline.
func WithReplyModel(ctx context.Context, model *string) context.Context {
	return context.WithValue(ctx, replyModelKey{}, model)
}
