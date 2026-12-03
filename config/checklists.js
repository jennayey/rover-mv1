// FIRST-RUN DEFAULTS ONLY.
// The first time the dashboard connects to your Trello board, it copies these
// into a "Dashboard: Settings" list on the board. After that, edit everything
// on the dashboard's Settings page (or directly on those Trello cards).
// Changing this file later does nothing unless that Settings list is deleted.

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
    name: "Design",
    tasks: [
      "[DRAFT] Collect references and inspiration from client",
      "[DRAFT] Moodboard",
      "[DRAFT] Wireframes (desktop and mobile)",
      "[DRAFT] Wireframes approved",
      "[DRAFT] Homepage design",
      "[DRAFT] Inner page designs",
      "[DRAFT] Mobile designs",
      "[DRAFT] Client review and revisions",
      "[DRAFT] Final design approved",
      "[DRAFT] Design handoff to dev (Figma links, assets exported)",
    ],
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
