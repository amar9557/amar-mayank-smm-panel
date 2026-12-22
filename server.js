require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const ExcelJS = require("exceljs");
const nodemailer = require("nodemailer");

// SMMFree provider API configuration. Keep the API key only in the server-side .env file.
const SMMFREE_API_URL = "https://smmfree.com/api/v2";
const SMMFREE_API_KEY = String(process.env.SMMFREE_API_KEY || "").trim();

async function smmfreeRequest(params = {}) {
  if (!SMMFREE_API_KEY) {
    throw new Error("SMMFREE_API_KEY is missing in the server .env file.");
  }

  const body = new URLSearchParams({
    key: SMMFREE_API_KEY,
    ...params
  });

  const response = await fetch(SMMFREE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  if (!response.ok) {
    throw new Error("SMMFree API returned HTTP " + response.status);
  }

  const data = await response.json();

  if (data && data.error) {
    throw new Error(String(data.error));
  }

  return data;
}


const app = express();
const PORT = Number(process.env.PORT || 3000);

const ADMIN_EMAIL = String(
  process.env.ADMIN_EMAIL || "amarsinghk225@gmail.com"
).trim().toLowerCase();

// Gmail SMTP payment decision notifications. Keep the App Password in Render environment variables.
const MAIL_USER = String(process.env.SMTP_USER || "ajeetkumar639502@gmail.com").trim();
const MAIL_FROM = String(process.env.MAIL_FROM || MAIL_USER).trim();
const mailTransporter = process.env.SMTP_PASS
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT || 465),
      secure: String(process.env.SMTP_SECURE || "true").toLowerCase() === "true",
      auth: { user: MAIL_USER, pass: process.env.SMTP_PASS }
    })
  : null;

async function sendPaymentDecisionEmail(request, decision, walletBalance) {
  if (!mailTransporter) {
    return { sent: false, reason: "SMTP_PASS is not configured in Render." };
  }
  const approved = decision === "approve";
  const status = approved ? "APPROVED" : "REJECTED";
  const subject = "Your Add Funds payment has been " + status + " - Amar & Mayank SMM Panel";
  const lines = [
    "Hello " + (request.customerName || "Customer") + ",",
    "",
    "Your Add Funds payment request has been " + status + ".",
    "Amount: INR " + Number(request.amount || 0).toFixed(2),
    "UTR / Transaction reference: " + request.utr,
    "Request ID: " + request.id,
    approved ? "Updated wallet balance: INR " + Number(walletBalance || 0).toFixed(2) : "If you believe this is an error, please contact the panel administrator.",
    "",
    "Amar & Mayank SMM Panel"
  ];
  await mailTransporter.sendMail({
    from: MAIL_FROM,
    to: request.customerEmail,
    subject,
    text: lines.join("\\n")
  });
  return { sent: true };
}

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  (process.env.NODE_ENV === "production"
    ? ""
    : "local-testing-only-change-this-secret");

if (!SESSION_SECRET) {
  throw new Error("SESSION_SECRET environment variable is required.");
}

const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(
    DB_FILE,
    JSON.stringify({ users: [], orders: [], fundRequests: [], walletTransactions: [] }, null, 2)
  );
}

function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { users: [], orders: [], fundRequests: [], walletTransactions: [] };
  }
}

function writeDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function safeUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Please log in first." });
  }

  const db = readDB();
  const user = db.users.find(u => u.id === req.session.userId);

  if (!user) {
    return res.status(401).json({
      error: "Session expired. Please log in again."
    });
  }

  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access only." });
  }
  next();
}

function makeId(prefix) {
  return prefix + "_" + Date.now().toString(36) + "_" +
    Math.random().toString(36).slice(2, 8);
}

// Security and middleware
app.set("trust proxy", 1);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "100kb" }));

app.use(session({
  name: "social.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: "auto",
    maxAge: 1000 * 60 * 60 * 8
  }
}));

// Homepage and static website files
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use(express.static(path.join(__dirname, "public")));

