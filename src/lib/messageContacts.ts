export const MESSAGE_CONTACT_CHOICES = [
  { value: "following", label: "People I follow", description: "Only people you follow can message you." },
  { value: "followers", label: "Followers", description: "Only your approved followers can message you." },
  { value: "everyone", label: "Everyone", description: "Any member can message you unless blocked." },
] as const;

export type MessageContactPolicy = typeof MESSAGE_CONTACT_CHOICES[number]["value"];

export function privateMessageError(error: { code?: string; message?: string }, fallback = "Could not send message") {
  if (error.code === "42501" || error.message?.includes("not accepting private messages")) {
    return "This member is not accepting private messages from you.";
  }
  return error.message || fallback;
}