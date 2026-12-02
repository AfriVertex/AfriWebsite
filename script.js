/**
 * AfriVertex Enterprise Experience Platform
 * Dynamic 3D Rotational & Motional Hero Architecture
 * Inspired by TCS (Tata Consultancy Services)
 */

(function () {
  'use strict';

  /* ==========================================================================
     Supabase Integration Configuration
     Paste your Supabase Project URL and public anon key from:
     Supabase Dashboard -> Project Settings -> API
     All website form submissions route to: info@afrivertexsolutions.tech
     ========================================================================== */
  const AFRIVERTEX_SUPABASE_CONFIG = {
    url: 'YOUR_SUPABASE_URL',
    anonKey: 'YOUR_SUPABASE_ANON_KEY'
  };

  class SupabaseFormService {
    static isConfigured() {
      const { url, anonKey } = AFRIVERTEX_SUPABASE_CONFIG;
      return Boolean(
        url &&
        anonKey &&
        !url.includes('YOUR_SUPABASE') &&
        !anonKey.includes('YOUR_SUPABASE')
      );
    }

    static async callRpc(fnName, params) {
      if (!this.isConfigured()) {
        console.warn('[AfriVertex Supabase] Add your Project URL and Anon Key in AFRIVERTEX_SUPABASE_CONFIG (script.js).');
        return { configured: false, data: null };
      }

      /* ── Offline guard: queue submission if no network ── */
      if (!navigator.onLine) {
        return OfflineQueue.enqueue(fnName, params);
      }

      const endpoint = `${AFRIVERTEX_SUPABASE_CONFIG.url.replace(/\/+$/, '')}/rest/v1/rpc/${fnName}`;

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': AFRIVERTEX_SUPABASE_CONFIG.anonKey,
            'Authorization': `Bearer ${AFRIVERTEX_SUPABASE_CONFIG.anonKey}`
          },
          body: JSON.stringify(params)
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.message || data.error || `Supabase request failed (${response.status})`);
        }

        return { configured: true, data };
      } catch (networkErr) {
        /* Network failed even though onLine was true – queue it */
        console.warn('[AfriVertex] Network error – queuing submission offline:', networkErr.message);
        return OfflineQueue.enqueue(fnName, params);
      }
    }

    static async submitContactInquiry({
      formSource,
      fullName,
      email,
      company = null,
      serviceInterest,
      projectScope = null,
      ctaContext = null
    }) {
      return this.callRpc('submit_contact_inquiry', {
        p_form_source: formSource,
        p_full_name: fullName,
        p_email: email,
        p_company: company,
        p_service_interest: serviceInterest,
        p_project_scope: projectScope,
        p_cta_context: ctaContext,
        p_page_url: window.location.href,
        p_user_agent: navigator.userAgent
      });
    }

    static async submitNewsletter(email) {
      return this.callRpc('submit_newsletter_subscription', {
        p_email: email,
        p_page_url: window.location.href,
        p_user_agent: navigator.userAgent
      });
    }
  }

  /* ==========================================================================
     Service Definitions & Rich Metadata
     ========================================================================== */
  const SERVICES_DATA = [
    {
      id: 'web',
      title: 'Website Development',
      badge: 'WEB PLATFORMS',
      topic: 'Website Development & Enterprise Web Platforms',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`,
      description: 'Architecting scalable, lightning-fast web applications, enterprise portals, micro-frontends, and secure headless CMS infrastructures built for millions of concurrent users.',
      features: [
        { title: 'Next-Gen Performance', desc: 'Sub-second page speeds, Server-Side Rendering (SSR), and Edge CDN distribution.' },
        { title: 'Enterprise Security', desc: 'OWASP Top 10 hardening, OAuth 2.0, SAML SSO, and SOC 2 Type II compliance.' },
        { title: 'Micro-Frontends', desc: 'Decoupled domain modules enabling independent deployability and zero-downtime releases.' },
        { title: 'Responsive & Accessible', desc: '100% WCAG 2.1 AA accessibility and fluid responsive viewport adaptations.' }
      ],
      techStack: ['Next.js', 'React', 'TypeScript', 'Node.js', 'Tailwind', 'GraphQL', 'Vercel / Cloudflare']
    },
    {
      id: 'app',
      title: 'App Development',
      badge: 'MOBILE ECOSYSTEMS',
      topic: 'Native & Cross-Platform Mobile Engineering',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>`,
      description: 'Engineering high-velocity iOS, Android, and Flutter mobile applications with buttery 120Hz animations, offline-first synchronization, and hardware-accelerated biometric security.',
      features: [
        { title: 'Fluid 120Hz UX', desc: 'Engineered for smooth gesture interactions, haptic feedback, and fluid transitions.' },
        { title: 'Offline-First Sync', desc: 'Reliable local SQLite/Realm caching with conflict-free background synchronizations.' },
        { title: 'Biometric Security', desc: 'FaceID, Fingerprint encryption, secure keystore storage, and tamper prevention.' },
        { title: 'Automated CI/CD', desc: 'Automated test suites, Fastlane build pipelines, and zero-touch store deployments.' }
      ],
      techStack: ['Flutter', 'Swift', 'Kotlin', 'React Native', 'Firebase', 'GraphQL', 'AWS Mobile']
    },
    {
      id: 'brand',
      title: 'Branding Services',
      badge: 'IDENTITY & DESIGN',
      topic: 'Brand Identity Systems & Visual Storytelling',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"></path><path d="M2 17l10 5 10-5"></path><path d="M2 12l10 5 10-5"></path></svg>`,
      description: 'Forging iconic digital brand architectures, comprehensive multi-platform design systems, corporate typography standards, and immersive 3D visual language that commands market authority.',
      features: [
        { title: 'Design Systems', desc: 'Tokenized Figma libraries connecting design teams directly to code components.' },
        { title: 'Visual Identity', desc: 'Logo marks, kinetic typography, enterprise color theory, and stationery.' },
        { title: '3D Brand Motion', desc: 'High-impact 3D assets, product renderings, interactive shaders, and kinetic reels.' },
        { title: 'Brand Guidelines', desc: 'Comprehensive digital guidelines ensuring consistent global brand application.' }
      ],
      techStack: ['Figma', 'Design Tokens', 'Blender / Cinema4D', 'GSAP', 'WebGL', 'After Effects']
    },
    {
      id: 'data',
      title: 'Data Development',
      badge: 'INTELLIGENCE & AI',
      topic: 'Big Data Pipelines, Machine Learning & AI',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>`,
      description: 'Designing mission-critical distributed data lakehouses, streaming event pipelines, vector search databases, predictive machine learning models, and real-time executive analytics dashboards.',
      features: [
        { title: 'Real-Time Streaming', desc: 'Sub-second event ingestion processing tens of millions of records with Apache Kafka.' },
        { title: 'Modern Lakehouse', desc: 'Unified analytics using Snowflake, Databricks, and Apache Iceberg storage.' },
        { title: 'Enterprise AI & LLMs', desc: 'Custom fine-tuned LLMs, Retrieval-Augmented Generation (RAG), and vector DBs.' },
        { title: 'Data Governance', desc: 'Automated data lineage, GDPR/HIPAA compliance masking, and quality testing.' }
      ],
      techStack: ['Snowflake', 'Apache Kafka', 'PySpark', 'Databricks', 'Vector DB', 'LangChain', 'Python']
    },
    {
      id: 'support',
      title: '24/7 Tech Support',
      badge: '24/7 OPERATIONS & SRE',
      topic: 'Round-the-Clock Site Reliability Engineering',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M9 12l2 2 4-4"></path></svg>`,
      description: 'Proactive 24/7/365 infrastructure monitoring, automated disaster recovery, zero-trust cloud security hardening, and dedicated Site Reliability Engineers (SRE) maintaining sub-4-minute incident SLAs.',
      features: [
        { title: 'Sub-4 Min Response SLA', desc: 'Guaranteed rapid intervention by dedicated Tier-3 senior systems engineers.' },
        { title: 'Automated SRE Recovery', desc: 'Self-healing Kubernetes clusters, automatic failover, and health diagnostics.' },
        { title: 'Zero Trust Hardening', desc: 'Continuous vulnerability scanning, automated patch management, and intrusion detection.' },
        { title: 'Cloud Cost Optimization', desc: 'Continuous FinOps telemetry reducing wasted cloud compute spend by up to 35%.' }
      ],
      techStack: ['Kubernetes', 'Terraform', 'Prometheus / Grafana', 'AWS / Azure', 'PagerDuty', 'Docker']
    },
    {
      id: 'cloud',
      title: 'Cloud Transformation',
      badge: 'CLOUD & SCALE',
      topic: 'Enterprise Cloud Architecture & Modernization',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>`,
      description: 'Guiding visionary enterprise migrations from monolithic legacy frameworks into resilient, elastic multi-cloud environments built on gRPC, serverless containers, and continuous deployment.',
      features: [
        { title: 'Multi-Cloud Resilience', desc: 'Active-active multi-region deployments ensuring zero downtime even during regional outages.' },
        { title: 'Microservice Refactor', desc: 'Decomposing legacy monoliths into lightweight, highly maintainable containerized services.' },
        { title: 'Infrastructure as Code', desc: 'Declarative, auditable infrastructure orchestration using Terraform and Ansible.' },
        { title: 'Enterprise FinOps', desc: 'Transparent resource allocation, rightsizing, and automated cost management.' }
      ],
      techStack: ['AWS', 'Google Cloud', 'Azure', 'Kubernetes', 'Terraform', 'gRPC', 'Istio Mesh']
    }
  ];

  /* ==========================================================================
     1. Interactive Neural Network Canvas (Ambient Data Mesh)
     ========================================================================== */
  class NeuralMeshCanvas {
    constructor(canvasId) {
      this.canvas = document.getElementById(canvasId);
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      this.particles = [];
      this.mouse = { x: null, y: null, radius: 180 };
      this.width = 0;
      this.height = 0;
      this.animationFrameId = null;

      this.init();
    }

    init() {
      this.handleResize();
      window.addEventListener('resize', () => this.handleResize());

      window.addEventListener('mousemove', (e) => {
        this.mouse.x = e.clientX;
        this.mouse.y = e.clientY;
      });

      window.addEventListener('mouseleave', () => {
        this.mouse.x = null;
        this.mouse.y = null;
      });

      this.createParticles();
      this.animate();
    }

    handleResize() {
      this.width = this.canvas.width = window.innerWidth;
      this.height = this.canvas.height = window.innerHeight;
      this.createParticles();
    }

    createParticles() {
      this.particles = [];
      const particleDensity = Math.floor((this.width * this.height) / 16000);
      const count = Math.min(Math.max(particleDensity, 40), 90);

      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          vx: (Math.random() - 0.5) * 0.7,
          vy: (Math.random() - 0.5) * 0.7,
          radius: Math.random() * 2 + 1,
          baseAlpha: Math.random() * 0.4 + 0.3
        });
      }
    }

    animate() {
      this.ctx.clearRect(0, 0, this.width, this.height);

      for (let i = 0; i < this.particles.length; i++) {
        const p1 = this.particles[i];

        p1.x += p1.vx;
        p1.y += p1.vy;

        if (p1.x < 0 || p1.x > this.width) p1.vx *= -1;
        if (p1.y < 0 || p1.y > this.height) p1.vy *= -1;

        // Draw node
        this.ctx.beginPath();
        this.ctx.arc(p1.x, p1.y, p1.radius, 0, Math.PI * 2);
        this.ctx.fillStyle = i % 2 === 0 ? `rgba(197, 155, 39, ${p1.baseAlpha})` : `rgba(34, 197, 94, ${p1.baseAlpha})`;
        this.ctx.fill();

        // Connect nearby nodes
        for (let j = i + 1; j < this.particles.length; j++) {
          const p2 = this.particles[j];
          const dx = p1.x - p2.x;
          const dy = p1.y - p2.y;
          const dist = Math.hypot(dx, dy);

          if (dist < 130) {
            const lineAlpha = (1 - dist / 130) * 0.28;
            this.ctx.beginPath();
            this.ctx.moveTo(p1.x, p1.y);
            this.ctx.lineTo(p2.x, p2.y);
            this.ctx.strokeStyle = i % 2 === 0 ? `rgba(109, 74, 6, ${lineAlpha})` : `rgba(21, 128, 61, ${lineAlpha})`;
            this.ctx.lineWidth = 0.85;
            this.ctx.stroke();
          }
        }

        // Mouse interactive connection
        if (this.mouse.x !== null && this.mouse.y !== null) {
          const mdx = p1.x - this.mouse.x;
          const mdy = p1.y - this.mouse.y;
          const mdist = Math.hypot(mdx, mdy);

          if (mdist < this.mouse.radius) {
            const mAlpha = (1 - mdist / this.mouse.radius) * 0.55;
            this.ctx.beginPath();
            this.ctx.moveTo(p1.x, p1.y);
            this.ctx.lineTo(this.mouse.x, this.mouse.y);
            this.ctx.strokeStyle = `rgba(229, 169, 60, ${mAlpha})`;
            this.ctx.lineWidth = 1.1;
            this.ctx.stroke();

            // Gentle repulsion
            const force = (this.mouse.radius - mdist) / this.mouse.radius;
            p1.x += (mdx / mdist) * force * 0.9;
            p1.y += (mdy / mdist) * force * 0.9;
          }
        }
      }

      this.animationFrameId = requestAnimationFrame(() => this.animate());
    }
  }

  /* ==========================================================================
     2. 3D Rotational Cylinder & Motional Stage Engine
     ========================================================================== */
  class Cylinder3DCarousel {
    constructor() {
      this.viewport = document.getElementById('viewport3D');
      this.stageRig = document.getElementById('stageRig');
      this.carousel = document.getElementById('cylinderCarousel');
      this.cards = Array.from(document.querySelectorAll('.service-card'));
      this.totalCards = this.cards.length;
      this.anglePerCard = 360 / this.totalCards;

      // Rotational state
      this.currentAngle = 0;
      this.targetAngle = 0;
      this.autoOrbitSpeed = 0.08; // continuous smooth degrees per frame
      this.isDragging = false;
      this.isTouchDragging = false;
      this.touchIntent = null;
      this.isHovering = false;
      this.isPlaying = true;
      this.startX = 0;
      this.startY = 0;
      this.currentX = 0;
      this.velocity = 0;
      this.lastDragTime = 0;
      this.lastDragX = 0;

      // 3D Parallax Tilt state
      this.tiltX = 0;
      this.tiltY = 0;
      this.targetTiltX = 0;
      this.targetTiltY = 0;

      // Slide Timer / Progress Bar State
      this.slideDuration = 5500; // ms per slide
      this.slideTimeElapsed = 0;
      this.lastFrameTime = performance.now();
      this.activeIndex = 0;

      // UI Elements
      this.currentNumEl = document.getElementById('currentNum');
      this.topicTitleEl = document.getElementById('topicTitle');
      this.timelineSteps = Array.from(document.querySelectorAll('.timeline-step'));
      this.prevBtn = document.getElementById('prevSlideBtn');
      this.nextBtn = document.getElementById('nextSlideBtn');
      this.playPauseBtn = document.getElementById('playPauseBtn');
      this.iconPause = this.playPauseBtn?.querySelector('.icon-pause');
      this.iconPlay = this.playPauseBtn?.querySelector('.icon-play');

      this.init();
    }

    init() {
      if (!this.viewport || !this.carousel || this.cards.length === 0) return;
      this.setupCardTransforms();
      this.bindEvents();
      this.updateActiveState(0);
      this.loop();
    }

    setupCardTransforms() {
      // Place each card at equal circular increments on the Y axis
      this.cards.forEach((card, i) => {
        const cardAngle = i * this.anglePerCard;
        card.style.transform = `rotateY(${cardAngle}deg) translateZ(var(--cylinder-radius))`;
        
        // Card click handler: smoothly rotate directly to this card
        card.addEventListener('click', (e) => {
          if (Math.abs(this.velocity) > 0.3) return; // ignore click if dragging
          this.goToIndex(i);
        });
      });
    }

    bindEvents() {
      // Viewport Mouse Down / Touch Start for Dragging
      this.viewport.addEventListener('mousedown', (e) => this.onDragStart(e.clientX));
      window.addEventListener('mousemove', (e) => this.onDragMove(e.clientX, e));
      window.addEventListener('mouseup', () => this.onDragEnd());

      // Touch events for mobile (preserve vertical page scrolling when swiping up/down)
      this.viewport.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
          this.isTouchDragging = true;
          this.touchIntent = null;
          this.startX = e.touches[0].clientX;
          this.startY = e.touches[0].clientY;
          this.lastDragX = this.startX;
          this.lastDragTime = performance.now();
          this.velocity = 0;
        }
      }, { passive: true });

      window.addEventListener('touchmove', (e) => {
        if (!this.isTouchDragging || e.touches.length !== 1) return;
        const touch = e.touches[0];
        if (!this.touchIntent) {
          const dx = Math.abs(touch.clientX - this.startX);
          const dy = Math.abs(touch.clientY - this.startY);
          if (dx < 6 && dy < 6) return;
          this.touchIntent = dx >= dy ? 'horizontal' : 'vertical';
          if (this.touchIntent === 'horizontal') {
            this.isDragging = true;
          }
        }
        if (this.touchIntent === 'horizontal') {
          this.onDragMove(touch.clientX);
        }
      }, { passive: true });

      const finishTouch = () => {
        this.isTouchDragging = false;
        this.touchIntent = null;
        this.onDragEnd();
      };
      window.addEventListener('touchend', finishTouch);
      window.addEventListener('touchcancel', finishTouch);

      // Viewport hover states
      this.viewport.addEventListener('mouseenter', () => { this.isHovering = true; });
      this.viewport.addEventListener('mouseleave', () => {
        this.isHovering = false;
        this.targetTiltX = 0;
        this.targetTiltY = 0;
      });

      // Controls Bar Buttons
      this.prevBtn?.addEventListener('click', () => this.prevSlide());
      this.nextBtn?.addEventListener('click', () => this.nextSlide());
      this.playPauseBtn?.addEventListener('click', () => this.togglePlayPause());

      // Timeline Steps Click
      this.timelineSteps.forEach((step, i) => {
        step.addEventListener('click', () => this.goToIndex(i));
      });

      // Keyboard arrow navigation
      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'ArrowLeft') this.prevSlide();
        if (e.key === 'ArrowRight') this.nextSlide();
        if (e.key === ' ' && document.activeElement === this.playPauseBtn) {
          e.preventDefault();
          this.togglePlayPause();
        }
      });

      // Mega dropdown jump links
      document.querySelectorAll('.dropdown-link[data-jump]').forEach(link => {
        link.addEventListener('click', (e) => {
          e.preventDefault();
          const targetIndex = parseInt(link.getAttribute('data-jump'), 10);
          this.goToIndex(targetIndex);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });
    }

    onDragStart(clientX) {
      this.isDragging = true;
      this.startX = clientX;
      this.lastDragX = clientX;
      this.lastDragTime = performance.now();
      this.velocity = 0;
    }

    onDragMove(clientX, e) {
      // 3D Parallax Tilt update from mouse position
      if (e) {
        const rect = this.viewport.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const normX = (e.clientX - centerX) / (rect.width / 2);
        const normY = (e.clientY - centerY) / (rect.height / 2);

        this.targetTiltY = normX * 16; // tilt horizontally up to 16 deg
        this.targetTiltX = -normY * 14; // tilt vertically up to 14 deg
      }

      if (!this.isDragging) return;

      const now = performance.now();
      const deltaX = clientX - this.lastDragX;
      const deltaTime = now - this.lastDragTime || 16;

      this.velocity = (deltaX / deltaTime) * 8; // degrees per unit
      this.targetAngle += deltaX * 0.42;

      this.lastDragX = clientX;
      this.lastDragTime = now;
      this.slideTimeElapsed = 0; // reset autoplay timer while dragging
    }

    onDragEnd() {
      if (!this.isDragging) return;
      this.isDragging = false;

      // Snap smoothly to nearest card
      const remainder = this.targetAngle % this.anglePerCard;
      if (Math.abs(this.velocity) > 0.4) {
        // Carry through to next card based on momentum
        const direction = this.velocity > 0 ? 1 : -1;
        this.targetAngle += direction * (this.anglePerCard * 0.65);
      }
      this.targetAngle = Math.round(this.targetAngle / this.anglePerCard) * this.anglePerCard;
    }

    goToIndex(index) {
      this.targetAngle = -index * this.anglePerCard;
      this.slideTimeElapsed = 0;
      this.updateActiveState(index);
    }

    nextSlide() {
      this.targetAngle -= this.anglePerCard;
      this.slideTimeElapsed = 0;
    }

    prevSlide() {
      this.targetAngle += this.anglePerCard;
      this.slideTimeElapsed = 0;
    }

    togglePlayPause() {
      this.isPlaying = !this.isPlaying;
      if (this.isPlaying) {
        this.iconPause?.classList.remove('hidden');
        this.iconPlay?.classList.add('hidden');
        this.playPauseBtn?.setAttribute('aria-label', 'Pause Auto Rotation');
      } else {
        this.iconPause?.classList.add('hidden');
        this.iconPlay?.classList.remove('hidden');
        this.playPauseBtn?.setAttribute('aria-label', 'Resume Auto Rotation');
      }
    }

    updateActiveState(index) {
      this.activeIndex = (index % this.totalCards + this.totalCards) % this.totalCards;

      // Update Cards .is-active class
      this.cards.forEach((card, i) => {
        if (i === this.activeIndex) {
          card.classList.add('is-active');
        } else {
          card.classList.remove('is-active');
        }
      });

      // Update slide counter (01 / 06 format)
      if (this.currentNumEl) {
        this.currentNumEl.textContent = String(this.activeIndex + 1).padStart(2, '0');
      }

      // Update Topic Headline Preview
      if (this.topicTitleEl && SERVICES_DATA[this.activeIndex]) {
        this.topicTitleEl.style.opacity = '0';
        setTimeout(() => {
          this.topicTitleEl.textContent = SERVICES_DATA[this.activeIndex].topic;
          this.topicTitleEl.style.opacity = '1';
        }, 150);
      }

      // Update Timeline step buttons
      this.timelineSteps.forEach((step, i) => {
        const progressBar = step.querySelector('.step-progress');
        if (i === this.activeIndex) {
          step.classList.add('active');
        } else {
          step.classList.remove('active');
          if (progressBar) progressBar.style.width = '0%';
        }
      });
    }

    loop() {
      const now = performance.now();
      const delta = now - this.lastFrameTime;
      this.lastFrameTime = now;

      // Autoplay logic
      if (this.isPlaying && !this.isDragging && !this.isHovering) {
        this.slideTimeElapsed += delta;
        const progressRatio = Math.min(this.slideTimeElapsed / this.slideDuration, 1);

        // Update active step line progress
        const activeStep = this.timelineSteps[this.activeIndex];
        const activeProgressBar = activeStep?.querySelector('.step-progress');
        if (activeProgressBar) {
          activeProgressBar.style.width = `${progressRatio * 100}%`;
        }

        if (this.slideTimeElapsed >= this.slideDuration) {
          this.nextSlide();
        }
      }

      // Smooth interpolation for carousel rotation (Lerp)
      this.currentAngle += (this.targetAngle - this.currentAngle) * 0.12;

      // Apply 3D rotation to the cylinder carousel
      this.carousel.style.transform = `rotateY(${this.currentAngle}deg)`;

      // Smooth interpolation for 3D stage rig tilt (Mouse follow parallax)
      this.tiltX += (this.targetTiltX - this.tiltX) * 0.08;
      this.tiltY += (this.targetTiltY - this.tiltY) * 0.08;
      this.stageRig.style.transform = `rotateX(${this.tiltX}deg) rotateY(${this.tiltY}deg)`;

      // Determine front-facing active card index
      const calculatedIndex = (Math.round(-this.currentAngle / this.anglePerCard) % this.totalCards + this.totalCards) % this.totalCards;
      if (calculatedIndex !== this.activeIndex && !this.isDragging) {
        this.updateActiveState(calculatedIndex);
      }

      requestAnimationFrame(() => this.loop());
    }
  }

  /* ==========================================================================
     3. Dynamic Dynamic Text Rotator (Narrative Headline)
     ========================================================================== */
  class HeadlineRotator {
    constructor() {
      this.textEl = document.getElementById('dynamicText');
      if (!this.textEl) return;

      this.words = [
        'Possibility.',
        'Digital Scale.',
        'Web Architecture.',
        'Mobile Velocity.',
        'Data Intelligence.',
        'Continuous Uptime.'
      ];
      this.currentIndex = 0;
      this.init();
    }

    init() {
      setInterval(() => {
        this.currentIndex = (this.currentIndex + 1) % this.words.length;
        this.textEl.style.opacity = '0';
        this.textEl.style.transform = 'translateY(12px)';

        setTimeout(() => {
          this.textEl.textContent = this.words[this.currentIndex];
          this.textEl.style.opacity = '1';
          this.textEl.style.transform = 'translateY(0)';
        }, 350);
      }, 3800);
    }
  }

  /* ==========================================================================
     4. Modals & Enterprise UI Controllers
     ========================================================================== */
  class UIControllers {
    constructor() {
      this.header = document.getElementById('siteHeader');
      
      // Search Modal
      this.searchModal = document.getElementById('searchModal');
      this.searchBtn = document.getElementById('searchBtn');
      this.closeSearchBtn = document.getElementById('closeSearchModal');
      this.searchInput = document.getElementById('searchInput');

      // Contact Modal
      this.contactModal = document.getElementById('contactModal');
      this.contactForm = document.getElementById('contactForm');
      this.closeContactBtn = document.getElementById('closeContactModal');

      // Detail Modal
      this.detailModal = document.getElementById('serviceDetailModal');
      this.closeDetailBtn = document.getElementById('closeDetailModal');
      this.detailModalBody = document.getElementById('detailModalBody');

      // Mobile Menu
      this.mobileBtn = document.getElementById('mobileMenuBtn');
      this.mobileDrawer = document.getElementById('mobileDrawer');
      this.closeDrawerBtn = document.getElementById('closeDrawerBtn');

      this.init();
    }

    init() {
      this.bindHeaderScroll();
      this.bindSearchModal();
      this.bindContactModal();
      this.bindDetailModal();
      this.bindMobileMenu();
      this.bindOnPageForms();
      this.bindFooterMapPins();
    }

    bindHeaderScroll() {
      window.addEventListener('scroll', () => {
        if (window.scrollY > 40) {
          this.header.classList.add('scrolled');
        } else {
          this.header.classList.remove('scrolled');
        }
      }, { passive: true });
    }

    bindSearchModal() {
      const openSearch = () => {
        this.searchModal.classList.add('is-open');
        this.searchModal.setAttribute('aria-hidden', 'false');
        setTimeout(() => this.searchInput?.focus(), 150);
      };

      const closeSearch = () => {
        this.searchModal.classList.remove('is-open');
        this.searchModal.setAttribute('aria-hidden', 'true');
      };

      this.searchBtn?.addEventListener('click', openSearch);
      this.closeSearchBtn?.addEventListener('click', closeSearch);

      // Keyboard shortcut: Ctrl + K or Cmd + K
      window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          this.searchModal.classList.contains('is-open') ? closeSearch() : openSearch();
        }
        if (e.key === 'Escape' && this.searchModal.classList.contains('is-open')) {
          closeSearch();
        }
      });

      // Searchable Directory
      const searchItems = [
        { title: 'AfriVertex Multi-AI Studio', desc: 'ChatGPT, Claude, DeepSeek, Gemini, Perplexity, Open-Source & Multi-AI Council', section: 'ai-studio', tag: 'AfriVertex AI' },
        { title: 'Website Development', desc: 'Scalable web architectures & enterprise portals (Next.js, React)', section: 'services', tag: 'Core Capability' },
        { title: 'Mobile App Development', desc: 'High-velocity iOS, Android & Flutter cross-platform engineering', section: 'services', tag: 'Mobile' },
        { title: 'Branding Services', desc: 'Enterprise design systems, typography & digital brand identities', section: 'services', tag: 'Design' },
        { title: 'Data Development & AI', desc: 'Modern data pipelines, predictive intelligence & BI dashboards', section: 'services', tag: 'Data & AI' },
        { title: '24/7 Tech Support & SRE', desc: 'Mission-critical incident response, cloud security & infrastructure', section: 'services', tag: 'SRE Support' },
        { title: 'Enterprise Cloud Transformation', desc: 'Cloud migration, Kubernetes orchestration & DevOps modernization', section: 'services', tag: 'Cloud' },
        { title: 'Financial Services & FinTech', desc: 'PCI-DSS banking architectures & ultra-low latency transaction systems', section: 'industries', tag: 'Industry' },
        { title: 'Careers at AfriVertex', desc: 'Upcoming engineering, product, and architectural opportunities', section: 'careers', tag: 'Talent' },
        { title: 'About AfriVertex', desc: 'Our mission, continental engineering presence & technical leadership', section: 'about', tag: 'Company' },
        { title: 'Contact Principal Architect', desc: 'Schedule an enterprise architectural consultation & brief review', section: 'contact', tag: 'Contact' }
      ];

      const resultsContainer = document.getElementById('searchResults');

      const performSearch = (query) => {
        if (!resultsContainer) return;
        const q = query.trim().toLowerCase();
        if (!q) {
          resultsContainer.style.display = 'none';
          resultsContainer.innerHTML = '';
          return;
        }

        const matches = searchItems.filter(item => 
          item.title.toLowerCase().includes(q) || 
          item.desc.toLowerCase().includes(q) || 
          item.tag.toLowerCase().includes(q)
        );

        if (matches.length === 0) {
          resultsContainer.style.display = 'block';
          resultsContainer.innerHTML = `
            <div style="padding: 1.2rem; text-align: center; color: #64748b; font-size: 0.9rem;">
              No direct matches found for "<strong>${query}</strong>". Explore our Core Capabilities below.
            </div>
          `;
          return;
        }

        resultsContainer.style.display = 'flex';
        resultsContainer.innerHTML = matches.map(item => `
          <a href="#${item.section}" class="search-result-item" data-section="${item.section}">
            <div class="search-result-info">
              <strong>${item.title}</strong>
              <span>${item.desc}</span>
            </div>
            <span class="search-result-badge">${item.tag}</span>
          </a>
        `).join('');

        resultsContainer.querySelectorAll('.search-result-item').forEach(el => {
          el.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = el.getAttribute('data-section');
            closeSearch();
            const target = document.getElementById(targetId);
            if (target) {
              target.scrollIntoView({ behavior: 'smooth' });
            }
          });
        });
      };

      if (this.searchInput) {
        this.searchInput.addEventListener('input', (e) => {
          performSearch(e.target.value);
        });
      }

      // Tag suggestions click
      document.querySelectorAll('.tag-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          const query = pill.getAttribute('data-query');
          if (this.searchInput) {
            this.searchInput.value = query;
            performSearch(query);
          }
        });
      });
    }

    /**
     * Shared handler for submitting #contactForm and #onpageContactForm to Supabase
     * and displaying confirmation with generated Ticket ID.
     */
    async submitEnterpriseInquiry(formEl, {
      formSource,
      nameId,
      emailId,
      companyId = null,
      serviceId,
      messageId,
      ctaContext = null,
      loadingLabel = 'Connecting with AfriVertex...',
      onSuccess
    }) {
      const submitBtn = formEl.querySelector('button[type="submit"]');
      const originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

      // Clear prior error banner if present
      const existingError = formEl.querySelector('.form-error-banner');
      if (existingError) existingError.remove();

      const fullName = document.getElementById(nameId)?.value.trim() || '';
      const email = document.getElementById(emailId)?.value.trim() || '';
      const company = companyId ? (document.getElementById(companyId)?.value.trim() || null) : null;
      const serviceInterest = document.getElementById(serviceId)?.value.trim() || '';
      const projectScope = document.getElementById(messageId)?.value.trim() || null;

      if (submitBtn) {
        submitBtn.innerHTML = `<span>${loadingLabel}</span>`;
        submitBtn.disabled = true;
      }

      try {
        const result = await SupabaseFormService.submitContactInquiry({
          formSource,
          fullName,
          email,
          company,
          serviceInterest,
          projectScope,
          ctaContext
        });

        const ticketNumber =
          result.data?.ticket_number ||
          `AFV-${Math.floor(100000 + Math.random() * 900000)}`;

        onSuccess(ticketNumber);
      } catch (err) {
        console.error('[AfriVertex Form Error]', err);
        if (submitBtn) {
          submitBtn.innerHTML = originalBtnHtml;
          submitBtn.disabled = false;
        }
        const errBox = document.createElement('div');
        errBox.className = 'form-error-banner';
        errBox.setAttribute('role', 'alert');
        errBox.style.cssText = 'margin-bottom: 1rem; padding: 0.75rem 1rem; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: 0.85rem;';
        errBox.textContent = 'Unable to transmit your brief right now. Please try again or email info@afrivertexsolutions.tech directly.';
        formEl.prepend(errBox);
      }
    }

    bindContactModal() {
      this.activeCtaContext = 'Direct Navigation CTA';
      const initialModalFormHtml = this.contactForm ? this.contactForm.innerHTML : '';

      this.openContact = (preselectService = '', ctaContext = 'Direct CTA') => {
        this.activeCtaContext = ctaContext;

        // Restore form fields if user previously completed a submission in this session
        if (this.contactForm && !this.contactForm.querySelector('#contactName') && initialModalFormHtml) {
          this.contactForm.innerHTML = initialModalFormHtml;
        } else if (this.contactForm) {
          this.contactForm.reset();
          const btn = this.contactForm.querySelector('button[type="submit"]');
          if (btn) btn.disabled = false;
        }

        this.contactModal.classList.add('is-open');
        this.contactModal.setAttribute('aria-hidden', 'false');
        if (preselectService) {
          const select = document.getElementById('contactService');
          if (select) select.value = preselectService;
        }
      };

      const closeContact = () => {
        this.contactModal.classList.remove('is-open');
        this.contactModal.setAttribute('aria-hidden', 'true');
      };

      document.querySelectorAll('.open-contact-modal').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          const ctaLabel = btn.textContent.replace(/\s+/g, ' ').trim() || 'Contact CTA';
          this.openContact('', ctaLabel);
        });
      });

      this.closeContactBtn?.addEventListener('click', closeContact);

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.contactModal.classList.contains('is-open')) {
          closeContact();
        }
      });

      // Modal Contact Form submit -> Supabase -> info@afrivertexsolutions.tech
      this.contactForm?.addEventListener('submit', (e) => {
        e.preventDefault();
        this.submitEnterpriseInquiry(this.contactForm, {
          formSource: 'modal_contact_form',
          nameId: 'contactName',
          emailId: 'contactEmail',
          serviceId: 'contactService',
          messageId: 'contactMessage',
          ctaContext: this.activeCtaContext,
          loadingLabel: 'Connecting with AfriVertex...',
          onSuccess: (ticketNumber) => {
            this.contactForm.innerHTML = `
              <div style="text-align: center; padding: 2rem 1rem;">
                <div style="font-size: 3rem; margin-bottom: 1rem;">✅</div>
                <h3 style="color: #0a1a0a; font-size: 1.5rem; margin-bottom: 0.5rem; font-weight: 700;">Inquiry Transmitted Successfully</h3>
                <p style="color: #475569; font-size: 0.95rem; line-height: 1.6; max-width: 440px; margin: 0 auto 1rem auto;">Our Solution Architect will review your technical brief and respond within 4 business hours.</p>
                <div class="modal-ticket-pill" style="font-size: 0.78rem; color: #6d4a06; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; background: rgba(109, 74, 6, 0.08); padding: 0.45rem 1rem; border-radius: 9999px; display: inline-block; margin-bottom: 1.4rem;"></div>
                <div><button type="button" class="btn btn-primary" id="contactDoneBtn">Done</button></div>
              </div>
            `;
            const pill = this.contactForm.querySelector('.modal-ticket-pill');
            if (pill) pill.textContent = `Ticket #${ticketNumber} · Sent to AfriVertex`;
            this.contactForm.querySelector('#contactDoneBtn')?.addEventListener('click', closeContact);
          }
        });
      });
    }

    bindDetailModal() {
      const openDetail = (serviceId) => {
        const service = SERVICES_DATA.find(s => s.id === serviceId);
        if (!service || !this.detailModalBody) return;

        this.detailModalBody.innerHTML = `
          <div class="detail-modal-header">
            <div class="detail-icon-box">${service.icon}</div>
            <div class="detail-title-group">
              <span class="detail-category">${service.badge}</span>
              <h2>${service.title}</h2>
            </div>
          </div>
          <p class="detail-body-text">${service.description}</p>
          <div class="detail-features-grid">
            ${service.features.map(f => `
              <div class="detail-feature-card">
                <strong>${f.title}</strong>
                <span>${f.desc}</span>
              </div>
            `).join('')}
          </div>
          <div style="margin-bottom: 1.5rem;">
            <span style="font-size: 0.75rem; font-weight: 700; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.08em; display: block; margin-bottom: 0.5rem;">Primary Enterprise Tech Stack:</span>
            <div class="card-tech-pills">
              ${service.techStack.map(t => `<span class="tech-pill">${t}</span>`).join('')}
            </div>
          </div>
          <div style="display: flex; gap: 1rem;">
            <button class="btn btn-primary open-service-contact" data-service="${service.id}">
              <span>Consult an Architect</span>
              <svg class="btn-arrow" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>
            </button>
            <button class="btn btn-secondary" id="closeDetailInner">Dismiss</button>
          </div>
        `;

        this.detailModal.classList.add('is-open');
        this.detailModal.setAttribute('aria-hidden', 'false');

        // Bind inner actions
        document.getElementById('closeDetailInner')?.addEventListener('click', () => {
          this.detailModal.classList.remove('is-open');
        });

        this.detailModalBody.querySelector('.open-service-contact')?.addEventListener('click', () => {
          this.detailModal.classList.remove('is-open');
          this.detailModal.setAttribute('aria-hidden', 'true');
          this.openContact?.(service.id, `Service Detail: ${service.title}`);
        });
      };

      document.querySelectorAll('.view-service-detail').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const serviceId = btn.getAttribute('data-service');
          openDetail(serviceId);
        });
      });

      this.closeDetailBtn?.addEventListener('click', () => {
        this.detailModal.classList.remove('is-open');
        this.detailModal.setAttribute('aria-hidden', 'true');
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.detailModal.classList.contains('is-open')) {
          this.detailModal.classList.remove('is-open');
        }
      });
    }

    bindMobileMenu() {
      if (!this.mobileBtn || !this.mobileDrawer) return;

      const openDrawer = () => {
        this.mobileDrawer.classList.add('is-open');
        this.mobileDrawer.setAttribute('aria-hidden', 'false');
        this.mobileBtn.classList.add('is-active');
        this.mobileBtn.setAttribute('aria-expanded', 'true');
        document.body.style.overflow = 'hidden';
      };

      const closeDrawer = () => {
        this.mobileDrawer.classList.remove('is-open');
        this.mobileDrawer.setAttribute('aria-hidden', 'true');
        this.mobileBtn.classList.remove('is-active');
        this.mobileBtn.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
      };

      this.mobileBtn.addEventListener('click', () => {
        if (this.mobileDrawer.classList.contains('is-open')) {
          closeDrawer();
        } else {
          openDrawer();
        }
      });

      this.closeDrawerBtn?.addEventListener('click', closeDrawer);

      this.mobileDrawer.querySelectorAll('.mobile-link, .open-contact-modal').forEach(item => {
        item.addEventListener('click', () => {
          closeDrawer();
        });
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this.mobileDrawer.classList.contains('is-open')) {
          closeDrawer();
        }
      });
    }

    bindFooterMapPins() {
      const geoPins = document.querySelectorAll('.map-geo-pin');
      const filterPills = document.querySelectorAll('.map-filter-pill');
      if (geoPins.length === 0 && filterPills.length === 0) return;

      function setActivePin(target) {
        geoPins.forEach(p => {
          const hub = p.getAttribute('data-hub');
          if (target === 'all') {
            p.classList.remove('active-pin');
          } else if (hub === target) {
            p.classList.add('active-pin');
          } else {
            p.classList.remove('active-pin');
          }
        });

        filterPills.forEach(pill => {
          if (pill.getAttribute('data-target') === target) {
            pill.classList.add('active');
          } else {
            pill.classList.remove('active');
          }
        });
      }

      geoPins.forEach(pin => {
        pin.addEventListener('click', (e) => {
          e.stopPropagation();
          const hub = pin.getAttribute('data-hub');
          if (pin.classList.contains('active-pin')) {
            setActivePin('all');
          } else {
            setActivePin(hub);
          }
        });
      });

      filterPills.forEach(pill => {
        pill.addEventListener('click', (e) => {
          e.stopPropagation();
          const target = pill.getAttribute('data-target');
          setActivePin(target);
        });
      });

      document.addEventListener('click', (e) => {
        if (!e.target.closest('.footer-map-viewport')) {
          setActivePin('all');
        }
      });
    }

    bindOnPageForms() {
      // On-page RFP Contact Form Handler -> Supabase -> info@afrivertexsolutions.tech
      const onpageForm = document.getElementById('onpageContactForm');
      if (onpageForm) {
        onpageForm.addEventListener('submit', (e) => {
          e.preventDefault();
          this.submitEnterpriseInquiry(onpageForm, {
            formSource: 'onpage_contact_form',
            nameId: 'opName',
            emailId: 'opEmail',
            companyId: 'opCompany',
            serviceId: 'opService',
            messageId: 'opMessage',
            ctaContext: 'On-Page RFP Brief Form',
            loadingLabel: 'Connecting with Architects...',
            onSuccess: (ticketNumber) => {
              onpageForm.innerHTML = `
                <div style="text-align: center; padding: 3rem 1.5rem; background: #f4f7f0; border: 1px solid #dde8d8; border-radius: 16px;">
                  <div style="font-size: 3rem; margin-bottom: 1rem;">✨</div>
                  <h3 style="color: #0a1a0a; font-size: 1.6rem; margin-bottom: 0.6rem; font-weight: 700;">Enterprise Inquiry Received</h3>
                  <p style="color: #475569; font-size: 0.95rem; max-width: 480px; margin: 0 auto 1.5rem auto; line-height: 1.6;">Thank you for engaging AfriVertex. Our Principal Systems Architect has been assigned to your brief and will provide a preliminary response within 4 business hours.</p>
                  <div class="onpage-ticket-pill" style="font-size: 0.8rem; color: #6d4a06; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; background: rgba(109, 74, 6, 0.08); padding: 0.5rem 1rem; border-radius: 9999px; display: inline-block;"></div>
                </div>
              `;
              const pill = onpageForm.querySelector('.onpage-ticket-pill');
              if (pill) pill.textContent = `Ticket #${ticketNumber} · SLA Guaranteed`;
            }
          });
        });
      }

      // Newsletter Form Handler -> Supabase -> info@afrivertexsolutions.tech
      document.querySelectorAll('.newsletter-form').forEach(form => {
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const input = form.querySelector('input[type="email"]');
          const btn = form.querySelector('button');
          if (!input || !btn) return;

          const email = input.value.trim();
          const originalBtnText = btn.textContent;
          btn.textContent = 'Subscribing...';
          btn.disabled = true;

          try {
            await SupabaseFormService.submitNewsletter(email);
            btn.textContent = 'Subscribed!';
            btn.style.background = '#15803d';
            input.value = '';
            input.placeholder = 'Thank you for subscribing to AfriVertex Briefings';
            setTimeout(() => {
              btn.textContent = originalBtnText;
              btn.style.background = '';
              btn.disabled = false;
              input.placeholder = 'Enter corporate email...';
            }, 4000);
          } catch (err) {
            console.error('[AfriVertex Newsletter Error]', err);
            btn.textContent = 'Retry';
            btn.style.background = '#b91c1c';
            btn.disabled = false;
            setTimeout(() => {
              btn.textContent = originalBtnText;
              btn.style.background = '';
            }, 3500);
          }
        });
      });
    }
  }

  
  /* ==========================================================================
     5. Active Theory Inspired Interactive Animation Suite (Robust & High-Impact)
     - Full-Viewport Kinetic Ribbon & Particle Trail Canvas
     - High-Visibility Spring Physics Magnetic Cursor with Dynamic Morphing
     - 3D Holographic Perspective Tilt with Specular Radial Sheen
     - Kinetic Text Scramble / Cyber Decrypt Transitions
     - Magnetic Target Attraction Physics for Buttons & Nav Links
     ========================================================================== */
  class ActiveTheorySuite {
    constructor() {
      this.prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.isCoarsePointer = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
      if (this.prefersReducedMotion || this.isCoarsePointer) return;

      this.initParticleTrailCanvas();
      this.initMagneticCursor();
      this.initMagneticButtons();
      this.initCardTiltAndSheen();
      this.initTextScramble();
    }

    // --- 1. Full-Viewport Kinetic Ribbon & Particle Trail Canvas ---
    initParticleTrailCanvas() {
      const canvas = document.createElement('canvas');
      canvas.className = 'at-particle-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.prepend(canvas);

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let width = (canvas.width = window.innerWidth);
      let height = (canvas.height = window.innerHeight);

      window.addEventListener('resize', () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
      }, { passive: true });

      const particles = [];
      const trail = [];
      const colors = ['#22c55e', '#10b981', '#e5a93c', '#f59e0b', '#4ade80'];
      let isRunning = false;

      const addParticle = (x, y) => {
        // Track recent points for smooth fluid ribbon
        trail.push({ x, y, age: 1.0 });
        if (trail.length > 18) trail.shift();

        // Spawn glowing sparks
        for (let i = 0; i < 3; i++) {
          if (particles.length > 90) particles.shift();
          const angle = Math.random() * Math.PI * 2;
          const speed = Math.random() * 2.2 + 0.6;
          particles.push({
            x: x + (Math.random() - 0.5) * 6,
            y: y + (Math.random() - 0.5) * 6,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: Math.random() * 3.5 + 1.8,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 1.0,
            decay: Math.random() * 0.024 + 0.018
          });
        }

        if (!isRunning) {
          isRunning = true;
          requestAnimationFrame(renderLoop);
        }
      };

      window.addEventListener('mousemove', (e) => {
        addParticle(e.clientX, e.clientY);
      }, { passive: true });

      const renderLoop = () => {
        ctx.clearRect(0, 0, width, height);

        // Draw fluid kinetic ribbon trailing the cursor
        if (trail.length > 2) {
          for (let i = trail.length - 1; i >= 0; i--) {
            trail[i].age -= 0.045;
            if (trail[i].age <= 0) {
              trail.splice(i, 1);
            }
          }

          if (trail.length > 2) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';

            for (let i = 1; i < trail.length; i++) {
              const p1 = trail[i - 1];
              const p2 = trail[i];
              const alpha = Math.max(0, p2.age * 0.45);
              ctx.strokeStyle = `rgba(34, 197, 94, ${alpha})`;
              ctx.lineWidth = p2.age * 5.5;
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // Draw particles with glowing bloom
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vx *= 0.95;
          p.vy *= 0.95;
          p.life -= p.decay;

          if (p.life <= 0) {
            particles.splice(i, 1);
            continue;
          }

          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life * 0.85);
          ctx.fillStyle = p.color;
          ctx.shadowBlur = 10;
          ctx.shadowColor = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Connect neighboring particles with delicate constellation lines
          for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
            const p2 = particles[j];
            const dx = p.x - p2.x;
            const dy = p.y - p2.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 50) {
              ctx.save();
              ctx.globalAlpha = (1 - dist / 50) * p.life * 0.4;
              ctx.strokeStyle = p.color;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        if (particles.length > 0 || trail.length > 0) {
          requestAnimationFrame(renderLoop);
        } else {
          isRunning = false;
        }
      };
    }

    // --- 2. High-Visibility Spring Physics Magnetic Cursor ---
    initMagneticCursor() {
      const dot = document.createElement('div');
      dot.className = 'at-cursor-dot';
      dot.setAttribute('aria-hidden', 'true');

      const ring = document.createElement('div');
      ring.className = 'at-cursor-ring';
      ring.setAttribute('aria-hidden', 'true');

      document.body.appendChild(dot);
      document.body.appendChild(ring);

      let mouseX = -200;
      let mouseY = -200;
      let ringX = -200;
      let ringY = -200;
      let isVisible = false;

      // Handle touch devices gracefully
      window.addEventListener('touchstart', () => {
        dot.style.display = 'none';
        ring.style.display = 'none';
      }, { once: true, passive: true });

      window.addEventListener('mousemove', (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
        dot.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;

        if (!isVisible) {
          isVisible = true;
          dot.style.opacity = '1';
          ring.style.opacity = '1';
          ring.classList.remove('cursor-hidden');
        }
      }, { passive: true });

      document.addEventListener('mouseleave', () => {
        isVisible = false;
        dot.style.opacity = '0';
        ring.style.opacity = '0';
        ring.classList.add('cursor-hidden');
      });

      document.addEventListener('mousedown', () => ring.classList.add('cursor-active'));
      document.addEventListener('mouseup', () => ring.classList.remove('cursor-active'));

      // Smooth 60fps spring lerp loop
      const render = () => {
        if (isVisible) {
          ringX += (mouseX - ringX) * 0.22;
          ringY += (mouseY - ringY) * 0.22;
          ring.style.transform = `translate3d(${ringX.toFixed(2)}px, ${ringY.toFixed(2)}px, 0) translate(-50%, -50%)`;
        }
        requestAnimationFrame(render);
      };
      requestAnimationFrame(render);

      // Contextual Morphing Targets
      const interactives = document.querySelectorAll('a, button, input, select, textarea, .nav-link, .interactive-tag, .filter-pill, .icon-btn');
      interactives.forEach(el => {
        el.addEventListener('mouseenter', () => ring.classList.add('cursor-hover'));
        el.addEventListener('mouseleave', () => ring.classList.remove('cursor-hover'));
      });

      const cards = document.querySelectorAll('.cap-card, .industry-card, .insight-card, .career-card, .pillar-card, .footer-map-viewport');
      cards.forEach(el => {
        el.addEventListener('mouseenter', () => ring.classList.add('cursor-card'));
        el.addEventListener('mouseleave', () => ring.classList.remove('cursor-card'));
      });
    }

    // --- 3. Magnetic Buttons & Links Attraction ---
    initMagneticButtons() {
      const magnetics = document.querySelectorAll('.btn-primary, .btn-secondary, #contactCta, .icon-btn, .region-selector');
      magnetics.forEach(btn => {
        btn.classList.add('at-magnetic-btn');

        btn.addEventListener('mousemove', (e) => {
          const rect = btn.getBoundingClientRect();
          const centerX = rect.left + rect.width / 2;
          const centerY = rect.top + rect.height / 2;
          const deltaX = (e.clientX - centerX) * 0.32;
          const deltaY = (e.clientY - centerY) * 0.32;

          btn.style.transition = 'transform 0.08s ease-out';
          btn.style.transform = `translate3d(${deltaX.toFixed(1)}px, ${deltaY.toFixed(1)}px, 0)`;
        });

        btn.addEventListener('mouseleave', () => {
          btn.style.transition = 'transform 0.45s cubic-bezier(0.16, 1, 0.3, 1)';
          btn.style.transform = 'translate3d(0, 0, 0)';
        });
      });
    }

    // --- 4. 3D Holographic Perspective Tilt & Specular Sheen ---
    initCardTiltAndSheen() {
      const cards = document.querySelectorAll('.cap-card, .capability-card, .industry-card, .insight-card, .career-card, .pillar-card, .footer-map-viewport');
      cards.forEach(card => {
        card.classList.add('at-tilt-card');

        // Specular Sheen Layer
        if (!card.querySelector('.at-card-sheen')) {
          const sheen = document.createElement('div');
          sheen.className = 'at-card-sheen';
          sheen.setAttribute('aria-hidden', 'true');
          card.appendChild(sheen);
        }

        card.addEventListener('mousemove', (e) => {
          const rect = card.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const pctX = x / rect.width;
          const pctY = y / rect.height;

          const tiltX = -((pctY - 0.5) * 14).toFixed(2);
          const tiltY = ((pctX - 0.5) * 14).toFixed(2);

          card.style.transform = `perspective(1000px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) translateY(-8px) scale3d(1.025, 1.025, 1.025)`;
          card.style.setProperty('--sheen-x', `${(pctX * 100).toFixed(1)}%`);
          card.style.setProperty('--sheen-y', `${(pctY * 100).toFixed(1)}%`);
        });

        card.addEventListener('mouseleave', () => {
          card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0) scale3d(1, 1, 1)';
        });
      });
    }

    // --- 5. Kinetic Text Scramble / Cyber Decrypt Engine ---
    initTextScramble() {
      const chars = '01X#∆•+/_▓▒ABCDEFGH';

      const scramble = (el) => {
        if (el._isScrambling) return;
        el._isScrambling = true;
        const original = el.dataset.scrambleText || el.textContent.trim();
        el.dataset.scrambleText = original;

        el.classList.add('at-scramble-text', 'is-scrambling');

        const totalFrames = 9;
        let frame = 0;
        const interval = 28; // ms (fast, responsive 250ms cyber-decode)

        const timer = setInterval(() => {
          frame++;
          const progress = frame / totalFrames;
          const resolvedCount = Math.floor(progress * original.length);

          let output = '';
          for (let i = 0; i < original.length; i++) {
            const ch = original[i];
            if (ch === ' ' || ch === '\n' || ch === '\t') {
              output += ch;
            } else if (i < resolvedCount) {
              output += ch;
            } else {
              output += chars[Math.floor(Math.random() * chars.length)];
            }
          }
          el.textContent = output;

          if (frame >= totalFrames) {
            clearInterval(timer);
            el.textContent = original;
            el.classList.remove('is-scrambling');
            el._isScrambling = false;
          }
        }, interval);
      };

      // Hover scramble on nav links, button label spans, card titles, badges (avoids wiping button SVG icons)
      const interactiveTextTargets = document.querySelectorAll(
        '.nav-link, .btn-primary > span:first-child, .btn-secondary > span:first-child, #contactCta > span:first-child, .cap-title, .ind-title, .insight-title, .section-tag'
      );
      interactiveTextTargets.forEach(target => {
        target.addEventListener('mouseenter', () => scramble(target));
      });

      // Viewport entrance kinetic decode on section headings
      if ('IntersectionObserver' in window) {
        const headingObserver = new IntersectionObserver((entries, obs) => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              scramble(entry.target);
              obs.unobserve(entry.target);
            }
          });
        }, { threshold: 0.5 });

        document.querySelectorAll('.section-heading, .section-badge').forEach(el => headingObserver.observe(el));
      }
    }
  }

  /* ==========================================================================
     Application Bootstrapper
     ========================================================================== */
  function initAfriVertexApp() {
    // 1. Initialize Active Theory Interactive Animation Suite (First priority)
    try {
      new ActiveTheorySuite();
    } catch (e) {
      console.warn('ActiveTheorySuite init error:', e);
    }

    // 2. Initialize Neural Network Canvas Background
    try {
      new NeuralMeshCanvas('neuralCanvas');
    } catch (e) {
      console.warn('NeuralMeshCanvas init error:', e);
    }

    // 3. Initialize 3D Rotational Cylinder Carousel
    try {
      new Cylinder3DCarousel();
    } catch (e) {
      console.warn('Cylinder3DCarousel init error:', e);
    }

    // 4. Initialize Headline Word Rotator
    try {
      new HeadlineRotator();
    } catch (e) {
      console.warn('HeadlineRotator init error:', e);
    }

    // 5. Initialize UI & Modal Controllers
    try {
      new UIControllers();
    } catch (e) {
      console.warn('UIControllers init error:', e);
    }

    console.log('AfriVertex Enterprise Experience System initialized successfully.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAfriVertexApp);
  } else {
    initAfriVertexApp();
  }
})();

