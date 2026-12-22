import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, RotateCcw, ShieldCheck } from 'lucide-react';

export type PolicyKind = 'privacy' | 'terms' | 'refund';

const CONTENT: Record<
  PolicyKind,
  {
    title: string;
    subtitle: string;
    icon: typeof ShieldCheck;
    updated: string;
    sections: Array<{ heading: string; body: string }>;
  }
> = {
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Ransilu Express collects, uses, and protects your booking information.',
    icon: ShieldCheck,
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'When you reserve a seat or create an account, we collect your name, mobile number, email address, boarding/dropping points, passenger gender (for coach seating layout), and booking references.',
      },
      {
        heading: '2. Payment Information',
        body: 'All online payments are processed via secure, PCI-DSS compliant payment gateways. Ransilu Express never stores raw credit/debit card numbers or CVV codes on our servers.',
      },
      {
        heading: '3. How We Use Your Data',
        body: 'Your details are used strictly to confirm your seat reservation, issue QR e-tickets, send booking/boarding/waiting-list alerts, verify passengers during boarding, and provide customer support.',
      },
      {
        heading: '4. Data Security & Access',
        body: 'Data is encrypted in transit (HTTPS) and at rest, protected by strict Row Level Security policies. Only authorized operators and assigned conductors can access passenger manifests for boarding.',
      },
      {
        heading: '5. Your Rights & Contact',
        body: 'You may request access to or deletion of your personal data by emailing support@ransiluexpress.lk or calling +94 11 234 5678.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    subtitle: 'Booking, boarding, and passenger rules for Ransilu Express intercity coaches.',
    icon: FileText,
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Seat Reservations & Temporary Holds',
        body: 'Selected seats are held temporarily while you complete passenger details and online payment. Unpaid holds expire automatically and return to public availability.',
      },
      {
        heading: '2. Boarding Requirements',
        body: 'Passengers must arrive at their selected boarding point at least 15 minutes before departure and present their QR e-ticket or booking reference (RE-XXXXXX) along with a valid NIC or Passport.',
      },
      {
        heading: '3. Waiting List Policy',
        body: 'Joining a trip waiting list does not confirm a seat or charge you. If a confirmed seat is cancelled, the first eligible passenger receives an SMS booking link with 15 minutes to accept and pay.',
      },
      {
        heading: '4. Fare & Bank/Service Fee',
        body: 'Ticket prices are displayed in Sri Lankan Rupees (LKR). The applicable bank and service fee is shown clearly before payment confirmation.',
      },
      {
        heading: '5. Conduct & Luggage',
        body: 'Passengers must comply with conductor instructions and Sri Lankan transport safety regulations. Ransilu Express reserves the right to refuse boarding for unsafe or abusive conduct.',
      },
    ],
  },
  refund: {
    title: 'Cancellation & Refund Policy',
    subtitle: 'Rules for cancelling confirmed bookings and receiving refunds.',
    icon: RotateCcw,
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Customer Cancellations',
        body: 'Confirmed bookings may be cancelled through your ticket page or by contacting customer support prior to departure. Once cancelled, seats are immediately released and may be offered to waiting-list passengers.',
      },
      {
        heading: '2. Refund Eligibility & Timeline',
        body: 'Approved refunds are returned to the original card/payment method within 5–7 working days, subject to your issuing bank’s processing times.',
      },
      {
        heading: '3. Non-Refundable Fees',
        body: 'Bank and service fees charged per booking are non-refundable unless the trip itself is cancelled by Ransilu Express.',
      },
      {
        heading: '4. Operator Cancellations & Delays',
        body: 'If Ransilu Express cancels a scheduled trip due to weather, mechanical, or road disruptions, affected passengers are entitled to a full refund or free transfer to the next available coach.',
      },
      {
        heading: '5. Support',
        body: 'For refund assistance, please contact +94 11 234 5678 or support@ransiluexpress.lk with your RE-XXXXXX booking reference.',
      },
    ],
  },
};

export default function PolicyPage({ kind }: { kind: PolicyKind }) {
  const doc = CONTENT[kind];
  const Icon = doc.icon;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 animate-fade-in">
      <div className="mb-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full liquid-glass px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:bg-white/70"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Home</span>
        </Link>
      </div>

      <article className="overflow-hidden rounded-3xl liquid-glass shadow-[0_20px_50px_rgba(44,62,80,0.12)]">
        <div className="bg-gradient-to-br from-[#0f172a] via-[#1e3a5f] to-[#0f2942] px-6 py-7 text-white sm:px-8">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 border border-white/15">
            <Icon className="h-5 w-5 text-[#FDE68A]" />
          </span>
          <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            {doc.title}
          </h1>
          <p className="mt-1.5 text-sm text-sky-100/85">{doc.subtitle}</p>
          <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-[#FDE68A]/90">
            Last updated: {doc.updated}
          </p>
        </div>

        <div className="space-y-6 bg-white px-6 py-7 sm:px-8">
          {doc.sections.map((s) => (
            <section key={s.heading} className="space-y-1.5">
              <h2 className="font-display text-base font-extrabold text-[#0F172A]">{s.heading}</h2>
              <p className="text-sm leading-relaxed text-[#475569]">{s.body}</p>
            </section>
          ))}

          <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-5 text-xs font-bold">
            <Link to="/privacy" className={kind === 'privacy' ? 'text-[#0F172A] underline' : 'text-[#1F7A8C] hover:underline'}>
              Privacy Policy
            </Link>
            <Link to="/terms" className={kind === 'terms' ? 'text-[#0F172A] underline' : 'text-[#1F7A8C] hover:underline'}>
              Terms &amp; Conditions
            </Link>
            <Link to="/refund-policy" className={kind === 'refund' ? 'text-[#0F172A] underline' : 'text-[#1F7A8C] hover:underline'}>
              Refund Policy
            </Link>
          </div>
        </div>
      </article>
    </div>
  );
}
