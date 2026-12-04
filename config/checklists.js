// DEFAULTS ONLY.
// The dashboard shows these until you first press "Save settings" on the
// Settings page. After that, settings live in a private file in your Google
// Drive (via the Apps Script), and changing this file does nothing.

export const GENERAL = "General";

export const DEFAULT_TEAM = [
  "Jarred Leysa",
  "Jennaleigh Angala",
  "Melle Andrew Manalo",
  "John Philip Tarle",
  "Mark Russell Lim",
];

export const DEFAULT_SUBFOLDERS = ["01 Brief", "02 Assets", "03 Logins and Access", "04 Deliverables"];

// Each list becomes one Trello list per project. Each line becomes one card.
// "General" is always created for every project.
// Design process checklists, approved 2026-12-04 (design-process/design-checklists.md).
export const DESIGN_TYPES = [
  {
    name: "Website",
    tasks: [
      "Brief: Review, create and fill out the Project Brief (info, assets, copy, brand guidelines)",
      "Brief: Send website checklist to client, if applicable (optional)",
      "Research: Research inspiration and competitor sites",
      "Research: Determine sitemap and content plan, and add them to the Project Brief",
      "UI design: Design initial UI for all pages (desktop and mobile), based on the brand guidelines in the brief",
      "UI design: Design states (hover, form errors, success, empty and 404 page)",
      "Prototype: Link a clickable prototype (desktop and mobile)",
      "Client review: Client review and revisions (if any)",
      "Build: Build the website (Webflow by default)",
      "Assets: Compile and upload all assets to the project folder (images, icons as SVG, favicon, OG image)",
      "QA: Design QA (fonts, colors and spacing match the design; desktop and mobile layouts match the design; images are sharp, compressed and not stretched; hover and active states work)",
      "QA: Functionality check (all links and buttons go to the right place; forms submit and notifications arrive; integrations work (booking, chat, analytics); works in Chrome, Safari, Firefox and Edge; 404 page and redirects work)",
      "QA: Accessibility check (text color contrast meets WCAG AA; every image has alt text; headings are in order, one H1 per page; site works with keyboard only, with visible focus; every form field has a label)",
      "Handoff: Prepare and fill out the handoff document and client instructions (format to be created)",
    ],
  },
  {
    name: "Web app",
    tasks: [
      "Brief: Review, create and fill out the Project Brief (info, assets, copy, brand guidelines, platform and dev team)",
      "Research: Research inspiration and competitor apps",
      "Research: Define user personas and roles",
      "Research: Determine user flows (sign up, log in, onboarding, core tasks, settings)",
      "Research: Draft screen inventory and add it to the Project Brief",
      "UI design: Design initial UI for all screens (desktop and mobile), based on the brand guidelines in the brief",
      "UI design: Design states (empty, loading, error, success, no permission)",
      "Prototype: Build a clickable prototype of the core flows",
      "Client review: Client review and revisions (if any)",
      "Developer handoff: Annotate screens, mark frames ready for dev, walk developers through the flows",
      "Assets: Compile and upload all assets to the project folder (icons, images, design system)",
    ],
  },
  {
    name: "Mobile app",
    tasks: [
      "Brief: Review, create and fill out the Project Brief (info, assets, copy, brand guidelines, platforms, dev team)",
      "Research: Research inspiration and competitor apps in the App Store and Google Play",
      "Research: Define user personas",
      "Research: Determine user flows (onboarding, sign up, core tasks, settings)",
      "Research: Draft screen inventory and navigation pattern, and add them to the Project Brief",
      "UI design: Design initial UI for all screens (iOS, plus Android if both)",
      "UI design: Design states (empty, loading, error, offline, success, permission prompts)",
      "UI design: Design app icon and splash screen",
      "Prototype: Build a clickable prototype and test it on a real phone",
      "Client review: Client review and revisions (if any)",
      "Developer handoff: Annotate screens, mark frames ready for dev, walk developers through the flows",
      "Assets: Compile and upload all assets to the project folder (icons and images at 1x, 2x, 3x for iOS and density sizes for Android)",
      "Assets: Design and upload store assets (App Store and Google Play screenshots, Google Play feature graphic)",
    ],
  },
];

export const DEFAULT_LISTS = [
  {
    name: GENERAL,
    tasks: [
      "Create Drive folder and Project Brief doc",
      "Kickoff call with client",
      "Confirm scope and timeline in the brief",
      "Collect logins and access (see brief)",
      "Collect brand assets (logo, colors, fonts, photos)",
      "Set up client communication channel",
      "Weekly status update to client",
      "Final handover and walkthrough",
      "Request testimonial or review",
      "Close project and archive files",
    ],
  },
  {
    name: "Webflow",
    tasks: [
      "[SAMPLE] Confirm sitemap and page list",
      "[SAMPLE] Collect website copy for every page",
      "[SAMPLE] Set up Webflow project and site plan",
      "[SAMPLE] Set up style guide (colors, fonts, spacing, buttons)",
      "[SAMPLE] Build global components (nav, footer, CTA blocks)",
      "[SAMPLE] Build Home page",
      "[SAMPLE] Build inner pages",
      "[SAMPLE] Set up CMS collections (blog, services, team, etc.)",
      "[SAMPLE] Build CMS template pages",
      "[SAMPLE] Set up forms and form notifications",
      "[SAMPLE] Connect integrations (GHL, booking, chat, analytics)",
      "[SAMPLE] Responsive check: tablet and mobile",
      "[SAMPLE] Add SEO settings per page (titles, meta, OG images)",
      "[SAMPLE] Add alt text to images and compress assets",
      "[SAMPLE] Set up 301 redirects from old site",
      "[SAMPLE] Add favicon and webclip",
      "[SAMPLE] Cross-browser test (Chrome, Safari, Firefox, Edge)",
      "[SAMPLE] Speed check (PageSpeed Insights)",
      "[SAMPLE] Client review round 1",
      "[SAMPLE] Client review round 2",
      "[SAMPLE] Connect custom domain and SSL",
      "[SAMPLE] Publish and test live forms",
      "[SAMPLE] Submit sitemap to Google Search Console",
      "[SAMPLE] Record Loom training for client editor",
    ],
  },
  {
    // Design has three types. Picking the Design list on a project asks which type,
    // and loads that type's steps. Approved by Jenna, 2026-12-04.
    name: "Design",
    types: DESIGN_TYPES,
  },
  {
    name: "SEO",
    tasks: [
      "[DRAFT] Get access: Google Search Console, GA4, CMS",
      "[DRAFT] Technical SEO audit",
      "[DRAFT] Keyword research",
      "[DRAFT] Competitor review",
      "[DRAFT] On-page optimization (titles, meta, headings)",
      "[DRAFT] Google Business Profile check",
      "[DRAFT] Content plan",
      "[DRAFT] Monthly report setup",
    ],
  },
  {
    name: "GHL",
    tasks: [
      "[DRAFT] Create or access sub-account",
      "[DRAFT] Connect domain, email and phone",
      "[DRAFT] Import contacts",
      "[DRAFT] Build pipeline stages",
      "[DRAFT] Build forms and funnels",
      "[DRAFT] Build automations and workflows",
      "[DRAFT] Calendar and booking setup",
      "[DRAFT] Test full flow end to end",
      "[DRAFT] Client training and handover",
    ],
  },
];
