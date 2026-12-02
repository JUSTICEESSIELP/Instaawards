"use strict";

const paths = {
  inbox: '<path d="M4 5h16l2 9v5H2v-5l2-9Z"/><path d="M2 14h6l2 2h4l2-2h6"/>',
  pen: '<path d="m4 20 4-1 11-11-3-3L5 16l-1 4Zm10-13 3 3M3 22h18"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m2-15a3 3 0 0 1 0 6m5 9v-2a4 4 0 0 0-4-4"/>',
  form: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h4"/>',
  shield: '<path d="m12 22 6-4c2-1.5 2-5 2-9V6l-8-4-8 4v3c0 4 0 7.5 2 9l6 4Z"/><path d="m9 12 2 2 4-4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  unfold: '<path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  link: '<path d="m10 13 4-4m-6 7-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 12a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-1 1" transform="translate(2 2) scale(.83)"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 5V4H4v12h1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  expand: '<path d="M14 4h6v6m0-6-8 8m-2-8H4v16h16v-6"/>'
};

const titleByView = {
  submissions: "Submissions", referrals: "Signed referrals", votes: "Chapter votes",
  chapters: "Chapters & leads", intake: "Intake forms", audit: "Audit trail", ceremony: "ZK setup",
  welcome: "Instawards", signin: "Discord sign-in", apply: "Apply", builder: "Funded project", account: "Discord account", receipt: "Verify receipt", record: "Project record"
};
const publicViews = ["welcome", "signin", "apply", "builder", "account", "receipt"];
const staffViews = {
  head: ["submissions", "referrals", "chapters", "audit", "ceremony"],
  lead: ["submissions", "referrals", "votes", "intake", "ceremony"]
};
const recordQueues = ["submissions", "votes", "referrals"];
const recordTabs = { overview: "Overview", review: "Chapter review", activity: "Activity" };
const rules = "https://stellar.gitbook.io/scf-handbook/scf-awards/instawards/official-rules";
const defaultChapters = [
  { id: "ghana", countryCode: "GH", title: "Ghana", city: "Accra", lead: "Kwame Mensah", initials: "KM", discord: "kwame.ghana", color: "green" },
  { id: "kenya", countryCode: "KE", title: "Kenya", city: "Nairobi", lead: "Amina Otieno", initials: "AO", discord: "amina.kenya", color: "lavender" },
  { id: "nigeria", countryCode: "NG", title: "Nigeria", city: "Lagos", lead: "Ada Okafor", initials: "AO", discord: "ada.nigeria", color: "blue" },
  { id: "mexico", countryCode: "MX", title: "Mexico", city: "Mexico City", lead: "Lucía Reyes", initials: "LR", discord: "lucia.mexico", color: "rose" },
  { id: "brazil", countryCode: "BR", title: "Brazil", city: "São Paulo", lead: "Bia Costa", initials: "BC", discord: "bia.brazil", color: "" }
];
const sample = [
  ["IA-1048", "OrbitPay", "Payments", "ghana", "review", "2026-11-24", "OP", "lavender", "A Stellar checkout prototype for independent merchants. The proposed sprint ships a hosted payment link, a sandbox checkout, and a demo with three merchants."],
  ["IA-1047", "Kora Relay", "Infrastructure", "kenya", "referred", "2026-11-22", "KR", "green", "A delivery service that helps builders reconcile incoming Stellar payments."],
  ["IA-1046", "Lumen Ledger", "Developer tools", "nigeria", "received", "2026-11-21", "LL", "", "An open-source ledger export tool for Stellar developers."],
  ["IA-1045", "Mesa Markets", "Payments", "mexico", "review", "2026-11-19", "MM", "rose", "A payments toolkit for small produce markets."],
  ["IA-1044", "Ponte USD", "Stablecoins", "brazil", "referred", "2026-11-18", "PU", "blue", "A prototype for reconciling stablecoin invoices."],
  ["IA-1043", "TraceMint", "Developer tools", "ghana", "funded", "2026-11-15", "TM", "green", "A Soroban prototype that creates verifiable product provenance receipts."],
  ["IA-1042", "Tanda", "Wallets", "mexico", "received", "2026-11-12", "TA", "lavender", "A Stellar wallet prototype for community savings groups."],
  ["IA-1041", "Maji Credit", "Payments", "kenya", "review", "2026-11-10", "MC", "", "A tool to track credit repayments on Stellar."],
  ["IA-1038", "Sunrise Wallet", "Wallets", "ghana", "review", "2026-10-20", "SW", "rose", "A wallet prototype for community merchants."],
  ["IA-1037", "Open Remit", "Payments", "nigeria", "referred", "2026-10-15", "OR", "blue", "A prototype for reconciling cross-border transactions."]
].map(([id, name, category, chapter, status, date, initials, color, summary]) =>
  ({ id, name, category, chapter, status, date, initials, color, summary }));

const live = document.documentElement.dataset.authMode === "discord";
let session = null;
const state = { view: "welcome", selected: "", detailsOpen: false, filter: "all", search: "", month: "2026-11", referralMonth: "", role: "head", lead: "ghana", staffSignedIn: false, builder: false };
const storageKey = "instawards-workspace-v1";
function readData() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || {}; }
  catch { return {}; }
}
const data = { projects: [], votes: {}, ownVotes: {}, receipts: {}, referrals: {}, updates: [], forms: {}, invites: [], chapters: [], ...(!live && readData()) };
function save() { if (!live) localStorage.setItem(storageKey, JSON.stringify(data)); }
const $ = selector => document.querySelector(selector);
const content = $("#content");
const inspector = $("#inspector");
const dialog = $("#dialog");
const all = () => live ? data.projects : [...data.projects, ...sample];
const allChapters = () => live ? data.chapters : [...defaultChapters, ...data.chapters];
const chapterById = id => allChapters().find(chapter => chapter.id === id);
const countryNames = new Intl.DisplayNames("en", { type: "region" });
const countryName = code => countryNames.of(code);
const foldText = value => value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
const chapterUrl = chapter => "#apply?chapter=" + encodeURIComponent(chapter.id);
const loadChapterGlobe = () => import("./chapter-globe.js");
const get = id => all().find(project => project.id === id);
const usesZkBallot = id => live && Boolean(data.zkProjects?.includes(id));
const custodyNotice = 'Testnet pilot. One operator holds both tally keys and can decrypt individual ballots. The portal publishes the aggregate result.';
const projectVotes = id => live ? usesZkBallot(id) ? [] : data.votes[id] || [] : Object.entries(data.votes[id] || {});
const statuses = { received: "Received", review: "In review", referred: "Referred", funded: "Funded" };
const escapeHTML = (value = "") => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
const projectTile = project => '<span class="tile ' + escapeHTML(project.color) + '">' + escapeHTML(project.initials) + '</span>';
const pill = status => '<span class="pill ' + (status === "funded" ? "referred" : escapeHTML(status)) + '"><i></i>' + statuses[status] + '</span>';
const monthName = month => new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(month + "-01T12:00:00Z"));
const dateShort = date => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
const chapterOptions = (selected = "") => allChapters().map(chapter => '<option value="' + chapter.id + '"' + (chapter.id === selected ? " selected" : "") + '>' + escapeHTML(chapter.title) + '</option>').join("");
const currentChapter = () => chapterById(state.lead);
const actionButton = (label, action, symbol, klass = "") => '<button type="button" class="button ' + klass + '" data-action="' + action + '">' + (symbol ? icon(symbol) : "") + label + '</button>';
const canManageChapters = () => state.staffSignedIn && state.role === "head" && state.view === "chapters";
const canReferProject = project => state.role === "lead" && project.chapter === state.lead && ["received", "review"].includes(project.status);
const canRecordAward = project => live && project?.status === "referred" && (session?.roles.includes("head")
  || (session?.roles.includes("lead") && session.chapterIds.includes(project.chapter)));
const canReadChapterRecord = project => state.role === "head" || project.chapter === state.lead;
const canOpenStaffView = view => (view !== "ceremony" || live) && (staffViews[state.role].includes(view) || view === "record");
const canOpenView = view => publicViews.includes(view) || (state.staffSignedIn && canOpenStaffView(view));
const routeParams = () => new URLSearchParams(location.hash.split("?")[1] || "");
const recordQueue = from => recordQueues.includes(from) && canOpenView(from) ? from : "submissions";
const recordUrl = (id, from, tab = "overview") => "#record?" + new URLSearchParams({ project: id, from, tab }).toString().replaceAll("&", "&amp;");
const coin = '<img class="hero-art" src="xlm-coin.png" alt="" fetchpriority="high"><img class="stellar-logo" src="stellar-logo.png" alt="Stellar">';
const credit = '<p class="site-credit">' + (live ? "Independent Instawards pilot." : "Independent design prototype.") + ' Stellar is a trademark of the Stellar Development Foundation. All rights reserved.</p>';
const discordMark = '<img class="discord-mark" src="discord-mark.svg" alt="" width="19" height="14">';
const discordMarkLight = '<img class="discord-mark" src="discord-mark-white.svg" alt="" width="19" height="14">';
let unmountSignin;
let unmountGlobe;
let chapterCountries;

function hero(title, description, eyebrow, button = "") {
  return '<div class="hero"><div class="hero-copy"><p class="eyebrow">' + eyebrow + '</p><h1>' + title + '</h1><p class="hero-text">' + description + '</p>' + button + '</div>' + coin + '</div>';
}

function heading(title, description, action = "") {
  return '<header class="page-heading"><p class="eyebrow">INSTAWARDS WORKSPACE</p><h1>' + title + '</h1><p>' + description + '</p>' + action + '</header>';
}

function metric(label, value, symbol, color = "") {
  return '<div class="metric"><strong>' + value + '</strong><span class="tile ' + color + '">' + icon(symbol) + '</span><small>' + escapeHTML(label) + '</small></div>';
}

function periodProjects() {
  return all().filter(project => project.date.startsWith(state.month) && canReadChapterRecord(project));
}

function renderSubmissions() {
  const recentMonths = [...new Set([...all().map(project => project.date.slice(0, 7)), ...(live ? [state.month] : [])])].sort().reverse();
  const projects = periodProjects();
  const summary = state.role === "head" ? "Review proposals and referral activity across all chapters." : "Review submissions and track referrals for the " + escapeHTML(currentChapter().title) + " chapter.";
  content.innerHTML = hero("Project submissions", summary, "INSTAWARDS · " + monthName(state.month).toUpperCase())
    + '<div class="metrics">' + metric("Submissions", projects.length, "inbox") + metric("In review", projects.filter(project => project.status === "review").length, "clock", "lavender") + metric("Referred", projects.filter(project => ["referred", "funded"].includes(project.status)).length, "shield", "green") + '</div>'
    + '<div class="section-head"><h2>Intake register</h2><select aria-label="Submission period" id="period">' + recentMonths.map(month => '<option value="' + month + '"' + (month === state.month ? " selected" : "") + '>' + monthName(month) + '</option>').join("") + '</select></div>'
    + '<div class="controls"><div class="tabs" aria-label="Filter by status">' + [["all", "All projects"], ["review", "In review"], ["referred", "Referred"]].map(([filter, label]) => '<button type="button" class="tab" aria-pressed="' + (state.filter === filter) + '" data-filter="' + filter + '">' + label + '</button>').join("") + '</div><label class="search"><span>' + icon("search") + '</span><input id="search" type="search" aria-label="Search projects" placeholder="Search projects" value="' + escapeHTML(state.search) + '"></label></div>'
    + '<div class="table-wrap"><table aria-label="Project intake register"><thead><tr><th>Project</th><th>Chapter</th><th>Status</th><th>Submitted</th></tr></thead><tbody id="rows"></tbody></table></div><div class="table-caption"><span id="count"></span><a href="' + rules + '" target="_blank" rel="noopener">Instawards rules</a></div>';
  renderRows();
}

