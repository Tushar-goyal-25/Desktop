import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './App.css';

// API Base URL from environment variables
const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

// Debug mode from environment
const DEBUG_MODE = process.env.REACT_APP_ENABLE_DEBUG === 'true';

function App() {
  // Authentication state
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState(null);
  const [currentView, setCurrentView] = useState('login'); // 'login', 'register', 'dashboard'
  const [token, setToken] = useState(localStorage.getItem('authToken'));

  // Form states
  const [authFormData, setAuthFormData] = useState({
    email: '',
    password: '',
    name: ''
  });

  const [subscriptionData, setSubscriptionData] = useState({
    topics: []
  });

  // UI state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  // Available topics
  const availableTopics = [
    { id: 'crypto', label: 'Crypto & Web3', emoji: '🚀', description: 'Bitcoin, NFTs, DeFi madness' },
    { id: 'ai', label: 'Artificial Intelligence', emoji: '🤖', description: 'ChatGPT, ML, the future is here' },
    { id: 'stocks', label: 'Stock Market', emoji: '📈', description: 'Stonks, GameStop, investing tips' },
    { id: 'tech', label: 'Tech News', emoji: '💻', description: 'Apple, Google, startup drama' },
    { id: 'fintech', label: 'Banking & FinTech', emoji: '💳', description: 'Digital payments, neobanks' },
    { id: 'startups', label: 'Startup World', emoji: '🦄', description: 'Unicorns, funding rounds, founders' },
    { id: 'climate', label: 'Climate Tech', emoji: '🌱', description: 'Green energy, sustainability' }
  ];

  // Debug logging
  const debugLog = (message, data = null) => {
    if (DEBUG_MODE) {
      console.log(`[DEBUG] ${message}`, data);
    }
  };

  // Check if user is logged in on component mount
  useEffect(() => {
    debugLog('App mounted, checking authentication', { token: !!token });
    if (token) {
      validateTokenAndGetUser();
    }
  }, [token]);

  // Validate token and get user info
  const validateTokenAndGetUser = async () => {
    try {
      debugLog('Validating token and getting user info');
      const response = await axios.get(`${API_BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      debugLog('Token validation successful', response.data);
      setUser(response.data.user);
      setIsAuthenticated(true);
      setCurrentView('dashboard');
      
      // Load user's current subscriptions
      loadUserPreferences();
    } catch (error) {
      debugLog('Token validation failed', error.response?.data);
      // Token is invalid, remove it
      localStorage.removeItem('authToken');
      setToken(null);
      setIsAuthenticated(false);
      setMessage('Session expired. Please log in again.');
    }
  };

  // Load user's current topic preferences
  const loadUserPreferences = async () => {
    try {
      debugLog('Loading user preferences');
      const response = await axios.get(`${API_BASE_URL}/users/preferences`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      debugLog('Preferences loaded', response.data);
      setSubscriptionData({ 
        topics: response.data.preferences?.topics || [] 
      });
    } catch (error) {
      debugLog('Failed to load preferences', error.response?.data);
      console.error('Failed to load preferences:', error);
    }
  };

  // Handle auth form input changes
  const handleAuthInputChange = (e) => {
    setAuthFormData({
      ...authFormData,
      [e.target.name]: e.target.value
    });
  };

  // Handle login
  const handleLogin = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    debugLog('Attempting login', { email: authFormData.email });

    try {
      const response = await axios.post(`${API_BASE_URL}/auth/login`, {
        email: authFormData.email,
        password: authFormData.password
      });

      debugLog('Login successful', { user: response.data.user });

      const { token: newToken, user: userData } = response.data;
      
      // Store token and update state
      localStorage.setItem('authToken', newToken);
      setToken(newToken);
      setUser(userData);
      setIsAuthenticated(true);
      setCurrentView('dashboard');
      setMessage('🎉 Welcome back!');
      
      // Load user preferences
      loadUserPreferences();
      
    } catch (error) {
      debugLog('Login failed', error.response?.data);
      const errorMsg = error.response?.data?.message || 'Login failed';
      setMessage(`❌ ${errorMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle registration
  const handleRegister = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    debugLog('Attempting registration', { 
      name: authFormData.name, 
      email: authFormData.email 
    });

    try {
      const response = await axios.post(`${API_BASE_URL}/auth/register`, {
        name: authFormData.name,
        email: authFormData.email,
        password: authFormData.password
      });

      debugLog('Registration successful', { user: response.data.user });

      const { token: newToken, user: userData } = response.data;
      
      // Store token and update state
      localStorage.setItem('authToken', newToken);
      setToken(newToken);
      setUser(userData);
      setIsAuthenticated(true);
      setCurrentView('dashboard');
      setMessage('🎉 Account created successfully!');
      
    } catch (error) {
      debugLog('Registration failed', error.response?.data);
      const errorMsg = error.response?.data?.message || 'Registration failed';
      setMessage(`❌ ${errorMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle logout
  const handleLogout = () => {
    debugLog('User logging out');
    localStorage.removeItem('authToken');
    setToken(null);
    setUser(null);
    setIsAuthenticated(false);
    setCurrentView('login');
    setAuthFormData({ email: '', password: '', name: '' });
    setSubscriptionData({ topics: [] });
    setMessage('👋 Logged out successfully');
  };

  // Handle topic selection
  const handleTopicChange = (topicId) => {
    setSubscriptionData(prevData => ({
      ...prevData,
      topics: prevData.topics.includes(topicId)
        ? prevData.topics.filter(id => id !== topicId)
        : [...prevData.topics, topicId]
    }));
  };

  // Update user preferences
  const handleUpdatePreferences = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');

    debugLog('Updating user preferences', { topics: subscriptionData.topics });

    try {
      const response = await axios.put(`${API_BASE_URL}/users/preferences`, {
        topics: subscriptionData.topics
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      debugLog('Preferences updated successfully', response.data);
      setMessage('✅ Preferences updated! Your next digest will reflect these changes.');
    } catch (error) {
      debugLog('Failed to update preferences', error.response?.data);
      const errorMsg = error.response?.data?.message || 'Failed to update preferences';
      setMessage(`❌ ${errorMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Show debug info in development
  if (DEBUG_MODE) {
    console.log('[DEBUG] Current state:', {
      isAuthenticated,
      currentView,
      apiBaseUrl: API_BASE_URL,
      user: user?.email,
      topicsSelected: subscriptionData.topics.length
    });
  }

  // Render login form
  if (!isAuthenticated && currentView === 'login') {
    return (
      <div className="app">
        <div className="hero-section">
          <h1 className="main-title">📰 Welcome Back!</h1>
          <p className="subtitle">Sign in to get your personalized daily digest 🎯</p>
          {DEBUG_MODE && (
            <div className="debug-info">
              <small>API: {API_BASE_URL}</small>
            </div>
          )}
        </div>

        <div className="form-container">
          <h2>🔐 Student Login</h2>
          
          <form onSubmit={handleLogin} className="subscription-form">
            <div className="form-group">
              <label htmlFor="email">Email Address 📧</label>
              <input
                type="email"
                id="email"
                name="email"
                value={authFormData.email}
                onChange={handleAuthInputChange}
                placeholder="your.email@university.edu"
                className="form-input"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Password 🔒</label>
              <input
                type="password"
                id="password"
                name="password"
                value={authFormData.password}
                onChange={handleAuthInputChange}
                placeholder="Your secure password"
                className="form-input"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`submit-btn ${isSubmitting ? 'loading' : ''}`}
            >
              {isSubmitting ? '⏳ Signing in...' : '🚀 Sign In'}
            </button>

            {message && (
              <div className={`message ${message.includes('❌') ? 'error' : 'success'}`}>
                {message}
              </div>
            )}
          </form>

          <div className="auth-switch">
            <p>Don't have an account? 
              <button 
                className="link-btn" 
                onClick={() => setCurrentView('register')}
              >
                Sign up here! 🎉
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Render registration form
  if (!isAuthenticated && currentView === 'register') {
    return (
      <div className="app">
        <div className="hero-section">
          <h1 className="main-title">📰 Join the Community!</h1>
          <p className="subtitle">Create your account and stay ahead of the game 🎯</p>
          {DEBUG_MODE && (
            <div className="debug-info">
              <small>API: {API_BASE_URL}</small>
            </div>
          )}
        </div>

        <div className="form-container">
          <h2>🚀 Create Student Account</h2>
          
          <form onSubmit={handleRegister} className="subscription-form">
            <div className="form-group">
              <label htmlFor="name">What should we call you? 👋</label>
              <input
                type="text"
                id="name"
                name="name"
                value={authFormData.name}
                onChange={handleAuthInputChange}
                placeholder="Your awesome name"
                className="form-input"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="email">Email Address 📧</label>
              <input
                type="email"
                id="email"
                name="email"
                value={authFormData.email}
                onChange={handleAuthInputChange}
                placeholder="your.email@university.edu"
                className="form-input"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Create Password 🔒</label>
              <input
                type="password"
                id="password"
                name="password"
                value={authFormData.password}
                onChange={handleAuthInputChange}
                placeholder="Make it secure!"
                className="form-input"
                minLength="6"
                required
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`submit-btn ${isSubmitting ? 'loading' : ''}`}
            >
              {isSubmitting ? '⏳ Creating account...' : '🎉 Create Account'}
            </button>

            {message && (
              <div className={`message ${message.includes('❌') ? 'error' : 'success'}`}>
                {message}
              </div>
            )}
          </form>

          <div className="auth-switch">
            <p>Already have an account? 
              <button 
                className="link-btn" 
                onClick={() => setCurrentView('login')}
              >
                Sign in here! 🔐
              </button>
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Render dashboard (authenticated user)
  return (
    <div className="app">
      <div className="hero-section">
        <div className="user-header">
          <h1 className="main-title">Welcome back, {user?.name}! 👋</h1>
          <button className="logout-btn" onClick={handleLogout}>
            🚪 Logout
          </button>
        </div>
        <p className="subtitle">Manage your personalized news preferences 🎯</p>
        {DEBUG_MODE && (
          <div className="debug-info">
            <small>API: {API_BASE_URL} | User: {user?.email}</small>
          </div>
        )}
      </div>

      <div className="form-container">
        <h2>📊 Your News Dashboard</h2>
        
        <form onSubmit={handleUpdatePreferences} className="subscription-form">
          <div className="form-group">
            <label className="topics-label">What gets you excited? (pick all that apply) ✨</label>
            <div className="topics-grid">
              {availableTopics.map(topic => (
                <div
                  key={topic.id}
                  className={`topic-card ${subscriptionData.topics.includes(topic.id) ? 'selected' : ''}`}
                  onClick={() => handleTopicChange(topic.id)}
                >
                  <div className="topic-header">
                    <span className="topic-emoji">{topic.emoji}</span>
                    <span className="topic-label">{topic.label}</span>
                  </div>
                  <p className="topic-description">{topic.description}</p>
                  <div className="checkbox-indicator">
                    {subscriptionData.topics.includes(topic.id) ? '✅' : '⭕'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className={`submit-btn ${isSubmitting ? 'loading' : ''}`}
          >
            {isSubmitting ? '⏳ Updating...' : '💾 Save Preferences'}
          </button>

          {message && (
            <div className={`message ${message.includes('❌') ? 'error' : 'success'}`}>
              {message}
            </div>
          )}
        </form>

        <div className="dashboard-info">
          <div className="info-card">
            <h3>📧 Email Digest</h3>
            <p>Next digest: Tomorrow at 8:00 AM</p>
            <p>Subscribed topics: {subscriptionData.topics.length}</p>
          </div>
          
          <div className="info-card">
            <h3>📊 Account Info</h3>
            <p>Email: {user?.email}</p>
            <p>Member since: {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Recently'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;