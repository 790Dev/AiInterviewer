import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import multer from "multer";
import { createServer } from "http";
import { WebSocketServer } from "ws";
import WebSocket from "ws";
import { createClient } from "@deepgram/sdk";

import { Interview } from "./models/Interview.js";
import { scrapeGithub } from "./scrapers/github.js";
import { parseResume } from "./utils/parser.js";
import { calculateResult } from "./result.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.text({ type: ["application/sdp", "text/plain"] }));

// Connect to MongoDB
mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/ai-interviewer")
  .then(() => console.log("Connected to MongoDB successfully"))
  .catch((err) => console.error("MongoDB connection error:", err));

// Configure Multer for memory file storage
const upload = multer({ storage: multer.memoryStorage() });

// Initialize Deepgram SDK
const deepgram = createClient(process.env.DEEPGRAM_API_KEY);

// HTTP Endpoints

// 1. Kickstart interview: upload resume, scrape GitHub, create Interview record
app.post("/api/v1/pre-interview", upload.single("resume"), async (req, res) => {
    try {
        const { github } = req.body;
        if (!github) {
            return res.status(400).json({ message: "GitHub URL or username is required" });
        }

        const githubUrl = github.endsWith("/") ? github.slice(0, -1) : github;
        const githubUsername = githubUrl.split("/").pop();

        console.log("Scraping GitHub for username:", githubUsername);
        const githubData = await scrapeGithub(githubUsername);

        let resumeText = "";
        if (req.file) {
            console.log("Parsing uploaded resume:", req.file.originalname, req.file.mimetype);
            try {
                resumeText = await parseResume(req.file.buffer, req.file.mimetype);
            } catch (err) {
                console.error("Failed to parse resume:", err);
                return res.status(400).json({ message: err.message || "Failed to parse resume" });
            }
        }

        const interview = await Interview.create({
            githubMetadata: githubData,
            resumeText: resumeText,
            status: "Pre"
        });

        res.json({ id: interview._id });
    } catch (error) {
        console.error("Pre-interview setup failed:", error);
        res.status(500).json({ message: "Failed to setup interview" });
    }
});

// 2. Generate a temporary, short-lived Deepgram API token for frontend transcription
app.get("/api/v1/session/token/:interviewId", async (req, res) => {
    try {
        console.log("Generating Deepgram ephemeral token for interview:", req.params.interviewId);
        const tokenResponse = await deepgram.auth.v1.tokens.grant();
        const token = tokenResponse.access_token || tokenResponse.result?.access_token;
        if (!token) {
            throw new Error("Empty token response from Deepgram");
        }
        res.json({ token });
    } catch (error) {
        console.error("Deepgram token generation error:", error);
        res.status(500).json({ error: "Failed to generate transcription token" });
    }
});

// 3. Save user transcribed messages from frontend
app.post("/api/v1/session/user/response/:interviewId", async (req, res) => {
    try {
        const { message } = req.body;
        console.log(`Saving user message for interview ${req.params.interviewId}: "${message}"`);
        await Interview.findByIdAndUpdate(req.params.interviewId, {
            $push: { conversations: { message: message, type: "User" } }
        });
        res.json({ message: "Message saved" });
    } catch (error) {
        console.error("Failed to save user response:", error);
        res.status(500).json({ error: "Failed to save message" });
    }
});

// 4. Fetch results and perform Gemini AI evaluation if status is not Done
app.get("/api/v1/result/:interviewId", async (req, res) => {
    try {
        const interview = await Interview.findById(req.params.interviewId);
        if (!interview) {
            return res.status(404).json({ message: "Interview not found" });
        }

        if (interview.status !== "Done") {
            console.log("Running final evaluation for interview:", interview._id);
            try {
                const evaluation = await calculateResult(interview.conversations);
                interview.score = evaluation.score;
                interview.feedback = evaluation.feedback;
                interview.status = "Done";
                await interview.save();
            } catch (err) {
                console.error("Failed to run interview evaluation:", err);
            }
        }

        res.json({
            score: interview.score,
            feedback: interview.feedback,
            transcript: interview.conversations.map(c => ({
                type: c.type,
                content: c.message,
                createdAt: c.createdAt
            })),
            status: interview.status
        });
    } catch (error) {
        console.error("Error fetching results:", error);
        res.status(500).json({ error: "Failed to fetch results" });
    }
});

