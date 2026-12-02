/**
 * AfriVertex Multi-AI Studio & Assistant Frontend Client
 * Security: Zero provider API keys exist in browser code. All orchestration, routing,
 * Multi-AI Council deliberation, and credentials run strictly on AfriVertex's Express backend.
 */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    backendUrl: 'afv_ai_backend_url',
    token: 'afv_ai_auth_token',
    sessions: 'afv_ai_local_sessions',
    prefs: 'afv_ai_user_prefs'
  };

  const LANGUAGE_CODES = {
    English: 'en-US',
    French: 'fr-FR',
    Swahili: 'sw-KE',
    Arabic: 'ar-SA',
    Portuguese: 'pt-PT',
    Spanish: 'es-ES'
  };

  const ROUTE_DESCRIPTIONS = {
    auto: 'Auto-Route Active: Automatically chooses ChatGPT, Claude, DeepSeek, Gemini, Perplexity, or Open-Source per task, then writes in natural human tone.',
    council: 'Multi-AI Council Active: Concurrently asks ChatGPT, Claude & DeepSeek, then runs a synthesis step comparing agreements, disagreements, and uncertainties.',
    openai: 'ChatGPT (OpenAI) Selected: General intelligence, balanced reasoning, vision, and image generation.',
    anthropic: 'Claude (Anthropic) Selected: Deep document synthesis, nuanced writing, contracts, and business strategy.',
    deepseek: 'DeepSeek Selected: High-precision software development, algorithms, SQL, and technical troubleshooting.',
    gemini: 'Google Gemini Selected: Multimodal image/data reasoning, analytics, and large-context research.',
    perplexity: 'Perplexity Selected: Real-time web research backed by credible URL citations.',
    opensource: 'Open-Source Engine Selected: Privacy-first & cost-optimized execution via OpenRouter / Groq / self-hosted Ollama.'
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineMarkdown(escapedLine) {
    return escapedLine
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  /** Safe XSS-escaped Markdown renderer supporting fenced code blocks, lists, and headings. */
  function renderMarkdownSafe(markdownText) {
    const raw = String(markdownText || '');
    const segments = raw.split(/(```[\s\S]*?```)/g);

    return segments.map((segment, idx) => {
      if (idx % 2 === 1) {
        const inner = segment.slice(3, -3);
        const firstNewline = inner.indexOf('\n');
        const lang = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : 'code';
        const codeBody = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;
        return `
          <div class="ai-code-block">
            <div class="ai-code-header">
              <span>${escapeHtml(lang || 'code')}</span>
              <button type="button" class="ai-code-copy-btn">Copy</button>
            </div>
            <pre><code>${escapeHtml(codeBody)}</code></pre>
          </div>
        `;
      }

      const lines = segment.split(/\r?\n/);
      const htmlParts = [];
      let inList = false;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          if (inList) {
            htmlParts.push('</ul>');
            inList = false;
          }
          continue;
        }

        if (trimmed.startsWith('### ')) {
          if (inList) { htmlParts.push('</ul>'); inList = false; }
          htmlParts.push(`<h4>${formatInlineMarkdown(escapeHtml(trimmed.slice(4)))}</h4>`);
        } else if (trimmed.startsWith('## ')) {
          if (inList) { htmlParts.push('</ul>'); inList = false; }
          htmlParts.push(`<h3>${formatInlineMarkdown(escapeHtml(trimmed.slice(3)))}</h3>`);
        } else if (/^[-*]\s+/.test(trimmed)) {
          if (!inList) {
            htmlParts.push('<ul>');
            inList = true;
          }
          htmlParts.push(`<li>${formatInlineMarkdown(escapeHtml(trimmed.replace(/^[-*]\s+/, '')))}</li>`);
        } else {
          if (inList) { htmlParts.push('</ul>'); inList = false; }
          htmlParts.push(`<p>${formatInlineMarkdown(escapeHtml(trimmed))}</p>`);
        }
      }

      if (inList) htmlParts.push('</ul>');
      return htmlParts.join('');
    }).join('');
  }

  class AfriVertexAIClient {
    constructor() {
      this.apiBase = '';
      this.backendConnected = false;
      this.token = this.loadStorage(STORAGE_KEYS.token, '');
      this.user = null;
      this.providers = [];
      this.assistants = [];
      this.sessions = this.loadJson(STORAGE_KEYS.sessions, []);
      this.prefs = this.loadJson(STORAGE_KEYS.prefs, {
        tone: 'conversational',
        language: 'English',
        humanizePolish: true,
        roleDescription: ''
      });

      this.state = {
        provider: 'auto',
        capability: 'auto',
        assistantId: 'afrivertex-concierge',
        imageGenMode: false,
        privacyMode: false,
        attachment: null,
        documentText: '',
        documentName: '',
        activeSessionId: null,
        messages: [],
        busy: false,
        floatProvider: 'auto'
      };

      this.recognition = null;
      this.isRecording = false;
      this.activeSpeech = null;

      this.init();
    }

    loadStorage(key, fallback) {
      try {
        return localStorage.getItem(key) || fallback;
      } catch {
        return fallback;
      }
    }

    saveStorage(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {}
    }

    loadJson(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    }

    saveJson(key, obj) {
      try {
        localStorage.setItem(key, JSON.stringify(obj));
      } catch {}
    }

    async init() {
      this.cacheElements();
      if (!this.elements.workbench) return;

      this.applyStoredPrefsToUI();
      this.bindEvents();
      this.renderHistoryList();
      await this.discoverAndCheckBackend();
    }

    cacheElements() {
      this.elements = {
        workbench: document.getElementById('aiWorkbench'),
        sidebar: document.getElementById('aiSidebar'),
        sidebarToggle: document.getElementById('aiSidebarToggle'),
        statusPill: document.getElementById('aiServerStatusPill'),
        statusText: document.getElementById('aiServerStatusText'),
        enginePills: document.querySelectorAll('#aiEnginePills .ai-engine-pill'),
        capButtons: document.querySelectorAll('#aiCapabilityList .ai-cap-btn'),
        assistantSelect: document.getElementById('aiAssistantSelect'),
        openModalBtn: document.getElementById('aiOpenPlatformModalBtn'),
        routeBanner: document.getElementById('aiRouteBanner'),
        messagesStream: document.getElementById('aiChatMessages'),
        welcomeState: document.getElementById('aiWelcomeState'),
        newChatBtn: document.getElementById('aiNewChatBtn'),
        exportChatBtn: document.getElementById('aiExportChatBtn'),
        historyList: document.getElementById('aiHistoryList'),
        attachmentPreview: document.getElementById('aiAttachmentPreview'),
        composerForm: document.getElementById('aiComposerForm'),
        promptInput: document.getElementById('aiPromptInput'),
        sendBtn: document.getElementById('aiSendBtn'),
        docInput: document.getElementById('aiDocUploadInput'),
        imageInput: document.getElementById('aiImageUploadInput'),
        attachDocBtn: document.getElementById('aiAttachDocBtn'),
        attachImageBtn: document.getElementById('aiAttachImageBtn'),
        genImageModeBtn: document.getElementById('aiGenImageModeBtn'),
        voiceBtn: document.getElementById('aiVoiceInputBtn'),
        voiceLabel: document.getElementById('aiVoiceLabel'),
        toneSelect: document.getElementById('aiToneSelect'),
        languageSelect: document.getElementById('aiLanguageSelect'),
        privacyCheckbox: document.getElementById('aiPrivacyCheckbox'),

        // Platform Governance Modal
        platformModal: document.getElementById('aiPlatformModal'),
        closePlatformModal: document.getElementById('aiClosePlatformModal'),
        modalTabs: document.querySelectorAll('#aiPlatformModal .ai-modal-tab'),
        tabPanels: document.querySelectorAll('#aiPlatformModal .ai-tab-panel'),
        knowledgeForm: document.getElementById('aiKnowledgeUploadForm'),
        knowFileBtn: document.getElementById('aiKnowLoadFileBtn'),
        knowFileInput: document.getElementById('aiKnowFileInput'),
        knowTitle: document.getElementById('aiKnowTitle'),
        knowCollection: document.getElementById('aiKnowCollection'),
        knowContent: document.getElementById('aiKnowContent'),
        knowDocsList: document.getElementById('aiKnowledgeDocsList'),
        assistantForm: document.getElementById('aiCreateAssistantForm'),
        settingsForm: document.getElementById('aiSettingsForm'),
        backendUrlInput: document.getElementById('aiBackendUrlInput'),
        userRoleInput: document.getElementById('aiUserRoleInput'),
        humanizePolishCheckbox: document.getElementById('aiHumanizePolishCheckbox'),
        providersMatrix: document.getElementById('aiProvidersMatrix'),
        loginForm: document.getElementById('aiLoginForm'),
        registerForm: document.getElementById('aiRegisterForm'),
        authFormsWrap: document.getElementById('aiAuthFormsWrap'),
        profileDashboard: document.getElementById('aiProfileDashboard'),
        profileUserName: document.getElementById('aiProfileUserName'),
        profileUserMeta: document.getElementById('aiProfileUserMeta'),
        adminOverviewPanel: document.getElementById('aiAdminOverviewPanel'),
        logoutBtn: document.getElementById('aiLogoutBtn'),
        exportAccountBtn: document.getElementById('aiExportAccountBtn'),

        // Floating Widget
        floatToggle: document.getElementById('aiFloatingToggle'),
        floatDrawer: document.getElementById('aiFloatingDrawer'),
        floatClose: document.getElementById('aiFloatingClose'),
        floatExpandLink: document.getElementById('aiFloatExpandLink'),
        floatModeBtns: document.querySelectorAll('.ai-float-mode-btn'),
        floatMessages: document.getElementById('aiFloatingMessages'),
        floatForm: document.getElementById('aiFloatingForm'),
        floatInput: document.getElementById('aiFloatingInput')
      };
    }

    applyStoredPrefsToUI() {
      if (this.elements.toneSelect) this.elements.toneSelect.value = this.prefs.tone || 'conversational';
      if (this.elements.languageSelect) this.elements.languageSelect.value = this.prefs.language || 'English';
      if (this.elements.humanizePolishCheckbox) {
        this.elements.humanizePolishCheckbox.checked = this.prefs.humanizePolish !== false;
      }
      if (this.elements.userRoleInput) {
        this.elements.userRoleInput.value = this.prefs.roleDescription || '';
      }
    }

    async discoverAndCheckBackend() {
      const savedUrl = this.loadStorage(STORAGE_KEYS.backendUrl, '').replace(/\/+$/, '');
      const globalUrl = (window.AFRIVERTEX_AI_API_URL || '').replace(/\/+$/, '');
      const candidates = [];

      if (savedUrl) candidates.push(savedUrl);
      if (globalUrl) candidates.push(globalUrl);
      if (window.location.protocol !== 'file:') {
        candidates.push(`${window.location.origin}/api`);
      }
      if (['localhost', '127.0.0.1', ''].includes(window.location.hostname)) {
        candidates.push('http://localhost:3050/api');
      }

      const uniqueCandidates = [...new Set(candidates)];
      for (const candidate of uniqueCandidates) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2500);
          const res = await fetch(`${candidate}/health`, { signal: controller.signal });
          clearTimeout(timer);
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok) {
              this.apiBase = candidate;
              this.backendConnected = true;
              if (this.elements.backendUrlInput) {
                this.elements.backendUrlInput.value = candidate;
              }
              this.updateStatusBadge(data);
              await Promise.all([
                this.refreshProviders(),
                this.refreshAssistants(),
                this.refreshKnowledgeDocs(),
                this.token ? this.refreshCurrentUser() : Promise.resolve()
              ]);
              return;
            }
          }
        } catch {
          // Try next endpoint cleanly
        }
      }

      this.backendConnected = false;
      if (this.elements.statusPill && this.elements.statusText) {
        this.elements.statusPill.classList.add('is-preview');
        this.elements.statusText.textContent = 'Offline Knowledge Mode (Set Server URL)';
      }
      this.renderOfflineProvidersInfo();
    }

    updateStatusBadge(health) {
      if (!this.elements.statusPill || !this.elements.statusText) return;
      const liveCount = Number(health.configuredProviders || 0);
      if (liveCount > 0) {
        this.elements.statusPill.classList.remove('is-preview');
        this.elements.statusText.textContent = `Server Live (${liveCount}/6 AI Engines Ready)`;
      } else {
        this.elements.statusPill.classList.add('is-preview');
        this.elements.statusText.textContent = 'Starter Preview (Add API Keys in .env)';
      }
    }

    async apiFetch(endpoint, options = {}) {
      if (!this.apiBase) {
        throw new Error('Express AI Server is not connected yet.');
      }
      const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      if (this.token) {
        headers.Authorization = `Bearer ${this.token}`;
      }

      const res = await fetch(`${this.apiBase}${endpoint}`, {
        ...options,
        headers
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data;
    }

    bindEvents() {
      // Sidebar mobile toggle
      this.elements.sidebarToggle?.addEventListener('click', () => {
        const open = this.elements.sidebar.classList.toggle('is-open');
        this.elements.sidebarToggle.setAttribute('aria-expanded', String(open));
      });

      // Engine selector pills
      this.elements.enginePills.forEach((btn) => {
        btn.addEventListener('click', () => {
          const provider = btn.getAttribute('data-provider');
          this.setProvider(provider);
        });
      });

      // Capability sidebar buttons
      this.elements.capButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.elements.capButtons.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.state.capability = btn.getAttribute('data-capability') || 'auto';
          if (window.innerWidth <= 992) {
            this.elements.sidebar.classList.remove('is-open');
          }
        });
      });

      // Starter prompt cards
      this.workbenchBindStarters();

      // Assistant select
      this.elements.assistantSelect?.addEventListener('change', () => {
        this.state.assistantId = this.elements.assistantSelect.value;
      });

      // Privacy toggle
      this.elements.privacyCheckbox?.addEventListener('change', () => {
        this.state.privacyMode = this.elements.privacyCheckbox.checked;
        if (this.state.privacyMode) {
          this.elements.routeBanner.innerHTML = '<strong>Privacy Route Enabled:</strong> Prioritizes open-source / self-hosted execution when available.';
        } else {
          this.setProvider(this.state.provider);
        }
      });

      // Tone & Language changes update preferences
      this.elements.toneSelect?.addEventListener('change', () => {
        this.prefs.tone = this.elements.toneSelect.value;
        this.saveJson(STORAGE_KEYS.prefs, this.prefs);
      });
      this.elements.languageSelect?.addEventListener('change', () => {
        this.prefs.language = this.elements.languageSelect.value;
        this.saveJson(STORAGE_KEYS.prefs, this.prefs);
      });

      // File attachments
      this.elements.attachDocBtn?.addEventListener('click', () => this.elements.docInput?.click());
      this.elements.docInput?.addEventListener('change', (e) => this.handleDocumentUpload(e));

      this.elements.attachImageBtn?.addEventListener('click', () => this.elements.imageInput?.click());
      this.elements.imageInput?.addEventListener('change', (e) => this.handleImageUpload(e));

      // Generate Image mode toggle
      this.elements.genImageModeBtn?.addEventListener('click', () => {
        this.state.imageGenMode = !this.state.imageGenMode;
        this.elements.genImageModeBtn.classList.toggle('active-mode', this.state.imageGenMode);
        this.elements.promptInput.placeholder = this.state.imageGenMode
          ? 'Describe the image or visual concept you want AfriVertex AI to generate...'
          : 'Ask anything — code, business strategy, live research, document review, or launch Multi-AI Council...';
      });

      // Voice dictation
      this.elements.voiceBtn?.addEventListener('click', () => this.toggleVoiceInput());

      // New conversation & export
      this.elements.newChatBtn?.addEventListener('click', () => this.startNewSession());
      this.elements.exportChatBtn?.addEventListener('click', () => this.exportCurrentSession());

      // Composer submit & Enter shortcut
      this.elements.composerForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        this.submitMainPrompt();
      });

      this.elements.promptInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.submitMainPrompt();
        }
      });

      // Platform modal open/close & tabs
      this.elements.openModalBtn?.addEventListener('click', () => this.openPlatformModal('tabKnowledge'));
      this.elements.statusPill?.addEventListener('click', () => this.openPlatformModal('tabSettings'));
      this.elements.closePlatformModal?.addEventListener('click', () => this.closePlatformModal());

      this.elements.modalTabs.forEach((tab) => {
        tab.addEventListener('click', () => this.switchModalTab(tab.getAttribute('data-tab')));
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.elements.platformModal?.classList.contains('is-open')) {
          this.closePlatformModal();
        }
      });

      // Knowledge Center forms
      this.elements.knowFileBtn?.addEventListener('click', () => this.elements.knowFileInput?.click());
      this.elements.knowFileInput?.addEventListener('change', (e) => this.loadKnowledgeTextFile(e));
      this.elements.knowledgeForm?.addEventListener('submit', (e) => this.handleSaveKnowledge(e));

      // Business AI Builder
      this.elements.assistantForm?.addEventListener('submit', (e) => this.handleCreateAssistant(e));

      // Backend & Preferences Settings
      this.elements.settingsForm?.addEventListener('submit', (e) => this.handleSaveSettings(e));

      // Account & Auth
      this.elements.loginForm?.addEventListener('submit', (e) => this.handleLogin(e));
      this.elements.registerForm?.addEventListener('submit', (e) => this.handleRegister(e));
      this.elements.logoutBtn?.addEventListener('click', () => this.handleLogout());
      this.elements.exportAccountBtn?.addEventListener('click', () => this.handleExportAccount());

      // Floating Assistant Dock
      this.elements.floatToggle?.addEventListener('click', () => {
        const isOpen = this.elements.floatDrawer.classList.toggle('is-open');
        this.elements.floatDrawer.setAttribute('aria-hidden', String(!isOpen));
        this.elements.floatToggle.setAttribute('aria-expanded', String(isOpen));
      });

      this.elements.floatClose?.addEventListener('click', () => {
        this.elements.floatDrawer.classList.remove('is-open');
        this.elements.floatDrawer.setAttribute('aria-hidden', 'true');
        this.elements.floatToggle.setAttribute('aria-expanded', 'false');
      });

      this.elements.floatExpandLink?.addEventListener('click', () => {
        this.elements.floatDrawer.classList.remove('is-open');
        this.elements.floatDrawer.setAttribute('aria-hidden', 'true');
      });

      this.elements.floatModeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.elements.floatModeBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.state.floatProvider = btn.getAttribute('data-float-provider') || 'auto';
        });
      });

      this.elements.floatForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        this.submitFloatingPrompt();
      });
    }

    workbenchBindStarters() {
      document.querySelectorAll('.ai-starter-card').forEach((card) => {
        card.addEventListener('click', () => {
          const prompt = card.getAttribute('data-prompt') || '';
          const provider = card.getAttribute('data-provider') || 'auto';
          this.setProvider(provider);
          this.elements.promptInput.value = prompt;
          this.submitMainPrompt();
        });
      });
    }

    setProvider(providerId) {
      this.state.provider = providerId;
      this.elements.enginePills.forEach((p) => {
        const match = p.getAttribute('data-provider') === providerId;
        p.classList.toggle('active', match);
        p.setAttribute('aria-selected', String(match));
      });
      if (this.elements.routeBanner) {
        const text = ROUTE_DESCRIPTIONS[providerId] || ROUTE_DESCRIPTIONS.auto;
        this.elements.routeBanner.textContent = text;
      }
    }

    handleDocumentUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 1024 * 1024) {
        this.appendSystemNotice('Please select a text document under 1 MB for browser parsing.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        this.state.documentText = String(reader.result || '');
        this.state.documentName = file.name;
        this.state.attachment = null;
        this.renderAttachmentPreview();
      };
      reader.readAsText(file);
      event.target.value = '';
    }

    handleImageUpload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        this.appendSystemNotice('Please choose an image under 5 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        this.state.attachment = {
          type: 'image',
          name: file.name,
          dataUrl: String(reader.result || '')
        };
        this.state.documentText = '';
        this.state.documentName = '';
        this.renderAttachmentPreview();
      };
      reader.readAsDataURL(file);
      event.target.value = '';
    }

    renderAttachmentPreview() {
      const box = this.elements.attachmentPreview;
      if (!box) return;

      if (!this.state.documentText && !this.state.attachment) {
        box.classList.remove('is-visible');
        box.innerHTML = '';
        return;
      }

      box.classList.add('is-visible');
      if (this.state.attachment) {
        box.innerHTML = `
          <div>
            <img src="${escapeHtml(this.state.attachment.dataUrl)}" alt="Attached preview" class="ai-attachment-thumb">
            <span>Attached image: <strong>${escapeHtml(this.state.attachment.name)}</strong></span>
          </div>
          <button type="button" class="ai-msg-action-btn" id="aiClearAttachBtn">Remove</button>
        `;
      } else {
        const words = this.state.documentText.trim().split(/\s+/).length;
        box.innerHTML = `
          <span>Attached document: <strong>${escapeHtml(this.state.documentName)}</strong> (${words} words ready for analysis)</span>
          <button type="button" class="ai-msg-action-btn" id="aiClearAttachBtn">Remove</button>
        `;
      }

      document.getElementById('aiClearAttachBtn')?.addEventListener('click', () => {
        this.state.attachment = null;
        this.state.documentText = '';
        this.state.documentName = '';
        this.renderAttachmentPreview();
      });
    }

    toggleVoiceInput() {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        this.appendSystemNotice('Voice dictation requires a browser with Web Speech API support (Chrome, Edge, or Safari).');
        return;
      }

      if (this.isRecording && this.recognition) {
        this.recognition.stop();
        return;
      }

      this.recognition = new SpeechRec();
      const lang = this.elements.languageSelect?.value || 'English';
      this.recognition.lang = LANGUAGE_CODES[lang] || 'en-US';
      this.recognition.interimResults = true;
      this.recognition.continuous = false;

      this.isRecording = true;
      this.elements.voiceBtn.classList.add('is-recording');
      this.elements.voiceLabel.textContent = 'Listening...';

      this.recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        this.elements.promptInput.value = transcript;
      };

      this.recognition.onend = () => {
        this.isRecording = false;
        this.elements.voiceBtn.classList.remove('is-recording');
        this.elements.voiceLabel.textContent = 'Voice';
      };

      this.recognition.onerror = () => {
        this.isRecording = false;
        this.elements.voiceBtn.classList.remove('is-recording');
        this.elements.voiceLabel.textContent = 'Voice';
      };

      this.recognition.start();
    }

    speakText(text) {
      if (!('speechSynthesis' in window)) {
        this.appendSystemNotice('Text-to-speech is not supported in this browser.');
        return;
      }
      window.speechSynthesis.cancel();
      const clean = String(text || '').replace(/```[\s\S]*?```/g, ' Code snippet omitted. ').replace(/[*#`]/g, '');
      const utterance = new SpeechSynthesisUtterance(clean);
      const lang = this.elements.languageSelect?.value || 'English';
      utterance.lang = LANGUAGE_CODES[lang] || 'en-US';
      window.speechSynthesis.speak(utterance);
    }

    async submitMainPrompt() {
      const prompt = this.elements.promptInput.value.trim();
      if (!prompt && !this.state.documentText && !this.state.attachment) return;
      if (this.state.busy) return;

      if (this.elements.welcomeState) {
        this.elements.welcomeState.style.display = 'none';
      }

      this.state.busy = true;
      this.elements.sendBtn.disabled = true;

      const userLabel = prompt || `Analyze attached file: ${this.state.documentName || this.state.attachment?.name}`;
      this.appendMessageCard({ role: 'user', content: userLabel });
      this.state.messages.push({ role: 'user', content: userLabel });

      this.elements.promptInput.value = '';
      const docSnapshot = this.state.documentText;
      const docNameSnapshot = this.state.documentName;
      const attachSnapshot = this.state.attachment;
      this.state.documentText = '';
      this.state.documentName = '';
      this.state.attachment = null;
      this.renderAttachmentPreview();

      const loadingEl = this.appendLoadingCard(
        this.state.imageGenMode
          ? 'Generating visual concept...'
          : this.state.provider === 'council'
            ? 'Convening Multi-AI Council (ChatGPT, Claude, DeepSeek) & synthesizing consensus...'
            : 'Routing query & composing natural response...'
      );

      try {
        let assistantRecord;

        if (this.state.imageGenMode) {
          this.state.imageGenMode = false;
          this.elements.genImageModeBtn.classList.remove('active-mode');
          this.elements.promptInput.placeholder = 'Ask anything — code, business strategy, live research, document review, or launch Multi-AI Council...';

          const imgData = this.backendConnected
            ? await this.apiFetch('/image/generate', {
                method: 'POST',
                body: JSON.stringify({ prompt })
              })
            : this.generateOfflineImageFallback(prompt);

          assistantRecord = {
            role: 'assistant',
            providerName: 'AfriVertex Image Studio',
            model: imgData.modelUsed,
            simulated: Boolean(imgData.simulated),
            content: imgData.note || `Visual generated for prompt: "${prompt}"`,
            imageUrl: imgData.imageUrl
          };
        } else if (!this.backendConnected) {
          assistantRecord = this.generateOfflineKnowledgeReply(prompt, docSnapshot, docNameSnapshot);
        } else if (this.state.provider === 'council') {
          const data = await this.apiFetch('/council', {
            method: 'POST',
            body: JSON.stringify({
              prompt,
              messages: this.state.messages.slice(-8, -1),
              capability: this.state.capability,
              tone: this.elements.toneSelect?.value || 'conversational',
              language: this.elements.languageSelect?.value || 'English',
              humanizePolish: this.prefs.humanizePolish !== false,
              assistantId: this.state.assistantId,
              documentText: docSnapshot,
              documentName: docNameSnapshot,
              attachment: attachSnapshot,
              conversationId: this.state.activeSessionId
            })
          });

          assistantRecord = {
            role: 'assistant',
            providerName: 'Multi-AI Council (ChatGPT + Claude + DeepSeek)',
            model: data.synthesis?.judge,
            simulated: Boolean(data.simulated),
            latencyMs: data.latencyMs,
            content: data.synthesis?.finalAnswer || '',
            council: {
              panelResponses: data.panelResponses,
              synthesis: data.synthesis
            },
            citations: (data.knowledgeSources || []).map((k) => `${k.title} (${k.collection})`)
          };
          if (data.conversationId) this.state.activeSessionId = data.conversationId;
        } else {
          const data = await this.apiFetch('/chat', {
            method: 'POST',
            body: JSON.stringify({
              prompt,
              messages: this.state.messages.slice(-10, -1),
              provider: this.state.provider,
              capability: this.state.capability,
              tone: this.elements.toneSelect?.value || 'conversational',
              language: this.elements.languageSelect?.value || 'English',
              humanizePolish: this.prefs.humanizePolish !== false,
              privacyMode: this.state.privacyMode,
              assistantId: this.state.assistantId,
              documentText: docSnapshot,
              documentName: docNameSnapshot,
              attachment: attachSnapshot,
              conversationId: this.state.activeSessionId
            })
          });

          const routeTag = data.selectionMode === 'auto'
            ? `Auto -> ${data.providerName}`
            : data.providerName;

          assistantRecord = {
            role: 'assistant',
            providerName: routeTag,
            model: data.model,
            routingReason: data.routingReason,
            simulated: Boolean(data.simulated),
            latencyMs: data.latencyMs,
            content: data.answer,
            citations: [
              ...(data.citations || []),
              ...(data.knowledgeSources || []).map((k) => `Knowledge Center: ${k.title}`)
            ]
          };
          if (data.conversationId) this.state.activeSessionId = data.conversationId;
        }

        loadingEl.remove();
        this.appendMessageCard(assistantRecord);
        this.state.messages.push(assistantRecord);
        this.saveCurrentLocalSession(userLabel);
      } catch (err) {
        loadingEl.remove();
        this.appendSystemNotice(`AI Request Error: ${err.message}`);
      } finally {
        this.state.busy = false;
        this.elements.sendBtn.disabled = false;
      }
    }

    async submitFloatingPrompt() {
      const prompt = this.elements.floatInput?.value.trim();
      if (!prompt) return;

      this.appendFloatMessage(prompt, true);
      this.elements.floatInput.value = '';

      const thinking = this.appendFloatMessage('Thinking...', false);

      try {
        let answerText = '';
        if (!this.backendConnected) {
          answerText = this.generateOfflineKnowledgeReply(prompt).content;
        } else if (this.state.floatProvider === 'council') {
          const data = await this.apiFetch('/council', {
            method: 'POST',
            body: JSON.stringify({ prompt, tone: this.prefs.tone || 'conversational' })
          });
          answerText = `[Council Consensus]\n${data.synthesis?.finalAnswer || ''}`;
        } else {
          const data = await this.apiFetch('/chat', {
            method: 'POST',
            body: JSON.stringify({
              prompt,
              provider: this.state.floatProvider,
              tone: this.prefs.tone || 'conversational'
            })
          });
          answerText = `[${data.providerName}] ${data.answer}`;
        }
        thinking.innerHTML = renderMarkdownSafe(answerText);
      } catch (err) {
        thinking.textContent = `Could not reach AI backend: ${err.message}`;
      }
    }

    appendFloatMessage(text, isUser) {
      const div = document.createElement('div');
      div.className = `ai-float-msg ${isUser ? 'is-user' : ''}`;
      if (isUser) {
        div.textContent = text;
      } else {
        div.innerHTML = renderMarkdownSafe(text);
      }
      this.elements.floatMessages.appendChild(div);
      this.elements.floatMessages.scrollTop = this.elements.floatMessages.scrollHeight;
      return div;
    }

    appendLoadingCard(message) {
      const card = document.createElement('div');
      card.className = 'ai-msg-card ai-msg-assistant';
      card.textContent = message;
      this.elements.messagesStream.appendChild(card);
      this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
      return card;
    }

    appendSystemNotice(text) {
      const card = document.createElement('div');
      card.className = 'ai-msg-card ai-msg-assistant';
      card.innerHTML = `<span class="ai-msg-preview-pill">SYSTEM NOTICE</span><div>${escapeHtml(text)}</div>`;
      this.elements.messagesStream.appendChild(card);
      this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
    }

    appendMessageCard(msg) {
      const card = document.createElement('article');
      card.className = `ai-msg-card ${msg.role === 'user' ? 'ai-msg-user' : 'ai-msg-assistant'}`;

      if (msg.role === 'user') {
        card.textContent = msg.content;
        this.elements.messagesStream.appendChild(card);
        this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
        return;
      }

      const meta = document.createElement('div');
      meta.className = 'ai-msg-meta';
      const statusBadge = msg.simulated
        ? '<span class="ai-msg-preview-pill">STARTER PREVIEW</span>'
        : '<span class="ai-msg-engine-badge">LIVE ENGINE</span>';
      meta.innerHTML = `
        <span class="ai-msg-engine-badge">${escapeHtml(msg.providerName || 'AfriVertex AI')} ${msg.model ? `· ${escapeHtml(msg.model)}` : ''}</span>
        <div>${statusBadge} ${msg.latencyMs ? `· ${msg.latencyMs}ms` : ''}</div>
      `;
      card.appendChild(meta);

      const contentDiv = document.createElement('div');
      contentDiv.className = 'ai-msg-content';
      contentDiv.innerHTML = renderMarkdownSafe(msg.content);
      card.appendChild(contentDiv);

      if (msg.imageUrl) {
        const imgWrap = document.createElement('div');
        imgWrap.className = 'ai-generated-image-wrap';
        imgWrap.innerHTML = `<img src="${escapeHtml(msg.imageUrl)}" alt="Generated visual" class="ai-generated-image">`;
        card.appendChild(imgWrap);
      }

      if (Array.isArray(msg.citations) && msg.citations.length > 0) {
        const cites = document.createElement('div');
        cites.className = 'ai-citations-bar';
        msg.citations.forEach((cite) => {
          const chip = document.createElement('span');
          chip.className = 'ai-citation-chip';
          chip.textContent = cite;
          cites.appendChild(chip);
        });
        card.appendChild(cites);
      }

      if (msg.council && msg.council.synthesis) {
        card.appendChild(this.buildCouncilComparisonElement(msg.council));
      }

      // Action buttons
      const actions = document.createElement('div');
      actions.className = 'ai-msg-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'ai-msg-action-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(msg.content || '');
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1500);
      });

      const listenBtn = document.createElement('button');
      listenBtn.type = 'button';
      listenBtn.className = 'ai-msg-action-btn';
      listenBtn.textContent = 'Listen (Voice)';
      listenBtn.addEventListener('click', () => this.speakText(msg.content));

      const humanizeBtn = document.createElement('button');
      humanizeBtn.type = 'button';
      humanizeBtn.className = 'ai-msg-action-btn';
      humanizeBtn.textContent = 'Refine Human Tone';
      humanizeBtn.addEventListener('click', async () => {
        if (!this.backendConnected) {
          this.appendSystemNotice('Connect your Express server to run an additional editorial polish pass.');
          return;
        }
        humanizeBtn.textContent = 'Refining...';
        try {
          const res = await this.apiFetch('/humanize', {
            method: 'POST',
            body: JSON.stringify({
              text: msg.content,
              tone: this.elements.toneSelect?.value || 'conversational',
              language: this.elements.languageSelect?.value || 'English'
            })
          });
          msg.content = res.rewritten;
          contentDiv.innerHTML = renderMarkdownSafe(res.rewritten);
          humanizeBtn.textContent = 'Tone Refined ✓';
        } catch {
          humanizeBtn.textContent = 'Refine Human Tone';
        }
      });

      actions.append(copyBtn, listenBtn, humanizeBtn);
      card.appendChild(actions);

      // Wire copy buttons on code blocks inside this message
      card.querySelectorAll('.ai-code-copy-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const codeEl = btn.closest('.ai-code-block')?.querySelector('code');
          if (codeEl) {
            navigator.clipboard?.writeText(codeEl.textContent || '');
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
          }
        });
      });

      this.elements.messagesStream.appendChild(card);
      this.elements.messagesStream.scrollTop = this.elements.messagesStream.scrollHeight;
    }

    buildCouncilComparisonElement({ panelResponses = [], synthesis }) {
      const box = document.createElement('div');
      box.className = 'ai-council-box';

      const buildListSection = (title, items) => {
        if (!Array.isArray(items) || items.length === 0) return '';
        return `
          <div class="ai-council-section-title">${escapeHtml(title)}</div>
          <ul class="ai-council-list">
            ${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
          </ul>
        `;
      };

      const panelsHtml = panelResponses.map((p) => `
        <div class="ai-council-member-card">
          <strong>${escapeHtml(p.name)} (${escapeHtml(p.model || p.provider)})</strong>
          <div>${renderMarkdownSafe(p.answer || p.error || 'No response')}</div>
        </div>
      `).join('');

      box.innerHTML = `
        ${buildListSection('Agreements Across Models', synthesis.agreements)}
        ${buildListSection('Differences & Trade-offs', synthesis.disagreements)}
        ${buildListSection('Uncertainties & Verification Notes', synthesis.uncertainties)}
        <details class="ai-council-details">
          <summary>Compare Individual Engine Answers (${panelResponses.length} Engines)</summary>
          <div class="ai-council-panels-grid">${panelsHtml}</div>
        </details>
      `;

      return box;
    }

    saveCurrentLocalSession(firstPrompt) {
      if (!this.state.activeSessionId) {
        this.state.activeSessionId = `local-${Date.now().toString(36)}`;
      }
      const existingIdx = this.sessions.findIndex((s) => s.id === this.state.activeSessionId);
      const record = {
        id: this.state.activeSessionId,
        title: String(firstPrompt || 'AI Session').slice(0, 48),
        updatedAt: new Date().toISOString(),
        messages: this.state.messages.slice(-40)
      };
      if (existingIdx !== -1) {
        this.sessions[existingIdx] = record;
      } else {
        this.sessions.unshift(record);
      }
      if (this.sessions.length > 25) this.sessions.length = 25;
      this.saveJson(STORAGE_KEYS.sessions, this.sessions);
      this.renderHistoryList();
    }

    renderHistoryList() {
      const list = this.elements.historyList;
      if (!list) return;
      if (this.sessions.length === 0) {
        list.innerHTML = '<p class="ai-history-empty">Conversations appear here as you chat.</p>';
        return;
      }

      list.innerHTML = '';
      this.sessions.forEach((sess) => {
        const row = document.createElement('div');
        row.className = `ai-history-item ${sess.id === this.state.activeSessionId ? 'active' : ''}`;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'ai-history-title';
        titleSpan.textContent = sess.title;
        titleSpan.addEventListener('click', () => this.loadLocalSession(sess.id));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ai-history-del';
        delBtn.textContent = '×';
        delBtn.title = 'Delete session';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.sessions = this.sessions.filter((s) => s.id !== sess.id);
          this.saveJson(STORAGE_KEYS.sessions, this.sessions);
          if (this.state.activeSessionId === sess.id) {
            this.startNewSession();
          } else {
            this.renderHistoryList();
          }
        });

        row.append(titleSpan, delBtn);
        list.appendChild(row);
      });
    }

    loadLocalSession(sessionId) {
      const sess = this.sessions.find((s) => s.id === sessionId);
      if (!sess) return;
      this.state.activeSessionId = sess.id;
      this.state.messages = [...sess.messages];
      this.elements.messagesStream.innerHTML = '';
      sess.messages.forEach((m) => this.appendMessageCard(m));
      this.renderHistoryList();
    }

    startNewSession() {
      this.state.activeSessionId = null;
      this.state.messages = [];
      this.elements.messagesStream.innerHTML = '';
      if (this.elements.welcomeState) {
        this.elements.messagesStream.appendChild(this.elements.welcomeState);
        this.elements.welcomeState.style.display = 'block';
      }
      this.renderHistoryList();
    }

    exportCurrentSession() {
      if (this.state.messages.length === 0) {
        this.appendSystemNotice('Start a conversation first before exporting.');
        return;
      }
      const lines = [
        '# AfriVertex AI Transcript',
        `Exported: ${new Date().toISOString()}`,
        '',
        ...this.state.messages.map((m) => `## ${m.role === 'user' ? 'User' : (m.providerName || 'AfriVertex AI')}\n\n${m.content}\n`)
      ];
      const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `afrivertex-ai-transcript-${Date.now()}.md`;
      a.click();
      URL.revokeObjectURL(url);
    }

    generateOfflineKnowledgeReply(prompt, docText = '', docName = '') {
      const q = String(prompt || '').toLowerCase();
      const bullets = [];

      if (docText) {
        bullets.push(`Analyzed attached file **${docName}** (${docText.length} characters) locally in your browser.`);
      }
      if (/partner|geomining|premier|lealie|liberia|monrovia/.test(q)) {
        bullets.push('AfriVertex Solutions is headquartered in **Monrovia, Liberia**, serving leading Liberian partners **GEOMINING & ENVIRONMENTAL CONSULTANCY INC**, **Premier Global Trust Group of Companies**, and **Lealie Group of Companies**.');
      }
      if (/service|web|app|data|cloud|support|sla|contact|email/.test(q) || bullets.length === 0) {
        bullets.push('AfriVertex engineers enterprise Web Platforms (Next.js/Node.js), Mobile Apps (Flutter/iOS/Android), Branding/UI Systems, Data & AI pipelines, Cloud Transformation, and 24/7 SRE Support (<4hr SLA, contact `info@afrivertex.tech` / `+231 776 712230`).');
      }
      bullets.push('**Backend Connection Note:** To connect ChatGPT, Claude, DeepSeek, Gemini, Perplexity, and Open-Source live orchestration, start the Express server (`node ai-server/src/server.js --serve-static`) or set your deployed cPanel Node.js server URL under **Knowledge & Account -> Humanization & Backend**.');

      return {
        role: 'assistant',
        providerName: 'AfriVertex Offline Knowledge Preview',
        model: 'Built-in Local Knowledge',
        simulated: true,
        content: bullets.join('\n\n')
      };
    }

    generateOfflineImageFallback(prompt) {
      const safe = String(prompt || 'AfriVertex Concept').replace(/[<>&"']/g, '').slice(0, 60);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="360"><rect width="700" height="360" fill="#071409"/><text x="36" y="80" fill="#4ade80" font-size="16" font-family="Arial">AFRIVERTEX IMAGE STUDIO · OFFLINE PREVIEW</text><text x="36" y="130" fill="#fff" font-size="22" font-family="Arial">${safe}</text></svg>`;
      return {
        simulated: true,
        modelUsed: 'offline-svg-preview',
        imageUrl: `data:image/svg+xml;base64,${btoa(svg)}`,
        note: 'Connect the Node.js AI server with OPENAI_API_KEY configured to generate full AI images.'
      };
    }

    /* ── Platform Modal, Knowledge Center, Business AI, Auth & Admin ── */
    openPlatformModal(tabId) {
      this.elements.platformModal?.classList.add('is-open');
      this.elements.platformModal?.setAttribute('aria-hidden', 'false');
      if (tabId) this.switchModalTab(tabId);
    }

    closePlatformModal() {
      this.elements.platformModal?.classList.remove('is-open');
      this.elements.platformModal?.setAttribute('aria-hidden', 'true');
    }

    switchModalTab(tabId) {
      this.elements.modalTabs.forEach((t) => {
        const active = t.getAttribute('data-tab') === tabId;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      this.elements.tabPanels.forEach((p) => {
        p.classList.toggle('active', p.id === tabId);
      });
    }

    async refreshProviders() {
      try {
        const data = await this.apiFetch('/providers');
        this.providers = data.providers || [];
        this.renderProvidersMatrix();
      } catch {}
    }

    renderProvidersMatrix() {
      if (!this.elements.providersMatrix) return;
      this.elements.providersMatrix.innerHTML = this.providers.map((p) => `
        <div class="ai-doc-row">
          <div>
            <strong>${escapeHtml(p.name)} (${escapeHtml(p.model)})</strong>
            <span>${escapeHtml(p.role)}</span>
          </div>
          <span class="search-result-badge">${p.configured ? 'LIVE KEY READY' : 'NEEDS API KEY'}</span>
        </div>
      `).join('');
    }

    renderOfflineProvidersInfo() {
      if (!this.elements.providersMatrix) return;
      this.elements.providersMatrix.innerHTML = `
        <div class="ai-doc-row">
          <div>
            <strong>Express AI Server Offline / Not Linked Yet</strong>
            <span>Deploy ai-server/ to cPanel Node.js or run locally on port 3050, then save its URL above.</span>
          </div>
        </div>
      `;
    }

    async refreshAssistants() {
      try {
        const data = await this.apiFetch('/assistants');
        this.assistants = data.assistants || [];
        if (this.elements.assistantSelect && this.assistants.length > 0) {
          const prev = this.state.assistantId;
          this.elements.assistantSelect.innerHTML = this.assistants
            .map((a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`)
            .join('');
          this.elements.assistantSelect.value = this.assistants.some((a) => a.id === prev) ? prev : this.assistants[0].id;
        }
      } catch {}
    }

    async refreshKnowledgeDocs() {
      if (!this.elements.knowDocsList || !this.backendConnected) return;
      try {
        const data = await this.apiFetch('/knowledge');
        const docs = data.docs || [];
        this.elements.knowDocsList.innerHTML = docs.map((d) => `
          <div class="ai-doc-row">
            <div>
              <strong>${escapeHtml(d.title)}</strong>
              <span>${escapeHtml(d.collection)} · ${d.chunkCount} chunks · ${d.sourceType === 'official' ? 'Official Built-in' : 'Uploaded'}</span>
            </div>
            ${d.sourceType !== 'official' ? `<button type="button" class="btn btn-secondary ai-del-doc-btn" data-doc-id="${escapeHtml(d.id)}">Remove</button>` : ''}
          </div>
        `).join('');

        this.elements.knowDocsList.querySelectorAll('.ai-del-doc-btn').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await this.apiFetch(`/knowledge/${btn.getAttribute('data-doc-id')}`, { method: 'DELETE' });
              await this.refreshKnowledgeDocs();
            } catch {}
          });
        });
      } catch {}
    }

    loadKnowledgeTextFile(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (!this.elements.knowTitle.value) {
          this.elements.knowTitle.value = file.name.replace(/\.[^.]+$/, '');
        }
        this.elements.knowContent.value = String(reader.result || '');
      };
      reader.readAsText(file);
      event.target.value = '';
    }

    async handleSaveKnowledge(e) {
      e.preventDefault();
      if (!this.backendConnected) {
        alert('Connect your Node.js AI Server first under the Humanization & Backend tab.');
        return;
      }
      try {
        await this.apiFetch('/knowledge', {
          method: 'POST',
          body: JSON.stringify({
            title: this.elements.knowTitle.value.trim(),
            collection: this.elements.knowCollection.value.trim() || 'Company Policies & Manuals',
            content: this.elements.knowContent.value.trim()
          })
        });
        this.elements.knowledgeForm.reset();
        this.elements.knowCollection.value = 'Company Policies & Manuals';
        await this.refreshKnowledgeDocs();
      } catch (err) {
        alert(err.message);
      }
    }

    async handleCreateAssistant(e) {
      e.preventDefault();
      if (!this.backendConnected) {
        alert('Connect your Node.js AI Server first under the Humanization & Backend tab.');
        return;
      }
      try {
        const res = await this.apiFetch('/assistants', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('aiBizName').value.trim(),
            collectionFilter: document.getElementById('aiBizCollection').value.trim() || 'all',
            preferredProvider: document.getElementById('aiBizProvider').value,
            defaultTone: document.getElementById('aiBizTone').value,
            systemInstructions: document.getElementById('aiBizInstructions').value.trim()
          })
        });
        this.elements.assistantForm.reset();
        await this.refreshAssistants();
        if (res.assistant?.id) {
          this.state.assistantId = res.assistant.id;
          this.elements.assistantSelect.value = res.assistant.id;
        }
        this.closePlatformModal();
      } catch (err) {
        alert(err.message);
      }
    }

    async handleSaveSettings(e) {
      e.preventDefault();
      const customUrl = this.elements.backendUrlInput.value.trim().replace(/\/+$/, '');
      this.saveStorage(STORAGE_KEYS.backendUrl, customUrl);

      this.prefs.roleDescription = this.elements.userRoleInput.value.trim();
      this.prefs.humanizePolish = this.elements.humanizePolishCheckbox.checked;
      this.saveJson(STORAGE_KEYS.prefs, this.prefs);

      await this.discoverAndCheckBackend();

      if (this.token && this.backendConnected) {
        try {
          await this.apiFetch('/auth/preferences', {
            method: 'PATCH',
            body: JSON.stringify({
              tone: this.prefs.tone,
              language: this.prefs.language,
              humanizePolish: this.prefs.humanizePolish,
              roleDescription: this.prefs.roleDescription
            })
          });
        } catch {}
      }
    }

    async handleLogin(e) {
      e.preventDefault();
      try {
        const res = await this.apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('aiLoginEmail').value.trim(),
            password: document.getElementById('aiLoginPassword').value
          })
        });
        this.setAuthenticatedSession(res.token, res.user, res.quota);
      } catch (err) {
        alert(err.message);
      }
    }

    async handleRegister(e) {
      e.preventDefault();
      try {
        const res = await this.apiFetch('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: document.getElementById('aiRegName').value.trim(),
            organization: document.getElementById('aiRegOrg').value.trim(),
            email: document.getElementById('aiRegEmail').value.trim(),
            password: document.getElementById('aiRegPassword').value
          })
        });
        this.setAuthenticatedSession(res.token, res.user, res.quota);
      } catch (err) {
        alert(err.message);
      }
    }

    async refreshCurrentUser() {
      try {
        const res = await this.apiFetch('/auth/me');
        this.setAuthenticatedSession(this.token, res.user, res.quota);
      } catch {
        this.handleLogout();
      }
    }

    setAuthenticatedSession(token, user, quota) {
      this.token = token;
      this.user = user;
      this.saveStorage(STORAGE_KEYS.token, token);

      this.elements.authFormsWrap?.classList.add('ai-hidden-block');
      this.elements.profileDashboard?.classList.remove('ai-hidden-block');

      if (this.elements.profileUserName) {
        this.elements.profileUserName.textContent = `${user.name} (${user.role.toUpperCase()})`;
      }
      if (this.elements.profileUserMeta) {
        const quotaTxt = quota ? `Daily Usage: ${quota.usedToday}/${quota.limit}` : '';
        this.elements.profileUserMeta.textContent = `${user.organization} · Plan: ${user.plan} · ${quotaTxt}`;
      }

      this.refreshKnowledgeDocs();
      this.refreshAssistants();
      if (user.role === 'admin') {
        this.loadAdminOverview();
      } else if (this.elements.adminOverviewPanel) {
        this.elements.adminOverviewPanel.innerHTML = '';
      }
    }

    async loadAdminOverview() {
      try {
        const data = await this.apiFetch('/admin/overview');
        this.elements.adminOverviewPanel.innerHTML = `
          <div class="ai-doc-row">
            <div>
              <strong>Admin Governance Overview</strong>
              <span>Users: ${data.stats.totalUsers} · Requests: ${data.stats.totalRequests} · Est. Tokens: ${data.stats.estimatedTotalTokens} · Encrypted At Rest: ${data.security.encryptionAtRest ? 'YES' : 'NO'}</span>
            </div>
          </div>
        `;
      } catch {}
    }

    async handleExportAccount() {
      try {
        const data = await this.apiFetch('/account/export');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `afrivertex-account-export-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        alert(err.message);
      }
    }

    handleLogout() {
      this.token = '';
      this.user = null;
      this.saveStorage(STORAGE_KEYS.token, '');
      this.elements.authFormsWrap?.classList.remove('ai-hidden-block');
      this.elements.profileDashboard?.classList.add('ai-hidden-block');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    window.AfriVertexAI = new AfriVertexAIClient();
  });
})();
