import { useRef, useId } from "react";
import { COLORS, FONTS } from "../theme";
import { useModalBehaviour } from "./ui";

export default function PrivacyPolicy({ onClose }) {
  // ZC 133: Escape closes, focus stays inside, returns on close.
  const panelRef = useRef(null);
  const titleId = useId();
  useModalBehaviour(panelRef, { onClose });
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(20,20,20,0.6)",
        zIndex: 100,
        overflowY: "auto",
        display: "flex",
        justifyContent: "center",
        padding: "var(--zc-space-8) var(--zc-space-4)",
        fontFamily: FONTS.body,
        textAlign: "left",
      }}
    >
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} style={{ background: COLORS.bg, borderRadius: "var(--zc-radius-sheet)", maxWidth: 580, width: "100%", padding: "var(--zc-space-8) var(--zc-space-8)", position: "relative", boxShadow: "var(--zc-shadow-float)" }}>
        <div style={{ borderBottom: `1px solid ${COLORS.line}`, paddingBottom: "var(--zc-space-4)", marginBottom: "var(--zc-space-6)" }}>
          <p style={{ fontFamily: FONTS.body, fontSize: 11, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", color: COLORS.brand, margin: "0 0 var(--zc-space-1)" }}>
            Zero Contract
          </p>
          <h1 id={titleId} className="zc-h1">
            Privacy Policy
          </h1>
          <p style={{ fontFamily: FONTS.body, color: COLORS.inkSoft, fontSize: 13, margin: "var(--zc-space-2) 0 0" }}>Last updated: October 2026</p>
        </div>

        <Section title="Who we are">
          Zero Contract is a personal shift earnings and pay tracking application. It is operated as a personal-use tool. For privacy enquiries, contact us at the email address associated with your account.
        </Section>

        <Section title="What data we collect and why">
          We collect and store the following personal data:
          <ul style={listStyle}>
            <li><strong>Account information</strong>: your email address and password (stored as a secure hash, never in plain text). Required to provide you with a private, personal account.</li>
            <li><strong>Profile information</strong>: your first name, last name, and profession. Collected at signup or through your Profile to personalise your experience.</li>
            <li><strong>Tax region</strong>: which part of the UK you are in (England/Wales/Northern Ireland or Scotland). Collected solely to calculate your estimated tax liability. This field is optional and can be skipped.</li>
            <li><strong>Tax and pay settings</strong>: if you choose to add them, your tax code, student loan plan, pension contribution percentage and yearly income from other sources. Used only to make your tax and take home estimates more accurate.</li>
            <li><strong>Shift data</strong>: dates, times, employers, hourly rates, earnings, notes, payday dates and whether you have been paid. This is the core purpose of the app.</li>
            <li><strong>Addresses and travel</strong>: if you choose to add them, your home address, the address of each workplace, how you travel and the distance. Used to estimate travel costs. See "Who processes your data" for how addresses are looked up.</li>
            <li><strong>Location for the weather card</strong>: if you allow it, your browser shares your current location with the app to show local weather. If you don't allow it, the app uses your saved home address instead. Your location is used on your device to fetch the forecast and is not saved to your account.</li>
            <li><strong>Push notification details</strong>: if you turn on reminders, we store the notification subscription your browser creates for this app, and whether the device is iOS, Android or desktop. Used only to send you shift and payday reminders.</li>
            <li><strong>Payslip analysis (Zero+)</strong>: if you upload a payslip, the text read from it is sent to OpenAI to find the figures. The figures are shown to you to review and are not saved to your account.</li>
            <li><strong>Zero questions</strong>: when you ask Zero, the AI assistant, a question, your question, the recent conversation and a summary of your shifts, earnings and settings are sent to OpenAI. If you have just checked a payslip that didn't match, a summary of that result is included. Shift notes, addresses, your email and billing details are not included.</li>
            <li><strong>Subscription records</strong>: if you subscribe to Zero+, your Stripe customer reference and subscription status, and a monthly count of free Zero questions used.</li>
            <li><strong>Consent record</strong>: the date and time you accepted this policy. Required to demonstrate lawful processing under UK GDPR.</li>
          </ul>
          We do not use advertising or analytics trackers, and we do not collect your browsing history or track your location in the background.
        </Section>

        <Section title="Legal basis for processing">
          Under UK GDPR, we process your data on the following legal bases:
          <ul style={listStyle}>
            <li><strong>Contract performance</strong> — processing your account and shift data is necessary to provide the service you signed up for.</li>
            <li><strong>Consent</strong> — processing your name, profession, and tax region is based on your explicit consent given at signup. You may withdraw this consent at any time by deleting your account.</li>
            <li><strong>Legitimate interest</strong> — we retain your consent record to demonstrate compliance with data protection law.</li>
          </ul>
        </Section>

        <Section title="How we store your data">
          Your data is stored securely using Supabase, a cloud database provider. Our Supabase project is hosted in its London region. Row level security rules on the database only allow your account to read or change your own records, so other users cannot access your data. All data is transmitted over encrypted HTTPS connections. Your password is hashed using bcrypt and is never stored or transmitted in plain text.
        </Section>

        <Section title="Who processes your data">
          <p style={paraStyle}>We do not sell or rent your personal data, and we do not share it for marketing. To run Zero Contract, we use a small number of service providers. Each one receives only the information needed for its part of the service.</p>
          <p style={paraStyle}><strong>Supabase</strong> provides our sign in, database and application infrastructure. Your account, profile, shifts and settings are stored with Supabase.</p>
          <p style={paraStyle}><strong>OpenAI</strong> powers two optional features:</p>
          <ul style={listStyle}>
            <li><strong>Payslip analysis (Zero+).</strong> When you upload a payslip, the PDF is sent securely to our server, which reads the text from it. That text is sent to OpenAI to pick out figures such as gross pay, hours, tax and net pay. The figures come back to you to review. The PDF file itself is not sent to OpenAI.</li>
            <li><strong>Zero, the AI assistant.</strong> When you ask Zero a question, your question, the recent conversation and a summary of your shifts, earnings and settings are sent to OpenAI so Zero can answer. Before your messages are sent to OpenAI, our server removes bank details, card numbers and National Insurance numbers it detects in them.</li>
          </ul>
          <p style={paraStyle}>If you don't use payslip analysis or ask Zero questions, nothing is sent to OpenAI.</p>
          <p style={paraStyle}><strong>Stripe</strong> processes payments and subscriptions for Zero+. We send Stripe your email address to set up your subscription. You enter your payment details on Stripe's secure checkout page, not in Zero Contract, so we never see or store your card details. We keep a record of your Stripe customer reference and subscription status so we know whether Zero+ is active.</p>
          <p style={paraStyle}><strong>Google Maps</strong> is used when you enter an address. As you type, the address is sent to Google to suggest matches, and your home and workplace addresses are sent to Google to work out the travel distance. If the weather card can't use your location, your saved home address is sent to Google to find its coordinates.</p>
          <p style={paraStyle}><strong>Open-Meteo</strong> provides the weather forecast. Your coordinates are sent to Open-Meteo to get the local forecast. No account details are sent.</p>
          <p style={paraStyle}><strong>Payslip files.</strong> Zero Contract does not permanently store your payslip PDFs. In the current version of the app, a payslip is read in memory to extract the figures and is then discarded. It is not saved to our database, to Supabase Storage or to our logs. The figures are not saved to your account: they are held in the app only while you review and compare them, and are cleared when you close the app.</p>
        </Section>

        <Section title="How long we keep your data">
          We retain your data for as long as your account is active. You can delete your account at any time in Profile, under Delete account. Your account and all associated personal data (profile, settings, shifts, consent records, reminders and notification settings) are deleted straight away, and any Zero+ subscription is cancelled. Records Stripe must keep for payments are held by Stripe under its own policy.
        </Section>

        <Section title="Your rights under UK GDPR">
          You have the following rights regarding your personal data:
          <ul style={listStyle}>
            <li><strong>Right of access</strong> — you can request a copy of all personal data we hold about you.</li>
            <li><strong>Right to rectification</strong> — you can correct inaccurate or incomplete data via your account settings.</li>
            <li><strong>Right to erasure</strong> — you can request deletion of your account and all associated data.</li>
            <li><strong>Right to restriction</strong> — you can ask us to limit how we process your data in certain circumstances.</li>
            <li><strong>Right to data portability</strong> — you can request your shift data in a portable format.</li>
            <li><strong>Right to withdraw consent</strong> — where processing is based on consent, you may withdraw it at any time without affecting the lawfulness of prior processing.</li>
            <li><strong>Right to lodge a complaint</strong> — you have the right to complain to the UK Information Commissioner's Office (ICO) at ico.org.uk if you believe your data is being handled unlawfully.</li>
          </ul>
        </Section>

        <Section title="Tax estimates disclaimer">
          The income tax, National Insurance and take home figures shown in this app are estimates only, calculated using published HMRC tax bands and rates for the tax year. If you add them in your settings, the estimates take account of your tax code, your pension contribution percentage, your student loan plan and your yearly income from other sources. The estimates are worked out over the whole tax year, while your employer works out tax and National Insurance each pay period, so your payslips can differ. They do not account for benefits in kind, other deductions, or every personal circumstance that affects your actual liability. These figures should not be used for financial planning or tax filing. For accurate tax advice, consult HMRC directly at gov.uk/income-tax or speak to a qualified accountant.
        </Section>

        <Section title="Cookies and browser storage">
          Zero Contract's own code does not set cookies. When you sign in, your sign in session is kept in your browser's local storage by our authentication library (Supabase), so you can stay signed in on that device. The app also keeps a few short lived items in your browser's session storage, such as the weather forecast and the details you typed while creating your account, which are cleared when the browser session ends.
          <br /><br />
          If you add a shift while you're offline, or while the connection drops, the details of that shift (date, times, hourly rate, payday, paid status, notes, employer, workplace address, distance, travel mode and travel cost) are kept temporarily in your browser's IndexedDB storage on that device until they can be uploaded to your account. Once a shift uploads, the copy on your device is deleted. If you sign out first, any shifts that haven't uploaded are deleted from the device and are not saved to your account. Nothing else is kept in this offline storage: not your payslips or payslip check results, your conversations with Zero, payment details or your password.
        </Section>

        <Section title="Push notifications">
          Reminders are optional and only sent if you turn them on and your browser asks for, and you give, permission. Zero Contract uses the standard web push system built into browsers. When you turn reminders on, your browser creates a subscription with its own push service (the push service is chosen by your browser, not by us), and we store that subscription so we can send reminders through it. Reminder messages, such as a shift starting soon or pay that is due, are encrypted before they are sent, so the push service delivers them without being able to read them. You can turn reminders off at any time in the app or in your browser settings, and turning them off in the app deletes the stored subscription.
        </Section>

        <Section title="Changes to this policy">
          If we make material changes to this policy, we will notify you via the app on your next login. Continued use of the app after changes are notified constitutes acceptance of the updated policy.
        </Section>

        <div style={{ marginTop: "var(--zc-space-6)", paddingTop: "var(--zc-space-5)", borderTop: `1px solid ${COLORS.line}` }}>
          <button
            onClick={onClose}
            style={{ padding: "var(--zc-space-4)", borderRadius: "var(--zc-radius-control)", border: "none", background: "linear-gradient(135deg,#0A7B57,#0B3D2E)", color: "#fff", cursor: "pointer", fontSize: 15, fontWeight: 600, fontFamily: FONTS.body, width: "100%", boxShadow: "var(--zc-shadow-primary)" }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div style={{ marginBottom: "var(--zc-space-5)" }}>
      <h2 className="zc-h3" style={{ marginBottom: "var(--zc-space-2)" }}>{title}</h2>
      <div style={{ fontFamily: FONTS.body, fontSize: 14, color: COLORS.inkSoft, lineHeight: 1.65 }}>{children}</div>
    </div>
  );
}

const listStyle = { margin: "var(--zc-space-2) 0 0", paddingLeft: "var(--zc-space-5)", lineHeight: 1.65 };
const paraStyle = { margin: "0 0 var(--zc-space-2)" };
