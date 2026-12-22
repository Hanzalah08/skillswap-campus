# SkillSwap — COMSATS University Islamabad, Wah Campus

A peer-to-peer skill exchange platform where university students teach skills they know and learn skills they want without monetary payments.

## Features
- **Authentication & Profiles**: Student and Admin roles, persistent sessions, profile editor, avatar upload, and public student profiles.
- **Skill Management (CRUD)**: Create, browse, filter, edit, and delete teaching and learning skills.
- **Smart Skill Matching**: Mutual overlap scoring (`Perfect Swap` badges) and instant skill search.
- **Exchange Requests**: Send, accept, reject, cancel, and complete swap requests with real-time notifications.
- **Real-Time Chat**: One-to-one Socket.IO messaging with typing indicators, online status, unread counts, and read receipts.
- **24-Hour Campus Stories**: Post text or photo stories visible across campus with an interactive story viewer.
- **Ratings & Reviews**: Leave verified 1–5 star ratings and reviews after completing a swap.
- **AI Studio (Groq)**: Personalized skill recommendations, match explanations, step-by-step learning roadmaps, interactive career/skill chatbot, and profile bio generator.
- **Admin Moderation Panel**: Platform analytics, user management & blocking, skill moderation, and report resolution.

## Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env` (or AI Studio Secrets):
   - `MONGODB_URI`: Your MongoDB Atlas connection string (if omitted, the server runs with a local persistent JSON-backed Mongo store so all features work out of the box).
   - `GROQ_API_KEY`: Your Groq API key for AI Studio features. Keep it in the backend environment; do not expose it in frontend code.
   - `GROQ_MODEL`: Optional default Groq model (defaults to `openai/gpt-oss-120b`). Admins can override the model from Admin Console > Groq AI; the key remains a backend environment secret.
3. The backend seeds the COMSATS Wah demo dataset when the database is empty. On MongoDB startup, it also idempotently adds the JSON demo peer profiles and their skills from `skillswap/backend/seed/dummyStudents.json`; existing records and user edits are preserved. These JSON peers are test profiles, not sign-in accounts.
4. To reset and reseed the full demo dataset manually:
   ```bash
   npm run seed
   ```
5. Start the development server (Express + Socket.IO + Vite on port 3000):
   ```bash
   npm run dev
   ```

## Demo Accounts (Seeded)
- **Student**: `hanzalah@cuilahore.edu.pk` / `Student@123` (or `affan@cuilahore.edu.pk` / `Student@123`)
- **Admin**: `admin@skillswap.com` / `Admin@123`
