package bridge

func ledReplyModel(model string) string {
	switch model {
	case "gemini-3.5-flash-lite":
		return "gemini"
	case "openai/gpt-oss-120b":
		return "gpt-oss"
	default:
		return ""
	}
}
