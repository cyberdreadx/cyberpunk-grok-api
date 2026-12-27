/**
 * Email sending utility using Resend.
 * Verification codes, password resets, and daily credit notifications.
 * All sends are logged to the email_log table for delivery tracking.
 */

import { Resend } from "resend";
import { getDb } from "./db";
import { unsubUrl } from "./notification-prefs";
import { DAILY_CREDITS_BY_TIER } from "./dailyCredits";

export type { Resend };

let resend: Resend | null = null;

export function getResend(): Resend {
  if (!resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY not configured");
    resend = new Resend(key);
  }
  return resend;
}

export function getFromAddress(): string {
  return process.env.EMAIL_FROM || "noreply@grokrunner.gltch.app";
}

/** Generate a random 6-digit verification code. */
export function generateVerificationCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

/** Log an email send attempt to the database. */
export async function logEmail(
  recipient: string,
  emailType: string,
  status: "sent" | "failed",
  resendId?: string | null,
  errorMessage?: string | null,
  metadata?: Record<string, any>,
): Promise<void> {
  try {
    const sql = getDb();
    await sql`
      INSERT INTO email_log (recipient, email_type, resend_id, status, error_message, metadata)
      VALUES (
        ${recipient},
        ${emailType},
        ${resendId ?? null},
        ${status},
        ${errorMessage ?? null},
        ${JSON.stringify(metadata ?? {})}::jsonb
      )
    `;
  } catch (logErr: any) {
    // Don't let logging failures break email sending
    console.error("[email-log] Failed to log email:", logErr.message);
  }
}

/** Send a verification code email. */
export async function sendVerificationEmail(
  to: string,
  code: string,
): Promise<void> {
  const fromAddress = getFromAddress();

  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Your verification code: ${code}`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #00f0ff33; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 18px; letter-spacing: 3px; margin: 0 0 16px;">
            GLTCHRUNNER
          </h1>
          <p style="font-size: 14px; color: #a0a0a0; margin: 0 0 24px;">
            Enter this verification code to activate your account:
          </p>
          <div style="background: #111; border: 1px solid #00f0ff55; padding: 16px; text-align: center; border-radius: 4px; margin: 0 0 24px;">
            <span style="font-size: 32px; letter-spacing: 8px; color: #00f0ff; font-weight: bold;">
              ${code}
            </span>
          </div>
          <p style="font-size: 12px; color: #666; margin: 0;">
            This code expires in 30 minutes. If you didn't create an account, ignore this email.
          </p>
        </div>
      </div>
    `,
  });

  if (error) {
    await logEmail(to, "verification", "failed", null, error.message);
    console.error("[email] Failed to send verification email:", error);
    throw new Error("Failed to send verification email");
  }

  await logEmail(to, "verification", "sent", data?.id);
}

/** Send a 2FA login code email. */
export async function sendTwoFactorEmail(to: string, code: string): Promise<void> {
  const fromAddress = getFromAddress();
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Your login code: ${code}`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #00f0ff33; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 18px; letter-spacing: 3px; margin: 0 0 16px;">GLTCHRUNNER</h1>
          <p style="font-size: 14px; color: #a0a0a0; margin: 0 0 12px;">Two-factor login code:</p>
          <div style="background: #111; border: 1px solid #00f0ff55; padding: 16px; text-align: center; border-radius: 4px; margin: 0 0 24px;">
            <span style="font-size: 32px; letter-spacing: 8px; color: #00f0ff; font-weight: bold;">${code}</span>
          </div>
          <p style="font-size: 12px; color: #666; margin: 0;">Expires in 10 minutes. If you didn't try to log in, change your password immediately.</p>
        </div>
      </div>
    `,
  });
  if (error) {
    await logEmail(to, "two_factor", "failed", null, error.message);
    throw new Error("Failed to send 2FA code");
  }
  await logEmail(to, "two_factor", "sent", data?.id);
}

/** Send a password reset code email. */
export async function sendPasswordResetEmail(
  to: string,
  code: string,
): Promise<void> {
  const fromAddress = getFromAddress();

  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Password reset code: ${code}`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #ff00e533; padding: 24px; border-radius: 4px;">
          <h1 style="color: #ff00e5; font-size: 18px; letter-spacing: 3px; margin: 0 0 16px;">
            GLTCHRUNNER
          </h1>
          <p style="font-size: 14px; color: #a0a0a0; margin: 0 0 8px;">
            You requested a password reset. Enter this code:
          </p>
          <div style="background: #111; border: 1px solid #ff00e555; padding: 16px; text-align: center; border-radius: 4px; margin: 0 0 24px;">
            <span style="font-size: 32px; letter-spacing: 8px; color: #ff00e5; font-weight: bold;">
              ${code}
            </span>
          </div>
          <p style="font-size: 12px; color: #666; margin: 0;">
            This code expires in 10 minutes. If you didn't request this, ignore this email — your password won't change.
          </p>
        </div>
      </div>
    `,
  });

  if (error) {
    await logEmail(to, "password_reset", "failed", null, error.message);
    console.error("[email] Failed to send password reset email:", error);
    throw new Error("Failed to send password reset email");
  }

  await logEmail(to, "password_reset", "sent", data?.id);
}

/** Send a daily credits notification email. */
export async function sendDailyCreditsEmail(
  to: string,
  amount: number,
): Promise<void> {
  const fromAddress = getFromAddress();

  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Your daily credits are ready!`,
    html: buildDailyCreditsHtml(amount),
  });

  if (error) {
    await logEmail(to, "daily_credits", "failed", null, error.message, { amount });
    console.error("[email] Failed to send daily credits email:", error);
    // Don't throw for daily credits — it's non-critical
    return;
  }

  await logEmail(to, "daily_credits", "sent", data?.id, null, { amount });
}

/** Send the GLTCHRunner announcement email. Accepts optional custom subject/html and campaign id. */
export async function sendAnnouncementEmail(
  to: string,
  customSubject?: string,
  customHtml?: string,
  campaign: string = "announcement",
): Promise<boolean> {
  const fromAddress = getFromAddress();

  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: customSubject || `🚀 GLTCHRunner just got a massive upgrade`,
    html: customHtml || buildAnnouncementHtml(),
  });

  if (error) {
    await logEmail(to, campaign, "failed", null, error.message);
    console.error("[email] Failed to send announcement to", to, error.message);
    return false;
  }

  await logEmail(to, campaign, "sent", data?.id);
  return true;
}

/** Build HTML for the big announcement email. */
/**
 * Also the default for sendAnnouncementEmail and for any campaign name the
 * campaign map does not recognise, so it can go out again at any time. It
 * promised "10 free credits every single day" to every verified account — wrong
 * once daily went subscriber-only, and wrong again once it was scaled by plan on
 * 2026-09-15. A template that can still be sent has to stay true, not merely
 * have been true when it was written.
 */
export function buildAnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 520px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 20px; letter-spacing: 3px; margin: 0 0 8px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #00f0ff99; font-size: 12px; letter-spacing: 4px; text-align: center; margin: 0 0 28px;">
          SYSTEM UPDATE // MAJOR PATCH
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 20px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 12px; letter-spacing: 1px;">
            🎁 FREE DAILY CREDITS
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Subscribers get <span style="color: #00f0ff; font-weight: bold;">free credits every single day</span> — more on higher plans.
            Generate images, create AI videos, edit photos, and chat with AI characters.
            Credits reset at midnight UTC so use them or lose them!
          </p>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 20px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 12px; letter-spacing: 1px;">
            📸 NEW: STORIES MODE
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Share your best AI generations with the community! Post your edits, renders, and videos
            as <span style="color: #ff00e5; font-weight: bold;">Stories</span> that appear on the main page for 24 hours.
            See what other GLTCHRunner creators are creating, get inspired, and connect with fellow creators.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #39ff1444; padding: 20px; border-radius: 4px; margin: 0 0 20px;">
          <h2 style="color: #39ff14; font-size: 15px; margin: 0 0 12px; letter-spacing: 1px;">
            ⚡ MORE UPDATES
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li>Improved image generation quality</li>
            <li>Faster video rendering pipeline</li>
            <li>New AI character interactions</li>
            <li>Better mobile experience</li>
            <li>Bug fixes & performance boosts</li>
          </ul>
        </div>

        <div style="background: #0d0d15; border: 1px solid #ffaa0044; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #ffaa00; font-size: 15px; margin: 0 0 12px; letter-spacing: 1px;">
            🔮 COMING SOON
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            We're working on a <span style="color: #ffaa00; font-weight: bold;">Live Feed</span> — think social network
            for AI creators. Post statuses, share your work in real-time, react to other GLTCHRunner creators' creations,
            and build your creative community. Stay tuned. 👀
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            LAUNCH GLTCHRUNNER →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          You're receiving this because you have a verified GLTCHRunner account.
        </p>
      </div>
    </div>
  `;
}

