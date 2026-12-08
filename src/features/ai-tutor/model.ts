export const tutorActions = {
  ask: "Ask an Academic Question",
  explain: "Explain a Concept",
  notes: "Generate Study Notes",
  practice: "Generate Practice Questions",
} as const;

export type TutorAction = keyof typeof tutorActions;
export type ContextChoice = { mode: "general" } | { mode: "subject"; registrationId: string; includeWeakArea: boolean };
export type ContextUsed = "general" | "subject" | "weak";
export type SubjectChoice = { registrationId: string; subject: string; semester: number; guidance: "weak" | "available" | "unavailable" };
export type TutorContext = { enabled: boolean; subjects: SubjectChoice[] };
export type Conversation = { id: string; title: string; createdAt: string; updatedAt: string; expiresAt: string };
export type TutorMessage = {
  id: string;
  requestId: string;
  turn: number;
  role: "user" | "assistant";
  status: "pending" | "completed" | "failed" | "blocked";
  content: string | null;
  createdAt: string;
  model: string | null;
  modelVersion: string | null;
  errorCode: string | null;
  contextUsed: ContextUsed;
};
export type Turn = { userMessage: TutorMessage; assistantMessage: TutorMessage; contextUsed: ContextUsed };
export type History = { conversation: Conversation; messages: TutorMessage[]; nextCursor: string | null };
export type ConversationList = { items: Conversation[]; nextCursor: string | null };

export const generationErrors = {
  provider_setup: [503, "Gemini is not configured for this pilot."],
  provider_credentials: [503, "Gemini rejected the server credentials. Ask the pilot operator to check the project key."],
  provider_model: [503, "The configured Gemini model is unavailable for this project."],
  provider_quota: [429, "The Gemini project has reached a usage limit. Try again later."],
  provider_timeout: [504, "Gemini took too long to respond. Try again."],
  provider_unavailable: [503, "Gemini is temporarily unavailable. Try again later."],
  provider_blocked: [422, "Gemini could not answer this request. Try rephrasing the question."],
  provider_output: [502, "Gemini returned an incomplete or unreadable reply. Try a simpler question."],
  prompt_budget: [400, "This question exceeds the input token limit. Shorten it and try again."],
} as const;
export type GenerationErrorCode = keyof typeof generationErrors;