function renderRows() {
  const rows = $("#rows");
  if (!rows) return;
  const search = state.search.trim().toLowerCase();
  const projects = periodProjects().filter(project => {
    const matchesStatus = state.filter === "all" || project.status === state.filter || (state.filter === "referred" && project.status === "funded");
    const matchesText = [project.name, project.category, project.id, chapterById(project.chapter).title].join(" ").toLowerCase().includes(search);
    return matchesStatus && matchesText;
  });
  rows.innerHTML = projects.map(project => '<tr data-id="' + project.id + '" class="' + (project.id === state.selected ? "current" : "") + '"><td><div class="project-cell">' + projectTile(project) + '<div><button type="button" data-id="' + project.id + '">' + escapeHTML(project.name) + '</button><small>' + escapeHTML(project.category) + '<span class="mobile-date"> · ' + dateShort(project.date) + '</span></small></div></div></td><td>' + escapeHTML(chapterById(project.chapter).title) + '</td><td>' + pill(project.status) + '</td><td class="mono">' + dateShort(project.date) + '</td></tr>').join("")
    || '<tr><td colspan="4" class="empty">No projects match these filters.</td></tr>';
  $("#count").textContent = projects.length + (projects.length === 1 ? " project" : " projects");
}

function renderInspector() {
  const active = recordQueues.includes(state.view);
  const project = active && get(state.selected);
  $("#work-area").classList.toggle("with-inspector", Boolean(project));
  inspector.hidden = !project;
  inspector.dataset.open = state.detailsOpen;
  if (!project) return;

  const chapter = chapterById(project.chapter);
  const canRefer = canReferProject(project);
  const canVote = state.role === "lead";
  const canRead = canReadChapterRecord(project);
  const referral = canRead && data.referrals[project.id];
  const votes = projectVotes(project.id).map(([, vote]) => vote);
  const endorsements = votes.filter(vote => vote === "Support").length;
  inspector.innerHTML = '<div class="inspector-top"><p class="eyebrow">PROJECT RECORD</p><button type="button" class="icon-button" data-action="close-inspector" aria-label="Close project">' + icon("x") + '</button></div>'
    + '<div class="project-identity">' + projectTile(project) + '<h2>' + escapeHTML(project.name) + '</h2><span class="mono">' + project.id + '</span>' + pill(project.status) + '<a class="button inspector-open" href="' + recordUrl(project.id, state.view) + '">' + icon("expand") + 'Open full record</a></div>'
    + '<dl class="details"><div><dt>Chapter</dt><dd>' + escapeHTML(chapter.title) + '</dd></div><div><dt>Submitted</dt><dd>' + dateShort(project.date) + '</dd></div><div><dt>Category</dt><dd>' + escapeHTML(project.category) + '</dd></div><div><dt>Chapter lead</dt><dd>' + escapeHTML(chapter.lead) + '</dd></div></dl>'
    + '<div class="inspector-section"><h3>Proposed sprint</h3><p>' + escapeHTML(project.summary) + '</p></div>'
    + (canRead && project.question ? '<div class="inspector-section"><h3>' + escapeHTML(project.question) + '</h3><p>' + escapeHTML(project.answer || "No response") + '</p></div>' : "")
    + (canRead ? (project.responses || []).map(answer => '<div class="inspector-section"><h3>' + escapeHTML(answer.title) + '</h3><p>' + intakeAnswer(answer) + '</p></div>').join("") : "")
    + '<div class="inspector-section"><h3>Cross-chapter review</h3><p>' + (usesZkBallot(project.id) ? "Encrypted voting is available in the project record." : endorsements + ' support · ' + votes.length + ' recorded') + '</p></div>'
    + (referral ? '<div class="inspector-section"><h3>Referral rationale</h3><p>' + escapeHTML(referral.reason) + '</p></div>' : "")
    + (canRead ? '<div class="receipt"><div class="receipt-head"><strong>Submission receipt</strong><span class="tile green">' + icon("shield") + '</span></div><code class="receipt-code mono">' + project.id + ' · ' + (live ? "Workspace record" : "Demo record") + '</code><button type="button" data-action="receipt">' + icon("link") + 'View receipt</button></div>' : "")
    + '<div class="inspector-section inspector-actions">' + (canRefer ? actionButton(live ? "Record chapter referral" : "Sign chapter referral", "sign", "pen", "gold") : "") + (canVote ? actionButton("Cast chapter vote", "vote", "check") : '<a class="button" href="' + recordUrl(project.id, state.view, "review") + '">' + icon("check") + 'View chapter review</a>') + '<p>' + (live ? "SDF makes final Instawards funding decisions." : "Chapter referrals go to SDF for final review.") + '</p></div>';
}

function openProject(id) {
  if (!get(id)) return;
  state.selected = id;
  state.detailsOpen = true;
  renderRows();
  renderInspector();
  if (matchMedia("(max-width: 980px)").matches) inspector.querySelector("button").focus();
}

function recordPanel(tab, project) {
  const canRead = canReadChapterRecord(project);
  if (tab === "overview") {
    return '<section class="card record-section"><h2>Proposed sprint</h2><p class="record-prose">' + escapeHTML(project.summary) + '</p></section>'
      + (canRead && project.question ? '<section class="card record-section"><h2>' + escapeHTML(project.question) + '</h2><p class="record-prose">' + escapeHTML(project.answer || "No response") + '</p></section>' : "")
      + (canRead ? (project.responses || []).map(answer => '<section class="card record-section"><h2>' + escapeHTML(answer.title)
        + '</h2><p class="record-prose">' + intakeAnswer(answer) + '</p></section>').join("") : "");
  }

  if (tab === "review") {
    const votes = projectVotes(project.id);
    const referral = data.referrals[project.id];
    const privateReview = live && (data.zkConfigured || usesZkBallot(project.id));
    const legacy = '<p>' + votes.filter(([, value]) => value === "Support").length + ' support · ' + votes.filter(([, value]) => value === "Needs more review").length + ' needs more review · ' + votes.filter(([, value]) => value === "Recuse").length + ' recused</p>'
      + (votes.length ? '<ul class="record-list">' + votes.map(([chapter, value]) => '<li><span>' + escapeHTML(chapterById(chapter).title) + '</span><strong>' + escapeHTML(value) + '</strong></li>').join("") + '</ul>' : '<p class="record-empty">No chapter votes have been recorded.</p>');
    return '<section class="card record-section"><h2>Cross-chapter votes</h2>'
      + (privateReview ? '<p>' + (data.zkConfigured ? (data.zkCustody === "single-operator" ? custodyNotice : "View the encrypted ballot and its verified result after voting closes.")
        : "Encrypted voting is paused.") + '</p>' : legacy)
      + (state.role === "lead" && !privateReview ? actionButton("Cast chapter vote", "vote", "check") : "")
      + (live && data.zkConfigured && (session?.roles.includes("head") || session?.roles.includes("lead"))
        ? actionButton(session.roles.includes("head") ? "Manage ZK ballot" : data.zkCustody === "single-operator" ? "Encrypted ballot" : "Private ballot", "zk-round", "shield") : "") + '</section>'
      + (canRead ? '<section class="card record-section"><h2>Local chapter referral</h2>'
      + (referral ? '<p class="record-prose">' + escapeHTML(referral.reason) + '</p>' + receiptButton({ project, kind: "referral" }) : '<p class="record-empty">' + (["referred", "funded"].includes(project.status) ? "The sample referral has no recorded rationale." : "The local chapter has yet to record a referral.") + '</p>')
      + (canReferProject(project) ? actionButton(live ? "Record chapter referral" : "Sign chapter referral", "sign", "pen", "gold") : "") + '</section>' : "");
  }

  const handoffs = live && session?.roles.includes("head")
    ? data.updates.filter(update => update.id === project.id && update.delivery) : [];
  return '<section class="card record-section"><h2>Project activity</h2><ul class="record-list record-activity">'
    + auditEvents([project]).map(event => '<li><div class="activity-entry"><span class="tile green">' + icon(event.symbol) + '</span><div><strong>' + event.label + '</strong><time datetime="' + escapeHTML(event.date) + '">' + dateShort(event.date.slice(0, 10)) + '</time></div></div>' + receiptButton(event) + '</li>').join("") + '</ul></section>'
    + (handoffs.length ? '<section class="card record-section"><h2>Milestone handoffs</h2><ul class="record-list">' + handoffs.map(update =>
      '<li><div><strong>' + dateShort(update.time.slice(0, 10)) + '</strong><small>' + handoffLabel(update.delivery)
      + '</small></div><div class="dialog-actions"><a class="button" href="/api/handoff?' + new URLSearchParams({ update: update.updateId })
      + '">Download update</a>' + (update.delivery === "ready" ? '<button type="button" class="button" data-action="acknowledge-handoff" data-update="'
        + escapeHTML(update.updateId) + '">Record acknowledgment</button>' : "") + '</div></li>').join("") + '</ul></section>' : "");
}

function renderRecord() {
  const params = routeParams();
  const source = recordQueue(params.get("from"));
  const back = '<a class="record-back" href="#' + source + '">' + icon("grid") + 'Back to ' + titleByView[source].toLowerCase() + '</a>';
  const project = get(state.selected);
  if (!project) {
    content.innerHTML = back + '<div class="card record-section"><h1 tabindex="-1">Project not found</h1><p>Open a project from the workspace to see its record.</p></div>';
    return;
  }

  const chapter = chapterById(project.chapter);
  const canRead = canReadChapterRecord(project);
  const availableTabs = Object.entries(recordTabs).filter(([key]) => key !== "activity" || canRead);
  const requestedTab = params.get("tab");
  const tab = availableTabs.some(([key]) => key === requestedTab) ? requestedTab : "overview";
  const tabs = availableTabs.map(([key, label]) =>
    '<a href="' + recordUrl(project.id, source, key) + '"' + (tab === key ? ' aria-current="page"' : "") + '>' + label + '</a>').join("");
  content.innerHTML = '<article class="record-page">' + back
    + '<header class="record-banner"><div class="record-banner-inner"><div class="record-kicker">' + projectTile(project) + '<span>Instawards · ' + escapeHTML(chapter.title) + '</span></div>'
    + '<h1 tabindex="-1">' + escapeHTML(project.name) + '</h1><div class="record-tags">' + pill(project.status) + '<span class="record-tag">' + escapeHTML(project.category) + '</span><span class="record-tag mono">' + project.id + '</span></div></div></header>'
    + '<nav class="record-tabs" aria-label="Project record">' + tabs + '</nav><div class="record-grid"><div class="record-panels">' + recordPanel(tab, project) + '</div>'
    + '<aside class="card record-sidebar" aria-label="Submission details"><h2>Submission details</h2><dl class="details"><div><dt>Chapter</dt><dd>' + escapeHTML(chapter.title) + '</dd></div><div><dt>Submitted</dt><dd>' + dateShort(project.date) + '</dd></div><div><dt>Chapter lead</dt><dd>' + escapeHTML(chapter.lead) + '</dd></div><div><dt>Status</dt><dd>' + statuses[project.status] + '</dd></div></dl>'
    + (canRead ? receiptButton({ project, kind: "intake" }, "Submission receipt") : "")
    + (canRecordAward(project)
      ? '<button type="button" class="button" data-action="record-award">Record confirmed SDF award</button>' : "")
    + '</aside></div></article>';
}

function renderCollection(kind) {
  const isVotes = kind === "votes";
  const referrals = all().filter(project => canReadChapterRecord(project) && ["referred", "funded"].includes(project.status));
  const referralDate = project => data.referrals[project.id]?.time || project.date;
  const periods = [...new Set([state.month, ...referrals.map(project => referralDate(project).slice(0, 7))])].sort().reverse();
  const period = state.referralMonth || state.month;
  const projects = isVotes ? all() : live ? referrals.filter(project => referralDate(project).startsWith(period)) : referrals;
  const periodControl = live && !isVotes ? '<label><span>Referral period</span><select id="referral-period">' + periods.map(month =>
    '<option value="' + month + '"' + (month === period ? " selected" : "") + '>' + monthName(month) + '</option>').join("") + '</select></label>' : "";
  const countedChapters = state.role === "head" ? allChapters() : [currentChapter()];
  const counts = countedChapters.map(chapter => ({ name: chapter.title, count: projects.filter(project => project.chapter === chapter.id).length }));
  content.innerHTML = heading(isVotes ? "Chapter votes" : live ? "Chapter referrals" : "Signed referrals",
    isVotes ? "Chapter leads can review projects from every chapter, cast an advisory vote, or recuse themselves." : "Review project selections recorded by the originating chapter.", periodControl)
    + (isVotes ? "" : '<div class="metrics referral-metrics">' + counts.map(chapter => metric(chapter.name, chapter.count, "pen")).join("") + '</div>')
    + (projects.length ? '<div class="list">' + projects.map(project => {
      const votes = projectVotes(project.id).map(([, vote]) => vote);
      const support = votes.filter(vote => vote === "Support").length;
      return '<article class="card">' + projectTile(project) + '<div><h3>' + escapeHTML(project.name) + '</h3><p>' + escapeHTML(chapterById(project.chapter).title) + ' · ' + (isVotes ? support + ' support · ' + votes.length + ' recorded' : statuses[project.status]) + '</p></div><button class="button" type="button" data-id="' + project.id + '">' + (isVotes ? "Review project" : "View referral") + '</button></article>';
    }).join("") + '</div>' : '<p class="card empty">No referrals have been recorded for this chapter.</p>');
}