/* =============================================================================
   Lazy Image – shimmer removal on decode complete
   ============================================================================= */
(function () {
  'use strict';

  function initLazyImages() {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      if (img.complete) {
        img.classList.add('loaded');
      } else {
        img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
        img.addEventListener('error', () => img.classList.add('loaded'), { once: true });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLazyImages);
  } else {
    initLazyImages();
  }
})();

/* =============================================================================
   OfflineQueue – Persist form submissions to localStorage when offline,
   auto-flush to Supabase on reconnection.
   ============================================================================= */
const OfflineQueue = (() => {
  'use strict';

  const INQUIRY_KEY    = 'afrivertex_pending_inquiries';
  const NEWSLETTER_KEY = 'afrivertex_pending_newsletters';

  /* ── Generate a human-friendly offline ticket ID ── */
  function generateTicketId() {
    const stamp = Date.now().toString(36).toUpperCase();
    const rand  = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `AFV-OFFLINE-${stamp}-${rand}`;
  }

  /* ── Persist a pending submission ── */
  function enqueue(fnName, params) {
    const storageKey = fnName.includes('newsletter') ? NEWSLETTER_KEY : INQUIRY_KEY;
    const ticketId   = generateTicketId();
    const record     = { ticketId, fnName, params, queuedAt: new Date().toISOString() };

    try {
      const existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
      existing.push(record);
      localStorage.setItem(storageKey, JSON.stringify(existing));
    } catch (e) {
      console.warn('[OfflineQueue] localStorage unavailable:', e);
    }

    return {
      configured: true,
      offline: true,
      data: { ticket_id: ticketId, status: 'queued_offline' }
    };
  }

  /* ── Flush all queued submissions to Supabase ── */
  async function flush() {
    const keys = [INQUIRY_KEY, NEWSLETTER_KEY];

    for (const storageKey of keys) {
      let pending = [];
      try {
        pending = JSON.parse(localStorage.getItem(storageKey) || '[]');
      } catch (_) {
        continue;
      }

      if (!pending.length) continue;

      const failed = [];

      for (const record of pending) {
        try {
          const { url, anonKey } = window.__AFRIVERTEX_SUPABASE_CONFIG__ || {};
          if (!url || !anonKey) break;

          const endpoint = `${url.replace(/\/+$/, '')}/rest/v1/rpc/${record.fnName}`;
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'apikey': anonKey,
              'Authorization': `Bearer ${anonKey}`
            },
            body: JSON.stringify(record.params)
          });

          if (!res.ok) {
            failed.push(record);
          } else {
            console.info(`[OfflineQueue] Flushed ${record.ticketId} → Supabase`);
          }
        } catch (_) {
          failed.push(record);
        }
      }

      try {
        localStorage.setItem(storageKey, JSON.stringify(failed));
      } catch (_) {}
    }
  }

  /* ── Wire auto-flush on reconnection ── */
  window.addEventListener('online', () => {
    OfflineStatusBanner.show('online');
    flush();
  });

  window.addEventListener('offline', () => {
    OfflineStatusBanner.show('offline');
  });

  return { enqueue, flush };
})();