// Services: legitimate promotion and community-management packages.
const services = [
  { id: "youtube-subscribers", platform: "YouTube", name: "YouTube Subscribers", description: "Genuine audience-discovery campaign only; no bots, purchased accounts or guaranteed subscriber counts. Pricing will be enabled after provider verification.", category: "Subscribers", quantity: 200, price: null, available: false },
  { id: "youtube-views", platform: "YouTube", name: "YouTube Views", description: "Content discovery campaign for eligible public videos. Results are not guaranteed.", category: "Views", quantity: 200, price: 20 },
  { id: "youtube-likes", platform: "YouTube", name: "YouTube Likes", description: "Audience engagement campaign; no bots or automated likes.", category: "Likes", quantity: 200, price: 30 },
  { id: "youtube-comments", platform: "YouTube", name: "YouTube Comments", description: "Authentic community conversation and comment-management support.", category: "Comments", quantity: 200, price: 100 },
  { id: "youtube-shares", platform: "YouTube", name: "YouTube Shares", description: "Content-sharing promotion to help reach relevant audiences.", category: "Shares", quantity: 200, price: 40 },
  { id: "youtube-booster", platform: "YouTube", name: "YouTube Booster", description: "Content promotion planning and campaign support; no guaranteed metrics.", category: "Campaigns", quantity: 200, price: 150 },
  { id: "instagram-followers", platform: "Instagram", name: "Instagram Followers", description: "Audience discovery campaign. No fake or automated followers.", category: "Followers", quantity: 200, price: 60 },
  { id: "instagram-views", platform: "Instagram", name: "Instagram Views", description: "Promotional reach campaign for eligible public content.", category: "Views", quantity: 200, price: 10 },
  { id: "instagram-likes", platform: "Instagram", name: "Instagram Likes", description: "Audience engagement campaign; no bots or automated likes.", category: "Likes", quantity: 200, price: 30 },
  { id: "instagram-comments", platform: "Instagram", name: "Instagram Comments", description: "Authentic community conversation and comment-management support.", category: "Comments", quantity: 200, price: 100 },
  { id: "instagram-shares", platform: "Instagram", name: "Instagram Shares", description: "Content-sharing promotion to relevant audiences.", category: "Shares", quantity: 200, price: 40 },
  { id: "instagram-booster", platform: "Instagram", name: "Instagram Booster", description: "Profile and content promotion planning with campaign support.", category: "Campaigns", quantity: 200, price: 150 },
  { id: "facebook-followers", platform: "Facebook", name: "Facebook Followers", description: "Page discovery and audience-growth promotion.", category: "Followers", quantity: 200, price: 50 },
  { id: "facebook-views", platform: "Facebook", name: "Facebook Views", description: "Promotional reach campaign for eligible public content.", category: "Views", quantity: 200, price: 10 },
  { id: "facebook-likes", platform: "Facebook", name: "Facebook Likes", description: "Audience engagement campaign; no bots or automated likes.", category: "Likes", quantity: 200, price: 30 },
  { id: "facebook-comments", platform: "Facebook", name: "Facebook Comments", description: "Authentic community conversation and comment-management support.", category: "Comments", quantity: 200, price: 100 },
  { id: "facebook-shares", platform: "Facebook", name: "Facebook Shares", description: "Content-sharing promotion to relevant audiences.", category: "Shares", quantity: 200, price: 40 },
  { id: "facebook-booster", platform: "Facebook", name: "Facebook Booster", description: "Page and content promotion planning with campaign support.", category: "Campaigns", quantity: 200, price: 150 },
  { id: "snapchat-subscribers", platform: "Snapchat", name: "Snapchat Subscribers", description: "Public profile discovery and audience-growth campaign. No fake accounts.", category: "Subscribers", quantity: 200, price: 60 },
  { id: "snapchat-story-views", platform: "Snapchat", name: "Snapchat Story Views", description: "Story content promotion for eligible public profiles; results are not guaranteed.", category: "Views", quantity: 200, price: 20 },
  { id: "snapchat-spotlight-views", platform: "Snapchat", name: "Snapchat Spotlight Views", description: "Spotlight content discovery campaign for eligible public content.", category: "Views", quantity: 200, price: 20 },
  { id: "snapchat-spotlight-favorites", platform: "Snapchat", name: "Snapchat Spotlight Favorites", description: "Authentic audience engagement campaign; no bots or automated activity.", category: "Favorites", quantity: 200, price: 30 },
  { id: "snapchat-comments", platform: "Snapchat", name: "Snapchat Comment Support", description: "Community conversation and comment-management support where the feature is available.", category: "Comments", quantity: 200, price: 100 },
  { id: "snapchat-shares", platform: "Snapchat", name: "Snapchat Shares", description: "Spotlight content-sharing promotion to relevant audiences.", category: "Shares", quantity: 200, price: 40 },
  { id: "snapchat-booster", platform: "Snapchat", name: "Snapchat Booster", description: "Public profile and Spotlight promotion planning with campaign support.", category: "Campaigns", quantity: 200, price: 150 }
];