function renderLeadAccess(invite) {
  if (!live) return '<div><p class="mono">' + escapeHTML(invite.discord) + ' · Access pending</p></div>';
  const status = {
    pending: data.leadDmConfigured ? "Discord DM queued" : "Discord bot setup needed",
    sent: "Discord DM sent",
    failed: invite.dmFailure === "bot_auth" ? "Discord bot sign-in failed" : "Discord DM could not be delivered",
  }[invite.dmStatus] || "Lead access granted";
  const chapter = escapeHTML(invite.chapter);
  const discord = escapeHTML(invite.discord);
  const label = invite.username ? "@" + escapeHTML(invite.username) : discord;
  const retry = invite.dmStatus === "failed" && data.leadDmConfigured
    ? '<form data-workspace-action="retry-invite-dm"><input type="hidden" name="chapter" value="' + chapter
      + '"><input type="hidden" name="discord" value="' + discord + '"><button class="button" type="submit">Retry DM</button></form>' : "";
  return '<div><p class="mono">' + label + ' · ' + status + '</p><div class="dialog-actions">'
    + (invite.dmStatus === "sent" ? "" : '<button type="button" class="button" data-action="copy-lead-signin">Copy sign-in link</button>')
    + retry + '<button type="button" class="button" data-action="revoke-lead" data-chapter="' + chapter
    + '" data-discord="' + discord + '" data-username="' + label + '">Revoke lead access</button></div></div>';
}

function renderLeadEmail(invite) {
  const expired = invite.expiresAt <= Date.now();
  let status = "Email queued";
  if (invite.status === "accepted") status = invite.hasAccount ? "Email accepted for delivery" : "Email accepted · awaiting sign-in";
  else if (expired) status = "Email invite expired";
  else if (invite.mode === "automatic" && invite.dmStatus === "sent") status = "Discord DM sent · email fallback available";
  else if (invite.status === "failed") status = "Email could not be sent";
  else if (!data.leadEmailReady) status = "Cloudflare email setup needed";
  else if (invite.mode === "automatic" && invite.dmStatus === "pending") status = "Waiting for Discord DM";
  const action = (name, label) => '<form data-workspace-action="' + name + '"><input type="hidden" name="invite" value="'
    + escapeHTML(invite.id) + '"><button type="submit" class="button">' + label + '</button></form>';
  const retry = !expired && invite.status === "failed" && data.leadEmailReady ? action("retry-invite-email", "Retry email") : "";
  const cancel = invite.status === "pending" || !invite.hasAccount ? action("cancel-invite-email", "Cancel email invite") : "";
  return '<div><p>@' + escapeHTML(invite.username) + ' · ' + escapeHTML(invite.email) + '</p><p>' + status + '</p>'
    + (retry || cancel ? '<div class="dialog-actions">' + retry + cancel + '</div>' : "") + '</div>';
}

function renderChapters() {
  const chapterActions = '<div class="dialog-actions">' + actionButton("Add chapter", "add-chapter", "plus", "gold")
    + actionButton("Add chapter lead", "invite", "plus") + '<a class="button" href="#apply">View chapter globe</a></div>';
  content.innerHTML = heading("Chapters & leads", "Add chapters by country and manage which Discord accounts can represent each one.", chapterActions)
    + '<div class="cards">' + allChapters().map(chapter => '<article class="card"><span class="tile ' + chapter.color + '">' + escapeHTML(chapter.initials) + '</span><h3>' + escapeHTML(chapter.title) + '</h3><p>'
    + escapeHTML([chapter.title === countryName(chapter.countryCode) ? "" : countryName(chapter.countryCode), chapter.city, chapter.lead].filter(Boolean).join(" · ")) + '</p>'
    + (chapter.discord ? '<p class="mono">@' + escapeHTML(chapter.discord) + '</p>' : "")
    + data.invites.filter(invite => invite.chapter === chapter.id).map(renderLeadAccess).join("")
    + (data.emailInvites || []).filter(invite => invite.chapter === chapter.id).map(renderLeadEmail).join("") + '</article>').join("") + '</div>';
}

function renderIntake() {
  const visible = state.role === "head" ? allChapters() : [currentChapter()];
  content.innerHTML = heading("Intake forms", "Each chapter has a shareable Instawards form. All submissions go to the central register.")
    + '<div class="cards">' + visible.map(chapter => '<article class="card"><span class="tile ' + chapter.color + '">' + icon("form") + '</span><h3>' + escapeHTML(data.forms[chapter.id]?.title || chapter.title + ' application') + '</h3><p>' + escapeHTML(chapter.lead) + ' · ' + escapeHTML(chapter.title) + '</p><div class="dialog-actions"><a class="button" href="' + chapterUrl(chapter) + '">Preview form</a><button type="button" class="button" data-action="copy-link" data-chapter="' + chapter.id + '">' + icon("copy") + 'Copy link</button>'
    + (state.role === "lead" ? '<button type="button" class="button" data-action="edit-form" data-chapter="' + chapter.id + '">Edit form</button>' : "")
    + '</div></article>').join("") + '</div>';
}

function auditEvents(projects = all()) {
  const byId = new Map(projects.map(project => [project.id, project]));
  const events = projects.map(project => ({ project, date: project.date, kind: "intake", label: "Submission received", symbol: "inbox" }));
  Object.entries(data.referrals).forEach(([id, referral]) => {
    const project = byId.get(id);
    if (project) events.push({ project, date: referral.time || project.date, kind: "referral", label: "Referral recorded", symbol: "pen" });
  });
  data.updates.forEach((update, index) => {
    const project = byId.get(update.id);
    if (project && update.status === "Submitted") events.push({ project, date: update.time || project.date, kind: "update", index, label: "Milestone update saved", symbol: "form" });
  });
  return events.sort((first, second) => second.date.localeCompare(first.date));
}

function receiptButton({ project, kind, index = 0 }, text = "View receipt") {
  return '<button type="button" class="button" data-action="receipt" data-project="' + project.id + '" data-kind="' + kind + '" data-index="' + index + '">' + icon("shield") + text + '</button>';
}

function renderAudit() {
  content.innerHTML = heading("Audit trail", "Review receipts for submissions, chapter referrals, and builder milestone updates.")
    + '<div class="list">' + auditEvents().map(event => '<article class="card"><span class="tile green">' + icon(event.symbol) + '</span><div><h3>' + event.label + '</h3><p>' + escapeHTML(event.project.name) + ' · ' + event.project.id + '</p></div>' + receiptButton(event) + '</article>').join("") + '</div>';
}

function publicBatchDirectory() {
  const batches = data.publicBatches || [];
  const entries = batches.map(({ month, projects }, index) => '<details class="card public-batch"' + (index === 0 ? ' open' : '')
    + '><summary><strong>' + monthName(month) + '</strong><span>' + projects.length + (projects.length === 1 ? ' project' : ' projects') + '</span></summary>'
    + '<ul class="record-list">' + projects.map(project => '<li><div><strong>' + escapeHTML(project.name) + '</strong><p>'
      + escapeHTML(project.chapter + ' · ' + project.category) + '</p></div><span class="pill '
      + (project.status === "funded" ? "referred" : "review") + '"><i></i>'
      + (project.status === "funded" ? "Funded" : "Chapter-selected") + '</span></li>').join("") + '</ul></details>').join("");
  return '<section class="landing-batches" aria-labelledby="public-batch-title"><h2 id="public-batch-title">Instawards batches</h2>'
    + '<p>See chapter selections and confirmed awards by selection month.</p>'
    + (entries || '<p class="card">Chapter selections will appear here as they’re recorded.</p>') + '</section>';
}

function renderWelcome() {
  content.innerHTML = '<div class="landing">'
    + hero("Build on Stellar with Instawards", "Work with your local chapter to turn a focused project into a 30-day Stellar sprint.", "STELLAR COMMUNITY FUND", '<a href="#apply" class="button dark">Find my chapter</a>')
    + '<div class="landing-paths"><section class="card"><span class="tile">' + icon("form") + '</span><h2>Apply through your chapter</h2><p>Find your chapter’s form and keep the receipt you get after applying.</p><a class="inline-link" href="' + rules + '" target="_blank" rel="noopener">Instawards rules</a></section>'
    + '<section class="card"><span class="tile lavender">' + discordMark + '</span><h2>Already funded?</h2><p>Use Discord to access your project and submit milestone updates.</p><a class="inline-link" href="#signin?as=builder">Open the builder portal</a></section></div>'
    + (live ? publicBatchDirectory() : "") + credit + '</div>';
}

function renderSignin() {
  const builderEntry = routeParams().get("as") === "builder";
  const title = builderEntry ? "Manage your funded project" : "Your Instawards workspace";
  const description = builderEntry
    ? "Save milestone drafts and share progress on your Stellar sprint."
    : "Review proposals, record chapter referrals, and track funded project milestones.";
  content.innerHTML = '<link rel="stylesheet" href="signin-ui.css"><section class="signin-split" aria-label="Instawards sign-in">'
    + '<div id="signin-panel" class="signin-panel"><p class="signin-status" role="status">Loading sign-in…</p></div>'
    + '<div class="signin-feature"><img class="signin-stellar" src="stellar-logo-white.png" alt="Stellar" width="93" height="23">'
    + '<div class="signin-feature-copy"><h2>' + title + '</h2><p>' + description + '</p></div>'
    + '<img class="signin-coin" src="xlm-coin.png" alt=""></div></section>';

  const panel = $("#signin-panel");
  if (live) {
    const params = routeParams();
    const returnTo = params.get("next") || (builderEntry ? "builder" : "");
    const start = '<a class="button signin-submit" href="/auth/discord/start" target="_top" data-discord-next="' + escapeHTML(returnTo) + '">' + discordMarkLight + 'Continue with Discord</a>';
    const message = params.has("error") ? '<p class="signin-status" role="alert">Discord sign-in did not complete. Try again.</p>' : "";
    const signedIn = session
      ? '<p class="signin-description">Signed in as ' + escapeHTML(session.displayName) + '.</p><div class="dialog-actions">'
        + '<a class="button gold" href="#workspace">Continue to workspace</a>' + actionButton("Sign out", "signout", "") + '</div>'
      : '<p class="signin-description">Use your Discord account to apply or open the workspace access assigned to you.</p>' + start;
    panel.innerHTML = '<div class="signin-form-content discord-live-signin"><span class="signin-provider">' + discordMark + '</span><h1 class="signin-title">Sign in with Discord</h1>'
      + message + signedIn + '</div>';
    return;
  }
  import("./signin-ui.js").then(({ mountSignIn }) => {
    if (panel.isConnected) {
      unmountSignin = mountSignIn(panel, {
        role: builderEntry ? "builder" : state.role,
        lead: state.lead,
        chapters: allChapters().map(chapter => ({ value: chapter.id, label: chapter.title })),
      });
    }
  }).catch(() => {
    if (panel.isConnected) panel.innerHTML = '<p class="signin-status" role="alert">The sign-in preview could not load. <a class="inline-link" href="#welcome">Return to Instawards</a> and try again.</p>';
  });
}