/** Build the HTML body for the daily credits refill notification. */
export function buildDailyCreditsHtml(amount: number): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 24px; border-radius: 4px;">
        <h1 style="color: #00f0ff; font-size: 18px; letter-spacing: 3px; margin: 0 0 16px;">
          GLTCHRUNNER
        </h1>
        <p style="font-size: 14px; color: #a0a0a0; margin: 0 0 12px;">
          Your daily credits have been refilled.
        </p>
        <div style="background: #111; border: 1px solid #00f0ff55; padding: 16px; text-align: center; border-radius: 4px; margin: 0 0 16px;">
          <span style="font-size: 36px; color: #00f0ff; font-weight: bold;">${amount}</span>
          <span style="font-size: 14px; color: #00f0ff99; display: block; margin-top: 4px;">FREE CREDITS READY</span>
        </div>
        <p style="font-size: 13px; color: #a0a0a0; margin: 0 0 16px;">
          Use them today — they reset at midnight UTC and don't roll over.
          Generate images, videos, and chat with AI characters.
        </p>
        <a href="https://grokrunner.gltch.app" style="display: inline-block; background: #00f0ff22; border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 10px 24px; border-radius: 4px; font-size: 13px; letter-spacing: 2px;">
          START CREATING →
        </a>
        <p style="font-size: 11px; color: #444; margin: 16px 0 0;">
          You're receiving this because you have a verified GLTCHRunner account.
        </p>
      </div>
    </div>
  `;
}

/** Build the v4.7 "coolest updates" announcement HTML. */
export function buildV47AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v4.7 // SYSTEM_DROP
        </p>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 24px; text-align: center;">
          We've been shipping. Here's what's new since you last logged in.
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🌍 LIVE COMMUNITY FEED
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            The social network for AI creators is here. Post your best gens, vote on others,
            comment, and follow your favorite Runners. Snap-scroll on mobile, Reddit-style ranking on desktop.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            💸 CREATOR MONETIZATION
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Lock posts, reels & stories behind credits, USD, or $XRGE. You keep <span style="color: #ff00e5; font-weight: bold;">75–80%</span>.
            Cash out in USD ($25 min) or convert to $XRGE instantly ($1 min). Verified creators get a checkmark.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #39ff1444; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #39ff14; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🤖 AI CHARACTER CHAT
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Unfiltered conversations with AI personalities that have memory and vision.
            Ask them to generate images or videos mid-chat — they'll do it.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #ffaa0044; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #ffaa00; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🎰 SPIN THE WHEEL + DAILY MISSIONS
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Free daily spin for credits. Complete 7-day mission cycles for a <span style="color: #ffaa00; font-weight: bold;">50-credit streak bonus</span>.
            Plus flash sales on $XRGE with stacking bonus multipliers.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🔌 PUBLIC API + 🔐 2FA + 📱 TELEGRAM BOT
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Generate programmatically with the new <span style="color: #00f0ff;">/api/v1</span> endpoints.
            Lock your account with 2FA + trusted devices. Or skip the browser and run prompts straight from Telegram.
          </p>
        </div>

        <div style="background: #0d0d15; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🛡️ PRIVACY UPGRADE
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Delete a Library item and the file is purged from storage too.
            Take down your shared links with one click. Weekly orphan cleanup keeps your footprint minimal.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            JACK IN →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GLTCHRunner accounts.
        </p>
      </div>
    </div>
  `;
}

/** v4.9 — subscription credit fix + prompt board announcement. */
export function buildV49SubscriptionFixHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v4.9 // BILLING_PATCH + PROMPT_BOARD
        </p>

        <div style="background: linear-gradient(135deg, #39ff1415, #00f0ff15); border: 1px solid #39ff1466; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #39ff14; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">SUBSCRIPTION CREDITS — FIXED</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            We found and fixed a billing bug that was blocking monthly renewal credits for some long-time subscribers.
            If you're on a grandfathered plan, your credits are being restored — check your wallet.
          </p>
        </div>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 20px;">
          Hey Runner — quick honest update. A Stripe API change silently broke our renewal webhook, so some subscribers
          weren't getting the monthly credits they paid for. That's on us, and we're sorry for the confusion.
        </p>

        <div style="background: #111; border: 1px solid #39ff1444; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #39ff14; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            ✅ WHAT WE FIXED
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li>Renewal webhooks now correctly detect subscription invoices again</li>
            <li>Grandfathered / legacy subscription prices get their monthly credits back</li>
            <li>Missing credits from recent renewals are being backfilled</li>
          </ul>
        </div>

        <div style="background: #111; border: 1px solid #ffaa0044; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #ffaa00; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            ℹ️ NEW PRICING MODEL
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            New subscription tiers focus on <span style="color: #ffaa00; font-weight: bold;">discount %</span> on credit packs
            instead of monthly credit drops. If you subscribed before the change, you're grandfathered — you keep your monthly credits.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            💡 NEW: PROMPT BOARD
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Share your best prompts, vote on what works, and copy winning setups straight into the generator.
            Community knowledge, ranked.
          </p>
        </div>

        <div style="background: #0d0d15; border: 1px solid #ff00e544; padding: 16px; border-radius: 4px; margin: 0 0 24px;">
          <p style="font-size: 12px; color: #909090; margin: 0; line-height: 1.6;">
            Still missing credits after a recent renewal? Reply to this email or hit support in-app — include the email on your account
            and we'll look at your Stripe history manually.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 12px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            OPEN GLTCHRUNNER →
          </a>
        </div>
        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app/prompts" style="font-size: 12px; color: #00f0ff99; text-decoration: underline;">
            Browse the Prompt Board →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GLTCHRunner accounts.
        </p>
      </div>
    </div>
  `;
}

export function buildV52AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v5.2 // INFRASTRUCTURE_UPGRADE
        </p>

        <div style="background: linear-gradient(135deg, #39ff1415, #00f0ff15); border: 1px solid #39ff1466; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #39ff14; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">BACKEND UPGRADED</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            GLTCH Runner is now running on a dedicated self-hosted server. Faster responses, no cold start timeouts, and full infrastructure control.
          </p>
        </div>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 20px;">
          Hey Runner — quick update. We've moved the backend off Vercel onto our own server at <span style="color: #00f0ff;">api.gltch.app</span>.
          This means no more function timeouts on long generations, faster API responses, and total control over uptime and reliability.
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            ⚡ WHAT'S IMPROVED
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li>Self-hosted backend — no Vercel function limits or cold starts</li>
            <li>Faster image &amp; video generation API responses</li>
            <li>All cron jobs (daily credits, story cleanup, email campaigns) run on-server 24/7</li>
            <li>Auto-restart on crash or server reboot via systemd</li>
          </ul>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            💬 ALSO IN v5.1
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li>Chat room — #general, #help, #showcase, #nsfw channels in the More menu</li>
            <li>Trash purge now deletes files from storage too, not just the DB</li>
            <li>Owner-side locked post badges on your profile grid</li>
          </ul>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            OPEN GLTCHRUNNER →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GltchRunner accounts. Your daily credits are still waiting.
        </p>
      </div>
    </div>
  `;
}

export function buildCrackdownAnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          SYSTEM_PURGE // COMPLETE
        </p>

        <div style="background: linear-gradient(135deg, #ff3b3b15, #00f0ff15); border: 1px solid #ff3b3b66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #ff5b5b; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">🧹 CREDIT FARMERS — BANNED</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            We've purged the fake-account rings that were draining GPU time from real Runners. Banned, blocked, and locked out.
          </p>
        </div>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 20px;">
          Hey Runner — real talk. For the past few months, credit-farming rings were mass-creating fake accounts with throwaway emails to drain free credits and burn GPU time. That's why queues felt slower and generations sometimes lagged. It wasn't you — it was them.
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            ⚡ WHAT WE DID
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li><strong style="color:#ff5b5b;">Banned the farm accounts</strong> — and anyone still farming will get the same</li>
            <li><strong style="color:#fff;">New signup defenses</strong> — throwaway/burner email domains are auto-blocked at the door</li>
            <li><strong style="color:#fff;">Smarter abuse detection</strong> — delete-and-recreate credit cycling no longer works</li>
            <li><strong style="color:#fff;">Retired the farmable freebies</strong> — the old weekly drop &amp; one-time bonuses are gone, replaced by the new EARN system below</li>
            <li><strong style="color:#fff;">GPU freed up</strong> — that compute goes back to real Runners</li>
          </ul>
        </div>

        <div style="background: linear-gradient(135deg, #00f0ff15, #fbbf2415); border: 1px solid #fbbf2466; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #fbbf24; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">⚡ NEW — EARN FREE CREDITS</h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0 0 10px; line-height: 1.7;">
            Free credits work differently now: they're <strong style="color:#fff;">earned, not handed out</strong>. Post your creations — the likes, upvotes &amp; comments you <strong style="color:#fbbf24;">receive</strong> turn into credits. Bots can't fake real engagement; creators cash in on it.
          </p>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li><strong style="color:#fff;">Karma milestones</strong> — one-time rewards from 25 karma (+5 ⚡) up to 2,500 karma (+75 ⚡)</li>
            <li><strong style="color:#fff;">Weekly payout</strong> — up to 15 ⚡ every week from that week's engagement</li>
            <li><strong style="color:#fbbf24;">Already active?</strong> Your past engagement counts — open the EARN panel, your milestones may be waiting</li>
          </ul>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">🚀 WHAT IT MEANS FOR YOU</h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.7;">
            Faster queues, snappier generations, and free credits that actually go to the community they were meant for. Smooth sailing from here — thanks for riding it out with us.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            OPEN GLTCHRUNNER →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GltchRunner accounts. Your daily credits are still waiting.
        </p>
      </div>
    </div>
  `;
}

export function buildV53AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v5.3 // SOUND_ON
        </p>

        <div style="background: linear-gradient(135deg, #fbbf2415, #00f0ff15); border: 1px solid #fbbf2466; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #fbbf24; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">🎬 NEW ENGINE — LTX-2.3 WITH SOUND</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            Generate video <strong style="color:#fff;">with native synced audio</strong> in a single pass — text-to-video and image-to-video. No separate sound step.
          </p>
        </div>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 20px;">
          Hey Runner — our new <span style="color: #fbbf24;">LTX-2.3</span> engine makes video with sound baked in. Pick your clip length, hit generate, and the audio comes with it.
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            ⚡ WHAT'S NEW
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li><strong style="color:#fbbf24;">LTX-2.3</strong> — video + native sound in one pass, sharper renders</li>
            <li><strong style="color:#fff;">Pick your length</strong> — 2–7 second clips, priced per second (7 cr/s)</li>
            <li><strong style="color:#fff;">🔊 Sound everywhere</strong> — unmute videos in the feed reels, your library, and stories</li>
            <li>Optional ambient sound still available on WAN video</li>
          </ul>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            OPEN GLTCHRUNNER →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GltchRunner accounts. Your daily credits are still waiting.
        </p>
      </div>
    </div>
  `;
}

