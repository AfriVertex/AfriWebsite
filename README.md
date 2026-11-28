# AfriVertex Enterprise Website — TCS-Inspired 3D Rotational Hero Section

A premier, enterprise-grade technology website for **AfriVertex**, cloned and adapted from the design language of **Tata Consultancy Services (TCS)** with a cutting-edge **movable, rotational, and motional 3D hero showcase**.

---

## 🌟 Key Features & Architecture

### 1. Movable, Rotational & Motional 3D Hero
- **True 3D Spatial Cylinder (`preserve-3d`)**: 6 core service cards distributed in 3D circular space with perspective depth (`perspective: 1250px`).
- **Interactive Drag & Swipe Rotation**: Freely grab, drag, and flick the 3D cylinder horizontally with the mouse or touch gestures; features smooth momentum deceleration and snapping.
- **3D Parallax Mouse Tilt**: The entire 3D stage and cards tilt along the X and Y axes in real-time following the user's cursor.
- **Auto-Orbit & Progress Timeline**: Automatically cycles through all capabilities with synchronized progress bars, active topic ticker, and slide counter (`01 / 06`).
- **Play / Pause Accessibility Control**: Includes a WCAG-compliant pause/play toggle and pause-on-hover behavior.
- **Direct Card Selection**: Click any angled card in the cylinder to instantly rotate it to the center stage.

### 2. AfriVertex Core Services Showcased
1. **Website Development**: Scalable web architectures, enterprise portals, Next.js, TypeScript, and micro-frontends.
2. **App Development**: Native iOS, Android, and Flutter mobile apps with 120Hz fluidity and offline-first sync.
3. **Branding Services**: Multi-platform design systems, typography standards, and 3D visual language.
4. **Data Development**: Real-time event streaming with Apache Kafka, Snowflake data lakes, vector search, and AI models.
5. **24/7 Tech Support**: Site Reliability Engineering (SRE), automated incident response, cloud hardening, and `<4 min` SLA.
6. **Cloud Transformation**: Multi-cloud architectures, Kubernetes orchestration, and legacy modernisation.

### 3. TCS Enterprise Aesthetics & Design Elements
- **Header Navigation**:
  - AfriVertex SVG prism logo with glowing animated core.
  - "What We Do" Mega-Dropdown with capability links and featured case study.
  - Global region selector (`Global (EN)`).
  - Search trigger modal (with `Ctrl + K` / `Cmd + K` keyboard shortcut).
  - Enterprise "Contact Us" high-contrast CTA button.
  - Responsive mobile drawer.
- **Dynamic Background**:
  - Interactive HTML5 Canvas neural network with floating nodes that connect and react to mouse movement.
  - Deep corporate cosmic gradients, aurora glowing orbs, and subtle technical grid backdrop.
- **Enterprise Metrics Ribbon**:
  - Highlights `99.98%` Uptime SLA, `180+` Deliveries, `10M+` Records/Sec, and `24/7/365` SRE support.
- **Interactive Modals**:
  - **Service Architecture Modal**: Deep dive into architecture benefits and tech stack for each service.
  - **Search Modal**: Instant search input with filter tags.
  - **Consultation Modal**: Inquiry form for enterprise architecture requests.

---

## 🚀 How to Run & Preview

Open `index.html` directly in any modern browser:

```bash
# Option 1: Double-click index.html or open via command line
start index.html

# Option 2: Run a local static server
python -m http.server 3000
# Then visit http://localhost:3000 in your browser
```

---

## 📁 File Structure

- [`index.html`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/index.html) — Semantic HTML5 markup, 3D stage, cards, navbar, controls, and modals.
- [`styles.css`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/styles.css) — Enterprise dark theme, CSS 3D transforms, glassmorphism, responsive styles.
- [`script.js`](file:///c:/Users/Prez/Desktop/AfriVertex/AfriWebsite/script.js) — 3D cylinder physics, mouse tilt, neural canvas animation, timeline controller.