// Create HTTP server
const server = createServer(app);

// Create WebSocket Server mounted to /api/v1/session
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
    const url = new URL(request.url, `http://${request.headers.host}`);
    if (url.pathname === "/api/v1/session") {
        wss.handleUpgrade(request, socket, head, (ws) => {
            wss.emit("connection", ws, request);
        });
    } else {
        socket.destroy();
    }
});

wss.on("connection", async (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const interviewId = url.searchParams.get("interviewId");

    console.log(`New audio WebSocket session connected. Interview ID: ${interviewId}`);

    let geminiWs = null;
    let accumulatedText = "";

    try {
        const interview = await Interview.findById(interviewId);
        if (!interview) {
            console.error(`Interview ${interviewId} not found in database.`);
            ws.close(4004, "Interview not found");
            return;
        }

        // Connect to Gemini Multimodal Live API WebSocket
        const geminiUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${process.env.GEMINI_API_KEY}`;
        geminiWs = new WebSocket(geminiUrl);

        geminiWs.on("open", () => {
            console.log(`Connected to Gemini Live API. Sending setup instructions for interview: ${interviewId}`);

            const systemPrompt = `You are a professional technical interviewer conducting a voice-based computer science interview. Your job is to conduct a friendly but rigorous 2-3 question interview based on the candidate's GitHub projects and resume. Speak in English only. Keep responses concise and conversational, appropriate for audio chat.

Candidate GitHub Metadata:
${JSON.stringify(interview.githubMetadata)}

Candidate Resume Text:
${interview.resumeText || "No resume uploaded."}`;

            const setupMessage = {
                setup: {
                    model: "models/gemini-2.0-flash-exp",
                    generationConfig: {
                        responseModalities: ["audio"],
                        speechConfig: {
                            voiceConfig: {
                                prebuiltVoiceConfig: {
                                    voiceName: "Puck"
                                }
                            }
                        }
                    },
                    systemInstruction: {
                        parts: [{ text: systemPrompt }]
                    }
                }
            };
            geminiWs.send(JSON.stringify(setupMessage));
        });

        // Forward audio input from Client Browser -> Gemini Live API
        ws.on("message", (message) => {
            if (geminiWs && geminiWs.readyState === WebSocket.OPEN) {
                geminiWs.send(message.toString());
            }
        });

        // Forward audio/text output from Gemini -> Client Browser
        geminiWs.on("message", async (data) => {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(data.toString());
            }

            try {
                const parsed = JSON.parse(data.toString());

                // Accumulate model transcription texts
                const parts = parsed.serverContent?.modelTurn?.parts;
                if (parts) {
                    for (const part of parts) {
                        if (part.text) {
                            accumulatedText += part.text;
                        }
                    }
                }

                // When model turn is complete, save accumulated transcript to DB
                const turnComplete = parsed.serverContent?.turnComplete;
                if (turnComplete && accumulatedText.trim()) {
                    console.log(`Saving assistant message for interview ${interviewId}: "${accumulatedText.trim()}"`);
                    await Interview.findByIdAndUpdate(interviewId, {
                        $push: { conversations: { message: accumulatedText.trim(), type: "Assistant" } }
                    });
                    accumulatedText = "";
                }
            } catch (err) {
                console.error("Error parsing Gemini message frame:", err);
            }
        });

        geminiWs.on("close", () => {
            console.log(`Gemini Live WebSocket closed for interview: ${interviewId}`);
            ws.close();
        });

        geminiWs.on("error", (err) => {
            console.error(`Gemini Live WebSocket error for interview ${interviewId}:`, err);
            ws.close(1011, "Gemini connection error");
        });

    } catch (err) {
        console.error(`Session error for interview ${interviewId}:`, err);
        ws.close(1011, "Internal session startup failed");
        if (geminiWs) geminiWs.close();
    }

    ws.on("close", () => {
        console.log(`Client session closed for interview: ${interviewId}`);
        if (geminiWs) geminiWs.close();
    });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
    console.log(`Backend Server running on port ${PORT}`);
});
