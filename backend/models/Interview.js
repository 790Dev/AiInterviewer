import mongoose from "mongoose";

const MessageSchema = new mongoose.Schema({
  message: { type: String, required: true },
  type: { type: String, enum: ["User", "Assistant"], required: true },
  createdAt: { type: Date, default: Date.now }
});

const InterviewSchema = new mongoose.Schema({
  githubMetadata: { type: Object, required: true },
  resumeText: { type: String },
  status: { type: String, enum: ["Pre", "InProgress", "Done"], default: "Pre" },
  score: { type: Number, default: 0 },
  feedback: { type: String },
  conversations: [MessageSchema]
}, { timestamps: true });

export const Interview = mongoose.model("Interview", InterviewSchema);