export function buildV55AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v5.5 // FIXED_AND_FASTER
        </p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">🎬 VIDEO THUMBNAILS ARE BACK</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            Every video in the feed and your library showed a blank tile until you tapped it. That's fixed — and we went back and repaired all 223 existing video posts.
          </p>
        </div>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 20px;">
          Hey Runner — this one is mostly repairs. Things that were quietly broken, now working.
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            ⚡ WHAT CHANGED
          </h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li><strong style="color:#fff;">Text posts have their own lane</strong> — switch MEDIA / TEXT in the feed for a readable single column</li>
            <li><strong style="color:#fff;">Video thumbnails</strong> — fixed across the feed, your library, and every old post</li>
            <li><strong style="color:#fbbf24;">Refunds return the same credit you spent</strong> — a failed job paid with daily or subscription credits used to come back as pack credits</li>
            <li><strong style="color:#fff;">Developer API works again</strong> — plus gltch-wan video and Z-Image, the same engines the app uses</li>
            <li>Terms &amp; Privacy now live at real pages you can link to</li>
          </ul>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">💎 ON SUBSCRIPTIONS</h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.7;">
            Plans grant <strong style="color:#fff;">monthly credits</strong> — Basic 150, Premium 325, Pro 675, Elite 1,400 — which replaced the old per-generation discount back in v5.4. A leftover bug was still applying that retired discount on some accounts, and it's now corrected. Your monthly credits are unchanged.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            OPEN GLTCHRUNNER →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Questions or a copyright notice? gltch.app@proton.me
        </p>
      </div>
    </div>
  `;
}

export function buildLaunchAnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCH RUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          NEW ERA // SAME ACCOUNT
        </p>

        <div style="background: linear-gradient(135deg, #ff00e515, #00f0ff15); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">WE'RE NOW GLTCH RUNNER</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            Same login, same credits — bigger, faster, and fewer limits. Here's what's new.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">💬 CHAT WITH AI MODELS</h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.7;">
            Our featured models now have AI personas you can message — they reply in character and send photos &amp; videos on request. Find them on the feed and the MODELS tab.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 24px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">⚡ WHAT'S NEW</h2>
          <ul style="font-size: 13px; color: #b0b0b0; margin: 0; padding-left: 18px; line-height: 1.8;">
            <li>AI image generation &amp; editing — GLTCH + GLTCH PRO engines, fewer restrictions</li>
            <li>Text-to-video &amp; image-to-video (WAN + Seedance)</li>
            <li>Featured creators you can chat with, unlock, and tip</li>
            <li>Trending / Following feed sorting</li>
            <li>Faster self-hosted backend — no timeouts or cold starts</li>
          </ul>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            OPEN GLTCH RUNNER →
          </a>
        </div>

        <p style="font-size: 12px; color: #888; text-align: center; margin: 0 0 6px;">
          New here? <a href="https://gltchrunner.com" style="color: #00f0ff; text-decoration: underline;">gltchrunner.com</a>
        </p>
        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GLTCH Runner accounts. Your daily credits are still waiting.
        </p>
      </div>
    </div>
  `;
}

