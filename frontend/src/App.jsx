import React, { useState, useEffect, useRef } from 'react';
import { 
  Music, Sparkles, Volume2, Download, Vote, Trophy, Clock, Play, Pause, 
  Trash2, User, Key, Users, Settings, Radio, Plus, CheckCircle, AlertTriangle 
} from 'lucide-react';
import { mixAudioTracks, audioBufferToWav } from './utils/audioMixer';

const API_BASE = window.location.origin === 'http://localhost:5173' 
  ? 'http://localhost:5000/api' 
  : `${window.location.origin}/api`;
const STATIC_BASE = window.location.origin === 'http://localhost:5173' 
  ? 'http://localhost:5000' 
  : window.location.origin;

// Canvas Confetti Loader
const triggerConfetti = () => {
  if (window.confetti) {
    window.confetti({
      particleCount: 150,
      spread: 80,
      origin: { y: 0.6 }
    });
  }
};

function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [view, setView] = useState('auth'); // auth, admin, team, voter, leaderboard
  const [authMode, setAuthMode] = useState('login'); // login, register
  const [authForm, setAuthForm] = useState({ username: '', password: '', role: 'voter', teamName: '' });
  const [authError, setAuthError] = useState('');
  
  // Competition State
  const [activeComp, setActiveComp] = useState(null);
  const [allComps, setAllComps] = useState([]);
  const [newCompName, setNewCompName] = useState('');
  const [newCompDuration, setNewCompDuration] = useState(3);
  
  // Leaderboard & Songs
  const [leaderboard, setLeaderboard] = useState([]);
  const [submittedSongs, setSubmittedSongs] = useState([]);
  
  // Song State
  const [lyricsPrompt, setLyricsPrompt] = useState('');
  const [genre, setGenre] = useState('epic');
  const [pace, setPace] = useState('slow');
  const [songTitle, setSongTitle] = useState('');
  const [generatedLyrics, setGeneratedLyrics] = useState('');
  const [isGeneratingLyrics, setIsGeneratingLyrics] = useState(false);
  const [songFile, setSongFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mixedAudioUrl, setMixedAudioUrl] = useState(''); // holds local preview ObjectURL
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioRef = useRef(null);

  // Voting Arena State
  const [hasVoted, setHasVoted] = useState(false);
  const [voteError, setVoteError] = useState('');
  const [voteSuccess, setVoteSuccess] = useState('');

  // Notifications
  const [notification, setNotification] = useState({ text: '', type: '' });

  // Get current active competition and leaderboard
  useEffect(() => {
    fetchActiveCompetition();
    // Load confetti library dynamically if not loaded
    if (!document.getElementById('confetti-script')) {
      const script = document.createElement('script');
      script.id = 'confetti-script';
      script.src = 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/dist/confetti.browser.min.js';
      document.body.appendChild(script);
    }
  }, []);

  // Poll for active competition & leaderboard data during live events
  useEffect(() => {
    const interval = setInterval(() => {
      fetchActiveCompetition();
      if (activeComp) {
        fetchLeaderboard(activeComp.id);
        if (activeComp.status === 'active' || activeComp.status === 'voting' || activeComp.status === 'completed') {
          fetchSongs(activeComp.id);
        }
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [activeComp]);

  // Set default view based on user role when user updates
  useEffect(() => {
    if (user) {
      if (user.role === 'admin') setView('admin');
      else if (user.role === 'team') setView('team');
      else setView('voter');
    } else {
      setView('auth');
    }
  }, [user]);

  // Auto-fetch profile if token exists
  useEffect(() => {
    if (token) {
      fetch(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      .then(res => {
        if (res.ok) return res.json();
        throw new Error('Invalid token');
      })
      .then(data => setUser(data))
      .catch(() => {
        localStorage.removeItem('token');
        setToken('');
      });
    }
  }, [token]);

  // Confetti trigger for completed competitions
  useEffect(() => {
    if (view === 'leaderboard' && activeComp?.status === 'completed') {
      triggerConfetti();
      const t1 = setTimeout(triggerConfetti, 700);
      const t2 = setTimeout(triggerConfetti, 1400);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [view, activeComp]);

  const showNotification = (text, type = 'info') => {
    setNotification({ text, type });
    setTimeout(() => setNotification({ text: '', type: '' }), 5000);
  };

  const fetchActiveCompetition = async () => {
    try {
      const res = await fetch(`${API_BASE}/competitions/active`);
      if (res.ok) {
        const data = await res.json();
        setActiveComp(data);
        if (data) {
          fetchLeaderboard(data.id);
          if (data.status === 'active' || data.status === 'voting' || data.status === 'completed') {
            fetchSongs(data.id);
          }
        }
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchLeaderboard = async (compId) => {
    try {
      const res = await fetch(`${API_BASE}/leaderboard/${compId}`);
      if (res.ok) {
        const data = await res.json();
        setLeaderboard(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchSongs = async (compId) => {
    try {
      const res = await fetch(`${API_BASE}/songs/competition/${compId}`);
      if (res.ok) {
        const data = await res.json();
        setSubmittedSongs(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchAllCompetitions = async () => {
    try {
      const res = await fetch(`${API_BASE}/competitions`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setAllComps(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Auth Submit
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const endpoint = authMode === 'login' ? 'login' : 'register';
    try {
      const res = await fetch(`${API_BASE}/auth/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed');
        return;
      }
      localStorage.setItem('token', data.token);
      setToken(data.token);
      setUser(data.user);
      showNotification(`Welcome back, ${data.user.username}!`, 'success');
    } catch (err) {
      console.error("Auth network error:", err);
      setAuthError(`Connection error: ${err.message || 'Server not reachable'}. Make sure your backend server is running on port 5000.`);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken('');
    setUser(null);
    setView('auth');
    showNotification('Logged out successfully.');
  };

  // --- Admin actions ---
  const handleCreateComp = async () => {
    if (!newCompName) return;
    try {
      const res = await fetch(`${API_BASE}/competitions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ name: newCompName, durationMinutes: newCompDuration })
      });
      if (res.ok) {
        setNewCompName('');
        showNotification('Competition created successfully!', 'success');
        fetchAllCompetitions();
        fetchActiveCompetition();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdateCompStatus = async (compId, status) => {
    try {
      const res = await fetch(`${API_BASE}/competitions/${compId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        showNotification(`Competition updated to status: ${status}`, 'success');
        fetchAllCompetitions();
        fetchActiveCompetition();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // --- Song Generator / AI Lyrics Co-Writer ---
  const generateLyrics = async () => {
    if (!lyricsPrompt) return;
    setIsGeneratingLyrics(true);
    try {
      const res = await fetch(`${API_BASE}/lyrics/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ prompt: lyricsPrompt, genre })
      });
      const data = await res.json();
      if (res.ok) {
        setGeneratedLyrics(data.lyrics);
        showNotification('Lyrics generated!', 'success');
      }
    } catch (e) {
      showNotification('Failed to generate lyrics', 'error');
    } finally {
      setIsGeneratingLyrics(false);
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setSongFile(file);
      setMixedAudioUrl(URL.createObjectURL(file));
      setIsPlayingPreview(false);
      showNotification('Audio file selected for preview', 'success');
    }
  };

  const submitSong = async () => {
    if (!songFile || !songTitle || !activeComp) {
      showNotification('Please fill in the title and select an audio file', 'error');
      return;
    }
    
    setIsSubmitting(true);
    const formData = new FormData();
    formData.append('audio', songFile, songFile.name);

    showNotification("Uploading song to competition database...", "info");

    try {
      // 1. Upload audio file to backend
      const uploadRes = await fetch(`${API_BASE}/songs/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) {
        showNotification(uploadData.error || 'Failed to upload song audio', 'error');
        setIsSubmitting(false);
        return;
      }

      // 2. Submit song data
      const submitRes = await fetch(`${API_BASE}/songs/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          title: songTitle,
          lyrics: generatedLyrics,
          prompt: lyricsPrompt,
          pace: pace,
          voice: 'Suno AI',
          audioUrl: uploadData.audioUrl,
          competitionId: activeComp.id
        })
      });
      const submitData = await submitRes.json();
      if (submitRes.ok) {
        showNotification('Song submitted successfully!', 'success');
        triggerConfetti();
        // Clear state
        setSongTitle('');
        setGeneratedLyrics('');
        setLyricsPrompt('');
        setSongFile(null);
        setMixedAudioUrl('');
        setView('leaderboard');
      } else {
        showNotification(submitData.error || 'Failed to submit song to competition', 'error');
      }
    } catch (e) {
      console.error(e);
      showNotification(`Submission failed: ${e.message}. Make sure your backend server is running on port 5000.`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pre-define play/pause preview
  const togglePlayPreview = () => {
    if (!previewAudioRef.current) return;
    if (isPlayingPreview) {
      previewAudioRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      previewAudioRef.current.play();
      setIsPlayingPreview(true);
    }
  };

  // --- Voting ---
  const castVote = async (songId) => {
    setVoteError('');
    setVoteSuccess('');
    try {
      const res = await fetch(`${API_BASE}/votes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ songId, competitionId: activeComp.id })
      });
      const data = await res.json();
      if (res.ok) {
        setVoteSuccess('Vote cast successfully!');
        triggerConfetti();
        fetchLeaderboard(activeComp.id);
      } else {
        setVoteError(data.error || 'Failed to submit vote');
      }
    } catch (e) {
      console.error(e);
      setVoteError(`Vote connection error: ${e.message}. Make sure the backend server is running on port 5000.`);
    }
  };

  const deleteSubmission = async () => {
    if (!window.confirm("Are you sure you want to delete your song submission? This will permanently delete the file and you will need to upload a new one.")) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/songs/active`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        showNotification('Submission deleted successfully. You can now re-submit!', 'success');
        setSongTitle('');
        setGeneratedLyrics('');
        setSongFile(null);
        setMixedAudioUrl('');
        if (activeComp) {
          fetchSongs(activeComp.id);
        }
      } else {
        showNotification(data.error || 'Failed to delete submission', 'error');
      }
    } catch (e) {
      console.error(e);
      showNotification(`Delete connection error: ${e.message}`, 'error');
    }
  };

  return (
    <div>
      {/* Top Banner Notification */}
      {notification.text && (
        <div className={`notification-banner ${notification.type}`} style={{
          position: 'fixed', top: '20px', right: '20px', zIndex: 1000,
          padding: '16px 24px', borderRadius: '12px', backdropFilter: 'blur(10px)',
          border: '1px solid rgba(255,255,255,0.1)',
          background: notification.type === 'success' ? 'rgba(16,185,129,0.85)' : notification.type === 'error' ? 'rgba(239,68,68,0.85)' : 'rgba(99,102,241,0.85)',
          color: 'white', fontWeight: 600, boxShadow: '0 10px 30px rgba(0,0,0,0.5)'
        }}>
          {notification.text}
        </div>
      )}

      {/* Navigation */}
      <nav className="navbar">
        <div className="nav-logo" onClick={() => setView(user ? (user.role === 'admin' ? 'admin' : user.role === 'team' ? 'team' : 'voter') : 'auth')}>
          <Music className="spin-slow" size={28} style={{ color: 'var(--color-primary)' }} />
          <span>MUSE<span style={{ color: 'var(--color-secondary)' }}>EVENT</span></span>
        </div>
        
        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
            <span className="glass-panel" style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <User size={14} />
              {user.username} ({user.role.toUpperCase()})
            </span>
            {user.role === 'admin' && (
              <button className="btn btn-glass" style={{ padding: '6px 12px' }} onClick={() => { setView('admin'); fetchAllCompetitions(); }}>
                <Settings size={16} /> Admin Panel
              </button>
            )}
            <button className="btn btn-glass" style={{ padding: '6px 12px' }} onClick={() => setView('leaderboard')}>
              <Trophy size={16} /> Leaderboard
            </button>
            {activeComp && activeComp.status === 'voting' && (
              <button className="btn btn-glass" style={{ padding: '6px 12px' }} onClick={() => setView('voter')}>
                <Vote size={16} /> Voting Arena
              </button>
            )}
            {user.role === 'team' && activeComp && activeComp.status === 'active' && (
              <button className="btn btn-glass" style={{ padding: '6px 12px' }} onClick={() => setView('team')}>
                <Sparkles size={16} /> Creator Space
              </button>
            )}
            <button className="btn btn-primary" style={{ padding: '8px 16px', fontSize: '0.85rem' }} onClick={handleLogout}>Log Out</button>
          </div>
        )}
      </nav>

      {/* Main Wrapper */}
      <main style={{ maxWidth: '1200px', margin: '40px auto', padding: '0 20px' }}>
        
        {/* Auth View */}
        {view === 'auth' && (
          <div style={{ maxWidth: '450px', margin: '60px auto' }} className="glass-panel song-card">
            <h2 style={{ textAlign: 'center', marginBottom: '24px' }}>
              {authMode === 'login' ? 'Welcome Back' : 'Create Account'}
            </h2>
            <form onSubmit={handleAuthSubmit}>
              <div className="form-group">
                <label className="form-label">Username</label>
                <input 
                  type="text" 
                  className="form-input" 
                  value={authForm.username}
                  onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })} 
                  required 
                />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input 
                  type="password" 
                  className="form-input" 
                  value={authForm.password}
                  onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })} 
                  required 
                />
              </div>
              
              {authMode === 'register' && (
                <>
                  <div className="form-group">
                    <label className="form-label">Role</label>
                    <select 
                      className="form-input form-select" 
                      value={authForm.role}
                      onChange={(e) => setAuthForm({ ...authForm, role: e.target.value })}
                    >
                      <option value="voter">Public Voter</option>
                      <option value="team">Competition Team</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </div>
                  {authForm.role === 'team' && (
                    <div className="form-group">
                      <label className="form-label">Team Name</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        placeholder="e.g. Sonic Wave"
                        value={authForm.teamName}
                        onChange={(e) => setAuthForm({ ...authForm, teamName: e.target.value })} 
                        required 
                      />
                    </div>
                  )}
                </>
              )}

              {authError && (
                <div style={{ color: 'var(--color-secondary)', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertTriangle size={18} />
                  <span>{authError}</span>
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginBottom: '16px' }}>
                {authMode === 'login' ? 'Sign In' : 'Sign Up'}
              </button>

              <div style={{ textAlign: 'center', fontSize: '0.9rem' }}>
                {authMode === 'login' ? (
                  <p>Don't have an account? <span style={{ color: 'var(--color-accent)', cursor: 'pointer', fontWeight: 600 }} onClick={() => setAuthMode('register')}>Sign Up</span></p>
                ) : (
                  <p>Already have an account? <span style={{ color: 'var(--color-accent)', cursor: 'pointer', fontWeight: 600 }} onClick={() => setAuthMode('login')}>Sign In</span></p>
                )}
              </div>
            </form>
          </div>
        )}

        {/* Admin Dashboard */}
        {view === 'admin' && user?.role === 'admin' && (
          <div>
            <h1 className="glow-text-primary" style={{ marginBottom: '30px' }}>Competition Control Deck</h1>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '30px', alignItems: 'start' }}>
              {/* Left Column: Create new */}
              <div className="glass-panel" style={{ padding: '24px' }}>
                <h3 style={{ marginBottom: '20px' }}><Plus size={20} style={{ verticalAlign: 'middle', marginRight: '8px' }} /> Create Competition</h3>
                <div className="form-group">
                  <label className="form-label">Event / Competition Name</label>
                  <input 
                    type="text" 
                    className="form-input" 
                    placeholder="e.g. AI Music Fest 2026"
                    value={newCompName}
                    onChange={(e) => setNewCompName(e.target.value)} 
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Song Duration Cap (Minutes)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    value={newCompDuration}
                    onChange={(e) => setNewCompDuration(parseInt(e.target.value))} 
                  />
                </div>
                <button className="btn btn-primary" style={{ width: '100%' }} onClick={handleCreateComp}>Create & Activate</button>
              </div>

              {/* Right Column: History & Status Updates */}
              <div className="glass-panel" style={{ padding: '24px' }}>
                <h3 style={{ marginBottom: '20px' }}><Radio size={20} style={{ verticalAlign: 'middle', marginRight: '8px' }} /> Active and Past Competitions</h3>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-glass)' }}>
                      <th style={{ padding: '12px' }}>Name</th>
                      <th style={{ padding: '12px' }}>Status</th>
                      <th style={{ padding: '12px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allComps.length === 0 ? (
                      <tr>
                        <td colSpan="3" style={{ padding: '20px', textAlign: 'center', color: 'var(--color-text-muted)' }}>No competitions found. Create one to begin.</td>
                      </tr>
                    ) : (
                      allComps.map(comp => (
                        <tr key={comp.id} style={{ borderBottom: '1px solid var(--border-glass)' }}>
                          <td style={{ padding: '12px', fontWeight: 600 }}>{comp.name}</td>
                          <td style={{ padding: '12px' }}>
                            <span className="glass-panel" style={{ 
                              padding: '4px 8px', borderRadius: '8px', fontSize: '0.8rem',
                              background: comp.status === 'active' ? 'rgba(99,102,241,0.2)' : comp.status === 'voting' ? 'rgba(6,182,212,0.2)' : 'rgba(255,255,255,0.05)',
                              borderColor: comp.status === 'active' ? 'var(--color-primary)' : comp.status === 'voting' ? 'var(--color-accent)' : 'transparent'
                            }}>
                              {comp.status.toUpperCase()}
                            </span>
                          </td>
                          <td style={{ padding: '12px', display: 'flex', gap: '8px' }}>
                            {comp.status === 'pending' && (
                              <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => handleUpdateCompStatus(comp.id, 'active')}>
                                Start Submissions
                              </button>
                            )}
                            {comp.status === 'active' && (
                              <button className="btn btn-accent" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => handleUpdateCompStatus(comp.id, 'voting')}>
                                Open Voting
                              </button>
                            )}
                            {comp.status === 'voting' && (
                              <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => handleUpdateCompStatus(comp.id, 'completed')}>
                                Freeze & End
                              </button>
                            )}
                            {comp.status !== 'completed' && (
                              <button className="btn btn-glass" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={() => handleUpdateCompStatus(comp.id, 'completed')}>
                                Force Stop
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Team Song Workspace */}
        {view === 'team' && user?.role === 'team' && (
          <div>
            <h1 className="glow-text-primary" style={{ marginBottom: '30px' }}>AI Music Creator Space</h1>
            
            {!activeComp || (activeComp.status !== 'active' && activeComp.status !== 'completed') ? (
              <div className="glass-panel" style={{ padding: '40px', textAlign: 'center' }}>
                <Clock size={48} style={{ color: 'var(--color-accent)', marginBottom: '16px' }} className="glow-pulse" />
                <h2>No Active Competition Found</h2>
                <p style={{ color: 'var(--color-text-muted)', marginTop: '8px' }}>
                  Please wait for the Admin to launch a song-writing competition.
                </p>
              </div>
            ) : (
              (() => {
                const mySubmission = submittedSongs.find(song => song.team_name === user?.teamName);
                if (mySubmission) {
                  return (
                    <div style={{ maxWidth: '600px', margin: '0 auto' }} className="glass-panel song-card">
                      <h3 style={{ marginBottom: '20px', color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <CheckCircle />
                        Song Submitted Successfully!
                      </h3>
                      <p style={{ color: 'var(--color-text-muted)', marginBottom: '24px', fontSize: '0.95rem' }}>
                        Your team (<strong>{user?.teamName}</strong>) has successfully submitted an entry for the contest:
                      </p>

                      <div style={{ background: 'rgba(255,255,255,0.03)', padding: '20px', borderRadius: '12px', border: '1px solid var(--border-glass)', marginBottom: '24px' }}>
                        <h4 style={{ marginBottom: '8px' }}>{mySubmission.title}</h4>
                        {mySubmission.lyrics && (
                          <div style={{ 
                            fontSize: '0.85rem', color: 'var(--color-text-muted)', background: 'rgba(0,0,0,0.2)', 
                            padding: '12px', borderRadius: '8px', maxHeight: '150px', overflowY: 'auto', marginBottom: '16px' 
                          }}>
                            {mySubmission.lyrics.split('\n').map((line, i) => <div key={i}>{line}</div>)}
                          </div>
                        )}
                        <audio src={`${STATIC_BASE}${mySubmission.audio_url}`} controls style={{ width: '100%' }} />
                      </div>

                      <div style={{ display: 'flex', gap: '15px' }}>
                        {activeComp.status === 'active' && (
                          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={deleteSubmission}>
                            <Trash2 size={16} /> Delete & Re-upload
                          </button>
                        )}
                        <button className="btn btn-glass" style={{ flex: 1 }} onClick={() => setView('leaderboard')}>
                          <Trophy size={16} /> View Leaderboard
                        </button>
                      </div>
                    </div>
                  );
                }

                if (activeComp.status === 'completed') {
                  return (
                    <div className="glass-panel" style={{ padding: '40px', textAlign: 'center', maxWidth: '600px', margin: '0 auto' }}>
                      <Clock size={48} style={{ color: 'var(--color-accent)', marginBottom: '16px' }} />
                      <h2>Competition Closed</h2>
                      <p style={{ color: 'var(--color-text-muted)', marginTop: '8px', marginBottom: '20px' }}>
                        The contest has ended. You did not submit a song in time.
                      </p>
                      <button className="btn btn-primary" onClick={() => setView('leaderboard')}>
                        <Trophy size={16} /> View Leaderboard
                      </button>
                    </div>
                  );
                }
                
                return (
                  <div style={{ maxWidth: '600px', margin: '0 auto' }} className="glass-panel song-card">
                    <h3 style={{ marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--color-primary)' }}>
                      <Users size={20} />
                      Submit Your AI Song
                    </h3>

                    <div className="form-group">
                      <label className="form-label">Song Title</label>
                      <input 
                        type="text" 
                        className="form-input" 
                        placeholder="Enter the title of your song..."
                        value={songTitle}
                        onChange={(e) => setSongTitle(e.target.value)} 
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label">Lyrics Used</label>
                      <textarea 
                        className="form-input" 
                        rows="6"
                        value={generatedLyrics}
                        onChange={(e) => setGeneratedLyrics(e.target.value)}
                        placeholder="Paste the song lyrics here..."
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: '30px' }}>
                      <label className="form-label">Select MP3 or WAV File</label>
                      <input 
                        type="file" 
                        accept=".mp3,.wav" 
                        className="form-input" 
                        onChange={handleFileChange}
                        style={{ padding: '8px' }}
                      />
                    </div>

                    {/* Audio Previewer */}
                    {mixedAudioUrl && (
                      <div className="audio-player" style={{ marginBottom: '24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                          <button className="btn btn-primary" style={{ borderRadius: '50%', width: '48px', height: '48px', padding: 0 }} onClick={togglePlayPreview}>
                            {isPlayingPreview ? <Pause size={20} /> : <Play size={20} />}
                          </button>
                          <div>
                            <p style={{ fontWeight: 600, fontSize: '0.95rem' }}>{songTitle || 'Selected Song'}</p>
                            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem' }}>Preview selected file before submitting</p>
                          </div>
                        </div>
                        <audio 
                          ref={previewAudioRef} 
                          src={mixedAudioUrl} 
                          onEnded={() => setIsPlayingPreview(false)}
                          style={{ display: 'none' }}
                        />
                      </div>
                    )}

                    <button 
                      className="btn btn-primary" 
                      style={{ width: '100%' }}
                      onClick={submitSong}
                      disabled={isSubmitting || !songTitle || !songFile}
                    >
                      {isSubmitting ? 'Uploading & Submitting...' : 'Submit Song to Contest'}
                    </button>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Voting Arena / public voter view */}
        {view === 'voter' && (
          <div>
            <h1 className="glow-text-pink" style={{ marginBottom: '30px' }}>Voting Arena</h1>

            {!activeComp || activeComp.status !== 'voting' ? (
              <div className="glass-panel" style={{ padding: '40px', textAlign: 'center' }}>
                <Clock size={48} style={{ color: 'var(--color-accent)', marginBottom: '16px' }} className="glow-pulse" />
                <h2>Voting Arena is Closed</h2>
                <p style={{ color: 'var(--color-text-muted)', marginTop: '8px' }}>
                  {activeComp?.status === 'active' 
                    ? 'Songs are currently being composed by the teams. Stay tuned for voting!'
                    : 'Please wait for the Admin to open the voting phase.'}
                </p>
              </div>
            ) : (
              <div>
                {voteError && <div className="glass-panel" style={{ borderLeft: '4px solid var(--color-secondary)', padding: '16px', marginBottom: '20px', color: 'white', display: 'flex', gap: '10px' }}><AlertTriangle />{voteError}</div>}
                {voteSuccess && <div className="glass-panel" style={{ borderLeft: '4px solid var(--color-success)', padding: '16px', marginBottom: '20px', color: 'white', display: 'flex', gap: '10px' }}><CheckCircle />{voteSuccess}</div>}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '20px' }}>
                  {submittedSongs.length === 0 ? (
                    <div className="glass-panel" style={{ gridColumn: '1/-1', padding: '40px', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                      No songs submitted to this competition yet.
                    </div>
                  ) : (
                    submittedSongs.map(song => (
                      <div key={song.id} className="glass-panel song-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div>
                          <span style={{ float: 'right', fontSize: '0.8rem', color: 'var(--color-accent)', fontWeight: 600 }}>
                            {song.team_name}
                          </span>
                          <h3 style={{ marginBottom: '12px' }}>{song.title}</h3>
                          
                          <div style={{ 
                            fontSize: '0.85rem', color: 'var(--color-text-muted)', background: 'rgba(0,0,0,0.2)', 
                            padding: '12px', borderRadius: '8px', maxHeight: '150px', overflowY: 'auto', marginBottom: '16px' 
                          }}>
                            {song.lyrics?.split('\n').map((line, i) => <div key={i}>{line}</div>)}
                          </div>
                        </div>

                        <div>
                          {/* Audio Player for this song */}
                          <div className="audio-player" style={{ marginBottom: '16px' }}>
                            <audio controls src={`${STATIC_BASE}${song.audio_url}`} style={{ width: '100%' }} />
                          </div>

                          <button 
                            className="btn btn-primary" 
                            style={{ width: '100%' }}
                            onClick={() => castVote(song.id)}
                            disabled={user?.role === 'team' && user?.username === song.team_name} // simple front-end block for own team
                          >
                            <Vote size={18} /> Cast Vote
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Live Leaderboard view */}
        {view === 'leaderboard' && (
          <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <h1 className="glow-text-cyan" style={{ marginBottom: '10px', textAlign: 'center' }}>Competition Leaderboard</h1>
            <p style={{ textAlign: 'center', color: 'var(--color-text-muted)', marginBottom: '40px' }}>
              {activeComp ? `Event: ${activeComp.name}` : 'No active competition'}
            </p>

            {activeComp?.status === 'completed' && (
              <div className="glass-panel song-card" style={{ padding: '30px', textAlign: 'center', marginBottom: '30px', borderLeft: '4px solid #fbbf24', background: 'rgba(251,191,36,0.05)' }}>
                <Trophy size={48} style={{ color: '#fbbf24', marginBottom: '12px' }} className="glow-pulse" />
                <h2 style={{ color: '#fbbf24', fontSize: '1.8rem', marginBottom: '8px' }}>Contest Finalized!</h2>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '1.05rem' }}>
                  The votes are locked. Presenting the awards to our Top 3 teams!
                </p>
              </div>
            )}

            <div className="glass-panel" style={{ padding: '24px' }}>
              {!activeComp || leaderboard.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--color-text-muted)' }}>
                  No submission or voting data available yet.
                </div>
              ) : (
                <div>
                  {leaderboard.map((song, index) => {
                    const isCompleted = activeComp.status === 'completed';
                    const isTop3 = isCompleted && index < 3;
                    const isWinner = index === 0 && isCompleted;
                    
                    let rowStyle = {
                      borderRadius: isTop3 ? '12px' : 0,
                      marginBottom: isTop3 ? '12px' : 0,
                      padding: '20px 16px',
                    };

                    if (isCompleted) {
                      if (index === 0) {
                        rowStyle.background = 'rgba(251, 191, 36, 0.12)';
                        rowStyle.border = '1px solid rgba(251, 191, 36, 0.4)';
                        rowStyle.boxShadow = '0 0 20px rgba(251, 191, 36, 0.15)';
                      } else if (index === 1) {
                        rowStyle.background = 'rgba(229, 231, 235, 0.08)';
                        rowStyle.border = '1px solid rgba(229, 231, 235, 0.3)';
                        rowStyle.boxShadow = '0 0 15px rgba(229, 231, 235, 0.08)';
                      } else if (index === 2) {
                        rowStyle.background = 'rgba(180, 83, 9, 0.08)';
                        rowStyle.border = '1px solid rgba(180, 83, 9, 0.3)';
                        rowStyle.boxShadow = '0 0 15px rgba(180, 83, 9, 0.08)';
                      }
                    } else if (index === 0) {
                      rowStyle.background = 'rgba(99, 102, 241, 0.05)';
                    }

                    return (
                      <div key={song.id} className="leaderboard-row" style={rowStyle}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <span className={`rank-badge rank-${index + 1}`}>
                            {index + 1}
                          </span>
                        </div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span>{song.title}</span>
                            {isCompleted && index === 0 && <span className="glass-panel" style={{ fontSize: '0.75rem', padding: '3px 8px', background: '#fbbf24', color: '#78350f', fontWeight: 800 }}>👑 CHAMPION</span>}
                            {isCompleted && index === 1 && <span className="glass-panel" style={{ fontSize: '0.75rem', padding: '3px 8px', background: '#d1d5db', color: '#374151', fontWeight: 800 }}>🥈 2ND PLACE</span>}
                            {isCompleted && index === 2 && <span className="glass-panel" style={{ fontSize: '0.75rem', padding: '3px 8px', background: '#b45309', color: '#fef3c7', fontWeight: 800 }}>🥉 3RD PLACE</span>}
                          </div>
                          <div style={{ color: 'var(--color-text-muted)', fontSize: '0.9rem', marginTop: '2px' }}>{song.team_name}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <audio src={`${STATIC_BASE}${song.audio_url}`} controls style={{ width: '150px', height: '36px' }} />
                        </div>
                        <div style={{ textAlign: 'right', fontWeight: 800, fontSize: '1.3rem', color: isWinner ? '#fbbf24' : 'var(--color-primary)' }}>
                          {song.vote_count} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--color-text-muted)' }}>VOTES</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      </main>
    </div>
  );
}

export default App;
