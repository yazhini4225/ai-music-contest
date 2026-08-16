require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const { initDb, run, get, all } = require('./db');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_ai_music_event_key_2026';

// Ensure uploads folder exists
const uploadsDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Ensure public cinematic assets folder exists
const cinematicAssetsDir = path.join(__dirname, 'public', 'assets');
if (!fs.existsSync(cinematicAssetsDir)) {
  fs.mkdirSync(cinematicAssetsDir, { recursive: true });
}

// Configure multer storage for audio uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'mixed-' + uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

app.use(cors());
app.use(express.json());
app.use('/public', express.static(path.join(__dirname, 'public')));

// Initialize DB on start
initDb();

// --- Authentication Middleware ---
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// --- Auth Routes ---

// Register
app.post('/api/auth/register', async (req, res) => {
  const { username, password, role, teamName } = req.body;
  if (!username || !password || !role) {
    return res.status(400).json({ error: 'Username, password and role are required' });
  }

  if (!['admin', 'team', 'voter'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await run(
      'INSERT INTO users (username, password_hash, role, team_name) VALUES (?, ?, ?, ?)',
      [username, passwordHash, role, role === 'team' ? (teamName || username) : null]
    );

    const token = jwt.sign({ id: result.id, username, role, teamName: role === 'team' ? (teamName || username) : null }, JWT_SECRET);
    res.status(201).json({ token, user: { id: result.id, username, role, teamName: role === 'team' ? (teamName || username) : null } });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  try {
    const user = await get('SELECT * FROM users WHERE username = ?', [username]);
    if (!user) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(400).json({ error: 'Invalid username or password' });
    }

    const token = jwt.sign({ id: user.id, username: user.username, role: user.role, teamName: user.team_name }, JWT_SECRET);
    res.json({ token, user: { id: user.id, username: user.username, role: user.role, teamName: user.team_name } });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get Current User
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await get('SELECT id, username, role, team_name FROM users WHERE id = ?', [req.user.id]);
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- Competition Routes ---

// Get active competition
app.get('/api/competitions/active', async (req, res) => {
  try {
    const comp = await get(
      "SELECT * FROM competitions ORDER BY id DESC LIMIT 1"
    );
    if (!comp) {
      return res.json(null);
    }
    res.json(comp);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get all competitions (Admin only)
app.get('/api/competitions', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const comps = await all('SELECT * FROM competitions ORDER BY id DESC');
    res.json(comps);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create new competition (Admin only)
app.post('/api/competitions', authenticateToken, requireAdmin, async (req, res) => {
  const { name, durationMinutes } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Competition name is required' });
  }

  try {
    // Deactivate any currently active ones first
    await run("UPDATE competitions SET status = 'completed' WHERE status IN ('active', 'voting')");
    
    const result = await run(
      'INSERT INTO competitions (name, status, duration_minutes) VALUES (?, ?, ?)',
      [name, 'pending', durationMinutes || 3]
    );
    res.status(201).json({ id: result.id, name, status: 'pending', duration_minutes: durationMinutes || 3 });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update competition status (Admin only)
app.put('/api/competitions/:id/status', authenticateToken, requireAdmin, async (req, res) => {
  const { status } = req.body;
  const { id } = req.params;

  if (!['pending', 'active', 'voting', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  try {
    await run('UPDATE competitions SET status = ? WHERE id = ?', [status, id]);
    res.json({ success: true, status });
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- Lyrics Assistant Route (Gemini API) ---
app.post('/api/lyrics/generate', authenticateToken, async (req, res) => {
  const { prompt, genre } = req.body;
  if (!prompt) {
    return res.status(400).json({ error: 'Prompt is required' });
  }

  const geminiKey = process.env.GEMINI_API_KEY;

  if (geminiKey) {
    // Call Google Gemini API
    try {
      const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: `Write catchy song lyrics based on this description: "${prompt}". Genre is: ${genre || 'Cinematic'}. Write 3 short verses and a chorus. Do not include markdown headers, just the song text.`
              }]
            }]
          })
        }
      );
      const data = await response.json();
      if (data.candidates && data.candidates[0].content.parts[0].text) {
        return res.json({ lyrics: data.candidates[0].content.parts[0].text });
      }
      throw new Error('Gemini API structure unexpected or error occurred');
    } catch (e) {
      console.warn('Gemini API call failed, falling back to algorithmic lyrics:', e.message);
    }
  }

  // Fallback / Free Algorithmic Lyrics Generator
  const topics = prompt.toLowerCase();
  let genreStyle = genre ? genre.toLowerCase() : 'cinematic';
  
  // Create stylized placeholder lyrics based on prompt keywords
  let lyrics = `[Verse 1]\n`;
  if (topics.includes('space') || topics.includes('galaxy') || topics.includes('stars')) {
    lyrics += `Lost in the silence of the velvet sky\nWhere gravity breaks and the stars float by\nWe chase the orbit, leaving earth behind\nA universe of dreams we are bound to find.\n\n`;
    lyrics += `[Chorus]\nFly with me across the solar night\nWe are the echoes of cinematic light\nEndless spaces, infinite and free\nThis is our cosmic destiny.\n\n`;
    lyrics += `[Verse 2]\nFloating through nebula of silver dust\nIn the engine of the ship we trust\nWe touch the speed of light, we feel the spark\nSailing forever through the quiet dark.`;
  } else if (topics.includes('fight') || topics.includes('battle') || topics.includes('warrior') || topics.includes('epic') || topics.includes('hero')) {
    lyrics += `The shadows gather on the mountain peak\nThe trumpet sounds for the strong and the meek\nWe raise our shields against the rising storm\nOut of the fire, the heroes are born.\n\n`;
    lyrics += `[Chorus]\nStand your ground, let the thunder roar\nWe fight for freedom and so much more\nCinematic echoes in the halls of stone\nWe will not yield, we do not stand alone.\n\n`;
    lyrics += `[Verse 2]\nThrough fields of iron and the smoke of steel\nThe weight of history is what we feel\nOur hearts beat steady as the empires fall\nWe answer to the cinematic call.`;
  } else if (topics.includes('love') || topics.includes('heart') || topics.includes('sad') || topics.includes('emotional')) {
    lyrics += `Rain falls slowly on the window pane\nWhispering secrets of a sweet refrain\nI remember the warmth of your hand in mine\nFrozen forever in the halls of time.\n\n`;
    lyrics += `[Chorus]\nEven in the dark, I see your face\nA cinematic memory of time and space\nLove remains like a burning star\nNo matter how lost or how far we are.\n\n`;
    lyrics += `[Verse 2]\nWe wrote our story in the fading dust\nA fragile monument of love and trust\nNow the chords echo in the quiet room\nHealing the heart from the winter gloom.`;
  } else {
    // General Cinematic Theme
    lyrics += `The cinematic curtain starts to rise\nA grand adventure right before our eyes\nThe tempo builds, the strings begin to play\nWe find our path and we are on our way.\n\n`;
    lyrics += `[Chorus]\nFeel the power of the cinematic beat\nEvery chord makes the journey complete\nFrom the quiet start to the epic end\nThis is the song we will defend.\n\n`;
    lyrics += `[Verse 2]\nWe capture moments in a frame of gold\nA brand new story waiting to unfold\nThrough every valley and the mountain high\nOur voices rise and reach the open sky.`;
  }

  res.json({ lyrics });
});

// --- Song Workspace & Generation API ---

// Generate Song Voice Track
app.post('/api/songs/generate', authenticateToken, (req, res) => {
  const { lyrics, voice, pace, title } = req.body;
  if (!lyrics) {
    return res.status(400).json({ error: 'Lyrics are required' });
  }

  // Sanitize input lyrics for CLI use (remove special characters that break terminal)
  // Clean lyrics by keeping letters, numbers, spaces and minimal punctuation
  const cleanLyrics = lyrics
    .replace(/[\[\]]/g, ' ') // Remove brackets [Verse]
    .replace(/[^a-zA-Z0-9\s,\.!\?']/g, '') // Keep alphanumeric and punctuation
    .trim();

  // Create a unique file name
  const timestamp = Date.now();
  const vocalFilename = `vocal_${req.user.id}_${timestamp}.mp3`;
  const vocalPath = path.join(uploadsDir, vocalFilename);
  
  // Select TTS voice based on user preference
  // Standard free edge-tts voices
  // Male: en-US-GuyNeural, en-GB-RyanNeural, en-AU-WilliamNeural
  // Female: en-US-AriaNeural, en-GB-SoniaNeural, en-AU-NatashaNeural
  let ttsVoice = 'en-US-AriaNeural'; // Default
  if (voice === 'male_epic') ttsVoice = 'en-US-GuyNeural';
  else if (voice === 'male_british') ttsVoice = 'en-GB-RyanNeural';
  else if (voice === 'female_british') ttsVoice = 'en-GB-SoniaNeural';
  else if (voice === 'female_dramatic') ttsVoice = 'en-AU-NatashaNeural';

  console.log(`Generating vocal track using edge-tts: voice=${ttsVoice}, file=${vocalFilename}`);

  // Run edge-tts command in shell
  // Format: edge-tts --voice VOICE --text "TEXT" --write-media PATH
  // Using a temporary python execution if edge-tts CLI is global, or calling python module
  // Since we ran `pip install edge-tts`, we can invoke it via `edge-tts` or `python -m edge_tts`
  // To handle multi-line strings, we write the lyrics to a temporary text file first, which is extremely robust on Windows!
  const tempTextFile = path.join(uploadsDir, `lyrics_${req.user.id}_${timestamp}.txt`);
  fs.writeFileSync(tempTextFile, cleanLyrics, 'utf-8');

  // Command to run edge-tts
  const cmd = `python -m edge_tts --voice ${ttsVoice} --file "${tempTextFile}" --write-media "${vocalPath}"`;

  exec(cmd, (error, stdout, stderr) => {
    // Delete temp text file
    if (fs.existsSync(tempTextFile)) {
      fs.unlinkSync(tempTextFile);
    }

    if (error) {
      console.error('Edge-TTS error:', error);
      console.error('stderr:', stderr);
      return res.status(500).json({ error: 'Failed to generate vocal track. Check if edge-tts is installed and working.' });
    }

    // Now return the URL of the generated voice track
    // The frontend Web Audio OfflineAudioContext will download this and mix it with the backing track!
    const audioUrl = `/public/uploads/${vocalFilename}`;
    res.json({
      success: true,
      audioUrl: audioUrl,
      vocalsOnly: true
    });
  });
});

// Upload mixed WAV file
app.post('/api/songs/upload', authenticateToken, upload.single('audio'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No audio file uploaded' });
  }
  const fileUrl = `/public/uploads/${req.file.filename}`;
  res.json({ success: true, audioUrl: fileUrl });
});

// Submit Song
app.post('/api/songs/submit', authenticateToken, async (req, res) => {
  const { title, lyrics, prompt, pace, voice, audioUrl, competitionId } = req.body;
  
  if (!title || !audioUrl || !competitionId) {
    return res.status(400).json({ error: 'Title, audio URL and competition ID are required' });
  }

  // Ensure this is a team submitting
  if (req.user.role !== 'team') {
    return res.status(403).json({ error: 'Only teams can submit songs' });
  }

  try {
    // Check if competition is active and accepting submissions
    const comp = await get('SELECT * FROM competitions WHERE id = ?', [competitionId]);
    if (!comp) {
      return res.status(404).json({ error: 'Competition not found' });
    }
    if (comp.status !== 'active') {
      return res.status(400).json({ error: 'Submissions are closed for this competition' });
    }

    // Check if team already submitted a song to this competition
    const existing = await get(
      'SELECT id FROM songs WHERE team_id = ? AND competition_id = ?',
      [req.user.id, competitionId]
    );
    if (existing) {
      return res.status(400).json({ error: 'Your team has already submitted a song for this competition' });
    }

    const result = await run(
      'INSERT INTO songs (title, lyrics, prompt, pace, voice, audio_url, team_id, competition_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [title, lyrics, prompt, pace, voice, audioUrl, req.user.id, competitionId]
    );

    res.status(201).json({ id: result.id, success: true });
  } catch (error) {
    console.error('Song submission error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete Song Submission (Only allowed during active phase)
app.delete('/api/songs/active', authenticateToken, async (req, res) => {
  if (req.user.role !== 'team') {
    return res.status(403).json({ error: 'Only teams can manage submissions' });
  }

  try {
    const comp = await get("SELECT * FROM competitions ORDER BY id DESC LIMIT 1");
    if (!comp || comp.status !== 'active') {
      return res.status(400).json({ error: 'Submissions are not currently active' });
    }

    const song = await get(
      'SELECT * FROM songs WHERE team_id = ? AND competition_id = ?',
      [req.user.id, comp.id]
    );

    if (!song) {
      return res.status(404).json({ error: 'No submission found' });
    }

    // Delete the file if it exists
    if (song.audio_url) {
      const filePath = path.join(__dirname, song.audio_url);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    // Delete from db
    await run('DELETE FROM songs WHERE id = ?', [song.id]);
    res.json({ success: true, message: 'Submission deleted successfully' });
  } catch (error) {
    console.error('Delete submission error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get songs for active voting
app.get('/api/songs/competition/:id', async (req, res) => {
  try {
    const songs = await all(
      `SELECT songs.*, users.team_name 
       FROM songs 
       JOIN users ON songs.team_id = users.id 
       WHERE songs.competition_id = ? 
       ORDER BY songs.id DESC`,
      [req.params.id]
    );
    res.json(songs);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// --- Voting Routes ---

// Vote for a song
app.post('/api/votes', authenticateToken, async (req, res) => {
  const { songId, competitionId } = req.body;
  const voterId = req.user.id;
  const ipAddress = req.ip || req.headers['x-forwarded-for'];

  if (!songId || !competitionId) {
    return res.status(400).json({ error: 'Song ID and competition ID are required' });
  }

  try {
    // 1. Check if competition is in voting phase
    const comp = await get('SELECT * FROM competitions WHERE id = ?', [competitionId]);
    if (!comp) {
      return res.status(404).json({ error: 'Competition not found' });
    }
    if (comp.status !== 'voting') {
      return res.status(400).json({ error: 'Voting is not currently open' });
    }

    // 2. Check if song belongs to the competition
    const song = await get('SELECT * FROM songs WHERE id = ? AND competition_id = ?', [songId, competitionId]);
    if (!song) {
      return res.status(404).json({ error: 'Song not found in this competition' });
    }

    // 3. Enforce constraint: Team cannot vote for their own song
    if (req.user.role === 'team' && song.team_id === voterId) {
      return res.status(400).json({ error: 'Teams are not allowed to vote for their own song' });
    }

    // 4. Save vote (Unique constraint on (voter_id, competition_id) guarantees one vote per person per competition)
    await run(
      'INSERT INTO votes (voter_id, song_id, competition_id, ip_address) VALUES (?, ?, ?, ?)',
      [voterId, songId, competitionId, ipAddress]
    );

    res.json({ success: true, message: 'Vote recorded successfully!' });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'You have already voted in this competition' });
    }
    console.error('Voting error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get Leaderboard for a competition
app.get('/api/leaderboard/:id', async (req, res) => {
  try {
    const leaderboard = await all(
      `SELECT songs.id, songs.title, songs.audio_url, users.team_name, COUNT(votes.id) as vote_count
       FROM songs
       JOIN users ON songs.team_id = users.id
       LEFT JOIN votes ON songs.id = votes.song_id
       WHERE songs.competition_id = ?
       GROUP BY songs.id
       ORDER BY vote_count DESC, songs.id ASC`,
      [req.params.id]
    );
    res.json(leaderboard);
  } catch (error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Serve static assets from React client build
const frontendBuildPath = path.join(__dirname, '../frontend/dist');
if (fs.existsSync(frontendBuildPath)) {
  app.use(express.static(frontendBuildPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendBuildPath, 'index.html'));
  });
}

// Run server
app.listen(PORT, () => {
  console.log(`Backend server running on port ${PORT}`);
});
