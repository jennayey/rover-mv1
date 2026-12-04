// The Project Brief template, as data. The "Create project brief" page builds its form
// and the copyable brief from this file, so a change to the template is made here only.
// Source: the "Project Brief Template" Claude Doc (https://claude.ai/artifact/CqzUfEpcEAA61CJVksQ4i9).
//
// Block kinds:
//   fields  Field / Details table. Each row: [label, placeholder, "multi"?]. A placeholder like
//           "Yes / No" becomes a dropdown, or tick boxes when "multi" (answers joined with ", ").
//           Left empty, the brief shows the placeholder text, as in the template.
//   para    Bold label followed by the answer.
//   bullets Bullet list of "Label: answer".
//   list    Free list, one bullet per line typed.
//   table   Table with fixed first column. cols = column headers; rows = first-column labels;
//           fill = default text per column (index 1+) shown when left empty.
//   note    Plain line of template text (not asked in the form).
//   sub     Sub-heading.
// `service` on a section means it is only included when that service is ticked.

export const BRIEF_TITLE = "Project Brief: ";

export const BRIEF_SECTIONS = [
  {
    title: "1. Project overview",
    blocks: [
      {
        kind: "fields", id: "overview", rows: [
          ["Project name", ""],
          ["Project type", "One-time / Retainer (monthly) / Mixed"],
          ["Services in scope", "Webflow / Design / SEO / GHL", "multi"],
          ["Status", "Not started / Active / On hold / Done"],
          ["Start date", ""],
          ["Target launch or due date", ""],
          ["Retainer cycle (if retainer)", "e.g. monthly, starts on the 1st"],
          ["Drive folder", ""],
          ["Dashboard project link", ""],
        ],
      },
      { kind: "para", id: "summary", label: "Project summary (2 to 3 sentences):", hint: "what we are building or doing, and why." },
    ],
  },
  {
    title: "2. Client",
    blocks: [
      {
        kind: "fields", id: "client", rows: [
          ["Business name", ""],
          ["Industry", ""],
          ["Current website", ""],
          ["Location(s) served", ""],
          ["Main contact name and role", ""],
          ["Contact email", ""],
          ["Contact phone", ""],
          ["Preferred channel", "Email / WhatsApp"],
          ["Client time zone and working hours", "e.g. EST (UTC-5), 9 AM to 5 PM"],
          ["Who approves work", ""],
          ["Other stakeholders", ""],
        ],
      },
      { kind: "para", id: "about", label: "About the business (2 to 3 sentences):" },
      { kind: "para", id: "audience", label: "Target audience:" },
      { kind: "para", id: "competitors", label: "Main competitors (with links):" },
      { kind: "para", id: "voice", label: "Brand voice and tone:" },
    ],
  },
  {
    title: "3. Goals",
    blocks: [
      { kind: "bullets", id: "goals", rows: ["Primary goal:", "Secondary goals:", "How we measure success (KPIs):", "Anything the client explicitly does not want:"] },
    ],
  },
  {
    title: "4. Team and scope",
    blocks: [
      { kind: "sub", text: "Team" },
      { kind: "table", id: "team", cols: ["Role", "Name"], rows: ["Project lead", "Webflow developer", "Designer", "SEO specialist", "GHL specialist"] },
      { kind: "sub", text: "In scope (summary)" },
      { kind: "note", text: "List the agreed deliverables in one line each. Details go in the service sections below." },
      { kind: "list", id: "inScope", label: "In scope (one per line)" },
      { kind: "sub", text: "Out of scope" },
      { kind: "list", id: "outScope", label: "Out of scope (one per line)" },
      { kind: "sub", text: "Key dates and milestones" },
      { kind: "table", id: "milestones", cols: ["Milestone", "Date", "Owner"], rows: ["Kickoff", "Assets received from client", "Design approved", "Launch or handover"] },
      { kind: "sub", text: "Tasks" },
      { kind: "note", text: "The detailed task list lives in the dashboard and Trello. Note only what the task list cannot show." },
      { kind: "bullets", id: "tasks", rows: ["Special requirements:", "Dependencies (waiting on client or third parties):", "Risks or open questions:"] },
    ],
  },
  {
    title: "5. Logins and access",
    optional: true,
    blocks: [
      { kind: "note", text: "Do not paste passwords. Record where the login is stored (password manager entry or shared vault) and whether we have confirmed access." },
      {
        kind: "table", id: "logins",
        cols: ["System", "Login URL", "Account or email used", "Where credentials are stored", "Access confirmed?"],
        fill: { 4: "Yes / No" },
        rows: [
          "Domain registrar", "DNS (if separate)", "Webflow workspace and site", "Figma file or team", "Google Analytics (GA4)",
          "Google Search Console", "Google Tag Manager", "Google Business Profile", "GoHighLevel sub-account",
          "Email sending (Mailgun or LC Email)", "Social accounts", "Other",
        ],
      },
    ],
  },
  {
    title: "6. Links and assets",
    blocks: [
      { kind: "sub", text: "Links" },
      {
        kind: "table", id: "links", cols: ["Item", "Link"],
        rows: ["Drive folder", "Live website", "Website staging link (if applicable)", "Figma design file (if applicable)", "Sitemap or wireframes", "GHL sub-account", "SEO reports or dashboard", "Meeting notes or recordings"],
      },
      { kind: "sub", text: "Assets from client" },
      {
        kind: "table", id: "assets", cols: ["Asset", "Status", "Location"], fill: { 1: "Received / Pending" },
        rows: ["Logo (vector and PNG)", "Brand guide (colors, fonts)", "Photos and videos", "Website copy", "Testimonials and reviews", "Service or product list", "Other"],
      },
    ],
  },
  {
    title: "7. Service details",
    blocks: [{ kind: "note", text: "Only the services in scope are included." }],
  },
  {
    title: "7A. Webflow", service: "Webflow",
    blocks: [{
      kind: "fields", id: "webflow", rows: [
        ["Build type", "New site / Redesign / Migration / Updates only"],
        ["Migrating from", "WordPress / Wix / Squarespace / None"],
        ["Pages (list)", ""],
        ["CMS collections (blog, services, team, etc.)", ""],
        ["Forms and where submissions go", ""],
        ["Integrations (GHL, booking, chat, analytics)", ""],
        ["Ecommerce", "Yes / No"],
        ["Localization or languages", ""],
        ["Domain and DNS owner", "Client / Us"],
        ["Webflow plan and who owns the workspace", "Client / Us"],
        ["Redirects needed (old URLs)", "Yes / No, link to sheet"],
        ["Launch checklist link", ""],
      ],
    }],
  },
  {
    title: "7B. Design", service: "Design",
    blocks: [{
      kind: "fields", id: "design", rows: [
        ["Deliverables", "Website UI / Logo / Brand kit / Social / Ads / Other", "multi"],
        ["Existing brand guide", "Yes / No"],
        ["Style references the client likes (links)", ""],
        ["Styles the client dislikes", ""],
        ["Breakpoints to design", "Desktop / Tablet / Mobile", "multi"],
        ["Revision rounds agreed", ""],
        ["Figma file link", ""],
        ["Approval status", "Wireframe / Design / Final approved"],
      ],
    }],
  },
  {
    title: "7C. SEO", service: "SEO",
    blocks: [{
      kind: "fields", id: "seo", rows: [
        ["SEO file link", ""],
        ["SEO type", "Local / National / Ecommerce"],
        ["Target locations", ""],
        ["Focus keywords or topics", ""],
        ["Deliverables", "Audit / On-page / Content / Technical / GBP / Link building / Reporting", "multi"],
        ["Baseline captured (traffic, rankings)", "Yes / No, date"],
        ["Reporting frequency and format", ""],
        ["Content calendar link", ""],
        ["Monthly deliverables (if retainer)", ""],
      ],
    }],
  },
  {
    title: "7D. GHL", service: "GHL",
    blocks: [{
      kind: "fields", id: "ghl", rows: [
        ["GHL file link", ""],
        ["Sub-account name and ID", ""],
        ["Snapshot used", ""],
        ["Pipelines and stages", ""],
        ["Funnels or websites", ""],
        ["Forms and surveys", ""],
        ["Calendars", ""],
        ["Automations and workflows", ""],
        ["Phone number and A2P registration", "Done / Pending / Not needed"],
        ["Email domain and sending setup", "Done / Pending"],
        ["Integrations (Webflow forms, Zapier, Stripe)", ""],
        ["Users who need access", ""],
      ],
    }],
  },
  {
    title: "8. Notes and decisions",
    blocks: [
      { kind: "note", text: "Log anything agreed with the client or within the team, newest first." },
      { kind: "table", id: "notes", cols: ["Date", "Note or decision", "By"], rows: [""], free: true },
    ],
  },
  {
    title: "9. Change history",
    blocks: [{ kind: "table", id: "history", cols: ["Date", "What changed in this brief", "By"], rows: [""], free: true, fill: { 1: "Brief created" } }],
  },
];

// Services that have their own section, in template order.
export const BRIEF_SERVICES = BRIEF_SECTIONS.filter((s) => s.service).map((s) => s.service);

// Dropdown choices from a placeholder like "Yes / No". Not for "Yes / No, date" style hints.
export function choicesOf(placeholder) {
  if (!placeholder || !placeholder.includes(" / ") || placeholder.includes(",") || placeholder.startsWith("e.g.")) return null;
  return placeholder.split(" / ");
}