export function buildV48AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v4.8 // SIGNAL_BOOST
        </p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 6px;">+10 CREDITS DROPPED</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.5;">
            Already in your wallet. Thanks for sticking around — go burn them on something weird.
          </p>
        </div>

        <p style="font-size: 14px; color: #c0c0c0; line-height: 1.7; margin: 0 0 24px; text-align: center;">
          Quick rundown of what just shipped:
        </p>

        <div style="background: #111; border: 1px solid #00f0ff44; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #00f0ff; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            💬 LIVE CHAT ROOMS
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Real-time topic channels (#general, #help, #showcase, #nsfw) baked into the app.
            Persistent message history, unread badges on the nav, and a one-tap entry from the bottom bar on mobile.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #ff00e544; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #ff00e5; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🔒 LOCKED-POST CLARITY
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Creators now see exactly when a post is locked for other viewers, with the unlock price right on the card.
            Viewers see the same chip — no more guessing what something costs to peek.
          </p>
        </div>

        <div style="background: #111; border: 1px solid #39ff1444; padding: 20px; border-radius: 4px; margin: 0 0 16px;">
          <h2 style="color: #39ff14; font-size: 15px; margin: 0 0 10px; letter-spacing: 1px;">
            🛡️ TIGHTER MODERATION
          </h2>
          <p style="font-size: 13px; color: #b0b0b0; margin: 0; line-height: 1.6;">
            Cleaner chat thanks to per-channel mutes and message takedowns running behind the scenes.
            Spam doesn't last long around here.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 20px;">
          <a href="https://grokrunner.gltch.app/chat" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #ff00e522); border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 14px 36px; border-radius: 4px; font-size: 14px; letter-spacing: 3px; font-weight: bold;">
            JOIN THE CHAT →
          </a>
        </div>

        <p style="font-size: 11px; color: #444; margin: 0; text-align: center;">
          Sent to verified GLTCHRunner accounts. Reply STOP to opt out of update emails.
        </p>
      </div>
    </div>
  `;
}

/**
 * Triggered from the Stripe webhook on checkout.session.completed for the
 * creator_verification flow. Idempotency-safe: webhook itself is idempotent.
 */
export async function sendVerificationPaymentReceiptEmail(
  to: string,
  opts: { amount?: string | null; subscriptionId?: string | null } = {},
): Promise<void> {
  const fromAddress = getFromAddress();
  const amount = opts.amount || "your verification fee";
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Payment received — finish your creator verification`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #00f0ff33; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 18px; letter-spacing: 3px; margin: 0 0 16px;">GLTCHRUNNER</h1>
          <p style="color: #00f0ff99; font-size: 11px; letter-spacing: 4px; margin: 0 0 20px;">PAYMENT RECEIPT // STEP 1 OF 2</p>

          <div style="background: #111; border: 1px solid #00f0ff55; padding: 18px; border-radius: 4px; margin: 0 0 20px;">
            <p style="font-size: 13px; color: #b0b0b0; margin: 0 0 6px;">Charged for ${amount}</p>
            <p style="font-size: 13px; color: #b0b0b0; margin: 0;">Monthly verification subscription started.</p>
          </div>

          <p style="font-size: 14px; color: #e0e0e0; margin: 0 0 12px;">
            ✅ One-time identity check fee received.
          </p>
          <p style="font-size: 13px; color: #a0a0a0; line-height: 1.6; margin: 0 0 20px;">
            Last step: complete the Stripe-hosted ID + selfie check. Once Stripe confirms,
            you'll get your blue check, can set prices on posts/stories, and unlock payouts.
          </p>

          <div style="text-align: center; margin: 0 0 20px;">
            <a href="https://grokrunner.gltch.app/verification" style="display: inline-block; background: #00f0ff22; border: 1px solid #00f0ff55; color: #00f0ff; text-decoration: none; padding: 12px 28px; border-radius: 4px; font-size: 13px; letter-spacing: 3px; font-weight: bold;">
              FINISH ID CHECK →
            </a>
          </div>

          <p style="font-size: 11px; color: #555; margin: 0;">
            Manage or cancel the monthly verification subscription anytime in the Stripe customer portal.
            Verification is revoked immediately if the subscription lapses.
          </p>
        </div>
      </div>
    `,
  });

  if (error) {
    await logEmail(to, "verify_payment_receipt", "failed", null, error.message, opts);
    console.error("[email] Failed to send verification payment receipt:", error.message);
    return; // non-critical
  }
  await logEmail(to, "verify_payment_receipt", "sent", data?.id, null, opts);
}

/**
 * Send confirmation that Stripe Identity verification succeeded.
 * Triggered from the webhook on identity.verification_session.verified.
 */
export async function sendVerificationApprovedEmail(to: string): Promise<void> {
  const fromAddress = getFromAddress();
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `You're a verified GLTCHRunner ✓`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #39ff1444; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 18px; letter-spacing: 3px; margin: 0 0 8px;">GLTCHRUNNER</h1>
          <p style="color: #39ff1499; font-size: 11px; letter-spacing: 4px; margin: 0 0 24px;">IDENTITY CONFIRMED // STEP 2 OF 2</p>

          <div style="background: #111; border: 1px solid #39ff1455; padding: 22px; text-align: center; border-radius: 4px; margin: 0 0 20px;">
            <div style="font-size: 36px; color: #39ff14; line-height: 1;">✓</div>
            <p style="font-size: 14px; color: #39ff14; letter-spacing: 3px; font-weight: bold; margin: 10px 0 0;">VERIFIED CREATOR</p>
          </div>

          <p style="font-size: 14px; color: #e0e0e0; margin: 0 0 12px;">
            You're in. Stripe confirmed your identity.
          </p>
          <p style="font-size: 13px; color: #a0a0a0; line-height: 1.7; margin: 0 0 20px;">
            What unlocks now:
          </p>
          <ul style="font-size: 13px; color: #b0b0b0; line-height: 1.8; padding-left: 18px; margin: 0 0 24px;">
            <li>Blue checkmark on your profile, posts, and stories</li>
            <li>Set prices on posts &amp; stories (credits, USD, or $XRGE)</li>
            <li>Request payouts ($25 USD min / $1 XRGE min)</li>
          </ul>

          <div style="text-align: center; margin: 0 0 20px;">
            <a href="https://grokrunner.gltch.app/profile" style="display: inline-block; background: linear-gradient(135deg, #00f0ff22, #39ff1422); border: 1px solid #39ff1455; color: #39ff14; text-decoration: none; padding: 14px 32px; border-radius: 4px; font-size: 13px; letter-spacing: 3px; font-weight: bold;">
              GO TO PROFILE →
            </a>
          </div>

          <p style="font-size: 11px; color: #555; margin: 0;">
            Verification stays active as long as your monthly subscription is current.
            View status anytime at /verification.
          </p>
        </div>
      </div>
    `,
  });

  if (error) {
    await logEmail(to, "verify_approved", "failed", null, error.message);
    console.error("[email] Failed to send verification approved email:", error.message);
    return;
  }
  await logEmail(to, "verify_approved", "sent", data?.id);
}

const fmtUsd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Notify the admin that a creator requested a (manual) fiat payout. */
export async function sendPayoutRequestedAdminEmail(
  to: string,
  info: { username: string; amountCents: number; method: string; payoutDetails: string; requestId: string },
): Promise<void> {
  const fromAddress = getFromAddress();
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Payout request: ${fmtUsd(info.amountCents)} (${info.method}) — @${info.username}`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #00f0ff33; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 16px; letter-spacing: 3px; margin: 0 0 16px;">PAYOUT REQUEST</h1>
          <p style="font-size: 14px; color: #e0e0e0; margin: 0 0 8px;">@${info.username} requested a payout.</p>
          <table style="font-size: 13px; color: #b0b0b0; line-height: 1.9; margin: 0 0 20px;">
            <tr><td style="color:#666;padding-right:12px;">Amount</td><td style="color:#39ff14;">${fmtUsd(info.amountCents)}</td></tr>
            <tr><td style="color:#666;padding-right:12px;">Method</td><td>${info.method}</td></tr>
            <tr><td style="color:#666;padding-right:12px;vertical-align:top;">Details</td><td>${(info.payoutDetails || "—").replace(/</g, "&lt;")}</td></tr>
          </table>
          <a href="https://grokrunner.gltch.app/admin" style="display:inline-block; background:#00f0ff22; border:1px solid #00f0ff55; color:#00f0ff; text-decoration:none; padding:12px 28px; border-radius:4px; font-size:12px; letter-spacing:2px;">REVIEW IN ADMIN →</a>
          <p style="font-size: 11px; color: #555; margin: 18px 0 0;">Request ${info.requestId}</p>
        </div>
      </div>
    `,
  });
  if (error) {
    await logEmail(to, "payout_requested", "failed", null, error.message);
    console.error("[email] payout requested:", error.message);
    return;
  }
  await logEmail(to, "payout_requested", "sent", data?.id);
}

/**
 * Tell the admin an instant payout already went out. Stripe and XRGE payouts
 * skip the approval queue, so without this real money leaves the platform
 * balance with no signal to the owner.
 */
export async function sendInstantPayoutAdminEmail(
  to: string,
  info: { username: string; amountCents: number; method: "stripe" | "xrge"; detail: string; requestId: string },
): Promise<void> {
  const fromAddress = getFromAddress();
  const label = info.method === "stripe" ? "Stripe transfer" : "XRGE conversion";
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Instant payout sent: ${fmtUsd(info.amountCents)} (${info.method}) — @${info.username}`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #00f0ff33; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 16px; letter-spacing: 3px; margin: 0 0 16px;">INSTANT PAYOUT SENT</h1>
          <p style="font-size: 14px; color: #e0e0e0; margin: 0 0 8px;">@${info.username} withdrew instantly. No approval was needed; this is already done.</p>
          <table style="font-size: 13px; color: #b0b0b0; line-height: 1.9; margin: 0 0 20px;">
            <tr><td style="color:#666;padding-right:12px;">Amount</td><td style="color:#39ff14;">${fmtUsd(info.amountCents)}</td></tr>
            <tr><td style="color:#666;padding-right:12px;">Method</td><td>${label}</td></tr>
            <tr><td style="color:#666;padding-right:12px;vertical-align:top;">Details</td><td>${(info.detail || "—").replace(/</g, "&lt;")}</td></tr>
          </table>
          <a href="https://grokrunner.gltch.app/admin" style="display:inline-block; background:#00f0ff22; border:1px solid #00f0ff55; color:#00f0ff; text-decoration:none; padding:12px 28px; border-radius:4px; font-size:12px; letter-spacing:2px;">OPEN ADMIN →</a>
          <p style="font-size: 11px; color: #555; margin: 18px 0 0;">Payout ${info.requestId}</p>
        </div>
      </div>
    `,
  });
  if (error) {
    await logEmail(to, "payout_instant", "failed", null, error.message);
    console.error("[email] instant payout:", error.message);
    return;
  }
  await logEmail(to, "payout_instant", "sent", data?.id);
}

/** Notify the creator that their payout was marked paid. */
export async function sendPayoutPaidEmail(to: string, info: { amountCents: number; method: string }): Promise<void> {
  const fromAddress = getFromAddress();
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Payout sent: ${fmtUsd(info.amountCents)} 💸`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #39ff1444; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 16px; letter-spacing: 3px; margin: 0 0 8px;">GLTCHRUNNER</h1>
          <p style="color: #39ff1499; font-size: 11px; letter-spacing: 4px; margin: 0 0 20px;">PAYOUT SENT</p>
          <div style="background:#111; border:1px solid #39ff1455; padding:20px; text-align:center; border-radius:4px; margin:0 0 18px;">
            <div style="font-size: 28px; color:#39ff14; font-weight:bold;">${fmtUsd(info.amountCents)}</div>
            <p style="font-size:12px; color:#888; margin:6px 0 0;">via ${info.method}</p>
          </div>
          <p style="font-size: 13px; color: #b0b0b0; line-height:1.7; margin: 0 0 16px;">
            Your payout has been processed. Depending on your method it may take a little time to land. Keep creating! 🚀
          </p>
          <a href="https://grokrunner.gltch.app/profile" style="display:inline-block; background:#39ff1422; border:1px solid #39ff1455; color:#39ff14; text-decoration:none; padding:12px 28px; border-radius:4px; font-size:12px; letter-spacing:2px;">VIEW EARNINGS →</a>
        </div>
      </div>
    `,
  });
  if (error) {
    await logEmail(to, "payout_paid", "failed", null, error.message);
    console.error("[email] payout paid:", error.message);
    return;
  }
  await logEmail(to, "payout_paid", "sent", data?.id);
}

/** Notify the creator that their payout was rejected (balance refunded). */
export async function sendPayoutRejectedEmail(to: string, info: { amountCents: number; note?: string | null }): Promise<void> {
  const fromAddress = getFromAddress();
  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [to],
    subject: `Payout request needs attention`,
    html: `
      <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 480px; margin: 0 auto;">
        <div style="border: 1px solid #ff444444; padding: 24px; border-radius: 4px;">
          <h1 style="color: #00f0ff; font-size: 16px; letter-spacing: 3px; margin: 0 0 16px;">PAYOUT NOT PROCESSED</h1>
          <p style="font-size: 13px; color: #b0b0b0; line-height:1.7; margin: 0 0 12px;">
            Your payout request for <strong style="color:#e0e0e0;">${fmtUsd(info.amountCents)}</strong> couldn't be processed and your balance has been refunded.
          </p>
          ${info.note ? `<p style="font-size:12px; color:#ffae00; background:#1a1205; border:1px solid #ffae0033; padding:12px; border-radius:4px; margin:0 0 16px;">${info.note.replace(/</g, "&lt;")}</p>` : ""}
          <a href="https://grokrunner.gltch.app/profile" style="display:inline-block; background:#00f0ff22; border:1px solid #00f0ff55; color:#00f0ff; text-decoration:none; padding:12px 28px; border-radius:4px; font-size:12px; letter-spacing:2px;">TRY AGAIN →</a>
        </div>
      </div>
    `,
  });
  if (error) {
    await logEmail(to, "payout_rejected", "failed", null, error.message);
    console.error("[email] payout rejected:", error.message);
    return;
  }
  await logEmail(to, "payout_rejected", "sent", data?.id);
}

/* ── Ambassador program ────────────────────────────────────────────────────
 * All transactional: these go to people who applied to a paid program and are
 * waiting on an answer, or whose money just moved. They deliberately bypass
 * notification prefs — someone who muted social email still needs to be told
 * their application was decided. The one recurring send (commission released)
 * fires at most once a night, from the release cron.
 */

const SITE = "https://grokrunner.gltch.app";

/**
 * RFC 2606 / 6761 reserved TLDs. These can never receive mail, so a send is a
 * guaranteed hard bounce — and hard bounces are exactly what wrecks a sending
 * domain's reputation, which would then start eating the verification codes.
 * Test fixtures and typo'd addresses both land here.
 */
const UNDELIVERABLE_TLDS = /\.(test|invalid|example|localhost)$/i;

function isSendable(to: string): boolean {
  const addr = String(to || "").trim();
  if (!addr.includes("@")) return false;
  return !UNDELIVERABLE_TLDS.test(addr.split("@")[1] || "");
}

/**
 * Send one ambassador email. Shared so the guard, error handling and delivery
 * log can't drift apart across six near-identical senders.
 */
async function sendAmb(to: string, kind: string, subject: string, html: string): Promise<void> {
  // No key configured is "mail is off", not an error worth logging as a
  // delivery failure — and it's the switch the test suites flip so a run can't
  // drop fake applications into a real inbox.
  if (!process.env.RESEND_API_KEY) {
    console.log(`[email] ${kind}: skipped, RESEND_API_KEY not set`);
    return;
  }
  if (!isSendable(to)) {
    console.log(`[email] ${kind}: skipped undeliverable address`);
    return;
  }
  try {
    const { data, error } = await getResend().emails.send({
      from: `GLTCHRunner <${getFromAddress()}>`,
      to: [to],
      subject,
      html,
    });
    if (error) {
      await logEmail(to, kind, "failed", null, error.message);
      console.error(`[email] ${kind}:`, error.message);
      return;
    }
    await logEmail(to, kind, "sent", data?.id);
  } catch (e: any) {
    await logEmail(to, kind, "failed", null, e?.message).catch(() => {});
    console.error(`[email] ${kind}:`, e?.message);
  }
}

/** Shell shared by the ambassador emails so they read as one family. */
function ambShell(opts: { accent: string; kicker: string; body: string }): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 520px; margin: 0 auto;">
      <div style="border: 1px solid ${opts.accent}44; padding: 24px; border-radius: 4px;">
        <h1 style="color: #00f0ff; font-size: 16px; letter-spacing: 3px; margin: 0 0 8px;">GLTCHRUNNER</h1>
        <p style="color: ${opts.accent}99; font-size: 11px; letter-spacing: 4px; margin: 0 0 20px;">${opts.kicker}</p>
        ${opts.body}
      </div>
    </div>`;
}