function renderChapterDirectory() {
  const chapters = allChapters();
  const byCountry = new Map();
  for (const chapter of chapters) {
    const code = chapter.countryCode;
    if (!byCountry.has(code)) byCountry.set(code, { code, label: countryName(code), chapters: [] });
    byCountry.get(code).chapters.push(chapter);
  }
  const countries = [...byCountry.values()].sort((left, right) => left.label.localeCompare(right.label, "en"));
  const count = chapters.length + (chapters.length === 1 ? " chapter in " : " chapters in ") + countries.length + (countries.length === 1 ? " country" : " countries");

  content.innerHTML = '<section class="chapter-discovery"><header class="page-heading"><h1>Find your chapter</h1>'
    + '<p>Drag the globe or search the directory to find your chapter’s Instawards form.</p></header>'
    + '<div class="chapter-finder"><div class="chapter-globe" aria-label="Chapter globe">'
    + '<canvas tabindex="0" aria-label="Interactive globe. Use the arrow keys to rotate.">Find any chapter in the directory.</canvas>'
    + '<div class="globe-pins"></div><div class="globe-meta"><span class="globe-key" aria-hidden="true"></span>' + count + '</div>'
    + '<p class="globe-status" role="status">Loading globe…</p><div class="globe-controls" role="group" aria-label="Rotate the globe" hidden>'
    + '<button type="button" data-globe-west aria-label="Rotate west">West</button><button type="button" data-globe-east aria-label="Rotate east">East</button>'
    + '<button type="button" data-globe-reset>Reset</button></div></div>'
    + '<section class="chapter-directory" aria-labelledby="chapter-directory-title"><div class="chapter-directory-heading"><h2 id="chapter-directory-title">Chapter directory</h2>'
    + '<label class="chapter-search">' + icon("search") + '<input type="search" aria-label="Search chapters" placeholder="Search country, chapter or city"></label></div>'
    + '<div class="chapter-groups">' + countries.map(({ code, label, chapters }) =>
      '<div class="chapter-group" data-country="' + code + '"><h3><button type="button" class="country-focus" aria-label="Show ' + escapeHTML(label) + ' on the globe" aria-pressed="false" disabled>'
      + escapeHTML(label) + '</button><span>' + chapters.length + (chapters.length === 1 ? ' chapter' : ' chapters') + '</span></h3><ul>'
      + chapters.map(chapter => '<li><a href="' + chapterUrl(chapter) + '"><span><strong>' + escapeHTML(chapter.title === label ? chapter.title + " chapter" : chapter.title)
      + '</strong>' + (chapter.city ? '<small>' + escapeHTML(chapter.city) + '</small>' : '') + '</span><span class="chapter-link-label">Apply</span></a></li>').join("") + '</ul></div>'
    ).join("") + '<p class="chapter-empty" role="status"' + (countries.length ? ' hidden>No chapters match your search.' : '>No chapters are accepting applications yet.') + '</p></div></section></div></section>';

  const stage = $(".chapter-globe");
  const search = $(".chapter-search input");
  const list = $(".chapter-groups");
  const groups = new Map([...list.querySelectorAll(".chapter-group")].map(group => [group.dataset.country, group]));
  let globe;
  let selected;

  function filter() {
    const query = foldText(search.value.trim());
    let hasMatches = false;
    for (const { code, label, chapters } of countries) {
      const group = groups.get(code);
      const countryMatches = foldText(label).includes(query);
      const items = [...group.querySelectorAll("li")];
      items.forEach((item, i) => {
        const { title, city } = chapters[i];
        item.hidden = !(countryMatches || foldText(title).includes(query) || foldText(city).includes(query));
      });
      group.hidden = items.every(item => item.hidden);
      hasMatches ||= !group.hidden;
    }
    list.querySelector(".chapter-empty").hidden = hasMatches;
  }

  function select(code, center) {
    groups.get(selected)?.querySelector("button").setAttribute("aria-pressed", "false");
    selected = code;
    const group = groups.get(code);
    group.querySelector("button").setAttribute("aria-pressed", "true");
    globe.select(code, center);
    if (center && matchMedia("(max-width: 760px)").matches) stage.scrollIntoView({ block: "nearest" });
    if (!center) {
      if (search.value) {
        search.value = "";
        filter();
      }
      group.querySelector("a").focus({ preventScroll: true });
      group.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  search.addEventListener("input", filter);
  loadChapterGlobe().then(({ mountChapterGlobe }) => {
    if (!stage.isConnected) return;
    globe = mountChapterGlobe(stage, countries, code => select(code, false));
    unmountGlobe = globe.destroy;
    stage.querySelector(".globe-status").hidden = true;
    stage.querySelector(".globe-controls").hidden = false;
    for (const [code, group] of groups) {
      const button = group.querySelector("button");
      button.disabled = false;
      button.addEventListener("click", () => select(code, true));
    }
  }).catch(() => {
    if (stage.isConnected) stage.querySelector(".globe-status").textContent = "Globe unavailable. Use the chapter directory to find a form.";
  });
}

const intakeTypes = { short_text: "Short text", long_text: "Long text", url: "Web link", dropdown: "Dropdown" };

function intakeAnswer({ type, value }) {
  if (type === "url" && /^https?:\/\//i.test(value)) {
    return '<a class="inline-link" href="' + escapeHTML(value) + '" target="_blank" rel="noreferrer">' + escapeHTML(value) + '</a>';
  }
  return escapeHTML(value || "No response");
}

function renderIntakeField(field) {
  const attributes = ' name="response-' + escapeHTML(field.id) + '"' + (field.required ? " required" : "");
  let input;
  if (field.type === "dropdown") {
    input = '<select' + attributes + '><option value="">Select an option</option>'
      + field.choices.map(choice => '<option>' + escapeHTML(choice) + '</option>').join("") + '</select>';
  } else if (field.type === "long_text") {
    input = '<textarea' + attributes + ' maxlength="1200"></textarea>';
  } else {
    input = '<input' + attributes + (field.type === "url" ? ' type="url" maxlength="300"' : ' maxlength="240"') + '>';
  }
  return '<label class="wide"><span>' + escapeHTML(field.title) + '</span>' + input + '</label>';
}

function renderApply() {
  const chapter = chapterById(routeParams().get("chapter"));
  if (!chapter) {
    renderChapterDirectory();
    return;
  }
  const form = data.forms[chapter.id];
  if (live && !session) {
    content.innerHTML = '<section class="entry-form card"><h1>' + escapeHTML(form?.title || chapter.title + " chapter application")
      + '</h1><p class="entry-intro">Sign in with Discord to submit your project to this chapter.</p>'
      + '<a class="button dark" href="#signin?' + new URLSearchParams({ next: chapterUrl(chapter).slice(1) }) + '">' + discordMarkLight + 'Sign in with Discord</a> '
      + '<a class="inline-link" href="#apply">Change chapter</a></section>';
    return;
  }
  const question = form?.question ? '<label class="wide"><span>' + escapeHTML(form.question) + '</span><textarea name="answer" maxlength="1200"></textarea></label>' : "";
  content.innerHTML = '<div class="application"><header class="page-heading"><p class="eyebrow">INSTAWARDS · ' + escapeHTML(chapter.title.toUpperCase()) + '</p><h1>' + escapeHTML(form?.title || chapter.title + " chapter application") + '</h1><p>' + escapeHTML(form?.instructions || "Describe what you can ship on Stellar in a 30-day sprint.") + '</p><a class="inline-link" href="#apply">Change chapter</a></header>'
    + '<section class="card"><form id="apply-form" class="form-grid"><input type="hidden" name="chapter" value="' + chapter.id + '">'
    + (live ? '<input type="hidden" name="formVersion" value="' + (form?.version || 0) + '">' : "")
    + '<label><span>Project name</span><input name="name" maxlength="80" required></label><label><span>Category</span><select name="category"><option>Payments</option><option>Infrastructure</option><option>Developer tools</option><option>Stablecoins</option><option>Wallets</option><option>Other</option></select></label>'
    + '<label class="wide"><span>Proposed sprint</span><textarea name="summary" maxlength="2000" required></textarea></label>' + question
    + (form?.fields || []).map(renderIntakeField).join("") + '<div class="wide">'
    + (live ? '<p class="form-note">If the chapter selects your project, its name, chapter, category, and status will appear in the public batch list.</p>' : "")
    + '<button class="button gold" type="submit">' + (live ? "Submit application" : "Submit demo application") + '</button></div></form></section>' + credit + '</div>';
}

const handoffLabel = status => status === "acknowledged" ? "Reviewer acknowledged" : "Ready for reviewer handoff";

function renderBuilder() {
  if (!state.builder) {
    if (live && session) {
      content.innerHTML = '<section class="entry-form card"><h1>Funded builder portal</h1><p class="entry-intro">There is no funded project assigned to this account yet.</p>'
        + '<a class="button" href="#account">Back to my account</a></section>';
      return;
    }
    content.innerHTML = '<section class="entry-form card"><h1>Funded builder portal</h1><p class="entry-intro">Sign in to access your funded project and prepare milestone updates.</p><a class="button dark" href="#signin?as=builder">' + discordMarkLight + 'Sign in with Discord</a></section>';
    return;
  }
  const funded = live ? data.projects.filter(project => project.status === "funded" && session.fundedProjectIds.includes(project.id)) : [get("IA-1043")];
  const project = funded.find(item => item.id === routeParams().get("project")) || funded[0];
  if (!project) {
    content.innerHTML = '<section class="entry-form card"><h1>Funded builder portal</h1><p class="entry-intro">There is no funded project assigned to this account yet.</p>'
      + actionButton("Sign out", "signout", "") + '</section>';
    return;
  }
  const update = data.updates.find(item => item.id === project.id && item.status === "Draft") || {};
  const sent = data.updates.filter(item => item.id === project.id && item.status === "Submitted");
  const picker = funded.length > 1 ? '<nav class="dialog-actions" aria-label="Funded projects">'
    + funded.map(item => '<a class="button" href="#builder?project=' + encodeURIComponent(item.id) + '">' + escapeHTML(item.name) + '</a>').join("") + '</nav>' : "";
  content.innerHTML = '<div class="application"><header class="page-heading"><p class="eyebrow">YOUR FUNDED PROJECT</p><h1>' + escapeHTML(project.name)
    + '</h1><p>' + (live ? "Save a draft or record a milestone update." : "Save a draft or record a demo milestone update for SDF review.") + '</p>' + picker + '</header>'
    + '<section class="card"><h2>Milestone update</h2><p class="form-note">' + (update.status ? "You have a saved draft." : "Add a summary and a link to your work.") + '</p><form id="update-form" class="form-grid"><input type="hidden" name="project" value="' + escapeHTML(project.id) + '"><label class="wide"><span>Milestone update</span><textarea name="milestone" maxlength="2500" required>' + escapeHTML(update.milestone || "") + '</textarea></label><label class="wide"><span>Demo or deliverable link</span><input type="url" name="demo" maxlength="300" value="' + escapeHTML(update.demo || "") + '"></label><div class="wide dialog-actions"><button name="intent" value="Draft" class="button" type="submit">Save draft</button><button name="intent" value="Submitted" class="button gold" type="submit">' + (live ? "Submit update" : "Submit demo update") + '</button></div></form>'
    + (sent.length ? '<div class="update-history"><h3>Submitted updates</h3><ul>' + sent.map(item => '<li>' + escapeHTML(item.milestone)
      + (item.delivery ? '<p>' + handoffLabel(item.delivery) + '</p>' : "") + '</li>').join("") + '</ul></div>' : "")
    + '</section>' + actionButton(live ? "Sign out" : "Sign out of demo", "signout", "") + '</div>';
}

function validReturn(next) {
  const view = next.split("?")[0];
  return view === "apply" || view === "builder" || (live && view === "receipt") || (state.staffSignedIn && canOpenStaffView(view));
}

function renderAccount() {
  if (!live || !session) {
    history.replaceState(null, "", "#signin");
    renderRoute("signin");
    return;
  }
  const links = (state.staffSignedIn ? '<a class="button gold" href="#submissions">Open staff workspace</a>' : "")
    + (state.builder ? '<a class="button gold" href="#builder">Open funded builder portal</a>' : "");
  content.innerHTML = '<section class="entry-form card"><h1>Your Discord account</h1><p class="entry-intro">Signed in as ' + escapeHTML(session.displayName)
    + '.</p><div class="dialog-actions">' + links + '<a class="button" href="#apply">Find your chapter</a>' + actionButton("Sign out", "signout", "") + '</div></section>';
}

const views = {
  submissions: renderSubmissions, referrals: () => renderCollection("referrals"), votes: () => renderCollection("votes"),
  chapters: renderChapters, intake: renderIntake, audit: renderAudit, record: renderRecord, ceremony: renderCeremony,
  welcome: renderWelcome, signin: renderSignin, apply: renderApply, builder: renderBuilder, account: renderAccount, receipt: renderReceiptPage
};

function render() {
  if (unmountGlobe) {
    unmountGlobe();
    unmountGlobe = undefined;
  }
  if (unmountSignin) {
    unmountSignin();
    unmountSignin = undefined;
  }
  const publicView = publicViews.includes(state.view);
  $(".shell").classList.toggle("entry-shell", publicView);
  $("#sidebar").hidden = publicView;
  $("#staff-topbar").hidden = publicView;
  $("#entry-topbar").hidden = !publicView;
  const sessionLink = $("#entry-session");
  sessionLink.href = live && state.staffSignedIn ? "#submissions" : state.builder ? "#builder" : session ? "#workspace" : "#signin";
  sessionLink.hidden = state.view === "signin";
  sessionLink.innerHTML = live && state.staffSignedIn ? "Workspace" : state.builder ? "My funded project" : session ? "My account" : discordMarkLight + "Sign in with Discord";
  $("#breadcrumb").textContent = titleByView[state.view];
  const viewingRecord = state.view === "record";
  const sidebarView = viewingRecord ? recordQueue(routeParams().get("from")) : state.view;
  document.querySelectorAll(".sidebar-link").forEach(link => {
    link.hidden = !canOpenStaffView(link.hash.slice(1));
    if (link.hash === "#" + sidebarView) link.setAttribute("aria-current", viewingRecord ? "location" : "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelectorAll(".nav-group").forEach(group => { group.hidden = !group.querySelector(".sidebar-link:not([hidden])"); });
  $("#profile-name").textContent = live ? session?.displayName || "" : state.role === "head" ? "Amara Cole" : currentChapter()?.lead || "";
  $("#profile-role").textContent = state.role === "head" ? "Head of chapters" : (currentChapter()?.title || "Chapter") + " chapter lead";
  $("#avatar").textContent = live ? session?.displayName.slice(0, 2).toUpperCase() || "" : state.role === "head" ? "AC" : currentChapter()?.initials || "";
  views[state.view]();
  renderInspector();
}

function route() {
  const requested = location.hash.slice(1);
  const desired = requested.split("?")[0];
  if (live && desired === "workspace") {
    const requestedNext = sessionStorage.getItem("instawards-discord-next") || "";
    sessionStorage.removeItem("instawards-discord-next");
    const next = !session ? "signin?error=retry" : validReturn(requestedNext)
      ? requestedNext : state.staffSignedIn ? "submissions" : state.builder ? "builder" : "account";
    history.replaceState(null, "", "#" + next);
    route();
    return;
  }
  const fallback = state.builder ? "builder" : state.staffSignedIn ? "submissions" : "welcome";
  if (desired && Object.hasOwn(views, desired) && !publicViews.includes(desired) && !state.staffSignedIn && !state.builder) {
    history.replaceState(null, "", "#signin?" + new URLSearchParams({ next: requested }));
    renderRoute("signin");
    return;
  }
  const next = canOpenView(desired) ? desired : fallback;
  if (desired && next !== desired) history.replaceState(null, "", "#" + next);
  renderRoute(next);
}

function renderRoute(next) {
  const previous = state.view;
  const wasOnTab = Boolean(document.activeElement?.closest(".record-tabs"));
  if (previous !== next) {
    state.selected = next === "submissions" ? periodProjects()[0]?.id : "";
    state.detailsOpen = false;
  }
  if (next === "record") state.selected = routeParams().get("project");
  state.view = next;
  toggleMenu(false);
  render();
  if (previous !== next) window.scrollTo(0, 0);
  if (next === "record" && previous !== next) {
    content.querySelector("h1")?.focus({ preventScroll: true });
  } else if (next === "record" && wasOnTab) {
    content.querySelector(".record-tabs [aria-current=page]")?.focus({ preventScroll: true });
  }
}

function toggleMenu(show) {
  const sidebar = $("#sidebar");
  const opener = $(".mobile-menu");
  const restoreFocus = !show && sidebar.classList.contains("is-visible") && sidebar.contains(document.activeElement);
  sidebar.classList.toggle("is-visible", show);
  $("#sidebar-backdrop").hidden = !show;
  $("#main").inert = show;
  opener.setAttribute("aria-expanded", String(show));
  if (show) sidebar.querySelector(".sidebar-close").focus();
  else if (restoreFocus) opener.focus();
}

let toastTimeout;
function notify(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 3200);
}

function showDialog(title, body) {
  $("#dialog-content").innerHTML = '<div class="dialog-heading"><h2 id="dialog-title">' + title + '</h2><button class="icon-button" type="button" data-action="close-dialog" aria-label="Close dialog">' + icon("x") + '</button></div>' + body;
  dialog.setAttribute("aria-labelledby", "dialog-title");
  if (!dialog.open) dialog.showModal();
}

async function copy(value) {
  try { await navigator.clipboard.writeText(value); notify("Copied to clipboard."); }
  catch { showDialog("Copy value", '<div class="dialog-body"><input aria-label="Copy this value" readonly value="' + escapeHTML(value) + '"></div>'); dialog.querySelector("input").select(); }
}

async function showAddChapter() {
  if (!canManageChapters()) return;
  try {
    ({ countryCenters: chapterCountries } = await loadChapterGlobe());
  } catch {
    if (canManageChapters()) notify("The country list could not load. Try again.");
    return;
  }
  if (!canManageChapters()) return;

  const options = Object.keys(chapterCountries).map(code => [code, countryName(code)])
    .sort(([, left], [, right]) => left.localeCompare(right, "en"))
    .map(([code, label]) => '<option value="' + code + '">' + escapeHTML(label) + '</option>').join("");
  showDialog("Add chapter", '<form id="chapter-form" class="dialog-body"><label><span>Country</span><select name="country" required><option value="">Select a country</option>' + options + '</select></label>'
    + '<label><span>Chapter name</span><input name="title" maxlength="80"><small>Leave blank to use the country name.</small></label>'
    + '<label><span>City (optional)</span><input name="city" maxlength="80"></label><div><button class="button gold" type="submit">Add chapter</button></div></form>');
}

function showProfile() {
  if (live) {
    if (!session) return;
    const chapters = session.chapterIds.map(chapterById).filter(Boolean);
    const selectChapter = state.role === "lead" && chapters.length > 1
      ? '<form id="active-chapter-form" class="dialog-body"><label><span>Active chapter lead assignment</span><select name="chapter">'
        + chapters.map(chapter => '<option value="' + chapter.id + '"' + (chapter.id === state.lead ? " selected" : "") + '>' + escapeHTML(chapter.title) + '</option>').join("")
        + '</select></label><button class="button gold" type="submit">Switch chapter</button></form>' : "";
    showDialog("Your Discord account", '<div class="dialog-body"><p>' + escapeHTML(session.displayName) + '</p>' + selectChapter
      + (state.builder ? '<a class="button" href="#builder" data-close-account>Funded builder portal</a>' : "") + actionButton("Sign out", "signout", "") + '</div>');
    return;
  }
  showDialog("Preview a workspace role", '<form id="role-form" class="dialog-body"><p>Try the head of chapters view or act as a chapter lead. Live workspace access would use Discord sign-in.</p><label><span>Demo role</span><select name="role"><option value="head"' + (state.role === "head" ? " selected" : "") + '>Head of chapters</option><option value="lead"' + (state.role === "lead" ? " selected" : "") + '>Chapter lead</option></select></label><label><span>Chapter for lead view</span><select name="lead">' + chapterOptions(state.lead) + '</select></label><div class="dialog-actions"><button class="button gold" type="submit">Switch demo role</button>' + actionButton("Sign out of demo", "signout", "") + '</div></form>');
}

const explorer = "https://stellar.expert/explorer/testnet";
const hashPattern = /^[a-f0-9]{64}$/;
const anchorStatuses = { pending: "Pending", submitted: "Awaiting confirmation", confirmed: "Confirmed", failed: "Failed" };

function receiptContent(receipt) {
  const tx = hashPattern.test(receipt.transactionHash) ? '<a class="inline-link" href="' + explorer + '/tx/' + receipt.transactionHash + '" target="_blank" rel="noopener">View Testnet transaction</a>' : "";
  return '<div><p>Receipt ID</p><code class="mono">' + escapeHTML(receipt.id) + '</code></div>'
    + '<div><p>SHA-256 commitment</p><code class="mono">' + escapeHTML(receipt.digest) + '</code></div>'
    + '<p>Stellar Testnet anchor <strong>' + escapeHTML(anchorStatuses[receipt.state] || "Pending") + '</strong></p>' + tx;
}

async function renderReceiptPage() {
  const id = routeParams().get("key") || "";
  const title = '<section class="entry-form card"><h1>Verify a receipt</h1>';
  if (!live || !hashPattern.test(id)) {
    content.innerHTML = title + '<p class="entry-intro">Open the receipt link provided with your submission.</p></section>';
    return;
  }
  if (!session) {
    const next = new URLSearchParams({ next: "receipt?key=" + id });
    content.innerHTML = title + '<p class="entry-intro">Sign in with Discord to view this receipt.</p><a class="button dark" href="#signin?' + next + '">' + discordMarkLight + 'Sign in with Discord</a></section>';
    return;
  }
  content.innerHTML = title + '<p class="entry-intro" role="status">Loading receipt…</p></section>';
  const panel = content.querySelector(".entry-form");
  try {
    const response = await fetch("/api/receipts/" + id, { cache: "no-store" });
    if (response.status === 404) {
      if (panel.isConnected) panel.innerHTML = '<h1>Receipt unavailable</h1><p>Check the link and the Discord account you used to sign in.</p>';
      return;
    }
    if (!response.ok) throw new Error("Could not load receipt");
    const receipt = await response.json();
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(receipt.payload));
    const recomputed = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
    if (panel.isConnected) panel.innerHTML = '<h1>Verify a receipt</h1><div class="dialog-body">'
      + receiptContent(receipt) + '<p>' + (recomputed === receipt.digest ? "The stored record matches this commitment." : "The stored record does not match this commitment.") + '</p></div>';
  } catch {
    if (panel.isConnected) panel.innerHTML = '<h1>Receipt unavailable</h1><p>Reload the page to try again.</p>';
  }
}

async function showReceipt(project, kind = "intake", index = 0) {
  if (!project) return;
  const referral = kind === "referral" ? data.referrals[project.id] : null;
  const update = kind === "update" ? data.updates[index] : null;
  const title = referral ? "Referral receipt" : update ? "Milestone update receipt" : "Submission receipt";
  const details = referral ? "Recorded by the " + escapeHTML(chapterById(project.chapter).title) + " chapter." : update ? "Recorded in the funded builder portal." : "Received " + dateShort(project.date) + " by the " + escapeHTML(chapterById(project.chapter).title) + " chapter.";
  if (live) {
    const receipt = data.receipts[project.id]?.[kind];
    const link = receipt ? '<a class="button" href="#receipt?key=' + escapeHTML(receipt.id) + '" data-close-account>Verify receipt</a>' : "";
    showDialog(title, '<div class="dialog-body"><strong>' + escapeHTML(project.name) + ' · ' + escapeHTML(project.id)
      + '</strong><p>' + details + '</p>' + (receipt ? receiptContent(receipt) : '<p>Saved in the workspace.</p>')
      + '<div class="dialog-actions">' + link + actionButton("Copy project ID", "copy-receipt", "copy") + '</div></div>');
    dialog.dataset.receipt = project.id;
    return;
  }
  let digest = "";
  if (globalThis.crypto?.subtle) {
    const record = referral || update || { name: project.name, chapter: project.chapter, category: project.category, summary: project.summary, date: project.date, question: project.question || "", answer: project.answer || "" };
    const payload = JSON.stringify({ kind, id: project.id, record });
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
    digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  }
  const digestLabel = kind === "intake" ? "Submission hash" : "Record hash";
  showDialog(title, '<div class="dialog-body"><strong>' + escapeHTML(project.name) + ' · ' + project.id + '</strong><p>' + details + '</p>' + (digest ? '<div><p>' + digestLabel + ' (SHA-256)</p><code class="mono">' + digest + '</code></div>' : "") + '<p>' + (live ? "Workspace record. The hash identifies the record contents." : "Stellar Testnet anchor preview. This receipt was created locally.") + '</p><div class="dialog-actions">' + actionButton("Copy project ID", "copy-receipt", "copy") + '</div></div>');
  dialog.dataset.receipt = project.id;
}

function intakeQuestionEditor(field) {
  const dropdown = field.type === "dropdown";
  const types = Object.entries(intakeTypes).map(([type, label]) => '<option value="' + type + '"'
    + (type === field.type ? ' selected' : '') + '>' + label + '</option>').join("");
  return '<fieldset class="intake-question" data-intake-question="' + escapeHTML(field.id) + '"><legend>Chapter question</legend>'
    + '<label><span>Question</span><input data-question-title type="text" maxlength="100" value="' + escapeHTML(field.title) + '" required></label>'
    + '<label><span>Answer type</span><select data-question-type>' + types + '</select></label>'
    + '<label class="intake-option-list"' + (dropdown ? '' : ' hidden') + '><span>Options</span>'
    + '<textarea data-question-options maxlength="810"' + (dropdown ? ' required' : ' disabled') + '>'
    + escapeHTML((field.choices || []).join("\n")) + '</textarea><small>Enter 2–10 options, one per line.</small></label>'
    + '<label class="intake-required"><input data-question-required type="checkbox"' + (field.required ? ' checked' : '') + '> Required answer</label>'
    + '<div class="dialog-actions"><button type="button" class="button" data-question-command="up">Move up</button>'
    + '<button type="button" class="button" data-question-command="down">Move down</button>'
    + '<button type="button" class="button" data-question-command="remove">Remove</button></div></fieldset>';
}

function editForm(chapter) {
  const existing = data.forms[chapter.id] || {};
  const fields = [...(existing.fields || [])];
  if (existing.question) fields.unshift({ id: "chapter_question", type: "long_text", title: existing.question, required: false });
  const title = escapeHTML(existing.title || chapter.title + " chapter application");
  const questions = live ? '<input type="hidden" name="previousVersion" value="' + (existing.version || 0) + '">'
    + '<div class="intake-question-list" data-intake-questions>' + fields.map(intakeQuestionEditor).join("") + '</div>'
    + '<div><button class="button" type="button" data-question-command="add">Add question</button></div>'
    : '<label><span>Chapter-specific question</span><input name="question" maxlength="100" value="' + escapeHTML(existing.question || "") + '"></label>';
  showDialog("Edit " + escapeHTML(chapter.title) + " intake form", '<form id="edit-form" class="dialog-body"><input type="hidden" name="chapter" value="'
    + escapeHTML(chapter.id) + '"><label><span>Form title</span><input name="title" maxlength="90" required value="' + title + '"></label>'
    + '<label><span>Instructions</span><textarea name="instructions" maxlength="300">' + escapeHTML(existing.instructions || "") + '</textarea></label>'
    + questions + '<div><button class="button gold" type="submit">Save form</button></div></form>');
  if (!live) return;

  const editor = dialog.querySelector("#edit-form");
  const list = editor.querySelector("[data-intake-questions]");
  const add = editor.querySelector('[data-question-command="add"]');
  function refreshQuestionButtons() {
    add.disabled = list.children.length >= 8;
    for (const row of list.children) {
      row.querySelector('[data-question-command="up"]').disabled = row === list.firstElementChild;
      row.querySelector('[data-question-command="down"]').disabled = row === list.lastElementChild;
    }
  }
  refreshQuestionButtons();
  editor.addEventListener("click", event => {
    const command = event.target.closest("[data-question-command]")?.dataset.questionCommand;
    if (!command) return;
    if (command === "add" && list.children.length < 8) {
      list.insertAdjacentHTML("beforeend", intakeQuestionEditor({ id: "q_" + crypto.randomUUID(), type: "short_text", title: "", required: false }));
      list.lastElementChild.querySelector("[data-question-title]").focus();
    }
    const row = event.target.closest("[data-intake-question]");
    if (command === "remove") row.remove();
    if (command === "up" && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
    if (command === "down" && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
    refreshQuestionButtons();
    if (command === "remove") add.focus();
  });
  editor.addEventListener("change", event => {
    if (!event.target.matches("[data-question-type]")) return;
    const dropdown = event.target.value === "dropdown";
    const options = event.target.closest("[data-intake-question]").querySelector("[data-question-options]");
    options.closest("label").hidden = !dropdown;
    options.disabled = !dropdown;
    options.required = dropdown;
  });
}

function editFormFields(form) {
  return Array.from(form.querySelectorAll("[data-intake-question]"), row => {
    const type = row.querySelector("[data-question-type]").value;
    const field = {
      id: row.dataset.intakeQuestion, type, title: row.querySelector("[data-question-title]").value.trim(),
      required: row.querySelector("[data-question-required]").checked,
    };
    if (type === "dropdown") field.choices = row.querySelector("[data-question-options]").value.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    return field;
  });
}

async function zkJson(url, options) {
  const response = await fetch(url, { cache: "no-store", ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The ZK ballot request could not complete.");
  return result;
}

async function zkRoundAction(project, action, fields = {}) {
  return zkJson("/api/zk/round", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project: project.id, action, ...fields }),
  });
}

async function renderCeremony() {
  content.innerHTML = heading("Groth16 setup ceremony", "Prepare the keys for encrypted chapter voting.")
    + '<section class="card ceremony-panel" aria-live="polite"><p>Loading ceremony…</p></section>';
  const panel = content.querySelector(".ceremony-panel");
  const assets = "/zk-ceremony/";
  try {
    const [records, manifest] = await Promise.all([zkJson("/api/zk/ceremony"), zkJson(assets + "manifest.json")]);
    if (!panel.isConnected) return;
    const initial = records.current === "coordinator";
    const date = timestamp => escapeHTML(new Date(timestamp).toLocaleString());
    const recent = records.rounds.map(round => '<li><span>' + escapeHTML(round.organizer) + ' · ' + date(round.startedAt)
      + '</span><code>' + escapeHTML(round.id) + '</code></li>').join("");
    const circuits = manifest.circuits.map(circuit => {
      const checkpoint = initial ? circuit.checkpoint : circuit.starter;
      const hash = initial ? circuit.sha256.checkpoint : circuit.sha256.starter;
      const title = circuit.name === "ballot" ? "Ballot proof" : "Trustee decryption share";
      return '<section class="card"><h3>' + title + '</h3><p>Checkpoint SHA-256</p><code>' + escapeHTML(hash) + '</code>'
        + '<div class="dialog-actions"><a class="button" download href="' + assets + escapeHTML(checkpoint) + '">Download checkpoint</a>'
        + '<a class="button" download href="' + assets + escapeHTML(circuit.circuit) + '">Download circuit</a></div></section>';
    }).join("");
    panel.innerHTML = '<h2>' + (initial ? "Coordinator round" : "Current round") + '</h2><p>'
      + (initial ? 'One coordinator contribution verified on each circuit. Independent contributions are pending.'
        : 'Fresh checkpoint files are ready for independent contributors.') + '</p><p>Round ' + escapeHTML(records.current)
      + '</p><div class="dialog-actions"><button class="button gold" type="button" data-ceremony-restart>Start new ceremony</button>'
      + '<a class="button" href="' + assets + 'manifest.json" download>Download verification manifest</a>'
      + '<a class="button" href="' + escapeHTML(manifest.phase1.url) + '" target="_blank" rel="noreferrer">Powers of Tau</a></div><p role="status"></p>'
      + '<div class="cards">' + circuits + '</div><p>Run your contribution on your own device and share the resulting checkpoint with the coordinator. Keep your random input private.</p>'
      + '<a class="inline-link" href="https://github.com/iden3/snarkjs#16-contribute-to-the-phase-2-ceremony" target="_blank" rel="noreferrer">Contribution and verification instructions</a>'
      + '<h3>Ceremony history</h3><ul class="record-list">' + recent + '<li><span>Coordinator · ' + date(manifest.preparedAt)
      + '</span><code>coordinator</code></li></ul>';
    panel.querySelector("[data-ceremony-restart]").addEventListener("click", async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await zkJson("/api/zk/ceremony", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ previous: records.current }) });
        if (panel.isConnected) await renderCeremony();
      } catch (error) {
        panel.querySelector('[role="status"]').textContent = error.message;
        button.disabled = false;
      }
    });
  } catch (error) {
    if (panel.isConnected) panel.querySelector("p").textContent = error.message;
  }
}

