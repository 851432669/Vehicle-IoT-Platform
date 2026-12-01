export const AGENT_REPLY_LIMIT = 12_000;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const SESSION_ID = new RegExp("^" + UUID + "$", "i");
const ANSWER_ID = new RegExp("^a-" + UUID + "$", "i");

export function isAgentShareSource(sessionId: unknown, messageId: unknown): boolean {
  return typeof sessionId === "string" && typeof messageId === "string" &&
    SESSION_ID.test(sessionId) && ANSWER_ID.test(messageId);
}

export function agentSharePreview(content: string) {
  const characters = Array.from(content.trim());
  return {
    text: characters.slice(0, AGENT_REPLY_LIMIT).join(""),
    shortened: characters.length > AGENT_REPLY_LIMIT,
  };
}