/* =============================================================================
   OfflineStatusBanner – Non-intrusive accessible toast notification
   ============================================================================= */
const OfflineStatusBanner = (() => {
  'use strict';

  let bannerEl = null;
  let hideTimer = null;

  function getOrCreateBanner() {
    if (bannerEl) return bannerEl;

    bannerEl = document.createElement('div');
    bannerEl.id = 'afv-offline-banner';
    bannerEl.setAttribute('role', 'status');
    bannerEl.setAttribute('aria-live', 'polite');
    bannerEl.setAttribute('aria-atomic', 'true');
    document.body.appendChild(bannerEl);
    return bannerEl;
  }

  function show(state) {
    const el = getOrCreateBanner();
    clearTimeout(hideTimer);

    if (state === 'offline') {
      el.textContent = '⚡ You are offline — form submissions will sync automatically when reconnected.';
      el.className = 'afv-banner-offline';
      el.setAttribute('aria-label', 'Offline mode active');
    } else {
      el.textContent = '✓ Back online — syncing your submissions…';
      el.className = 'afv-banner-online';
      el.setAttribute('aria-label', 'Connection restored');
      hideTimer = setTimeout(() => {
        el.className = 'afv-banner-hidden';
        el.textContent = '';
      }, 4000);
    }
  }

  /* Show offline banner immediately if already offline on page load */
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    document.addEventListener('DOMContentLoaded', () => show('offline'));
  }

  return { show };
})();