async function showZkRound(project) {
  if (!live || !data.zkConfigured || !project) return;
  showDialog("Encrypted chapter ballot", '<div class="dialog-body"><p role="status">Loading ballot…</p></div>');
  const panel = dialog.querySelector(".dialog-body");
  const ballotStatus = message => {
    const feedback = panel.querySelector("[role=status]");
    if (feedback && panel.isConnected) feedback.textContent = message;
  };
  const chainAction = async (button, action, fields) => {
    button.disabled = true;
    try {
      const result = await zkRoundAction(project, action, fields);
      if (!panel.isConnected) return;
      if (result.confirmed) return showZkRound(project);
      ballotStatus("Transaction submitted. Refresh the ballot after confirmation.");
    } catch (error) {
      ballotStatus(error.message);
    } finally {
      button.disabled = false;
    }
  };
  const proofForm = (action, title) => '<details><summary>' + title + '</summary><form data-zk-proof="' + action + '">'
    + '<label><span>Trustee proof JSON</span><textarea name="proof" maxlength="1600" rows="3" required></textarea></label>'
    + '<button type="submit" class="button">Submit proof to Stellar</button></form></details>';
  const bindChainActions = () => {
    panel.querySelectorAll("[data-zk-chain-action]").forEach(button => button.addEventListener("click", () =>
      chainAction(button, button.dataset.zkChainAction)));
    panel.querySelector("[data-zk-proof]")?.addEventListener("submit", event => {
      event.preventDefault();
      const form = event.currentTarget;
      try {
        const { trustee, proof, partial } = JSON.parse(new FormData(form).get("proof"));
        if (![1, 2].includes(trustee) || typeof proof !== "string") throw new Error();
        void chainAction(form.querySelector("button"), form.dataset.zkProof, { trustee, proof, partial });
      } catch {
        ballotStatus("Paste the trustee's exported public proof JSON.");
      }
    });
  };
  const cancellationForm = '<form data-zk-cancel><label><span>Cancellation reason</span>'
    + '<input name="reason" maxlength="300" required></label><button type="submit" class="button">Record cancellation</button></form>';
  const bindCancellation = () => panel.querySelector("[data-zk-cancel]")?.addEventListener("submit", async event => {
    event.preventDefault();
    const reason = new FormData(event.target).get("reason");
    try {
      await zkRoundAction(project, "record-cancellation", { reason });
      await reloadWorkspace();
      await showZkRound(project);
    } catch (error) { ballotStatus(error.message); }
  });
  try {
    const data = await zkJson("/api/zk/round?" + new URLSearchParams({ project: project.id }));
    if (!panel.isConnected || !dialog.open) return;
    const { round, custody, canManage, canOperate, enrolled, contract, lastCancellation } = data;
    const canVote = session.roles.includes("lead");
    const singleOperator = custody === "single-operator";
    const projectName = "<strong>" + escapeHTML(project.name) + "</strong>"
      + (singleOperator ? '<p class="zk-custody">' + custodyNotice + '</p>' : "");
    if (!round) {
      panel.innerHTML = projectName + (lastCancellation ? '<p>Previous ballot canceled. ' + escapeHTML(lastCancellation) + '</p>' : "")
        + (canManage ? '<form id="zk-schedule-form" class="dialog-body">'
        + '<label><span>Opens (local time)</span><input name="opens" type="datetime-local" required></label>'
        + '<label><span>Closes (local time)</span><input name="closes" type="datetime-local" required></label>'
        + '<div><button type="submit" class="button gold">Start enrollment</button></div></form>'
        : '<p>Private voting has not been scheduled for this project.</p>') + '<p role="status"></p>';
      panel.querySelector("form")?.addEventListener("submit", async event => {
        event.preventDefault();
        const fields = new FormData(event.target);
        const seconds = field => Math.floor(new Date(fields.get(field)).getTime() / 1000);
        try {
          await zkRoundAction(project, "create", { opensAt: seconds("opens"), closesAt: seconds("closes") });
          await showZkRound(project);
        } catch (error) { ballotStatus(error.message); }
      });
      return;
    }

    if (round.state === "enrollment") {
      panel.innerHTML = projectName + '<p>' + round.enrolledCount + ' eligible leads enrolled. The ballot opens '
        + escapeHTML(new Date(round.opensAt * 1000).toLocaleString()) + '.</p>'
        + (canVote ? '<form data-zk-enrollment>' + (singleOperator ? '<label><input type="checkbox" name="custody" required> I understand who can decrypt individual ballots.</label>' : "")
          + '<button type="submit" class="button gold" data-zk-enroll>'
          + (enrolled ? "Verify my credential" : "Register on this device") + '</button></form>' : "")
        + (canManage ? '<div><button type="button" class="button" data-zk-freeze>Freeze voter list</button></div>' + cancellationForm : "")
        + '<p role="status"></p>';
      bindCancellation();
      panel.querySelector("[data-zk-enrollment]")?.addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector("[data-zk-enroll]");
        button.disabled = true;
        try {
          const { createCredential } = await import("./zk-ballot-client.js");
          const result = await zkRoundAction(project, "enroll", {
            commitment: createCredential(round.id), custodyAcknowledged: new FormData(form).has("custody"),
          });
          ballotStatus(result.message + " Use this device when you vote.");
        } catch (error) { ballotStatus(error.message); button.disabled = false; }
      });
      panel.querySelector("[data-zk-freeze]")?.addEventListener("click", async () => {
        try {
          await zkRoundAction(project, "freeze");
          await reloadWorkspace();
          await showZkRound(project);
        } catch (error) { ballotStatus(error.message); }
      });
      return;
    }

    const chain = await zkJson("/api/zk/chain?" + new URLSearchParams({ round: round.id }), { credentials: "omit" });
    if (!panel.isConnected || !dialog.open) return;
    if (chain.awaitingChain) {
      const expired = Math.floor(Date.now() / 1000) >= round.closesAt;
      panel.innerHTML = projectName + '<p>Voter list frozen. The ballot opens on Stellar after both trustee proofs are registered.</p>'
        + (canOperate && !expired ? proofForm("activate-trustee", "Register a trustee proof")
          + '<button type="button" class="button gold" data-zk-chain-action="open-on-chain">Open ballot on Stellar</button>' : "")
        + (canManage ? '<div><button type="button" class="button" data-zk-copy>Copy on-chain setup</button></div>'
          + (expired ? cancellationForm : "") : "") + '<p role="status"></p>';
      panel.querySelector("[data-zk-copy]")?.addEventListener("click", () => copy(JSON.stringify({
        contract, project: round.id, root: round.root, opensAt: round.opensAt, closesAt: round.closesAt,
        intakeDigest: round.intakeDigest, versionNonce: round.versionNonce,
      }, null, 2)));
      bindChainActions();
      bindCancellation();
      return;
    }

    const ballot = chain.ballot;
    const tally = Array.isArray(ballot.tally) ? ballot.tally[0] : ballot.tally;
    if (tally) {
      panel.innerHTML = projectName + '<p>Verified Testnet tally</p><ul><li>Support ' + Number(tally.support)
        + '</li><li>Needs more review ' + Number(tally.review) + '</li><li>Recuse ' + Number(tally.recuse) + '</li></ul>'
        + '<a class="button" href="https://lab.stellar.org/r/testnet/contract/' + escapeHTML(contract)
        + '" target="_blank" rel="noreferrer">View ballot contract</a>';
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    if (ballot.cancelled || !canVote || !enrolled || now < round.opensAt || now >= round.closesAt) {
      const state = ballot.cancelled ? "This ballot was canceled." : now >= round.closesAt
        ? (ballot.count < 5 ? "Voting closed with fewer than five ballots. The tally will stay private."
          : "Voting closed. The tallied result is awaiting verification.") : now < round.opensAt
          ? "Voting is scheduled." : "Voting is open for registered chapter leads.";
      const closed = now >= round.closesAt;
      const shares = Number(Boolean(ballot.share1?.length)) + Number(Boolean(ballot.share2?.length));
      const tallyControls = closed && ballot.count >= 5
        ? '<p>' + shares + ' of 2 trustee shares published.</p>'
          + (shares < 2 ? '<button type="button" class="button" data-zk-aggregate>Copy aggregate for trustees</button>'
            + proofForm("publish-share", "Publish an aggregate trustee share")
            : '<button type="button" class="button gold" data-zk-chain-action="finalize-on-chain">Finalize tally on Stellar</button>')
        : "";
      panel.innerHTML = projectName + '<p>' + state + '</p>'
        + (canOperate && !ballot.cancelled ? tallyControls
          + (shares === 0 ? '<button type="button" class="button" data-zk-chain-action="cancel-on-chain">Cancel ballot on Stellar</button>' : "") : "")
        + (canManage && ballot.cancelled ? cancellationForm : "") + '<p role="status"></p>';
      panel.querySelector("[data-zk-aggregate]")?.addEventListener("click", () =>
        copy(JSON.stringify({ contract, round: round.id, aggregateR: ballot.aggregate.r }, null, 2)));
      bindChainActions();
      bindCancellation();
      return;
    }
    panel.innerHTML = projectName + '<form id="zk-vote-form" class="dialog-body"><label><span>Your encrypted ballot</span>'
      + '<select name="choice" required><option value="">Select a choice</option><option value="0">Support</option>'
      + '<option value="1">Needs more review</option><option value="2">Recuse</option></select></label>'
      + '<div><button type="submit" class="button gold">Prove and submit</button></div></form><p role="status"></p>';
    panel.querySelector("form").addEventListener("submit", async event => {
      event.preventDefault();
      const button = event.target.querySelector("button");
      button.disabled = true;
      try {
        const { votePrivately } = await import("./zk-ballot-client.js");
        const result = await votePrivately(round, chain, Number(new FormData(event.target).get("choice")), ballotStatus);
        panel.innerHTML = projectName + '<p>' + (result.confirmed ? "Encrypted ballot confirmed." : "Encrypted ballot submitted. Confirmation is pending.")
          + '</p><a class="button" href="' + explorer + '/tx/' + escapeHTML(result.transaction)
          + '" target="_blank" rel="noreferrer">View ballot transaction</a>';
      } catch (error) {
        ballotStatus(error.message);
        button.disabled = false;
      }
    });
  } catch (error) {
    ballotStatus(error.message);
  }
}

