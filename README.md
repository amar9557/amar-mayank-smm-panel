# Socially — Social Media Services Platform (Free Testing Build)

A local Node.js starter project for testing the website before adding PhonePe.

## Requirements
- Node.js 18 or newer
- VS Code (recommended)
- Internet connection for Google Fonts only; the app itself runs locally

## Run locally
1. Extract the ZIP.
2. Open the extracted `social-media-platform` folder in VS Code.
3. Open Terminal → New Terminal.
4. Run:
   ```bash
   npm install
   ```
5. Copy `.env.example` to a new file named `.env`.
6. You can keep the default admin email, but change `SESSION_SECRET` to a long random value.
7. Run:
   ```bash
   npm start
   ```
8. Open `http://localhost:3000`.

## Admin account
Register using `amarsinghk225@gmail.com`. The first registration for this email becomes the admin account. Choose a strong password. Admin role is assigned by the server, not by a browser field.

If this email was registered already in the local data file, delete `data/db.json` and restart the server to reset the local demo data. This deletes all local test accounts and orders.

## Test a customer account
1. Register with a different email.
2. Open the dashboard and choose one of the per-1,000 service packages.
3. Click **Create test order**.
4. Log out and log in as the admin to see the platform overview.

## Customer payment email notifications

When SMTP is configured, the server automatically emails the customer after an admin approves or rejects a wallet fund request. Approval emails confirm the wallet credit; rejection emails include the admin remarks when provided. If SMTP is not configured or email delivery fails, the saved payment decision and wallet balance are not rolled back.

For Gmail SMTP, use `smtp.gmail.com` with port `465`, your sender Gmail address as `SMTP_USER`, and a Google App Password as `SMTP_PASS` (not your normal Gmail password). Set `SMTP_FROM` to the same sender address. Add these values in Render → your service → Environment, then save and redeploy. Keep all passwords and app passwords out of GitHub; never commit your real `.env` file. Gmail may require 2-Step Verification before an App Password can be created.

## Important limitations
- This is a local testing prototype, not production-ready.
- The quick-order form now lets customers choose UPI or debit/credit card as a preferred payment method. This is preference capture only; no payment is collected.
- Orders are demo records only; no real social media service is delivered.
- Data is stored in `data/db.json` as a simple local JSON file.
- Express's default in-memory session store is for development only.
- Before public launch, add a production database, persistent session store, HTTPS, CSRF protection, rate limiting, email verification, password reset, privacy/terms pages, backups, logging and security review.
- Do not expose this development server directly to the public internet.
- PhonePe or another payment gateway is not integrated yet. To accept real UPI/card payments, obtain a merchant account and gateway credentials, then implement server-side order creation, signature/webhook verification, and payment-status updates. Never mark an order paid based only on a browser redirect or user screenshot.

## Branding
Footer credit: **DEVELOPED BY : AMAR AND MAYANK**


Package pricing: the basic unit is 1,000 units. Quantities can be selected in steps of 1,000 up to 10,000; total price is calculated proportionally on the server from the per-1,000 base rate.
