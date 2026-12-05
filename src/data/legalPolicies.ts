export type LegalPolicyType = 'terms' | 'privacy' | 'refund';

export interface LegalPolicySection {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  formula?: string;
}

export interface LegalPolicyDocument {
  key: LegalPolicyType;
  title: string;
  shortTitle: string;
  subtitle: string;
  lastUpdated: string;
  intro: string;
  sections: LegalPolicySection[];
}

export const LEGAL_POLICIES: Record<LegalPolicyType, LegalPolicyDocument> = {
  terms: {
    key: 'terms',
    title: 'Terms of Service & Conditions',
    shortTitle: 'Terms of Service',
    subtitle: 'Rules governing access, orders, wallet usage, and platform conduct',
    lastUpdated: 'December 2026',
    intro:
      'By accessing, browsing, registering on, or using Vault Panel (the "Platform" or "Service"), including our dashboard, APPs OTP services, and automated order delivery systems, you acknowledge that you have read, understood, and agree to be bound by these Terms of Service ("Terms"), our Privacy Policy, and our Refund & Service Policy.',
    sections: [
      {
        id: 'acceptance-of-terms',
        number: '01',
        title: 'Acceptance of Terms & Eligibility',
        paragraphs: [
          'These Terms constitute a legally binding agreement between you ("User", "you", or "your") and Vault Panel ("we", "us", or "our"). By creating an account or placing an order, you confirm that you are at least eighteen (18) years of age or the age of legal majority in your jurisdiction, and that all registration details you submit are accurate and complete.',
          'We reserve the right to update, modify, or replace any portion of these Terms at any time. Revisions take effect upon posting on the Platform. Continued use of Vault Panel after changes are published constitutes acceptance of the updated Terms. Modification rights do not retroactively remove automatic Wallet refunds guaranteed for eligible orders under our Refund & Service Policy.',
        ],
      },
      {
        id: 'nature-of-service',
        number: '02',
        title: 'Nature of Service — Digital Services & Fulfillment Marketplace',
        paragraphs: [
          'Vault Panel operates an automated digital services platform providing social media marketing (SMM) growth services and temporary APPs OTP verification numbers through integrated fulfillment systems and independent upstream service providers ("Providers").',
          'We do not own, operate, or control third-party social media networks or messaging platforms (such as YouTube, Instagram, Telegram, Facebook, TikTok, X, WhatsApp, or others). All trademarks belong to their respective owners, and Vault Panel is not affiliated with or endorsed by them.',
          'Delivery speed, retention, and service availability depend on fulfillment routing and the policies, algorithms, and technical infrastructure of the respective third-party platforms.',
        ],
      },
      {
        id: 'no-guarantee',
        number: '03',
        title: 'No Guarantee of Outcomes or Monetization',
        paragraphs: [
          'Social media marketing and digital engagement services are inherently subject to external platform algorithm updates, moderation systems, and automated filters beyond our control. Vault Panel does not guarantee:',
        ],
        bullets: [
          'Permanent retention or longevity of followers, subscribers, likes, views, members, or other engagement metrics unless covered by an active service-specific refill rule.',
          'Specific organic reach, viral placement, search ranking, Explore/For You visibility, or commercial revenue/business results.',
          'Approval or continued eligibility for platform monetization programs (such as YouTube Partner Program or creator bonuses) or verification badges.',
          'Uninterrupted compatibility with future policy or technical updates made by third-party social platforms.',
        ],
      },
      {
        id: 'account-security',
        number: '04',
        title: 'Account Registration, Security & Single-Account Policy',
        paragraphs: [
          'You must provide accurate name, email, and contact details during registration (including Google Sign-In or Email & Password registration). You are solely responsible for maintaining the confidentiality of your account credentials and for all orders, deposits, and actions performed under your account.',
          'Each individual is permitted to maintain only one (1) account on Vault Panel unless explicitly authorized in writing. Creating multiple accounts to abuse promotions, bypass suspensions, or circumvent rate limits is prohibited and may result in permanent suspension of associated accounts.',
          'If you suspect unauthorized access to your account, notify Vault Panel support immediately through a Dashboard Support Ticket or our official Support Telegram ID.',
        ],
      },
      {
        id: 'payments-billing',
        number: '05',
        title: 'Payments, Billing & Wallet Balance',
        paragraphs: [
          'Unless stated otherwise, wallet balances and service rates on Vault Panel are displayed in Indian Rupees (INR ₹). Wallet deposits are processed through supported payment gateways, UPI rails, or verified manual payment channels.',
          'Vault Panel does not store your raw bank passwords, card CVV numbers, or sensitive financial credentials. Funds deposited into your Vault Panel Wallet are strictly for purchasing services on the Platform and are non-withdrawable once credited, except where required by applicable law.',
          'Service prices may be updated at any time without prior notice. The rate shown at the moment you confirm an order applies to that order and does not retroactively alter previously placed orders.',
          'Chargebacks & Payment Disputes: Initiating an unauthorized bank reversal, UPI dispute, or payment chargeback without first contacting Vault Panel support to resolve the issue constitutes a breach of these Terms and may result in immediate account suspension, cancellation of pending deliveries, and recovery actions.',
        ],
      },
      {
        id: 'order-placement',
        number: '06',
        title: 'Order Placement, Processing & Delivery Rules',
        paragraphs: [
          'When you place an order, the required charge is deducted from your Wallet balance and transmitted to the designated fulfillment system or Provider. Once an order enters processing or fulfillment, it generally cannot be edited or paused.',
          'You are responsible for submitting valid, correctly formatted, and publicly accessible target links or identifiers. Orders submitted for private accounts, deleted posts, age/country-restricted content, or incorrect URLs may fail or complete without the expected effect.',
          'Do not place duplicate or overlapping orders for the exact same target link using the same metric type while an existing order is still active, as start/current counts may conflict and void refill or refund eligibility.',
          'Displayed start times and delivery speeds are operational estimates only and not binding guarantees.',
        ],
      },
      {
        id: 'platform-risk',
        number: '07',
        title: 'Platform Risk Disclaimer & Assumption of Risk',
        paragraphs: [
          'You acknowledge that using third-party promotional or engagement services may conflict with the terms of service or community guidelines of certain social platforms. You use Vault Panel services voluntarily and at your own discretion and risk.',
          'Vault Panel shall not be liable for any actions taken by external social networks against your accounts or content, including shadowbans, reach reductions, metric drops, content removals, demonetization, or account suspensions.',
        ],
      },
      {
        id: 'refill-support',
        number: '08',
        title: 'Service-Specific Refill Support',
        paragraphs: [
          'Only services explicitly labeled as refill-supported in the service catalog are eligible for refill requests. Refill eligibility requires that the service remains active and refill-enabled, and that the target account/post remains public, accessible, and unchanged.',
          'Refill requests may be declined if the target username was changed, the account became private or suspended, engagement was manually removed, or the upstream service was discontinued. Refill eligibility is subject to the terms of our Refund & Service Policy.',
        ],
      },
      {
        id: 'prohibited-uses',
        number: '09',
        title: 'Prohibited Uses & Conduct',
        paragraphs: [
          'You agree not to misuse Vault Panel or use our services for unlawful, abusive, or deceptive purposes. Specifically, you must NOT:',
        ],
        bullets: [
          'Use the Platform or APPs OTP services for fraud, phishing, impersonation, harassment, spam campaigns, or any illegal activity.',
          'Place orders targeting accounts, channels, or content you do not own or lack authorization to promote.',
          'Promote hate speech, explicit/illegal content, violence, malware, or restricted goods.',
          'Attempt to reverse engineer, scrape, DDoS, bypass security controls, or exploit pricing/wallet bugs.',
          'Use unauthorized, stolen, or fraudulent payment methods or UPI accounts to fund your Wallet.',
        ],
      },
      {
        id: 'intellectual-property',
        number: '10',
        title: 'Intellectual Property Rights',
        paragraphs: [
          'All software, interface designs, branding, logos, text, and platform architecture of Vault Panel are the proprietary property of Vault Panel and its licensors. You may not copy, resell, clone, or redistribute Platform assets without written permission.',
        ],
      },
      {
        id: 'limitation-of-liability',
        number: '11',
        title: 'Disclaimer of Warranties & Limitation of Liability',
        paragraphs: [
          'The Platform and all services are provided on an "AS IS" and "AS AVAILABLE" basis without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, or uninterrupted uptime.',
          'To the maximum extent permitted by law, Vault Panel shall not be liable for any indirect, incidental, consequential, special, or punitive damages, including lost profits, lost data, or account penalties. Vault Panel’s total aggregate liability for any claim shall not exceed the amount actually paid by you for the specific order giving rise to the claim.',
        ],
      },
      {
        id: 'indemnification',
        number: '12',
        title: 'Indemnification',
        paragraphs: [
          'You agree to defend, indemnify, and hold harmless Vault Panel, its operators, team members, and partners from any claims, losses, liabilities, or legal expenses arising out of your breach of these Terms, misuse of the Platform, or violation of third-party rights or laws.',
        ],
      },
      {
        id: 'termination',
        number: '13',
        title: 'Account Suspension & Termination',
        paragraphs: [
          'Vault Panel reserves the right to suspend, restrict, or terminate accounts involved in fraud, payment chargebacks, abuse of APPs OTP or SMM systems, multiple-account exploitation, or material violations of these Terms.',
          'Upon termination for fraud or material breach, discretionary promotional credits may be revoked while verified unspent/undisputed obligations are handled per applicable law and our Refund Policy.',
        ],
      },
      {
        id: 'force-majeure',
        number: '14',
        title: 'Force Majeure',
        paragraphs: [
          'Vault Panel shall not be held liable for delays or service interruptions caused by events beyond our reasonable control, including third-party social network outages, upstream provider failures, telecommunications disruptions, cloud infrastructure downtime, cyberattacks, or regulatory actions.',
        ],
      },
      {
        id: 'general-provisions',
        number: '15',
        title: 'General Provisions & Dispute Resolution',
        paragraphs: [
          'Severability & Entire Agreement: If any clause of these Terms is deemed unenforceable, remaining provisions remain in full force. Together with our Privacy Policy and Refund & Service Policy, these Terms represent the entire agreement between you and Vault Panel.',
          'Disputes should first be raised with Vault Panel Support so we can investigate and resolve issues amicably and promptly.',
        ],
      },
      {
        id: 'contact-terms',
        number: '16',
        title: 'Contact Information',
        paragraphs: [
          'For questions regarding these Terms of Service or account inquiries, please reach out via the Dashboard Support Ticket system, our Website Contact modal, or our official Support Telegram ID and Telegram Channel listed below.',
        ],
      },
    ],
  },

  privacy: {
    key: 'privacy',
    title: 'Privacy Policy',
    shortTitle: 'Privacy Policy',
    subtitle: 'How Vault Panel collects, protects, uses, and retains your information',
    lastUpdated: 'December 2026',
    intro:
      'At Vault Panel, protecting your privacy and operational security is central to how we build and run our platform. This Privacy Policy explains what information we collect, how it is used, how it is protected across our Firebase, Supabase, and Cloudflare infrastructure, and what choices you have.',
    sections: [
      {
        id: 'information-collected',
        number: '01',
        title: 'Information We Collect',
        paragraphs: [
          'We collect only the information reasonably necessary to authenticate your account, process wallet funding, fulfill your digital service orders, and provide customer support:',
        ],
        bullets: [
          'Account & Profile Information: Your display name, email address, phone/WhatsApp number (during registration), and Google profile image if you sign in with Google via Firebase Authentication. Passwords created with email registration are handled securely by Firebase Authentication.',
          'Zero Social Password Policy: We NEVER ask for, collect, or store passwords, login credentials, or private access tokens for your YouTube, Instagram, Telegram, or any third-party social media account.',
          'Order & Service Inputs: Public profile links, post URLs, usernames, quantities, service selections, and APPs OTP activation selections required solely to execute your orders.',
          'Payment & Transaction Records: Deposit amounts, UTR/transaction reference IDs, timestamps, and payment gateway status callbacks. We do not collect or store your card numbers, CVV, UPI PIN, or bank login credentials.',
          'Support Communications: Messages, ticket subjects, descriptions, and payment receipts/screenshots you upload when requesting support.',
          'Technical & Session Metadata: Browser type, device information, IP address, and essential session/storage keys needed to maintain login state, preferences, and security.',
        ],
      },
      {
        id: 'how-we-use',
        number: '02',
        title: 'How We Use Your Information',
        paragraphs: [
          'Vault Panel processes your data strictly for legitimate operational purposes:',
        ],
        bullets: [
          'Authenticating your identity and securing dashboard and admin access.',
          'Managing your INR Wallet balance, verifying deposits, and issuing automatic or reviewed order refunds.',
          'Submitting, tracking, and verifying SMM orders and APPs OTP activations.',
          'Responding to Support Tickets, investigating partial/non-delivered orders, and preventing duplicate claims.',
          'Detecting fraud, chargeback abuse, automated attacks, and unauthorized access.',
          'Delivering in-app notifications, order alerts, and essential service announcements.',
        ],
      },
      {
        id: 'third-party-sharing',
        number: '03',
        title: 'Information Shared with Third Parties (No Data Selling)',
        paragraphs: [
          'Vault Panel does NOT sell, rent, lease, or trade your personal information to data brokers, advertisers, or marketing networks.',
          'We share limited data only where strictly required to operate the Service:',
        ],
        bullets: [
          'Upstream Fulfillment Providers: Only the technical order fields required to fulfill your order (such as the public target URL, service ID, and quantity) are transmitted. We do not share your email, phone number, or wallet records with SMM providers.',
          'Payment Processors & Gateways: Transaction parameters required to initiate and verify wallet deposits are processed by independent third-party payment gateways under their own privacy policies.',
          'Cloud & Infrastructure Partners: Authentication, database, storage, and edge routing rely on Google Firebase (Auth & Firestore), Supabase (database & file storage), and Cloudflare (edge delivery and TLS encryption).',
          'Legal Compliance: We may disclose information when required by valid legal process, court order, or to investigate fraud and protect platform safety.',
        ],
      },
      {
        id: 'data-security',
        number: '04',
        title: 'Data Security & Infrastructure Protection',
        paragraphs: [
          'We implement technical and organizational safeguards across our stack:',
        ],
        bullets: [
          'All traffic between your device and Vault Panel is encrypted via HTTPS/TLS.',
          'Authentication is enforced through Google Firebase Auth with strict Firestore security rules and role-based access controls (RBAC) separating regular users, support staff, and administrators.',
          'No electronic system is 100% immune to every external threat; you are responsible for keeping your login credentials and device secure and notifying support immediately of suspicious activity.',
        ],
      },
      {
        id: 'cookies-storage',
        number: '05',
        title: 'Cookies, Local Storage & Session Tokens',
        paragraphs: [
          'Vault Panel uses essential cookies, localStorage, and sessionStorage strictly for functional purposes — such as preserving your authenticated session, remembering sidebar/UI preferences, preventing duplicate modal popups during a login session, and maintaining security.',
          'We do not deploy third-party behavioral advertising cookies or sell browsing profiles.',
        ],
      },
      {
        id: 'data-retention',
        number: '06',
        title: 'Data Retention',
        paragraphs: [
          'We retain your account profile for as long as your account remains active. Order history, wallet ledgers, and financial transaction logs are retained as required for dispute resolution, refund verification, fraud prevention, and accounting/compliance obligations.',
          'Support ticket messages and uploaded attachments are kept to track issue resolution and audit history and may be periodically pruned or anonymized once no longer operationally required.',
        ],
      },
      {
        id: 'account-deletion',
        number: '07',
        title: 'Account Deletion & Closure Requests',
        paragraphs: [
          'You may request permanent closure or deletion of your account by submitting a Support Ticket or contacting our Support Telegram ID from your registered account.',
          'Before closure is finalized, pending orders and open payment disputes must be resolved. Verified deletions revoke dashboard access and remove active profile details while preserving anonymized ledger/audit records required for legal and anti-fraud compliance. Any remaining promotional credits are forfeited upon permanent closure.',
        ],
      },
      {
        id: 'user-rights',
        number: '08',
        title: 'Your Rights & Choices',
        paragraphs: [
          'Subject to applicable law, you may request access to your personal account data, correction of inaccurate profile fields (such as display name or notification preferences in Dashboard Settings), or deletion of your account.',
          'Verified privacy requests submitted via Support Ticket or Support Telegram are reviewed and responded to within thirty (30) calendar days.',
        ],
      },
      {
        id: 'childrens-privacy',
        number: '09',
        title: "Children's Privacy",
        paragraphs: [
          'Vault Panel is strictly intended for users aged eighteen (18) years or older. We do not knowingly collect data from minors. If you believe a minor has registered an account, please contact our support team immediately so we can restrict and remove the account.',
        ],
      },
      {
        id: 'international-transfers',
        number: '10',
        title: 'International Data Processing',
        paragraphs: [
          'Because our cloud infrastructure (Firebase, Supabase, Cloudflare) and fulfillment routes operate across global regions, your technical and order data may be processed in jurisdictions outside your local area with appropriate security safeguards.',
        ],
      },
      {
        id: 'policy-changes',
        number: '11',
        title: 'Updates to This Privacy Policy',
        paragraphs: [
          'We may update this Privacy Policy periodically to reflect new features, payment methods, or regulatory standards. The "Last Updated" date at the top indicates the latest revision.',
        ],
      },
      {
        id: 'contact-privacy',
        number: '12',
        title: 'Contact Us Regarding Privacy',
        paragraphs: [
          'For privacy inquiries, data access requests, or security concerns, contact Vault Panel via Dashboard Support Tickets or our official Support Telegram ID.',
        ],
      },
    ],
  },

  refund: {
    key: 'refund',
    title: 'Refund & Service Policy',
    shortTitle: 'Refund & Service Policy',
    subtitle: 'Wallet credits, order cancellations, partial deliveries, OTP refunds & refill rules',
    lastUpdated: 'December 2026',
    intro:
      'This Refund & Service Policy explains how Vault Panel handles order cancellations, stalled or failed deliveries, partial completions, APPs OTP number activations, service refills, and Wallet refunds. By funding your Wallet or placing an order, you agree to the rules below.',
    sections: [
      {
        id: 'general-refund-policy',
        number: '01',
        title: 'General Refund Policy (Wallet Credits Only)',
        paragraphs: [
          'All eligible refunds, partial delivery reimbursements, and order adjustments on Vault Panel are credited exclusively to your internal Vault Panel Wallet balance.',
          'Refunds are NOT automatically reversed to your external bank account, UPI ID, debit/credit card, or payment app once funds have been added to your Wallet, unless explicitly approved in writing in exceptional cases (such as verified duplicate payment gateway charges).',
          'Vault Panel reserves the right to verify order logs, start counts, delivery status, and upstream provider records before approving manual refund claims.',
        ],
      },
      {
        id: 'pending-cancellations',
        number: '02',
        title: 'Pending & Unsubmitted Order Cancellations',
        paragraphs: [
          'If an order cannot be submitted to the fulfillment route or is canceled while still in a pre-fulfillment Pending state, the full order charge is automatically credited back to your Vault Panel Wallet with zero cancellation fees.',
        ],
      },
      {
        id: 'in-progress-orders',
        number: '03',
        title: 'In-Progress & Delayed Orders',
        paragraphs: [
          'Orders marked "Processing" or "In Progress" have already been dispatched to the fulfillment system or upstream Provider. Once delivery begins, most SMM services cannot be stopped mid-execution.',
          'If an order supports cancellation upstream, our system or support team may submit a cancel request. When confirmed as Canceled or Partially Completed, the undelivered amount is refunded automatically to your Wallet.',
          'Delayed Orders: If an order remains stuck in Processing/In Progress significantly beyond its estimated delivery window (e.g., more than 48 hours without progress), open a Support Ticket or message our Support Telegram ID with your Order ID so our team can inspect with the Provider and either restore delivery or credit your Wallet.',
        ],
      },
      {
        id: 'partial-delivery',
        number: '04',
        title: 'Partial Delivery Refunds (Pro-Rata Formula)',
        paragraphs: [
          'If an order delivers only part of the requested quantity and transitions to "Partial" / "Partially Completed" status, you are charged strictly for the units delivered and automatically refunded for the undelivered remainder.',
          'For example, if you ordered 1,000 units for ₹200 and 600 units were delivered (400 undelivered), your Wallet automatically receives (400 / 1,000) × ₹200 = ₹80.',
        ],
        formula: 'Refund Amount = (Undelivered Quantity / Total Ordered Quantity) × Total Order Charge',
      },
      {
        id: 'non-delivery',
        number: '05',
        title: 'Non-Delivery (Canceled / Failed Orders)',
        paragraphs: [
          'When an order finishes with zero delivery and is marked "Canceled" or "Failed" (due to service outage, temporary unavailability, or upstream rejection), 100% of the order charge is automatically refunded to your Vault Panel Wallet.',
          'If your order shows zero delivery but has not updated automatically, submit a Support Ticket with your Order ID and screenshot evidence so our team can review and resolve it promptly.',
        ],
      },
      {
        id: 'apps-otp-refunds',
        number: '06',
        title: 'APPs OTP / Virtual Number Service Policy',
        paragraphs: [
          'For APPs OTP number activations: if you cancel an activation before an SMS OTP code is received, or if the activation timer expires without receiving any OTP code, the reserved charge is automatically refunded back to your Vault Panel Wallet.',
          'Once a valid SMS OTP code is received and displayed on your order, the activation is considered delivered and is non-refundable. Ensure your target app/device is ready before requesting a number.',
        ],
      },
      {
        id: 'service-refill-support',
        number: '07',
        title: 'Service-Specific Refill Support',
        paragraphs: [
          'Services that include refill protection display their refill badge/terms in the service description. If engagement drops below the delivered count during an active refill period, you may request a refill via Orders or Support Tickets.',
          'Refill eligibility depends on the upstream service remaining active and refill-enabled at the time of request.',
        ],
      },
      {
        id: 'refill-exclusions',
        number: '08',
        title: 'Refill & Refund Exclusions',
        paragraphs: [
          'Refunds or refills will NOT be granted if delivery fails, stalls, or drops due to user-side issues, including:',
        ],
        bullets: [
          'Target profile, channel, or post was set to Private, deleted, banned, suspended, renamed, or transferred after placing the order.',
          'Wrong, broken, or unsupported link format was submitted (for example, submitting a post link for a followers service).',
          'Duplicate/overlapping orders were placed on the same link simultaneously from Vault Panel or another panel.',
          'Ordering a "No Refill" / "Drop" service and subsequently requesting compensation for natural platform drops.',
          'Account or engagement was manually removed by the account owner or penalized by the target social platform.',
        ],
      },
      {
        id: 'non-withdrawable',
        number: '09',
        title: 'Wallet Balance Is Non-Withdrawable',
        paragraphs: [
          'Funds added to your Vault Panel Wallet — including deposits, bonuses, and order refunds — are platform credits meant exclusively for purchasing services on Vault Panel. Wallet balances cannot be withdrawn as cash, bank transfers, or UPI payouts.',
        ],
      },
      {
        id: 'chargeback-policy',
        number: '10',
        title: 'Chargeback & Payment Dispute Policy',
        paragraphs: [
          'If you face a UPI/payment delay or deposit not reflecting in your Wallet, please submit a Support Ticket with your UTR/transaction screenshot or message our Support Telegram ID first. Most deposit issues are verified and credited promptly.',
          'Filing fraudulent chargebacks or payment reversals after funds or services have been delivered will result in permanent account termination, reversal of pending orders, and blacklisting from future use.',
        ],
      },
      {
        id: 'liability-and-modifications',
        number: '11',
        title: 'Limitation of Liability & Policy Updates',
        paragraphs: [
          'Vault Panel’s liability under this Policy is limited to the Wallet value of the affected order as stated in our Terms of Service. We may revise this Refund & Service Policy at any time; updates apply prospectively upon publication.',
        ],
      },
      {
        id: 'contact-refund',
        number: '12',
        title: 'Contact Support for Order & Refund Help',
        paragraphs: [
          'To report an order issue, deposit discrepancy, or refill request, open a ticket in Dashboard → Support Tickets with your Order ID / UTR number, or contact our Support Telegram ID directly.',
        ],
      },
    ],
  },
};