function showVote(project) {
  if (live && data.zkConfigured) {
    void showZkRound(project);
    return;
  }
  if (usesZkBallot(project.id)) {
    showDialog("Private chapter ballot", '<div class="dialog-body"><p>Encrypted voting is paused.</p></div>');
    return;
  }
  showAdvisoryVote(project);
}

function showAdvisoryVote(project) {
  if (!project || state.role !== "lead") return;
  const options = ["Support", "Needs more review", "Recuse"];
  const current = live ? data.ownVotes[project.id] : data.votes[project.id]?.[state.lead];
  showDialog("Vote on " + escapeHTML(project.name), '<form id="vote-form" class="dialog-body"><p>Voting as the ' + escapeHTML(currentChapter().title) + ' chapter. Choose recusal if you have a conflict of interest.</p><label><span>Advisory vote</span><select name="vote">' + options.map(value => '<option' + (value === current ? " selected" : "") + '>' + value + '</option>').join("") + '</select></label><div><button class="button gold" type="submit">Record chapter vote</button></div></form>');
}

function showReferral(project) {
  if (!project || state.role !== "lead" || project.chapter !== state.lead || ["funded", "referred"].includes(project.status)) return;
  showDialog(live ? "Record chapter referral" : "Sign chapter referral", '<form id="referral-form" class="dialog-body"><p>' + escapeHTML(project.name) + ' · ' + escapeHTML(currentChapter().title) + ' chapter</p><label><span>Why are you referring this project?</span><textarea name="reason" maxlength="1500" required></textarea></label>'
    + (live ? '<p>The project will be listed in this month’s public batch as chapter-selected.</p>' : "")
    + '<div><button class="button gold" type="submit">' + (live ? "Record referral" : "Record demo referral") + '</button></div></form>');
}

