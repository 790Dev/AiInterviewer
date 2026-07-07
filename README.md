# 🎙️ AI Interviewer

An intelligent, real-time voice-based technical interview platform built with the MERN stack. AI Interviewer conducts dynamic, personalized interviews by analyzing a candidate's GitHub profile and Resume (PDF/DOCX). It leverages the power of **Google's Gemini Multimodal Live API** for low-latency, conversational voice interactions and **Deepgram** for highly accurate real-time speech-to-text.

## ✨ Features

- **Real-Time Voice Interaction:** Full-duplex, conversational voice interview with an AI agent using the Gemini 2.0 Live API via WebSockets.
- **Context-Aware Questions:** Scrapes the provided GitHub profile and parses uploaded resumes to dynamically tailor the interview to the candidate's actual experience and projects.
- **Live Transcription:** Real-time, accurate transcription of the candidate's speech powered by Deepgram.
- **Comprehensive Evaluation:** Generates a detailed performance summary, feedback, and score at the end of the interview.
- **Modern UI:** Built with React 19, Vite, Tailwind CSS v4, and Radix UI for a seamless, responsive, and beautiful user experience.

## 🛠️ Tech Stack

**Frontend:**
- React (v19) & Vite
- Tailwind CSS v4
- Radix UI Components & Lucide React
- React Router (v7)
- Sonner (for Toast notifications)

**Backend:**
- Node.js & Express
- MongoDB (via Mongoose)
- WebSockets (`ws`)
- Google GenAI (`@google/genai`) for conversational intelligence
- Deepgram SDK for Speech-to-Text
- `multer`, `pdf-parse`, and `mammoth` for Resume parsing

## 🚀 Getting Started

### Prerequisites

- Node.js (v18 or higher)
- MongoDB (local instance or MongoDB Atlas)
- **Google Gemini API Key:** Required for the AI interviewer agent.
- **Deepgram API Key:** Required for user speech transcription.

### Installation

1. **Clone the repository:**
   ```bash
   git clone git@github.com:790Dev/AiInterviewer.git
   cd AiInterviewer
   ```

2. **Setup the Backend:**
   Navigate to the backend directory and install dependencies:
   ```bash
   cd backend
   npm install
   ```

   Create a `.env` file in the `backend` directory (you can use `.env.example` as a template):
   ```env
   PORT=3001
   MONGO_URI=your_mongodb_connection_string
   GEMINI_API_KEY=your_gemini_api_key
   DEEPGRAM_API_KEY=your_deepgram_api_key
   ```

3. **Setup the Frontend:**
   Navigate to the frontend directory and install dependencies:
   ```bash
   cd ../frontend
   npm install
   ```

### Running the Application

1. **Start the Backend Server:**
   ```bash
   cd backend
   npm run dev
   ```
   *The backend will run on `http://localhost:3001` (or your configured port).*

2. **Start the Frontend Development Server:**
   ```bash
   cd frontend
   npm run dev
   ```
   *The frontend will run on `http://localhost:5173`.*

Open your browser and navigate to the frontend URL to start your interview!

## 📂 Project Structure

- `/backend`: Express server handling API routes, WebSockets for Gemini Live API, MongoDB models, GitHub scraping, and file parsing.
- `/frontend`: React application containing the onboarding form, the live interactive interview interface, and the final results view.

## 📝 License

This project is licensed under the MIT License.
