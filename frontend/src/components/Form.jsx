import { useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { toast } from "sonner";
import axios from "axios";
import { BACKEND_URL } from "@/lib/config";
import { useNavigate } from "react-router";
import { ArrowRight, Github, Loader2, Mic, FileText, UploadCloud, X } from "lucide-react";

export function Form() {
    const [github, setGithub] = useState("");
    const [resumeFile, setResumeFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            const extension = file.name.split('.').pop().toLowerCase();
            if (extension !== 'pdf' && extension !== 'docx') {
                toast("Only PDF and DOCX files are allowed");
                return;
            }
            // Max size 5MB
            if (file.size > 5 * 1024 * 1024) {
                toast("Resume file size must be less than 5MB");
                return;
            }
            setResumeFile(file);
        }
    };

    async function onSubmit() {
        if (!github.trim()) {
            toast("Please provide a valid GitHub URL");
            return;
        }

        setLoading(true);
        try {
            const formData = new FormData();
            formData.append("github", github.trim());
            if (resumeFile) {
                formData.append("resume", resumeFile);
            }

            const response = await axios.post(`${BACKEND_URL}/api/v1/pre-interview`, formData, {
                headers: {
                    "Content-Type": "multipart/form-data",
                },
            });
            navigate(`/interview/${response.data.id}`);
        } catch (e) {
            toast("Something went wrong starting your interview. Please try again.");
            setLoading(false);
        }
    }

    return (
        <main className="flex h-screen w-screen items-center justify-center overflow-hidden px-6">
            <div className="flex w-full max-w-xl flex-col items-center text-center">
                <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card/50 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
                    <Mic className="size-3.5 text-primary" />
                    Voice-based technical interview
                </span>

                <h1 className="bg-gradient-to-b from-foreground to-foreground/60 bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl">
                    AI Interview Kickstart
                </h1>
                <p className="mt-4 max-w-md text-balance text-base text-muted-foreground">
                    Drop your GitHub profile and upload your resume to start a live, voice-driven interview tailored specifically to your experience.
                </p>

                <div className="mt-8 w-full max-w-md rounded-2xl border border-border bg-card/60 p-6 shadow-lg backdrop-blur flex flex-col gap-5">
                    {/* GitHub URL Field */}
                    <div className="flex flex-col gap-1.5 text-left">
                        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">GitHub Profile</label>
                        <div className="flex items-center gap-2 rounded-xl border border-border bg-background/50 p-2.5 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30 transition-all">
                            <div className="flex items-center pl-1 text-muted-foreground">
                                <Github className="size-5" />
                            </div>
                            <Input
                                value={github}
                                placeholder="https://github.com/your-username"
                                onChange={(e) => setGithub(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && !loading && onSubmit()}
                                disabled={loading}
                                className="border-0 bg-transparent shadow-none focus-visible:ring-0 p-0 h-auto text-sm"
                            />
                        </div>
                    </div>

                    {/* Resume Upload Field */}
                    <div className="flex flex-col gap-1.5 text-left">
                        <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Resume (Optional)</label>
                        <div className="relative flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 bg-background/20 p-4 text-center hover:bg-background/40 transition-colors">
                            <input
                                type="file"
                                accept=".pdf,.docx"
                                onChange={handleFileChange}
                                className="absolute inset-0 cursor-pointer opacity-0 z-20"
                                disabled={loading}
                            />
                            {resumeFile ? (
                                <div className="flex items-center gap-3 z-30 w-full justify-between bg-card border border-border rounded-lg p-2">
                                    <div className="flex items-center gap-2 overflow-hidden">
                                        <FileText className="size-5 text-violet-400 shrink-0" />
                                        <span className="text-sm font-medium truncate">{resumeFile.name}</span>
                                        <span className="text-xs text-muted-foreground shrink-0">({(resumeFile.size / 1024).toFixed(0)} KB)</span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setResumeFile(null);
                                        }}
                                        className="text-muted-foreground hover:text-destructive p-1 rounded-md transition-colors z-40"
                                    >
                                        <X className="size-4" />
                                    </button>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center gap-1.5 py-1 z-10">
                                    <UploadCloud className="size-7 text-muted-foreground/75" />
                                    <p className="text-sm font-medium">Click or drag resume here</p>
                                    <p className="text-xs text-muted-foreground">PDF or DOCX (Max 5MB)</p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Submit Button */}
                    <Button
                        disabled={loading}
                        onClick={onSubmit}
                        size="lg"
                        className="w-full shrink-0 gap-2 mt-1"
                    >
                        {loading ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                Starting interview
                            </>
                        ) : (
                            <>
                                Start interview
                                <ArrowRight className="size-4" />
                            </>
                        )}
                    </Button>
                </div>
                <p className="mt-4 text-xs text-muted-foreground">
                    We'll ask for microphone access once your interview begins.
                </p>
            </div>
        </main>
    );
}

