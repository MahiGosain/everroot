import Groq from "groq-sdk";

export async function askGroq(system, user, maxTokens = 3000) {
  if (!process.env.GROQ_API_KEY) {
    const error = new Error("Add your Groq API key to server/.env to use AI features.");
    error.status = 503;
    throw error;
  }
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    temperature: 0.35,
    max_tokens: maxTokens,
    response_format: { type: "json_object" },
    messages: [{ role: "system", content: system }, { role: "user", content: user }]
  });
  const content = completion.choices?.[0]?.message?.content;
  if (!content) throw new Error("The AI returned an empty response. Please try again.");
  return JSON.parse(content);
}