function btn(href: string, label: string, accent: string): string {
  return `<a href="${href}" style="display:inline-block; background:${accent}22; border:1px solid ${accent}55; color:${accent}; text-decoration:none; padding:12px 28px; border-radius:4px; font-size:12px; letter-spacing:2px;">${label}</a>`;
}

/** Confirm to the applicant that their application landed. */
export async function sendAmbassadorApplicationReceivedEmail(to: string): Promise<void> {
  await sendAmb(to, 'ambassador_applied', "Ambassador application received", ambShell({
      accent: "#00f0ff",
      kicker: "APPLICATION RECEIVED",
      body: `
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 16px;">
          Thanks for applying. Every application is read by a human, so give it a little time — you'll
          get an email either way.
        </p>
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 18px;">
          In the meantime your normal referral link still works and still earns credits on every
          friend who buys.
        </p>
        ${btn(`${SITE}/ambassador`, "VIEW STATUS →", "#00f0ff")}`,
    }));
}

/** Alert the admin that an application is waiting, with the fraud signals inline. */
export async function sendAmbassadorApplicationAdminEmail(
  to: string,
  info: {
    username: string; email: string; requestedCode: string | null; audienceSize: number | null;
    channels: string | null; pitch: string; spentCents: number; existingReferrals: number;
    existingConversions: number; fingerprintCluster: number;
  },
): Promise<void> {
  const esc = (s: string) => String(s || "").replace(/</g, "&lt;");
  // The same signals the admin panel highlights — a farmer and a real creator
  // read identically on the pitch alone.
  const suspicious =
    info.fingerprintCluster > 3 || (info.existingReferrals > 25 && info.existingConversions === 0);
  const row = (k: string, v: string, bad = false) =>
    `<tr><td style="color:#666;padding-right:12px;">${k}</td><td style="color:${bad ? "#ff4444" : "#b0b0b0"};">${v}</td></tr>`;

  await sendAmb(to, 'ambassador_application_admin', `Ambassador application: @${info.username}${suspicious ? " ⚠ check signals" : ""}`, ambShell({
      accent: suspicious ? "#ff4444" : "#00f0ff",
      kicker: "AMBASSADOR APPLICATION",
      body: `
        <p style="font-size:14px; color:#e0e0e0; margin:0 0 4px;">@${esc(info.username)}</p>
        <p style="font-size:11px; color:#666; margin:0 0 16px;">${esc(info.email)}</p>
        <table style="font-size:13px; line-height:1.9; margin:0 0 16px;">
          ${row("Wants code", info.requestedCode || "auto")}
          ${row("Audience", info.audienceSize != null ? info.audienceSize.toLocaleString() : "—")}
          ${row("Channels", esc(info.channels || "—"))}
          ${row("Ever paid", fmtUsd(info.spentCents), info.spentCents === 0)}
          ${row("Existing referrals", String(info.existingReferrals))}
          ${row("…that converted", String(info.existingConversions),
                info.existingReferrals > 25 && info.existingConversions === 0)}
          ${row("Accounts on same device", String(info.fingerprintCluster), info.fingerprintCluster > 3)}
        </table>
        ${suspicious ? `<p style="font-size:12px;color:#ff4444;margin:0 0 16px;">⚠ Matches the farming pattern — lots of signups with no sales, or an account cluster.</p>` : ""}
        <p style="font-size:12px; color:#888; line-height:1.6; margin:0 0 18px; white-space:pre-wrap;">${esc(info.pitch).slice(0, 800)}</p>
        ${btn(`${SITE}/admin`, "REVIEW IN ADMIN →", "#00f0ff")}`,
    }));
}

/** The approval. Carries the link and the terms so it's usable without a click. */
export async function sendAmbassadorApprovedEmail(
  to: string,
  info: { code: string; commissionPct: number; commissionMonths: number; holdDays: number },
): Promise<void> {
  const link = `${SITE}/r/${info.code}`;
  const window = info.commissionMonths > 0
    ? `for ${info.commissionMonths} months per customer`
    : `for as long as they stay subscribed`;

  await sendAmb(to, 'ambassador_approved', `You're in — you're a GLTCHRunner ambassador 🎉`, ambShell({
      accent: "#39ff14",
      kicker: "APPLICATION APPROVED",
      body: `
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 18px;">
          You're approved. From now on anyone who signs up through your link is yours, and you earn
          <span style="color:#39ff14;font-weight:bold;">${info.commissionPct}%</span> of everything they
          spend, ${window}.
        </p>
        <div style="background:#111; border:1px solid #39ff1455; padding:18px; text-align:center; border-radius:4px; margin:0 0 18px;">
          <p style="font-size:10px; color:#666; letter-spacing:2px; margin:0 0 8px;">YOUR LINK</p>
          <div style="font-size:15px; color:#39ff14; word-break:break-all;">${link}</div>
        </div>
        <p style="font-size:12px; color:#888; line-height:1.7; margin:0 0 18px;">
          Commission is held for ${info.holdDays} days before it becomes withdrawable, so refunds and
          chargebacks can settle first. After that it lands in your cash balance and you can withdraw
          it to your bank, PayPal or XRGE.
        </p>
        ${btn(`${SITE}/ambassador`, "OPEN DASHBOARD →", "#39ff14")}`,
    }));
}

/** The rejection. Points at the program they can still use. */
export async function sendAmbassadorRejectedEmail(to: string, info: { note?: string | null }): Promise<void> {
  await sendAmb(to, 'ambassador_rejected', "About your ambassador application", ambShell({
      accent: "#888888",
      kicker: "APPLICATION REVIEWED",
      body: `
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 16px;">
          Thanks for applying — we're not able to take you into the ambassador program right now.
        </p>
        ${info.note ? `<p style="font-size:13px; color:#e0e0e0; line-height:1.7; margin:0 0 16px; padding-left:12px; border-left:2px solid #333;">${String(info.note).replace(/</g, "&lt;")}</p>` : ""}
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 18px;">
          Your referral link still works and still pays: 10 credits every time someone you sent makes
          their first purchase, and a free month if they subscribe. Build that up and you're welcome
          to apply again.
        </p>
        ${btn(`${SITE}/referral`, "MY REFERRAL LINK →", "#00f0ff")}`,
    }));
}

/** Paused, reactivated or revoked — never leave someone guessing why they stopped earning. */
export async function sendAmbassadorStatusEmail(
  to: string,
  info: { status: "active" | "paused" | "revoked"; note?: string | null },
): Promise<void> {
  const copy = {
    active: {
      kicker: "REACTIVATED", accent: "#39ff14",
      line: "Your ambassador account is active again. Your link is attributing signups and earning commission as normal.",
    },
    paused: {
      kicker: "PAUSED", accent: "#ffaa00",
      line: "Your ambassador account has been paused. New signups through your link won't be attributed for now, but commission already on hold will still pay out on schedule.",
    },
    revoked: {
      kicker: "ACCOUNT CLOSED", accent: "#ff4444",
      line: "Your ambassador account has been closed. Commission still inside its hold window has been cancelled. Anything already released stays in your balance and can still be withdrawn.",
    },
  }[info.status];

  await sendAmb(to, 'ambassador_status', `Ambassador account ${info.status === "active" ? "reactivated" : info.status}`, ambShell({
      accent: copy.accent,
      kicker: copy.kicker,
      body: `
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 16px;">${copy.line}</p>
        ${info.note ? `<p style="font-size:13px; color:#e0e0e0; line-height:1.7; margin:0 0 16px; padding-left:12px; border-left:2px solid #333;">${String(info.note).replace(/</g, "&lt;")}</p>` : ""}
        ${btn(`${SITE}/ambassador`, "VIEW DASHBOARD →", copy.accent)}`,
    }));
}

