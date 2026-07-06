import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const RESULT_PROMPT = `
    You are an expert evaluator. Your job is to evaluate the users interview. Give them a score out of 10
    and also let them know any feedback you have about their interview.
    
    Here is the interview transcript containing user and assistant turns:
    {{USER_TRANSCRIPT}}
`;

export async function calculateResult(messages) {
    const responseSchema = {
        type: "OBJECT",
        properties: {
            feedback: { type: "STRING", description: "Feedback for the user" },
            score: { type: "INTEGER", description: "Score out of 10 for their interview" }
        },
        required: ["feedback", "score"]
    };

    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: RESULT_PROMPT.replace(`{{USER_TRANSCRIPT}}`, JSON.stringify(messages)),
        config: {
            responseMimeType: "application/json",
            responseSchema: responseSchema
        },
    });

    console.log("Gemini evaluation text output:", response.text);
    const result = JSON.parse(response.text);
    return result;
}