const actions = {
  "add-chapter": showAddChapter,
  "record-award": () => {
    const project = get(state.selected);
    if (!canRecordAward(project)) return;
    showDialog("Record confirmed SDF award", '<form id="activate-award-form" class="dialog-body"><p>Use this after you have verified SDF’s funding decision for '
      + escapeHTML(project.name) + '.</p><input name="project" type="hidden" value="' + escapeHTML(project.id)
      + '"><label><span>SDF decision reference</span><input name="reference" maxlength="240" required></label>'
      + '<div><button type="submit" class="button gold">Record and activate builder access</button></div></form>');
  },
  "acknowledge-handoff": control => {
    if (!live || !session?.roles.includes("head")) return;
    showDialog("Record reviewer acknowledgment", '<form id="acknowledge-handoff-form" class="dialog-body"><input name="update" type="hidden" value="'
      + escapeHTML(control.dataset.update) + '"><label><span>Reviewer acknowledgment reference</span><input name="reference" maxlength="240" required></label>'
      + '<div><button type="submit" class="button gold">Record acknowledgment</button></div></form>');
  },
  "revoke-lead": control => {
    if (!live || !canManageChapters()) return;
    const chapter = chapterById(control.dataset.chapter);
    if (!chapter) return;
    showDialog("Revoke chapter lead access", '<form id="revoke-lead-form" class="dialog-body"><p>Remove chapter access for Discord account '
      + escapeHTML(control.dataset.username || control.dataset.discord) + ' in ' + escapeHTML(chapter.title) + '?</p><input name="chapter" type="hidden" value="'
      + escapeHTML(chapter.id) + '"><input name="discord" type="hidden" value="' + escapeHTML(control.dataset.discord)
      + '"><button type="submit" class="button gold">Revoke lead access</button></form>');
  },
  menu: () => toggleMenu(!$("#sidebar").classList.contains("is-visible")),
  "close-menu": () => toggleMenu(false),
  profile: showProfile,
  help: () => showDialog("About Instawards Workspace", '<div class="dialog-body"><p>' + (live ? "Independent Instawards pilot. Chapter referrals are recorded here. SDF makes final funding decisions." : "Interactive design prototype with fictional records. Demo changes persist in this browser. Sign-in, chapter forms, referral signing, and on-chain receipts are simulated.") + '</p><a class="inline-link" href="' + rules + '" target="_blank" rel="noopener">Read the official Instawards rules</a>' + credit + '</div>'),
  "close-dialog": () => dialog.close(),
  "close-inspector": () => { state.selected = ""; state.detailsOpen = false; renderRows(); renderInspector(); },
  "copy-link": control => copy(location.href.split("#")[0] + "#apply?chapter=" + control.dataset.chapter),
  "copy-lead-signin": () => copy(new URL("/#signin", location.origin).href),
  "copy-receipt": () => copy(dialog.dataset.receipt),
  "edit-form": control => { if (state.role === "lead" && control.dataset.chapter === state.lead) editForm(currentChapter()); },
  signout: async () => {
    if (live) {
      try {
        const response = await fetch("/auth/signout", { method: "POST" });
        if (!response.ok) throw new Error("sign-out failed");
        location.replace("/#welcome");
        location.reload();
      } catch {
        notify("Sign-out could not complete. Try again.");
      }
      return;
    }
    state.staffSignedIn = false;
    state.builder = false;
    if (dialog.open) dialog.close();
    location.hash = "welcome";
  },
  receipt: control => {
    const project = get(control.dataset.project || state.selected);
    if (project && canReadChapterRecord(project)) showReceipt(project, control.dataset.kind, Number(control.dataset.index || 0));
  },
  sign: () => showReferral(get(state.selected)),
  vote: () => showVote(get(state.selected)),
  "zk-round": () => void showZkRound(get(state.selected)),
  invite: () => {
    if (!canManageChapters()) return;
    const account = live
      ? '<label><span>Discord username</span><input name="username" placeholder="@chapter_lead" autocapitalize="none" spellcheck="false" maxlength="33" required></label>'
        + '<label><span>Email address</span><input name="email" type="email" autocomplete="off" maxlength="254">'
        + (!data.leadEmailReady ? '<small>Email invitations are queued until Cloudflare Email Sending is configured.</small>' : '') + '</label>'
        + '<label><span>Send invite</span><select name="delivery"><option value="automatic">Discord first, email if needed</option>'
        + '<option value="email">Email only</option><option value="both">Discord and email</option></select></label>'
      : '<label><span>Discord user ID</span><input name="discord" inputmode="numeric" pattern="[0-9]{17,20}" maxlength="20" required></label>';
    showDialog("Add chapter lead", '<form id="invite-form" class="dialog-body"><label><span>Chapter</span><select name="chapter">'
      + chapterOptions() + '</select></label>' + account + '<div><button class="button gold" type="submit">'
      + (live ? "Save chapter lead access" : "Save demo access") + '</button></div></form>');
    const form = dialog.querySelector("#invite-form");
    form.elements.delivery?.addEventListener("change", () => { form.elements.email.required = form.elements.delivery.value !== "automatic"; });
  }
};