/** Commission cleared its hold and is now withdrawable. Sent by the nightly cron. */
export async function sendAmbassadorCommissionEmail(
  to: string,
  info: { releasedCents: number; count: number; withdrawableCents: number },
): Promise<void> {
  await sendAmb(to, 'ambassador_commission', `${fmtUsd(info.releasedCents)} commission is ready to withdraw 💸`, ambShell({
      accent: "#39ff14",
      kicker: "COMMISSION RELEASED",
      body: `
        <div style="background:#111; border:1px solid #39ff1455; padding:20px; text-align:center; border-radius:4px; margin:0 0 18px;">
          <div style="font-size:28px; color:#39ff14; font-weight:bold;">${fmtUsd(info.releasedCents)}</div>
          <p style="font-size:12px; color:#888; margin:6px 0 0;">
            from ${info.count} ${info.count === 1 ? "sale" : "sales"} — cleared the hold window
          </p>
        </div>
        <p style="font-size:13px; color:#b0b0b0; line-height:1.7; margin:0 0 18px;">
          Your withdrawable balance is now
          <span style="color:#39ff14;font-weight:bold;">${fmtUsd(info.withdrawableCents)}</span>.
          Withdraw it to your bank, PayPal or XRGE whenever you like.
        </p>
        ${btn(`${SITE}/ambassador`, "VIEW EARNINGS →", "#39ff14")}`,
    }));
}

/* ── Social notification emails ────────────────────────────────────────────
 * These are bulk mail, not transactional: they carry List-Unsubscribe and
 * List-Unsubscribe-Post so Gmail/Yahoo render a native "Unsubscribe" control
 * and one click resolves it without the user hunting through the body. Sending
 * social mail WITHOUT these headers is what tanks a sending domain's
 * reputation, which would then start eating the verification codes too.
 */

interface NotificationEmailParams {
  to: string;
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  actorUsername?: string | null;
  /** Path on the site the email should link to, e.g. "/feed?post=123". */
  link?: string | null;
}