/* =============================================================================
   PWA – Service Worker Registration
   ============================================================================= */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((registration) => {
        console.info('[AfriVertex PWA] Service worker registered:', registration.scope);
        registration.update();

        /* Notify SW to skip waiting if an update is waiting */
        if (registration.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }

        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.info('[AfriVertex PWA] New version available – will activate on next visit.');
              }
            });
          }
        });
      })
      .catch((err) => {
        console.warn('[AfriVertex PWA] Service worker registration failed:', err);
      });
  });
}


/* =============================================================================
   AfriVertex – Partners Marquee Continuous Motion Engine
   Ensures hardware-accelerated infinite glide across all OS & browser environments
   ============================================================================= */
(function () {
  'use strict';

  function initPartnersMarquee() {
    const track = document.getElementById('partnersMarqueeTrack');
    if (!track) return;

    let isPaused = false;
    track.addEventListener('mouseenter', () => { isPaused = true; });
    track.addEventListener('mouseleave', () => { isPaused = false; });
    track.addEventListener('touchstart', () => { isPaused = true; }, { passive: true });
    track.addEventListener('touchend', () => { isPaused = false; }, { passive: true });

    // Check if user prefers reduced motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    // Detect if CSS keyframe animation is running
    setTimeout(() => {
      if (isPaused || document.hidden) return;
      const initialTransform = window.getComputedStyle(track).transform;

      setTimeout(() => {
        if (isPaused || document.hidden) return;
        const currentTransform = window.getComputedStyle(track).transform;

        // If CSS animation is genuinely frozen or unsupported
        if (currentTransform === initialTransform || currentTransform === 'none') {
          console.info('[AfriVertex Marquee] Engaging high-velocity RAF ticker fallback');
          track.style.animation = 'none';

          let offset = 0;
          const pxPerSecond = 75; // Smooth executive glide speed
          let lastTime = performance.now();

          function step(now) {
            const delta = (now - lastTime) / 1000;
            lastTime = now;

            if (!isPaused && delta > 0 && delta < 0.2) {
              offset += pxPerSecond * delta;
              const setWidth = track.scrollWidth / 2;
              if (offset >= setWidth) {
                offset -= setWidth;
              }
              track.style.transform = `translate3d(-${offset.toFixed(2)}px, 0, 0)`;
            }

            requestAnimationFrame(step);
          }

          requestAnimationFrame(step);
        }
      }, 700);
    }, 400);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPartnersMarquee);
  } else {
    initPartnersMarquee();
  }
})();