document.addEventListener("click", event => {
  const discord = event.target.closest("[data-discord-next]");
  if (discord) sessionStorage.setItem("instawards-discord-next", discord.dataset.discordNext);
  if (event.target.closest("[data-close-account]")) dialog.close();
  const control = event.target.closest("[data-action]");
  if (control) { actions[control.dataset.action]?.(control); return; }
  const filter = event.target.closest("[data-filter]");
  if (filter) {
    state.filter = filter.dataset.filter;
    content.querySelectorAll("[data-filter]").forEach(tab => tab.setAttribute("aria-pressed", String(tab === filter)));
    renderRows();
    return;
  }
  const row = event.target.closest("[data-id]");
  if (row) { openProject(row.dataset.id); return; }
  if (event.target.closest("#sidebar a")) toggleMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || dialog.open) return;
  if ($("#sidebar").classList.contains("is-visible")) toggleMenu(false);
  else if (state.detailsOpen && matchMedia("(max-width: 980px)").matches) actions["close-inspector"]();
});
document.addEventListener("input", event => {
  if (event.target.id === "search") { state.search = event.target.value; renderRows(); }
});
document.addEventListener("change", event => {
  if (event.target.id === "signin-role") $("#signin-chapter").hidden = event.target.value !== "lead";
  if (event.target.id === "referral-period") {
    state.referralMonth = event.target.value;
    render();
    $("#referral-period").focus();
    return;
  }
  if (event.target.id !== "period") return;
  state.month = event.target.value;
  state.selected = periodProjects()[0]?.id;
  state.detailsOpen = false;
  render();
  $("#period").focus();
});

function application(fields) {
  const chapter = fields.get("chapter");
  const name = fields.get("name").trim();
  const summary = fields.get("summary").trim();
  if (!chapterById(chapter) || !name || !summary) return notify("Enter a project name and sprint description.");
  const id = "IA-" + crypto.randomUUID().slice(0, 8).toUpperCase();
  const date = new Date().toISOString().split("T")[0];
  const form = data.forms[chapter];
  const project = { id, chapter, name, summary, date, status: "received", category: fields.get("category"), initials: name.slice(0, 2).toUpperCase(), color: "blue", question: form?.question || "", answer: fields.get("answer")?.trim() || "" };
  data.projects.unshift(project);
  save();
  state.month = date.slice(0, 7);
  $("#apply-form").reset();
  void showReceipt(project);
}

document.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  if (live) {
    if (form.id === "active-chapter-form" && session?.chapterIds.includes(fields.get("chapter"))) {
      state.lead = fields.get("chapter");
      dialog.close();
      render();
    } else if (["chapter-form", "invite-form", "revoke-lead-form", "retry-invite-dm", "retry-invite-email", "cancel-invite-email", "edit-form", "apply-form", "vote-form", "referral-form", "activate-award-form", "acknowledge-handoff-form", "update-form"].includes(form.dataset.workspaceAction || form.id)) {
      void submitWorkspace(form, fields, event.submitter);
    }
    return;
  }
  const project = get(state.selected);
  let message = "";
  switch (form.id) {
    case "chapter-form": {
      if (!canManageChapters()) return;
      const countryCode = fields.get("country");
      if (!chapterCountries || !Object.hasOwn(chapterCountries, countryCode)) {
        notify("Choose a country for the chapter.");
        return;
      }
      const title = fields.get("title").trim() || countryName(countryCode);
      const city = fields.get("city").trim();
      if (allChapters().some(chapter => chapter.countryCode === countryCode && chapter.title.toLowerCase() === title.toLowerCase())) {
        notify("A chapter with that name already exists in this country.");
        return;
      }
      const slug = foldText(title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
      const baseId = [countryCode.toLowerCase(), slug].filter(Boolean).join("-");
      const id = chapterById(baseId) ? baseId + "-" + crypto.randomUUID().slice(0, 8) : baseId;
      data.chapters.push({ id, countryCode, title, city, lead: "Lead unassigned", initials: countryCode, color: "lavender" });
      message = "Chapter added to the globe.";
      break;
    }
    case "signin-form": {
      const role = fields.get("role");
      state.builder = role === "builder";
      state.staffSignedIn = Object.hasOwn(staffViews, role);
      if (state.builder) {
        location.hash = "builder";
      } else if (state.staffSignedIn) {
        const requested = routeParams().get("next") || "";
        state.role = role;
        state.lead = chapterById(fields.get("lead"))?.id || state.lead;
        location.hash = canOpenStaffView(requested.split("?")[0]) ? requested : "submissions";
      }
      return;
    }
    case "apply-form":
      application(fields);
      return;
    case "role-form":
      state.role = fields.get("role");
      state.lead = fields.get("lead");
      if (state.view !== "record") state.selected = state.view === "submissions" ? periodProjects()[0]?.id : "";
      state.detailsOpen = false;
      message = "Switched workspace role.";
      break;
    case "update-form": {
      if (!state.builder) return;
      const milestone = fields.get("milestone").trim();
      if (!milestone) { notify("Enter a milestone update."); return; }
      const status = event.submitter?.value === "Submitted" ? "Submitted" : "Draft";
      data.updates = [{ id: "IA-1043", milestone, status, demo: fields.get("demo").trim(), time: new Date().toISOString() }, ...data.updates.filter(item => item.id !== "IA-1043" || item.status !== "Draft")];
      message = status === "Draft" ? "Milestone draft saved." : "Demo milestone update submitted.";
      break;
    }
    case "edit-form":
      if (state.role !== "lead" || state.lead !== fields.get("chapter")) return;
      if (!fields.get("title").trim()) { notify("Enter a form title."); return; }
      data.forms[state.lead] = { title: fields.get("title").trim(), instructions: fields.get("instructions").trim(), question: fields.get("question").trim() };
      message = "Chapter form saved.";
      break;
    case "invite-form":
      if (state.role !== "head") return;
      if (data.invites.some(item => item.chapter === fields.get("chapter") && item.discord === fields.get("discord"))) { notify("That account is already on this chapter’s list."); return; }
      data.invites.push({ chapter: fields.get("chapter"), discord: fields.get("discord") });
      message = "Demo access saved.";
      break;
    case "vote-form":
      if (!project || state.role !== "lead") return;
      data.votes[project.id] ||= {};
      data.votes[project.id][state.lead] = fields.get("vote");
      message = "Chapter vote recorded.";
      break;
    case "referral-form": {
      if (!project || state.role !== "lead" || project.chapter !== state.lead || ["referred", "funded"].includes(project.status)) return;
      const reason = fields.get("reason").trim();
      if (!reason) { notify("Enter the reason for your referral."); return; }
      if (data.projects.includes(project)) {
        project.status = "referred";
      } else {
        const index = sample.findIndex(item => item.id === project.id);
        sample.splice(index, 1, { ...project, status: "referred" });
      }
      data.referrals[project.id] = { reason, chapter: state.lead, time: new Date().toISOString() };
      message = "Demo referral recorded.";
      break;
    }
    default:
      return;
  }
  save();
  if (dialog.open) dialog.close();
  if (form.id === "role-form") route();
  else render();
  notify(message);
});

Object.keys(data.referrals).forEach(id => {
  const project = sample.find(item => item.id === id);
  if (project) project.status = "referred";
});
document.querySelectorAll("[data-icon]").forEach(node => { node.innerHTML = icon(node.dataset.icon); });
window.addEventListener("hashchange", route);
matchMedia("(max-width: 720px)").addEventListener("change", event => {
  if (!event.matches) toggleMenu(false);
});
async function reloadWorkspace() {
  const response = await fetch("/api/workspace", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load workspace");
  Object.assign(data, await response.json());
}

async function submitWorkspace(form, fields, submitter) {
  if (form.dataset.saving) return;
  form.dataset.saving = "true";
  form.setAttribute("aria-busy", "true");
  const payload = { ...Object.fromEntries(fields), action: form.dataset.workspaceAction || form.id };
  if (form.id === "edit-form") {
    payload.previousVersion = Number(payload.previousVersion);
    payload.fields = editFormFields(form);
  }
  if (["vote-form", "referral-form"].includes(form.id)) {
    payload.project = state.selected;
    payload.chapter = state.lead;
  }
  if (form.id === "update-form") payload.status = submitter?.value;
  const updateStorageKey = payload.status === "Submitted" && form.id === "update-form" ? "instawards-update:" + payload.project : null;
  if (updateStorageKey) {
    payload.submissionKey = sessionStorage.getItem(updateStorageKey) || crypto.randomUUID();
    sessionStorage.setItem(updateStorageKey, payload.submissionKey);
  }
  const submissionStorageKey = "instawards-apply:" + payload.chapter;
  if (form.id === "apply-form") {
    payload.submissionKey = sessionStorage.getItem(submissionStorageKey) || crypto.randomUUID();
    sessionStorage.setItem(submissionStorageKey, payload.submissionKey);
    payload.responses = Object.create(null);
    for (const field of data.forms[payload.chapter]?.fields || []) {
      const key = "response-" + field.id;
      payload.responses[field.id] = payload[key];
      delete payload[key];
    }
  }
  try {
    const response = await fetch("/api/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      notify(result.error);
      if (response.status === 401) void initializeWorkspace();
      return;
    }
    if (form.id === "apply-form") {
      sessionStorage.removeItem(submissionStorageKey);
      data.receipts[result.project.id] = { intake: result.receipt };
      form.reset();
      void showReceipt(result.project);
      return;
    }
    if (updateStorageKey) sessionStorage.removeItem(updateStorageKey);
    try { await reloadWorkspace(); }
    catch { notify("Saved. Reload the page to see the latest changes."); return; }
    if (dialog.open) dialog.close();
    render();
    notify(result.message);
  } catch {
    notify("The workspace could not save your changes. Try again.");
  } finally {
    delete form.dataset.saving;
    form.removeAttribute("aria-busy");
  }
}

async function initializeWorkspace() {
  try {
    const response = await fetch("/api/session", { cache: "no-store" });
    if (!response.ok && response.status !== 401) throw new Error("Could not load session");
    session = response.ok ? await response.json() : null;
    await reloadWorkspace();
    state.lead = session?.chapterIds.find(id => chapterById(id)) || "";
    state.role = session?.roles.includes("head") || !state.lead ? "head" : "lead";
    state.staffSignedIn = Boolean(session?.roles.includes("head") || state.lead);
    state.builder = Boolean(session?.roles.includes("builder"));
    state.month = new Date().toISOString().slice(0, 7);
    route();
  } catch {
    session = null;
    state.staffSignedIn = false;
    state.builder = false;
    content.innerHTML = '<section class="entry-form card"><h1>Workspace unavailable</h1><p class="entry-intro">Please reload the page to try again.</p></section>';
  }
}

if (live) void initializeWorkspace();
else route();