export async function sendNotificationEmail(p: NotificationEmailParams): Promise<boolean> {
  const fromAddress = getFromAddress();
  const siteUrl = process.env.SITE_URL || "https://grokrunner.gltch.app";
  // Scope the unsubscribe to this one type — a user annoyed by upvote mail
  // shouldn't have to kill unlock (revenue) mail to stop it.
  const unsub = unsubUrl(p.userId, p.type);

  const { data, error } = await getResend().emails.send({
    from: `GLTCHRunner <${fromAddress}>`,
    to: [p.to],
    subject: p.title,
    html: buildNotificationHtml(p.title, p.body, p.link ? `${siteUrl}${p.link}` : siteUrl, unsub),
    headers: {
      "List-Unsubscribe": `<${unsub}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  });

  if (error) {
    await logEmail(p.to, `notify_${p.type}`, "failed", null, error.message, { userId: p.userId });
    console.error("[email] notification send failed:", error.message);
    return false;
  }

  await logEmail(p.to, `notify_${p.type}`, "sent", data?.id, null, { userId: p.userId });
  return true;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string),
  );
}

export function buildNotificationHtml(
  title: string,
  body: string | null | undefined,
  link: string,
  unsub: string,
): string {
  // Titles/bodies carry usernames and comment text — escape, never interpolate raw.
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 520px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">
        <div style="color: #00f0ff; font-size: 11px; letter-spacing: 3px; margin-bottom: 20px;">▌ GLTCH RUNNER</div>
        <div style="color: #ffffff; font-size: 16px; line-height: 1.5; margin-bottom: 12px;">${escapeHtml(title)}</div>
        ${body ? `<div style="color: #a0a0a0; font-size: 13px; line-height: 1.6; margin-bottom: 20px;">${escapeHtml(body)}</div>` : ""}
        <a href="${link}" style="display: inline-block; margin-top: 8px; padding: 10px 20px; border: 1px solid #00f0ff; color: #00f0ff; text-decoration: none; font-size: 12px; letter-spacing: 2px;">VIEW</a>
        <div style="margin-top: 28px; padding-top: 16px; border-top: 1px solid #ffffff14; color: #666; font-size: 10px; line-height: 1.6;">
          You're getting this because you have notification emails on.<br>
          <a href="${unsub}" style="color: #888;">Unsubscribe from these</a> ·
          <a href="${process.env.SITE_URL || "https://grokrunner.gltch.app"}/profile" style="color: #888;">All notification settings</a>
        </div>
      </div>
    </div>
  `;
}

/**
 * v5.6 announcement — Krea 2, sharper LTX, Easy mode.
 *
 * Leads with the new engine and the LTX sharpness, because those are what a
 * returning user would actually notice. The fixes are grouped into one block
 * rather than given equal billing: "notifications work again" is important to
 * say and not worth three sentences.
 */
export function buildV56AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v5.6 // SHARPER_EVERYTHING
        </p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">✨ NEW ENGINE — KREA 2</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            Photoreal, film-grade image generation. It answers to camera language — "35mm", "shallow depth of field" — the way a photograph does. Ten style presets including retro anime. Same 3 credits as GLTCH.
          </p>
        </div>

        <div style="border: 1px solid #ff00e544; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #ff00e5; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">🎬 LTX VIDEO IS VISIBLY SHARPER</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            LTX now renders at full size instead of enlarging a smaller frame afterwards. Faces, hair and fabric hold real detail. Clips run up to 15 seconds. Same price — still 7 cr/s.
          </p>
        </div>

        <div style="border: 1px solid #00f0ff33; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 10px;">💬 EASY MODE</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0 0 12px; line-height: 1.6;">
            Describe what you want in a chat instead of filling in a panel. Your conversations are saved. Classic is unchanged — switch any time with the Easy · Classic toggle.
          </p>
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 10px;">📐 SIZE CONTROLS THAT WORK</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            Vertical video now comes out vertical. The GLTCH image engine is no longer locked to square. And settings that an engine quietly ignored are hidden instead of pretending to do something.
          </p>
        </div>

        <div style="border-left: 2px solid #00f0ff44; padding: 0 0 0 14px; margin: 0 0 26px;">
          <p style="font-size: 12px; color: #909090; margin: 0; line-height: 1.7;">
            Also fixed: direct messages appearing several times after sending, notifications that had silently stopped being delivered, and comment spam limits after a few accounts were farming credits in bulk.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 24px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff, #ff00e5); color: #0a0a0f; text-decoration: none; padding: 13px 32px; border-radius: 4px; font-weight: bold; letter-spacing: 2px; font-size: 13px;">
            TRY KREA 2
          </a>
        </div>

        <p style="color: #606060; font-size: 10px; text-align: center; margin: 0; line-height: 1.6;">
          You're receiving this because you have a GLTCH Runner account.<br />
          Manage email preferences in Settings.
        </p>

      </div>
    </div>
  `;
}

/**
 * v5.8 announcement (2026-12): LTX price cut 7 -> 4 cr/s, and better output on
 * every engine after model training.
 *
 * The figures are an offer, so they must match what is charged: 4 cr/s is
 * LTX_CR_PER_SEC in api/comfyui.ts and comfyLtxPerSec in src/lib/api.ts. If
 * either moves before this is sent, change the numbers here first.
 * Links are plain, with no user id and no tracking parameters, on purpose.
 */
export function buildV58AnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          v5.8 // CHEAPER_AND_SHARPER
        </p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">💸 LTX VIDEO IS 43% CHEAPER</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0 0 12px; line-height: 1.6;">
            LTX is our video engine with synced sound made in the same pass. It now costs <strong style="color:#fff;">4 credits per second</strong>, down from 7.
          </p>
          <p style="font-size: 13px; color: #e0e0e0; margin: 0; line-height: 1.8;">
            5-second clip: <span style="color:#808080; text-decoration: line-through;">35</span> <strong style="color:#00f0ff;">20 credits</strong><br />
            10-second clip: <span style="color:#808080; text-decoration: line-through;">70</span> <strong style="color:#00f0ff;">40 credits</strong>
          </p>
        </div>

        <div style="border: 1px solid #ff00e544; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #ff00e5; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">✨ BETTER-LOOKING GENERATIONS</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            We put our models through a round of training, and the results show on every engine: images, GLTCH video and LTX video all come out cleaner and more detailed. There is nothing to switch on. It is already live, at the same prices.
          </p>
        </div>

        <div style="border: 1px solid #00f0ff33; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 10px;">🧩 ALSO NEW</p>
          <ul style="font-size: 13px; color: #c0c0c0; margin: 0; padding: 0 0 0 18px; line-height: 1.8;">
            <li><strong style="color:#fff;">Three reference images</strong> in one GLTCH edit, up from two</li>
            <li><strong style="color:#fff;">A smoother Library</strong>: big folders scroll cleanly and videos loop</li>
            <li><strong style="color:#fff;">Android uploads fixed</strong> for edits and profile pictures in Chrome</li>
          </ul>
        </div>

        <div style="text-align: center; margin: 0 0 24px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff, #ff00e5); color: #0a0a0f; text-decoration: none; padding: 13px 32px; border-radius: 4px; font-weight: bold; letter-spacing: 2px; font-size: 13px;">
            MAKE A VIDEO
          </a>
        </div>

        <p style="color: #808080; font-size: 12px; text-align: center; margin: 0; line-height: 1.6;">
          See you in the grid.
        </p>

      </div>
    </div>
  `;
}

/**
 * HD + smoother video announcement (2026-12-27). Every claim here was measured
 * the day it shipped: HD video 1280 wide up to 7s at 30 credits, HD edits 1.5x
 * per side at no surcharge, GLTCH video 64fps, LTX 48fps, long GLTCH clips
 * chained so they no longer loop. Links are plain: no user id, no tracking.
 */
export function buildHdAnnouncementHtml(): string {
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">
          GLTCHRUNNER
        </h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">
          NEW // HD_AND_SMOOTHER
        </p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">🎬 HD VIDEO IS HERE</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            GLTCH video now has an <strong style="color:#fff;">HD switch</strong>: clips render 1280 pixels wide, up from 832, for <strong style="color:#00f0ff;">30 credits</strong>. It works on clips up to 7 seconds. Look for the HD box under the video and animate settings.
          </p>
        </div>

        <div style="border: 1px solid #ff00e544; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #ff00e5; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">🖼️ HD EDITS, NO EXTRA CREDITS</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            GLTCH image edits have an HD switch too. It makes the result 1.5 times larger on each side, and right now it costs the same 3 credits as a standard edit.
          </p>
        </div>

        <div style="border: 1px solid #00f0ff33; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 10px;">⚡ SMOOTHER, LONGER VIDEO</p>
          <ul style="font-size: 13px; color: #c0c0c0; margin: 0; padding: 0 0 0 18px; line-height: 1.8;">
            <li><strong style="color:#fff;">GLTCH video plays at 64 frames per second</strong>, double what it was, at the same price</li>
            <li><strong style="color:#fff;">LTX video plays at 48 frames per second</strong>, up from 24, with sound still in sync</li>
            <li><strong style="color:#fff;">10 and 15 second GLTCH clips keep moving forward</strong> and no longer loop back to the start</li>
          </ul>
        </div>

        <div style="text-align: center; margin: 0 0 24px;">
          <a href="https://grokrunner.gltch.app" style="display: inline-block; background: linear-gradient(135deg, #00f0ff, #ff00e5); color: #0a0a0f; text-decoration: none; padding: 13px 32px; border-radius: 4px; font-weight: bold; letter-spacing: 2px; font-size: 13px;">
            TRY HD
          </a>
        </div>

        <p style="color: #808080; font-size: 12px; text-align: center; margin: 0; line-height: 1.6;">
          See you in the grid.
        </p>

      </div>
    </div>
  `;
}

/**
 * Editions announcement (2026-10): Studio and Web3 share Runner's accounts.
 * Links are plain — no user id, no tracking parameters — on purpose.
 */
export function buildEditionsAnnouncementHtml(): string {
  const card = (color: string, label: string, title: string, body: string, url: string, cta: string) => `
        <div style="border: 1px solid ${color}55; padding: 18px; border-radius: 4px; margin: 0 0 18px;">
          <p style="color: ${color}; font-size: 11px; letter-spacing: 3px; margin: 0 0 6px;">${label}</p>
          <p style="color: #e0e0e0; font-size: 16px; letter-spacing: 2px; margin: 0 0 8px;">${title}</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0 0 14px; line-height: 1.6;">${body}</p>
          <a href="${url}" style="display: inline-block; border: 1px solid ${color}; color: ${color}; text-decoration: none; padding: 9px 20px; border-radius: 4px; font-size: 12px; letter-spacing: 2px;">${cta}</a>
        </div>`;
  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">GLTCHRUNNER</h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">NEW // TWO_MORE_WAYS_IN</p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 18px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 14px; letter-spacing: 3px; margin: 0 0 8px;">ONE ACCOUNT. THREE EDITIONS.</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.6;">
            GLTCH now comes in two new editions. Your account, credits and library already work on both. Just sign in with this email.
          </p>
        </div>
${card("#ff00e5", "PAY WITH CRYPTO", "GLTCH WEB3", "Everything in Runner, paid in XRGE instead of credits. Connect any Base wallet and deposit in a tap. With most wallets we even cover the network fee, so you don't need ETH.", "https://web3.gltchrunner.com/", "OPEN GLTCH WEB3")}
${card("#00f0ff", "CLEAN &amp; SIMPLE", "GLTCH STUDIO", "A calm, light studio with just create, library and account. Describe what you want in a chat and get images and video back. Safe for work, so you can show it to anyone.", "https://studio.gltchrunner.com/", "OPEN GLTCH STUDIO")}
        <div style="border-left: 2px solid #00f0ff44; padding: 0 0 0 14px; margin: 0 0 26px;">
          <p style="font-size: 12px; color: #909090; margin: 0; line-height: 1.7;">
            GLTCH Runner isn't going anywhere. It's still home base, and all three editions are always linked from the ☰ menu.
          </p>
        </div>

        <p style="color: #808080; font-size: 12px; text-align: center; margin: 0; line-height: 1.6;">
          See you in the grid.
        </p>

      </div>
    </div>
  `;
}

/**
 * Plan figures for the subscribe promo. creditsPerMonth mirrors api/checkout.ts
 * SUBSCRIPTIONS and priceUsd mirrors the live Stripe prices; both are asserted by
 * scripts/check-subscribe-campaign.mts before anything is sent. A promotional
 * email is a promise, and most of 2026-09-15 went on removing promises that had
 * quietly stopped being true. Daily credits are deliberately not repeated here:
 * they come from the one table the cron pays from.
 *
 * Nothing about GLTCH PRO or NSFW LoRAs — those are a separate one-time unlock
 * (webhook.ts, type "lora_unlock"), not part of any subscription.
 */
export const SUBSCRIBE_PROMO_PLANS = [
  { tier: "basic", name: "Basic", priceUsd: 9, creditsPerMonth: 150 },
  { tier: "premium", name: "Premium", priceUsd: 19, creditsPerMonth: 325 },
  { tier: "pro", name: "Pro", priceUsd: 39, creditsPerMonth: 675 },
  { tier: "elite", name: "Elite", priceUsd: 79, creditsPerMonth: 1400 },
] as const;

/** Best per-credit rate of any credit pack, in cents (ENTERPRISE, $359.99 / 5,400). Asserted against src/lib/api.ts. */
export const SUBSCRIBE_PROMO_BEST_PACK_CENTS = 6.7;

/** What an image generation usually costs. Asserted against real charges in usage_log. */
export const SUBSCRIBE_PROMO_IMAGE_CREDITS = 3;

export function buildSubscribePromoHtml(): string {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const basic = SUBSCRIBE_PROMO_PLANS[0];
  const basicCents = (basic.priceUsd / basic.creditsPerMonth) * 100;
  const basicImages = Math.floor(basic.creditsPerMonth / SUBSCRIBE_PROMO_IMAGE_CREDITS);

  const rows = SUBSCRIBE_PROMO_PLANS.map((p, i) => {
    const daily = DAILY_CREDITS_BY_TIER[p.tier];
    const line = i < SUBSCRIBE_PROMO_PLANS.length - 1 ? "border-bottom: 1px solid #00f0ff22;" : "";
    return `
          <tr>
            <td style="padding: 10px 8px; ${line} color: #00f0ff; font-size: 13px; letter-spacing: 1px;">${p.name.toUpperCase()}</td>
            <td style="padding: 10px 8px; ${line} color: #e0e0e0; font-size: 13px; text-align: right;">$${p.priceUsd}<span style="color: #707070; font-size: 11px;">/mo</span></td>
            <td style="padding: 10px 8px; ${line} color: #e0e0e0; font-size: 13px; text-align: right;">${fmt(p.creditsPerMonth)}</td>
            <td style="padding: 10px 8px; ${line} color: #ff00e5; font-size: 13px; text-align: right;">+${daily}/day</td>
          </tr>`;
  }).join("");

  return `
    <div style="font-family: 'Courier New', monospace; background: #0a0a0f; color: #e0e0e0; padding: 32px; max-width: 540px; margin: 0 auto;">
      <div style="border: 1px solid #00f0ff33; padding: 28px; border-radius: 4px;">

        <h1 style="color: #00f0ff; font-size: 22px; letter-spacing: 4px; margin: 0 0 6px; text-align: center;">GLTCHRUNNER</h1>
        <p style="color: #ff00e599; font-size: 11px; letter-spacing: 5px; text-align: center; margin: 0 0 28px;">PLANS // MORE_FOR_LESS</p>

        <div style="background: linear-gradient(135deg, #00f0ff15, #ff00e515); border: 1px solid #00f0ff66; padding: 20px; border-radius: 4px; margin: 0 0 24px; text-align: center;">
          <p style="color: #00f0ff; font-size: 15px; letter-spacing: 3px; margin: 0 0 10px;">CREATE MORE. SPEND LESS.</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.7;">
            A subscription tops up your credits every month, adds free credits every day, and unlocks more ways to earn — at a better rate than any credit pack. Plans start at $${basic.priceUsd} a month.
          </p>
        </div>

        <table role="presentation" cellpadding="0" cellspacing="0" style="width: 100%; border-collapse: collapse; margin: 0 0 8px; border: 1px solid #00f0ff33;">
          <tr>
            <td style="padding: 8px; color: #707070; font-size: 10px; letter-spacing: 2px;">PLAN</td>
            <td style="padding: 8px; color: #707070; font-size: 10px; letter-spacing: 2px; text-align: right;">PRICE</td>
            <td style="padding: 8px; color: #707070; font-size: 10px; letter-spacing: 2px; text-align: right;">CREDITS/MO</td>
            <td style="padding: 8px; color: #707070; font-size: 10px; letter-spacing: 2px; text-align: right;">FREE DAILY</td>
          </tr>${rows}
        </table>
        <p style="font-size: 11px; color: #707070; margin: 0 0 24px; line-height: 1.6; text-align: center;">
          Monthly credits never expire. Daily credits reset at midnight UTC — use them each day.
        </p>

        <div style="border: 1px solid #ff00e544; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #ff00e5; font-size: 12px; letter-spacing: 3px; margin: 0 0 8px;">💎 BETTER VALUE THAN ANY PACK</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.7;">
            Even Basic works out at ${basicCents.toFixed(0)}¢ a credit — our biggest credit pack is ${SUBSCRIBE_PROMO_BEST_PACK_CENTS}¢ — and your free daily credits bring that lower still. At ${SUBSCRIBE_PROMO_IMAGE_CREDITS} credits an image on GLTCH or Krea 2, Basic's monthly credits alone make about ${basicImages} images.
          </p>
        </div>

        <div style="border: 1px solid #00f0ff33; padding: 18px; border-radius: 4px; margin: 0 0 24px;">
          <p style="color: #00f0ff; font-size: 12px; letter-spacing: 3px; margin: 0 0 12px;">⚡ EVERY PLAN INCLUDES</p>
          <p style="font-size: 13px; color: #c0c0c0; margin: 0; line-height: 1.9;">
            ▸ Monthly credits that never expire<br />
            ▸ Free credits every day<br />
            ▸ A free spin of the wheel every 24 hours — win 1 to 25 credits<br />
            ▸ Daily missions worth 3–25 credits each, plus a 50-credit streak bonus<br />
            ▸ Cancel anytime
          </p>
        </div>

        <div style="border-left: 2px solid #00f0ff44; padding: 0 0 0 14px; margin: 0 0 26px;">
          <p style="color: #00f0ff; font-size: 11px; letter-spacing: 3px; margin: 0 0 6px;">NEW THIS MONTH</p>
          <p style="font-size: 12px; color: #909090; margin: 0; line-height: 1.7;">
            Krea 2, a photoreal image engine · sharper LTX video, clips up to 15 seconds · Easy Mode, where you describe what you want in a chat.
          </p>
        </div>

        <div style="text-align: center; margin: 0 0 18px;">
          <a href="https://grokrunner.gltch.app/create?store=1" style="display: inline-block; background: linear-gradient(135deg, #00f0ff, #ff00e5); color: #0a0a0f; text-decoration: none; padding: 13px 32px; border-radius: 4px; font-weight: bold; letter-spacing: 2px; font-size: 13px;">
            SEE THE PLANS
          </a>
        </div>

        <p style="color: #808080; font-size: 12px; text-align: center; margin: 0; line-height: 1.6;">
          Thanks for creating with us. See you in the grid.
        </p>

      </div>
    </div>
  `;
}

// ── Lifecycle emails ──────────────────────────────────────────────────────────
// One person, one thing that just happened to them. These are not campaigns:
// they are triggered by behaviour (a checkout left unfinished, a balance hitting
// zero, a customer going quiet) and sent by api/cron-lifecycle.ts, which owns the
// eligibility rules, frequency cap and kill switch.
//
// The shell below matches the v5.6 / subscribe-promo look so a triggered email
// still reads as the same product. Footers are appended by the sender, which is
// the only place that knows the recipient's unsubscribe token.

function lifecycleShell(opts: {
  eyebrow: string;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
  footnote?: string;
}): string {
  return `
<div style="background:#0a0a0f;padding:32px 0;font-family:'Courier New',monospace;">
  <div style="max-width:540px;margin:0 auto;background:#12131b;border:1px solid rgba(0,240,255,0.18);">
    <div style="padding:22px 32px 0;">
      <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#00f0ff;">GLTCH//RUNNER</div>
      <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6b7288;margin-top:4px;">${opts.eyebrow}</div>
    </div>
    <div style="padding:18px 32px 0;">
      <h1 style="margin:0;font-size:25px;line-height:1.2;color:#e6e9f2;letter-spacing:0.02em;text-transform:uppercase;">${opts.headline}</h1>
    </div>
    <div style="padding:14px 32px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#99a1b8;">
      ${opts.body}
    </div>
    <div style="padding:24px 32px 6px;">
      <a href="${opts.ctaUrl}" style="display:inline-block;background:#00f0ff;color:#05060a;text-decoration:none;padding:13px 26px;font-size:13px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;">${opts.ctaLabel}</a>
    </div>
    ${opts.footnote ? `<div style="padding:10px 32px 26px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6b7288;">${opts.footnote}</div>` : `<div style="padding-bottom:26px;"></div>`}
  </div>
</div>`;
}

const STORE_URL = "https://grokrunner.gltch.app/create?store=1";

/**
 * Checkout started, never finished. The first one goes out about an hour later,
 * which catches "my card was in the other room"; the second the next day, which
 * catches "I'll think about it". `resumeUrl` is a FRESH Stripe session — the
 * original one is dead by the time anyone reads this.
 */
export function buildCartRecoveryHtml(opts: {
  resumeUrl: string;
  itemLabel: string;
  credits: number | null;
  priceUsd: string;
  second: boolean;
}): string {
  const what = opts.credits
    ? `<b style="color:#e6e9f2;">${opts.credits.toLocaleString("en-US")} credits</b> for $${opts.priceUsd}`
    : `<b style="color:#e6e9f2;">${opts.itemLabel}</b> for $${opts.priceUsd}`;
  return lifecycleShell({
    eyebrow: opts.second ? "still waiting" : "you were one click away",
    headline: opts.second ? "Still want these credits?" : "You left this behind",
    body: opts.second
      ? `<p style="margin:0 0 12px;">Your ${opts.itemLabel} checkout is still open — ${what}. One click and it's done.</p>
         <p style="margin:0;">If you changed your mind, no hard feelings. This is the last we'll mention it.</p>`
      : `<p style="margin:0 0 12px;">You picked ${what} and then something got in the way. It takes one click to finish.</p>
         <p style="margin:0;">Credits never expire, and they work on every engine — Klein edits, WAN and LTX video, Krea 2.</p>`,
    ctaLabel: opts.second ? "Finish checkout" : "Complete my purchase",
    ctaUrl: opts.resumeUrl,
    footnote: "Didn't try to buy anything? Ignore this — nothing was charged.",
  });
}

/** Balance hit zero. Sent the day after, and only to people actually creating. */
export function buildEmptyTankHtml(opts: { firstName?: string | null; recentJobs: number }): string {
  return lifecycleShell({
    eyebrow: "your balance is empty",
    headline: "You're out of credits",
    body: `<p style="margin:0 0 12px;">You made <b style="color:#e6e9f2;">${opts.recentJobs}</b> ${opts.recentJobs === 1 ? "creation" : "creations"} recently and your balance has run down to zero.</p>
       <p style="margin:0 0 12px;">A $9 Basic plan is <b style="color:#e6e9f2;">150 credits a month plus 3 more every day</b>, and works out cheaper per credit than any one-off pack. If you'd rather not commit, packs start at $4.99.</p>
       <p style="margin:0 0 12px;">Either way your credits never expire.</p>
       <p style="margin:0;">Or bring someone with you: <b style="color:#e6e9f2;">you both get 15 credits</b> when a friend signs up with your link and makes something. Your link is on the Referrals page.</p>`,
    ctaLabel: "Top up",
    ctaUrl: STORE_URL,
    footnote: "The referral reward lands once your friend has verified their email and made a few creations.",
  });
}

/** Bought before, gone quiet 30-45 days. The window where win-backs actually work. */
export function buildWinbackHtml(opts: { creditsLeft: number; wasSubscriber: boolean }): string {
  const balance = opts.creditsLeft > 0
    ? `<p style="margin:0 0 12px;">You still have <b style="color:#e6e9f2;">${opts.creditsLeft.toLocaleString("en-US")} credits</b> sitting in your account. They don't expire, and they're yours whenever you come back.</p>`
    : "";
  return lifecycleShell({
    eyebrow: "it's been a while",
    headline: opts.wasSubscriber ? "Your spot is still here" : "Come see what's new",
    body: `${balance}
       <p style="margin:0 0 12px;">Since you were last here: the <b style="color:#e6e9f2;">Krea 2</b> image engine, <b style="color:#e6e9f2;">sharper LTX video up to 15 seconds</b> with sound, and Easy Mode for one-box generating.</p>
       <p style="margin:0;">${opts.wasSubscriber
         ? "Plans start at $9 for 150 credits a month plus daily top-ups — and monthly credits never expire."
         : "Packs start at $4.99, or a $9 plan gives you 150 credits a month plus 3 a day."}</p>`,
    ctaLabel: opts.creditsLeft > 0 ? "Use my credits" : "See what's new",
    ctaUrl: opts.creditsLeft > 0 ? "https://grokrunner.gltch.app/create" : STORE_URL,
  });
}