// API configuration
app.get("/api/config", (req, res) => {
  res.json({
    adminEmail: ADMIN_EMAIL,
    paymentMode: "preference-only",
    paymentMethods: ["upi", "card"],
    services
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session.userId) {
    return res.json({ user: null });
  }

  const db = readDB();
  const user = db.users.find(u => u.id === req.session.userId);

  if (!user) return res.json({ user: null });

  res.json({ user: safeUser(user) });
});

// Registration
app.post("/api/register", async (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (name.length < 2 || name.length > 70) {
    return res.status(400).json({
      error: "Enter a name between 2 and 70 characters."
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      error: "Enter a valid email address."
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      error: "Password must be at least 8 characters."
    });
  }

  const db = readDB();

  if (db.users.some(u => u.email === email)) {
    return res.status(409).json({
      error: "An account with this email already exists."
    });
  }

  const user = {
    id: makeId("usr"),
    name,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    role: email === ADMIN_EMAIL ? "admin" : "customer",
    walletBalance: 0,
    createdAt: new Date().toISOString()
  };

  db.users.push(user);
  writeDB(db);

  req.session.userId = user.id;
  res.status(201).json({ user: safeUser(user) });
});

// Admin password reset: requires a private token configured in the hosting environment.
app.post("/api/admin/reset-password", async (req, res) => {
  const resetToken = String(process.env.ADMIN_RESET_TOKEN || "");
  const suppliedToken = String(req.body.resetToken || "");
  const newPassword = String(req.body.newPassword || "");

  if (!resetToken || Buffer.byteLength(suppliedToken) !== Buffer.byteLength(resetToken) ||
      !crypto.timingSafeEqual(Buffer.from(suppliedToken), Buffer.from(resetToken))) {
    return res.status(403).json({ error: "Reset authorization failed." });
  }

  if (newPassword.length < 14 || !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword) ||
      !/[^A-Za-z0-9]/.test(newPassword)) {
    return res.status(400).json({
      error: "Password must be 14+ characters and include uppercase, lowercase, number and symbol."
    });
  }

  const db = readDB();
  const admin = db.users.find(u => u.email === ADMIN_EMAIL && u.role === "admin");
  if (!admin) {
    return res.status(404).json({
      error: "Admin account not found. Register using the configured ADMIN_EMAIL first."
    });
  }

  admin.passwordHash = await bcrypt.hash(newPassword, 12);
  writeDB(db);
  res.json({ ok: true, message: "Admin password updated. Log in with the new password." });
});

// Login
app.post("/api/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  const db = readDB();
  const user = db.users.find(u => u.email === email);

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({
      error: "Email or password is incorrect."
    });
  }

  req.session.userId = user.id;
  res.json({ user: safeUser(user) });
});

// Logout
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

