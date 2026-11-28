# Vault Panel – Public Overview Page

> **Your Digital Services, All in One Place.**  
> Manage your digital services with a simple, secure, and powerful platform.

---

## 🚀 Overview

**Vault Panel** is a modern, high-performance web platform built for digital service management. This repository contains the **Phase 1: Public Overview Page**, engineered as a responsive, production-ready frontend foundation prepared for deployment on **Cloudflare Workers with Static Assets**.

---

## 🛠️ Technology Stack

- **Frontend Framework**: React 19 + TypeScript
- **Styling**: Tailwind CSS v4 + Custom Glassmorphism & SaaS Design System
- **Icons**: Lucide React + Custom SVG Monograms
- **Build Tool**: Vite 8
- **Backend Edge**: Cloudflare Workers
- **Hosting**: Cloudflare Workers with Static Assets
- **Database (Planned for Phase 2)**: Firebase Firestore
- **File Storage (Planned for Phase 2)**: Supabase Storage
- **Authentication (Planned for Phase 2)**: Firebase Google Authentication

---

## 📂 Project Structure

```text
vault-panel/
├── dist/                    # Production static build output
├── public/                  # Public assets & brand favicon
│   └── favicon.svg          # Vault Panel custom brand icon
├── src/
│   ├── assets/              # Static media & illustrations
│   ├── components/          # Modular, reusable React UI components
│   │   ├── AboutSection.tsx    # Platform narrative & architecture pillars
│   │   ├── AuthModal.tsx       # Sign-in & Google authentication modal preview
│   │   ├── ContactModal.tsx    # Helpdesk contact dialog
│   │   ├── Features.tsx        # 3 main feature cards
│   │   ├── Footer.tsx          # Navigation, legal, and copyright links
│   │   ├── Hero.tsx            # Hero section with interactive dashboard preview
│   │   ├── HowItWorks.tsx      # 3-step workflow guide
│   │   ├── LegalModal.tsx      # Privacy Policy & Terms modal
│   │   ├── Navbar.tsx          # Brand navigation & mobile drawer
│   │   ├── ServiceModal.tsx    # Category preview detail modal
│   │   ├── ServicesPreview.tsx # YouTube, Instagram, Telegram category catalog
│   │   └── StatsBanner.tsx     # High-trust platform uptime & telemetry
│   ├── data/
│   │   └── servicesData.ts  # Catalog definitions and category models
│   ├── worker/
│   │   └── index.ts         # Cloudflare Worker edge request router
│   ├── App.css              # App styling overrides
│   ├── App.tsx              # Public Overview master page
│   ├── index.css            # Tailwind CSS v4 & theme definitions
│   └── main.tsx             # React entry point
├── index.html               # HTML5 shell with Google Fonts & metadata
├── package.json             # NPM dependencies and scripts
├── tsconfig.json            # TypeScript configuration
├── vite.config.ts           # Vite + Tailwind v4 bundler config
└── wrangler.jsonc           # Cloudflare Workers Static Assets configuration
```

---

## 💻 Local Development

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Local Vite Dev Server
```bash
npm run dev
```

### 3. Build for Production
```bash
npm run build
```

### 4. Preview Production Build
```bash
npm run preview
```

---

## ☁️ Cloudflare Workers Deployment

This project uses **Cloudflare Workers with Static Assets** configured in `wrangler.jsonc`:

```jsonc
{
  "name": "vault-panel",
  "main": "src/worker/index.ts",
  "compatibility_date": "2024-11-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": {
    "directory": "./dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application"
  }
}
```

### Deploy to Cloudflare Edge:
```bash
npm run deploy
```

---

## 🔒 Scope & Roadmap

- **Phase 1 (Current)**: Public Overview Page (Before Login), Responsive Landing Page, Hero Dashboard Preview, Feature Highlights, 3-Step Workflow, Category Catalog Previews, Legal & Contact modals, Cloudflare Workers configuration.
- **Phase 2 (Upcoming)**: Firebase Google Authentication, User Session Management, Profile Onboarding.
- **Phase 3 (Upcoming)**: Firestore Database Schema, Supabase Storage integration, User Dashboard, Order Placement, and Real-Time Tracking.
- **Phase 4 (Upcoming)**: Admin Dashboard, Wallet System, Payment Gateways & Automated Provider Dispatch.

---

## 📄 License & Copyright

&copy; 2026 Vault Panel. All rights reserved.
