# Tutor Desk: how to launch

Tutor Desk is a web app for UK tutors. This folder holds everything needed to run it as a paid product:

- **public/index.html**: the landing page with a waitlist.
- **public/app/**: the Tutor Desk app itself.
- **public/login.html** and **public/account.html**: sign-in, plans, billing, data export and account deletion.
- **public/privacy.html**, **terms.html** and **dpa.html**: legal pages, built from `legal/*.md`.
- **app/api/**: the server: AI requests, plan limits, Stripe checkout and webhooks.
- **supabase/schema.sql**: the database tables and security rules.

Set aside one afternoon. You need a card for Vercel, Supabase, Anthropic and Stripe (all have free or pay-as-you-go tiers), and a domain name.

---

## Stage 1: waitlist only (about 30 minutes)

Use this to collect sign-ups before the app goes live.

1. **Create a form.** Sign up at [formspree.io](https://formspree.io) (free), create a form and copy its address, which looks like `https://formspree.io/f/abcdwxyz`.
2. **Connect it.** Open `public/index.html`, find `const FORM_ENDPOINT=""` near the bottom, and paste the address between the quotes.
3. **Fill in the footer.** Replace `[Your business name]` and `[your contact email]` in `public/index.html`.
4. **Publish it.** Drag the `public` folder onto [app.netlify.com/drop](https://app.netlify.com/drop), or deploy the whole project to Vercel (Stage 2) and leave the app closed until you're ready.
5. **Test it.** Join the waitlist with your own email and check it arrives in Formspree.

## Stage 2: the paid app

### 1. Supabase (database and sign-in)

1. Create a project at [supabase.com](https://supabase.com). Choose the **London (eu-west-2)** region so data stays in the UK.
2. Open **SQL Editor**, paste the whole of `supabase/schema.sql` and press **Run**.
3. Go to **Authentication > Providers** and make sure **Email** is on.
4. Go to **Authentication > URL Configuration**. Set **Site URL** to your domain, e.g. `https://www.yourdomain.co.uk`, and add `https://www.yourdomain.co.uk/app` to **Redirect URLs**.
5. Go to **Project settings > API** and copy the **Project URL**, the **anon public** key and the **service_role** key.
6. For real launches, set up your own email sender under **Authentication > SMTP** (for example Resend or Postmark). Supabase's built-in sender is rate-limited and meant for testing.

### 2. Anthropic (the AI)

1. Create an account at [console.anthropic.com](https://console.anthropic.com), add billing, and create an API key.
2. Set a monthly spend limit in the console so costs can't run away.

### 3. Stripe (payments)

1. In [Stripe](https://dashboard.stripe.com), create a product **Tutor Desk Starter** with a recurring price of **£5.99 a month**, and **Tutor Desk Pro** at **£9.99 a month** plus a yearly price of **£99**. Copy the price IDs (`price_…`).
2. For founding members, create a **coupon** for £2 off Pro forever, then a **promotion code** such as `FOUNDING` limited to 100 uses. Tutors enter it at checkout.
3. Turn on the **customer portal** under **Settings > Billing > Customer portal**, and allow plan switching and cancellation.
4. Add a webhook under **Developers > Webhooks** pointing to `https://www.yourdomain.co.uk/api/stripe-webhook`. Choose the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Copy the signing secret (`whsec_…`).
5. If you're VAT registered, turn on **Stripe Tax** so prices include VAT correctly.

Do all of this in **test mode** first, then repeat in live mode when you're ready to charge.

### 4. Vercel (hosting)

1. Put this folder in a private GitHub repository.
2. At [vercel.com](https://vercel.com), import the repository. In **Settings > Functions**, choose the **London (lhr1)** region.
3. Add every variable from `.env.example` under **Settings > Environment Variables**.
4. Deploy, then connect your domain under **Settings > Domains**.

### 5. Switch the landing page to live

In `public/index.html`, change `const MODE="waitlist"` to `const MODE="live"`. The buttons then take people to sign-up and the free trial.

### 6. Fill in the legal pages

Replace every `[square-bracketed]` blank in `legal/privacy.md`, `legal/terms.md` and `legal/dpa.md`, then run:

```
python3 scripts/build-legal.py
```

This rebuilds the three web pages. Have a solicitor review them first.

---

## Test before you tell anyone

Use Stripe's test mode and test card `4242 4242 4242 4242`.

1. Sign up with a new email and click the link. You should land in the app with "Trial: 7 days left".
2. Add a pupil, log a session, reload the page, and check they're still there.
3. Generate a lesson plan and ask the AI a question.
4. On the account page, choose Pro and pay with the test card. The plan should change to Pro within a few seconds.
5. Open **Manage billing** and cancel. The plan should change back when the period ends.
6. Download your data, then delete the test account.

## Plans and limits

| Plan | Price | AI requests a month | Week prep |
| --- | --- | --- | --- |
| Free trial (7 days) | £0 | 100 | Yes |
| Starter | £5.99 | 150 | No |
| Pro | £9.99 (or £99 a year) | 300 | Yes |

Change the numbers in `lib/plans.ts`. Each AI request costs roughly 1–3p, so these limits keep costs well below the price.

## Running it on your own computer

```
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000.

## How the app is put together

The app page in `public/app/index.html` was first built to run inside Claude. It asks for four capabilities: AI (`sample`), storage (`db`), the signed-in user (`user`) and file saving (`downloads`). `public/app/shim.js` provides those same four using this project's server, Supabase and the browser, so the app works unchanged. If you edit the app page, keep the script tags for `supabase.js`, `td.js` and `shim.js` at the top.

## Things to add next

- Automatic Sunday-night Week prep (a scheduled Vercel cron job that runs the same prompts on the server).
- Emails for trial reminders and failed payments (Stripe can send the payment ones for you).
- A simple admin view of sign-ups and usage.