// Customer dashboard
app.get("/api/dashboard", requireAuth, (req, res) => {
  const db = readDB();

  const orders = db.orders
    .filter(o => o.userId === req.user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  res.json({
    user: safeUser(req.user),
    orders,
    walletBalance: Number(req.user.walletBalance || 0),
    fundRequests: (db.fundRequests || []).filter(r => r.userId === req.user.id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),
    services
  });
});

// Quick order
app.post("/api/quick-order", (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const targetUrl = String(req.body.targetUrl || "").trim();

  const service = services.find(s => s.id === req.body.serviceId);
  const quantity = Number(req.body.quantity);

  if (name.length < 2 || name.length > 70) {
    return res.status(400).json({
      error: "Enter your name (2–70 characters)."
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({
      error: "Enter a valid email address."
    });
  }

  if (!service) {
    return res.status(400).json({ error: "Choose a valid service." });
  }

  if (
    !Number.isInteger(quantity) ||
    quantity < 200 ||
    quantity > 10000 ||
    quantity % 200 !== 0
  ) {
    return res.status(400).json({
      error: "Quantity must be 200–10,000 in steps of 200."
    });
  }

  let parsed;

  try {
    parsed = new URL(targetUrl);
  } catch {
    return res.status(400).json({
      error: "Enter a valid public post, video or page URL."
    });
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    return res.status(400).json({
      error: "Only http/https URLs are accepted."
    });
  }

  const paymentMethod = String(
    req.body.paymentMethod || ""
  ).toLowerCase();

  if (!["upi", "card"].includes(paymentMethod)) {
    return res.status(400).json({
      error: "Choose UPI or card as your preferred payment method."
    });
  }

  const amount = (quantity / 200) * service.price;
  const db = readDB();

  const order = {
    id: makeId("ord"),
    userId: null,
    customerName: name,
    customerEmail: email,
    targetUrl,
    serviceId: service.id,
    serviceName: service.name,
    quantity,
    amount,
    paymentMethod,
    paymentStatus: "not-paid",
    status: "demo-pending",
    createdAt: new Date().toISOString()
  };

  db.orders.push(order);
  writeDB(db);

  res.status(201).json({
    order,
    message: "Order request saved with your preferred payment method. No payment was collected; gateway setup is still required."
  });
});

// Logged-in customer orders
app.post("/api/orders", requireAuth, (req, res) => {
  const service = services.find(s => s.id === req.body.serviceId);

  if (!service) {
    return res.status(400).json({ error: "Choose a valid service." });
  }

  const quantity = Number(req.body.quantity);

  if (
    !Number.isInteger(quantity) ||
    quantity < 200 ||
    quantity > 10000 ||
    quantity % 200 !== 0
  ) {
    return res.status(400).json({
      error: "Choose a quantity in multiples of 200 (minimum 200, maximum 10,000)."
    });
  }

  const amount = (quantity / 200) * service.price;
  const db = readDB();

  const order = {
    id: makeId("ord"),
    userId: req.user.id,
    serviceId: service.id,
    serviceName: service.name,
    quantity,
    amount,
    paymentMethod: "not-selected",
    paymentStatus: "not-paid",
    status: "demo-pending",
    createdAt: new Date().toISOString()
  };

  db.orders.push(order);
  writeDB(db);

  res.status(201).json({
    order,
    message: "Demo order created. No payment or real service delivery occurred."
  });
});


// Wallet: customer creates a UPI QR fund request. Funds are credited only after admin approval.
app.post("/api/wallet/add-funds", requireAuth, (req, res) => {
  const amount = Number(req.body.amount);
  const utr = String(req.body.utr || "").trim().replace(/\\s+/g, "");
  if (!Number.isFinite(amount) || amount < 100 || amount > 50000 || Math.round(amount * 100) !== amount * 100) {
    return res.status(400).json({ error: "Add Funds amount must be between ₹100 and ₹50,000." });
  }
  if (!/^[A-Za-z0-9-]{8,40}$/.test(utr)) {
    return res.status(400).json({ error: "Enter a valid UTR / transaction reference (8–40 characters)." });
  }
  const db = readDB();
  db.fundRequests = db.fundRequests || [];
  db.walletTransactions = db.walletTransactions || [];
  const duplicate = db.fundRequests.some(r => String(r.utr).toLowerCase() === utr.toLowerCase());
  if (duplicate) return res.status(409).json({ error: "This UTR has already been submitted." });
  const request = {
    id: makeId("fund"),
    userId: req.user.id,
    customerName: req.user.name,
    customerEmail: req.user.email,
    amount,
    paymentMethod: "upi-qr",
    utr,
    status: "pending",
    createdAt: new Date().toISOString(),
    reviewedAt: null,
    reviewedBy: null
  };
  db.fundRequests.push(request);
  writeDB(db);
  res.status(201).json({ request, message: "Add Funds request submitted. Wallet will be credited after admin verifies the UPI payment." });
});

app.patch("/api/admin/fund-requests/:id", requireAuth, requireAdmin, (req, res) => {
  const decision = String(req.body.decision || "");
  const remarks = String(req.body.remarks || "").slice(0, 250);
  if (!["approve", "reject"].includes(decision)) {
    return res.status(400).json({ error: "Choose approve or reject." });
  }
  const db = readDB();
  db.fundRequests = db.fundRequests || [];
  db.walletTransactions = db.walletTransactions || [];
  const request = db.fundRequests.find(r => r.id === req.params.id);
  if (!request) return res.status(404).json({ error: "Fund request not found." });
  if (request.status !== "pending") return res.status(409).json({ error: "This request has already been reviewed." });
  const user = db.users.find(u => u.id === request.userId);
  if (!user) return res.status(404).json({ error: "Customer account not found." });
  request.status = decision === "approve" ? "approved" : "rejected";
  request.remarks = remarks;
  request.reviewedAt = new Date().toISOString();
  request.reviewedBy = req.user.email;
  if (decision === "approve") {
    user.walletBalance = Number(user.walletBalance || 0) + Number(request.amount);
    db.walletTransactions.push({
      id: makeId("txn"), userId: user.id, fundRequestId: request.id,
      type: "credit", amount: Number(request.amount), description: "UPI QR fund request approved",
      createdAt: request.reviewedAt
    });
  }
  writeDB(db);
  let emailNotification = { sent: false, reason: "Email notification not attempted." };
  try {
    emailNotification = await sendPaymentDecisionEmail(
      request,
      decision,
      Number(user.walletBalance || 0)
    );
  } catch (error) {
    console.error("Payment decision email failed:", error.message);
    emailNotification = { sent: false, reason: "Email could not be sent; payment decision was saved." };
  }
  res.json({ request, walletBalance: Number(user.walletBalance || 0), emailNotification });
});

// Download payment and wallet ledger as Excel-compatible CSV.

app.get("/api/admin/payments.xlsx", requireAuth, requireAdmin, async (req, res) => {
  try {
    const db = readDB();
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Amar & Mayank SMM Panel";
    workbook.created = new Date();
    const payments = workbook.addWorksheet("Payment Verification");
    payments.columns = [
      { header: "Request ID", key: "id", width: 25 },
      { header: "Submitted At", key: "createdAt", width: 24 },
      { header: "Customer Name", key: "customerName", width: 24 },
      { header: "Customer Email", key: "customerEmail", width: 30 },
      { header: "Amount (INR)", key: "amount", width: 16 },
      { header: "Payment Method", key: "paymentMethod", width: 18 },
      { header: "UTR / Transaction ID", key: "utr", width: 25 },
      { header: "Verification Status", key: "status", width: 20 },
      { header: "Reviewed At", key: "reviewedAt", width: 24 },
      { header: "Reviewed By", key: "reviewedBy", width: 30 },
      { header: "Admin Remarks", key: "remarks", width: 36 }
    ];
    payments.addRows((db.fundRequests || []).map(r => ({
      id: r.id, createdAt: r.createdAt, customerName: r.customerName,
      customerEmail: r.customerEmail, amount: Number(r.amount || 0),
      paymentMethod: r.paymentMethod, utr: r.utr, status: r.status,
      reviewedAt: r.reviewedAt || "", reviewedBy: r.reviewedBy || "",
      remarks: r.remarks || ""
    })));
    payments.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    payments.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF24345B" } };
    payments.views = [{ state: "frozen", ySplit: 1 }];
    payments.autoFilter = { from: "A1", to: "K1" };
    payments.getColumn("amount").numFmt = '"₹"#,##0.00';
    payments.eachRow((row, number) => { if (number > 1) row.alignment = { vertical: "middle" }; });

    const ledger = workbook.addWorksheet("Wallet Ledger");
    ledger.columns = [
      { header: "Transaction ID", key: "id", width: 25 },
      { header: "Date", key: "createdAt", width: 24 },
      { header: "Customer Account ID", key: "userId", width: 28 },
      { header: "Fund Request ID", key: "fundRequestId", width: 25 },
      { header: "Type", key: "type", width: 14 },
      { header: "Amount (INR)", key: "amount", width: 16 },
      { header: "Description", key: "description", width: 38 }
    ];
    ledger.addRows((db.walletTransactions || []).map(t => ({
      id: t.id, createdAt: t.createdAt, userId: t.userId,
      fundRequestId: t.fundRequestId, type: t.type,
      amount: Number(t.amount || 0), description: t.description
    })));
    ledger.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ledger.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF24345B" } };
    ledger.views = [{ state: "frozen", ySplit: 1 }];
    ledger.autoFilter = { from: "A1", to: "G1" };
    ledger.getColumn("amount").numFmt = '"₹"#,##0.00';

    const guide = workbook.addWorksheet("How to Verify");
    guide.addRows([
      ["AMAR & MAYANK — PAYMENT VERIFICATION"],
      ["1. Match customer amount and UTR with the actual credit in your bank / UPI app."],
      ["2. Do not approve from screenshot or spreadsheet alone; verify the transaction in your account."],
      ["3. Approve or reject the request inside the website Admin Dashboard."],
      ["4. This workbook is a report only; editing it does not change website payment status or wallet balance."],
      ["5. Wallet funds are credited only after an admin approves a pending request."]
    ]);
    guide.getRow(1).font = { bold: true, size: 14 };
    guide.getColumn(1).width = 115;
    guide.getColumn(1).alignment = { wrapText: true, vertical: "top" };
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="amar-mayank-payment-verification.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    res.status(500).json({ error: "Could not generate payment workbook." });
  }
});

app.get("/api/admin/payments.csv", requireAuth, requireAdmin, (req, res) => {
  const db = readDB();
  const rows = [["Request ID","Date","Customer Name","Customer Email","Amount INR","Payment Method","UTR","Status","Reviewed At","Reviewed By","Admin Remarks"]];
  for (const r of (db.fundRequests || [])) rows.push([r.id,r.createdAt,r.customerName,r.customerEmail,r.amount,r.paymentMethod,r.utr,r.status,r.reviewedAt || "",r.reviewedBy || "",r.remarks || ""]);
  const csv = "\\uFEFF" + rows.map(row => row.map(v => '"' + String(v ?? "").replace(/"/g,'""') + '"').join(",")).join("\\r\\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="amar-mayank-payment-records.csv"');
  res.send(csv);
});

// Admin-only SMMFree connection test. This does not place an order or spend wallet funds.
app.get("/api/admin/smmfree-test", requireAuth, requireAdmin, async (req, res) => {
  try {
    const providerServices = await smmfreeRequest({ action: "services" });
    res.json({
      success: true,
      message: "SMMFree API connected.",
      totalServices: Array.isArray(providerServices) ? providerServices.length : null,
      services: providerServices
    });
  } catch (error) {
    res.status(502).json({
      success: false,
      error: error.message
    });
  }
});

// Admin dashboard
app.get("/api/admin/overview", requireAuth, requireAdmin, (req, res) => {
  const db = readDB();

  res.json({
    stats: {
      customers: db.users.filter(u => u.role !== "admin").length,
      activeDemo: 0,
      orders: db.orders.length,
      demoRevenue: 0
    },
    users: db.users.map(safeUser),
    orders: db.orders.slice().reverse(),
    fundRequests: (db.fundRequests || []).slice().reverse()
  });
});

// Admin order status update
app.patch("/api/admin/orders/:id", requireAuth, requireAdmin, (req, res) => {
  const allowed = [
    "demo-pending",
    "in-progress",
    "completed",
    "cancelled"
  ];

  if (!allowed.includes(req.body.status)) {
    return res.status(400).json({ error: "Invalid order status." });
  }

  const db = readDB();
  const order = db.orders.find(o => o.id === req.params.id);

  if (!order) {
    return res.status(404).json({ error: "Order not found." });
  }

  order.status = req.body.status;
  writeDB(db);

  res.json({ order });
});

// Unknown API route
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found." });
});

// Start server
app.listen(PORT, () => {
  console.log(`Social Media Platform running at http://localhost:${PORT}`);
});
