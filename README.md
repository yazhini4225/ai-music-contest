# MuseEvent: AI Music Tournament & Creator Platform 🎵

Welcome to **MuseEvent**, a premium, glassmorphism-themed web application designed for running live, interactive AI music competitions. 

Participants can write lyrics, use prompt engineering to get AI lyrics assistance, select dynamic cinematic themes (genre, pace, voice), compile vocal tracks, mix their songs instantly in the browser, download their mixed files, and submit them to a voting arena where participants and public voters vote in real time.

---

## 🌟 Key Features

1. **AI Vocal Generator**: Generates natural-sounding vocals from lyrics using a free, unlimited, natural speech engine (no API key required).
2. **Dynamic Client-Side Mixer**: Uses the browser's `OfflineAudioContext` to combine backing instrumentals and vocal tracks with fade-outs. It runs instantly, consumes zero server resources, and is 100% free.
3. **AI Lyrics Co-Writer**: An LLM-powered helper inside the workspace that uses Google's free Gemini API to draft and rhyme lyrics based on short prompts.
4. **Live Leaderboard**: Real-time event screen showing active counts, ranks, and track players.
5. **Admin Controls**: Create and manage competition stages (Pending -> Submissions Active -> Voting Arena Open -> Completed).
6. **Smart Voting Regulations**: Prevents team accounts from voting for their own song, while allowing public voters to sign up and vote.

---

## 🛠️ Prerequisites

Make sure you have the following installed:
- **Node.js** (v18.x or higher)
- **Python** (v3.x or higher)

---

## 🚀 Setup & Launch

Follow these steps to set up and run the platform:

### 1. Install Dependencies
Run this in the root directory to install packages for both the backend and frontend:
```bash
npm run install:all
```

### 2. Configure Environment (Optional)
Create or edit `backend/.env`. If you want to use the AI Lyrics Co-Writer, supply a Gemini API Key:
```env
PORT=5000
JWT_SECRET=super_secret_ai_music_event_key_2026
GEMINI_API_KEY=your_gemini_api_key_here
```
*If left blank, the app will automatically fall back to an algorithmic rules-based template writer that matches your theme keywords, ensuring the platform remains fully functional for free.*

### 3. Run Development Servers
Start both the React frontend and Express backend concurrently:
```bash
npm run dev
```

- **Frontend Application**: `http://localhost:5173/`
- **Backend API Server**: `http://localhost:5000/`

---

## 🎮 Event Run Walkthrough (For Organizer)

1. **Open the Website**: Navigate to `http://localhost:5173/`.
2. **Register Admin**: Sign up a user. Since it's the first account or an event account, register with any password.
3. **Log in as Admin**: Go to the **Admin Panel** tab.
4. **Create a Competition**: Name the event (e.g. *"Global AI Music Clash"*) and set a duration cap. Click **Create & Activate**.
5. **Start Submissions**: Next to your competition, click **Start Submissions**. The status changes to `ACTIVE`.
6. **Teams Join & Create**:
   - Teams register as a **Competition Team** and log in.
   - They enter the **Creator Space**, write their lyrics, configure settings, and click **Compile Vocals** -> **Mix & Master** -> **Submit Song**.
7. **Open Voting**: In the Admin Panel, click **Open Voting**. The status changes to `VOTING`.
8. **Public Voters Join**:
   - Voters sign up as a **Public Voter** and enter the **Voting Arena**.
   - They listen to submissions and click **Cast Vote** (teams cannot vote for their own songs).
9. **Display Leaderboard**: Open the **Leaderboard** on a projector/large screen to show real-time ranks, play tracks, and announce the winner!
