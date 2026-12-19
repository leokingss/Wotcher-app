import { input } from "./input.ts";
Deno.test("waiting-list email is normalized", () => {
  const value = input.parse({ email: " First@Example.com ", consent: true });
  if (value.email !== "first@example.com") throw new Error("Email not normalized");
});
Deno.test("waiting list requires a valid email and consent", () => {
  for (const value of [{ email: "not an email", consent: true }, { email: "first@example.com", consent: false }]) {
    if (input.safeParse(value).success) throw new Error("Invalid submission accepted");
  }
});
