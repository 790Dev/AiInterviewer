import { BACKEND_URL } from "@/lib/config";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Bot, Loader2, PhoneOff, User } from "lucide-react";
import axios from "axios";
import { Button } from "./ui/button";
import { VoiceOrb } from "./VoiceOrb";

// Helper: Convert Float32 audio array to 16-bit PCM
function convertFloat32To16BitPCM(float32Array) {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    let offset = 0;
    for (let i = 0; i < float32Array.length; i++, offset += 2) {
        let s = Math.max(-1, Math.min(1, float32Array[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return new Int16Array(buffer);
}

// Helper: Convert ArrayBuffer to Base64
function arrayBufferToBase64(buffer) {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}

// Level meter helper
function createLevelMeter(ctx, sourceNode) {
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    sourceNode.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);

    return () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        return Math.min(1, rms * 3.2); // boost scale
    };
}

export function Interview() {
    const { interviewId } = useParams();
    const navigate = useNavigate();

    const [status, setStatus] = useState("connecting");
    const [aiLevel, setAiLevel] = useState(0);
    const [userLevel, setUserLevel] = useState(0);

    const socketRef = useRef(null);
    const deepgramSocketRef = useRef(null);
    const mediaRecorderRef = useRef(null);
    const audioCtxRef = useRef(null);
    const userStreamRef = useRef(null);
    const scriptProcessorRef = useRef(null);
    const rafRef = useRef(null);

    // Audio queue player state
    const nextStartTimeRef = useRef(0);
    const aiAnalyserRef = useRef(null);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                // Initialize Audio Context at 16000Hz for mic capture
                const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
                audioCtxRef.current = audioCtx;
                nextStartTimeRef.current = audioCtx.currentTime;

                // Create AI audio output analyser
                const aiAnalyser = audioCtx.createAnalyser();
                aiAnalyser.fftSize = 256;
                aiAnalyser.smoothingTimeConstant = 0.8;
                aiAnalyser.connect(audioCtx.destination);
                aiAnalyserRef.current = aiAnalyser;

                // Capture mic
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                if (cancelled) {
                    stream.getTracks().forEach((t) => t.stop());
                    return;
                }
                userStreamRef.current = stream;

                // Set up User Volume Meter
                const micSource = audioCtx.createMediaStreamSource(stream);
                const userMeter = createLevelMeter(audioCtx, micSource);
                const aiMeter = (() => {
                    const data = new Uint8Array(aiAnalyser.fftSize);
                    return () => {
                        aiAnalyser.getByteTimeDomainData(data);
                        let sum = 0;
                        for (let i = 0; i < data.length; i++) {
                            const v = (data[i] - 128) / 128;
                            sum += v * v;
                        }
                        const rms = Math.sqrt(sum / data.length);
                        return Math.min(1, rms * 3.2);
                    };
                })();

                // Get Deepgram token from our Express backend
                const tokenRes = await axios.get(`${BACKEND_URL}/api/v1/session/token/${interviewId}`);
                const deepgramToken = tokenRes.data.token;

                if (cancelled) return;

                // Connect to Deepgram's WebSocket for user speech transcription
                const dgSocket = new WebSocket("wss://api.deepgram.com/v1/listen", [
                    "token",
                    deepgramToken,
                ]);
                deepgramSocketRef.current = dgSocket;

                dgSocket.onopen = () => {
                    if (cancelled) return;
                    
                    // Start recording mic input specifically for Deepgram transcription (WebM format)
                    const mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
                    mediaRecorderRef.current = mediaRecorder;
                    mediaRecorder.start(250);
                    
                    mediaRecorder.ondataavailable = (event) => {
                        if (dgSocket.readyState === WebSocket.OPEN && event.data.size > 0) {
                            dgSocket.send(event.data);
                        }
                    };
                };

                dgSocket.onmessage = (message) => {
                    const received = JSON.parse(message.data);
                    const transcript = received.channel?.alternatives[0]?.transcript;
                    if (transcript && transcript.trim()) {
                        axios.post(`${BACKEND_URL}/api/v1/session/user/response/${interviewId}`, {
                            message: transcript.trim(),
                        });
                    }
                };

                // WebSocket connection to our Node/Express backend for Gemini Live audio proxy
                const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
                const wsUrl = BACKEND_URL 
                    ? BACKEND_URL.replace(/^http/, "ws") + `/api/v1/session?interviewId=${interviewId}`
                    : `${wsProtocol}//${window.location.host}/api/v1/session?interviewId=${interviewId}`;

                const ws = new WebSocket(wsUrl);
                socketRef.current = ws;

                ws.onopen = () => {
                    if (cancelled) return;
                    setStatus("live");

                    // Start microphone PCM streaming for Gemini Live
                    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
                    scriptProcessorRef.current = processor;
                    micSource.connect(processor);
                    processor.connect(audioCtx.destination); 

                    processor.onaudioprocess = (e) => {
                        const inputData = e.inputBuffer.getChannelData(0);
                        const pcm16 = convertFloat32To16BitPCM(inputData);
                        const base64Audio = arrayBufferToBase64(pcm16.buffer);

                        if (ws.readyState === WebSocket.OPEN) {
                            ws.send(JSON.stringify({
                                realtimeInput: {
                                    mediaChunks: [{
                                        mimeType: "audio/pcm",
                                        data: base64Audio
                                    }]
                                }
                            }));
                        }
                    };
                };

                // Playback handler for Gemini's output
                ws.onmessage = async (event) => {
                    const parsed = JSON.parse(event.data);
                    
                    // Gemini's Multimodal Live API returns audio chunks in parts
                    const parts = parsed.serverContent?.modelTurn?.parts;
                    if (parts) {
                        for (const part of parts) {
                            if (part.inlineData && part.inlineData.data) {
                                playAudioChunk(part.inlineData.data);
                            }
                        }
                    }
                };

                // Playback PCM chunk function
                function playAudioChunk(base64Data) {
                    const binaryString = window.atob(base64Data);
                    const len = binaryString.length;
                    const bytes = new Uint8Array(len);
                    for (let i = 0; i < len; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }

                    // Gemini Multimodal Live API standard output is 24kHz PCM 16-bit
                    const pcm16 = new Int16Array(bytes.buffer);
                    const float32 = new Float32Array(pcm16.length);
                    for (let i = 0; i < pcm16.length; i++) {
                        float32[i] = pcm16[i] / 32768.0;
                    }

                    const sampleRate = 24000; 
                    const audioBuffer = audioCtx.createBuffer(1, float32.length, sampleRate);
                    audioBuffer.copyToChannel(float32, 0);

                    const sourceNode = audioCtx.createBufferSource();
                    sourceNode.buffer = audioBuffer;

                    // Connect to AI visualizer analyser and destination speakers
                    sourceNode.connect(aiAnalyser);

                    const startTime = Math.max(nextStartTimeRef.current, audioCtx.currentTime);
                    sourceNode.start(startTime);
                    nextStartTimeRef.current = startTime + audioBuffer.duration;
                }

                // Animation tick for volume meters
                const tick = () => {
                    if (userMeter) setUserLevel(userMeter());
                    if (aiMeter) setAiLevel(aiMeter());
                    rafRef.current = requestAnimationFrame(tick);
                };
                rafRef.current = requestAnimationFrame(tick);

            } catch (err) {
                console.error("Audio recording setup error:", err);
                setStatus("ending");
            }
        })();

        return () => {
            cancelled = true;
            cleanup();
        };
    }, [interviewId]);

    function cleanup() {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        scriptProcessorRef.current?.disconnect();
        mediaRecorderRef.current?.state !== "inactive" && mediaRecorderRef.current?.stop();
        deepgramSocketRef.current?.close();
        userStreamRef.current?.getTracks().forEach((t) => t.stop());
        socketRef.current?.close();
        audioCtxRef.current?.close().catch(() => {});
    }

    function endInterview() {
        setStatus("ending");
        cleanup();
        navigate(`/result/${interviewId}`);
    }

    const aiSpeaking = aiLevel > 0.05 && aiLevel >= userLevel;
    const userSpeaking = userLevel > 0.05 && userLevel > aiLevel;

    return (
        <main className="flex h-screen w-screen flex-col overflow-hidden">
            {/* Header */}
            <header className="flex items-center justify-between px-6 py-5">
                <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="relative flex size-2.5">
                        <span
                            className={
                                status === "live"
                                    ? "absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"
                                    : "hidden"
                            }
                        />
                        <span
                            className={
                                "relative inline-flex size-2.5 rounded-full " +
                                (status === "live" ? "bg-emerald-400" : "bg-amber-400")
                            }
                        />
                    </span>
                    {status === "connecting" ? "Connecting…" : status === "ending" ? "Wrapping up…" : "Interview live"}
                </div>
                <span className="text-sm text-muted-foreground">AI Interview</span>
            </header>

            {/* Stage */}
            <div className="flex flex-1 items-center justify-center px-6">
                {status === "connecting" ? (
                    <div className="flex flex-col items-center gap-3 text-muted-foreground">
                        <Loader2 className="size-7 animate-spin" />
                        <p className="text-sm">Setting up your interview & microphone…</p>
                    </div>
                ) : (
                    <div className="flex w-full max-w-3xl items-center justify-center gap-12 sm:gap-24">
                        <VoiceOrb
                            level={aiLevel}
                            speaking={aiSpeaking}
                            label="Interviewer"
                            sublabel="Listening"
                            icon={Bot}
                            accent="violet"
                        />
                        <VoiceOrb
                            level={userLevel}
                            speaking={userSpeaking}
                            label="You"
                            sublabel="Mic on"
                            icon={User}
                            accent="emerald"
                        />
                    </div>
                )}
            </div>

            {/* Controls */}
            <footer className="flex justify-center px-6 py-8">
                <Button
                    variant="destructive"
                    size="lg"
                    onClick={endInterview}
                    disabled={status === "ending"}
                    className="gap-2 rounded-full px-6"
                >
                    {status === "ending" ? (
                        <Loader2 className="size-4 animate-spin" />
                    ) : (
                        <PhoneOff className="size-4" />
                    )}
                    End interview
                </Button>
            </footer>
        </main>
    );
}
