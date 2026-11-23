import { useEffect, useRef, useState } from 'react';
import { ArrowDown, CheckCircle2, FileCheck2, Lock, ShieldCheck, Vote, X } from 'lucide-react';
import { type SiteConfig } from '../data/campusData';

export type IdeaStance = 'I Agree with This Idea' | 'I Do Not Agree with This Idea';

interface VotingTermsModalProps {
  isOpen: boolean;
  stance: IdeaStance;
  onChangeStance: (next: IdeaStance) => void;
  studentName: string;
  studentEmail: string;
  college: string;
  feedbackNote: string;
  onChangeFeedbackNote: (next: string) => void;
  submitting: boolean;
  submitError: string | null;
  siteConfig: SiteConfig;
  onClose: () => void;
  onConfirmVote: () => void;
}

export function VotingTermsModal({
  isOpen,
  stance,
  onChangeStance,
  studentName,
  studentEmail,
  college,
  feedbackNote,
  onChangeFeedbackNote,
  submitting,
  submitError,
  siteConfig,
  onClose,
  onConfirmVote,
}: VotingTermsModalProps) {
  const [termsTicked, setTermsTicked] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const tickBoxRef = useRef<HTMLLabelElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTermsTicked(false);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const rewardInr = siteConfig.rewardAmountInr || 10;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-tc-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Pinned Top Modal Header */}
        <div className="bg-[#1C1E26] text-white px-5 sm:px-6 py-4 sm:py-5 flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FC8019]">
              <FileCheck2 className="w-4 h-4" />
              Official Terms &amp; Conditions · Organized by K.SNEHITH TEAM
            </div>
            <h2 id="official-tc-title" className="text-lg sm:text-2xl font-extrabold">
              OFFICIAL TERMS &amp; CONDITIONS
            </h2>
            <p className="text-xs text-slate-300">
              {studentName} · {college}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Terms and Conditions"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Pop-Up Content Body */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6 text-sm text-slate-700"
        >
          {/* Selected Choice Confirmation / Switcher */}
          <div className="p-4 rounded-2xl bg-[#FFF5EC] border border-[#FC8019]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#FC8019]">Your Selected Vote</p>
              <p className="text-base font-extrabold text-[#1C1E26] mt-0.5">{stance}</p>
            </div>
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
              {(
                ['I Agree with This Idea', 'I Do Not Agree with This Idea'] as const
              ).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => onChangeStance(option)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    stance === option
                      ? 'bg-[#FC8019] text-white'
                      : 'text-slate-600 hover:text-[#1C1E26]'
                  }`}
                >
                  {option === 'I Agree with This Idea' ? 'I Agree' : 'I Do Not Agree'}
                </button>
              ))}
            </div>
          </div>

          {/* Scroll Prompt Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#F8F9FB] border border-slate-200 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1E26]">
              <ShieldCheck className="w-4 h-4 text-[#FC8019]" />
              Scroll down below to read all rules, tick the confirmation box, and submit your vote.
            </span>
            <button
              type="button"
              onClick={() =>
                tickBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }
              className="inline-flex items-center gap-1 text-[#FC8019] font-semibold hover:underline cursor-pointer whitespace-nowrap"
            >
              Jump to Tick Box
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Official Terms & Conditions Document */}
          <article className="space-y-5 leading-relaxed text-xs sm:text-sm text-slate-700">
            <div className="space-y-2 pb-4 border-b border-slate-200">
              <p className="font-semibold text-[#1C1E26]">
                Welcome to the Swiggy Campus Connect Phase 2 Student Voting Campaign, organized by{' '}
                <span className="text-[#FC8019]">K.SNEHITH TEAM</span>.
              </p>
              <p>
                Please read the following Terms &amp; Conditions carefully before participating in the voting campaign.
              </p>
            </div>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">1. Eligibility</h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Participation is open to eligible college and university students.</li>
                <li>Participants must provide genuine and accurate information.</li>
                <li>Each student is permitted to submit only ONE valid voting response.</li>
                <li>Participants must use their own details while submitting the voting form.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">2. Voting Process</h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Participants must complete the Phase 2 voting process through the official Swiggy Campus Connect website.</li>
                <li>All required voting questions must be answered before submitting.</li>
                <li>Incomplete, duplicate or suspicious submissions may be rejected.</li>
                <li>Voting must be completed within the officially announced campaign period.</li>
                <li>Participants must not manipulate or misuse the voting system.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">
                3. ₹{rewardInr} Voting Reward
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>A reward of ₹{rewardInr} will be provided for each eligible and successfully verified voting submission.</li>
                <li>
                  The ₹{rewardInr} reward is personally sponsored by{' '}
                  <span className="font-semibold text-[#1C1E26]">
                    Karampudi Snehith (Team Lead – K.SNEHITH TEAM)
                  </span>
                  .
                </li>
                <li>This reward is provided as a participation incentive for Phase 2 student voting.</li>
                <li>The reward will be processed only after successful verification of the submitted voting response.</li>
                <li>Participants must provide valid payment details through the designated payment process.</li>
                <li>Incorrect or invalid payment details may result in payment delays.</li>
                <li>Duplicate, fraudulent or invalid submissions will not qualify for the reward.</li>
                <li>No payment, purchase or registration fee is required to participate.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">4. Verification Process</h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>All voting submissions are subject to verification by the K.SNEHITH TEAM verification team.</li>
                <li>Only genuine and successfully verified submissions qualify for the ₹{rewardInr} reward.</li>
                <li>The organizing team reserves the right to reject duplicate, incomplete, suspicious or fraudulent submissions.</li>
                <li>Verification and reward processing may take time depending on the number of submissions.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">
                5. Privacy &amp; Data Protection
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Participant information will be used for voting verification, campaign administration and reward processing.</li>
                <li>
                  Personal information and payment details will not be publicly displayed and are secured with 256-bit encryption, accessible only to your account and Team Lead{' '}
                  <span className="font-semibold text-[#1C1E26]">Karampudi Snehith</span> for verification and payout processing.
                </li>
                <li>Participants must never share their OTP, UPI PIN, banking passwords or other confidential financial credentials.</li>
                <li>Only necessary information should be submitted through the official campaign platform.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">
                6. Fair Participation Rules
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Every participant must vote independently and honestly.</li>
                <li>Automated voting, fake identities, duplicate submissions and manipulation are strictly prohibited.</li>
                <li>Any participant found violating these rules may be disqualified.</li>
                <li>The organizing team reserves the right to investigate suspicious submissions.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">
                7. Important Disclaimer
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Swiggy Campus Connect is a student-led project developed for the Swiggy Food for Thought Challenge 2.0.</li>
                <li>This Phase 2 voting campaign is independently organized by K.SNEHITH TEAM.</li>
                <li>The ₹{rewardInr} participation reward is personally sponsored by Karampudi Snehith.</li>
                <li>The reward is not funded, guaranteed, issued or officially endorsed by Swiggy.</li>
                <li>This voting campaign does not represent an official Swiggy payment or promotional offer.</li>
                <li>Participation does not guarantee selection or winning in the Swiggy Food for Thought Challenge 2.0.</li>
              </ul>
            </section>

            <section className="space-y-2">
              <h3 className="text-sm sm:text-base font-extrabold text-[#1C1E26]">
                8. Acceptance of Terms &amp; Conditions
              </h3>
              <p>By submitting your Phase 2 voting response, you confirm that:</p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>You have read and understood all the Terms &amp; Conditions.</li>
                <li>You agree to participate honestly and follow the voting rules.</li>
                <li>You understand the ₹{rewardInr} reward eligibility and verification requirements.</li>
                <li>You acknowledge that the reward is personally sponsored by Karampudi Snehith and not by Swiggy.</li>
              </ul>
            </section>

            {/* Organizing Team Details */}
            <section className="rounded-2xl bg-[#F8F9FB] border border-slate-200 p-5 space-y-3">
              <h3 className="text-xs sm:text-sm font-extrabold text-[#1C1E26] uppercase tracking-wider">
                Organizing Team Details
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
                <div>
                  <dt className="text-slate-500">Organized By</dt>
                  <dd className="font-bold text-[#1C1E26]">K.SNEHITH TEAM</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Team Lead</dt>
                  <dd className="font-bold text-[#1C1E26]">Karampudi Snehith</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Reward Sponsor</dt>
                  <dd className="font-bold text-[#1C1E26]">Karampudi Snehith</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Project</dt>
                  <dd className="font-bold text-[#1C1E26]">Swiggy Campus Connect</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Competition</dt>
                  <dd className="font-bold text-[#1C1E26]">Swiggy Food for Thought Challenge 2.0</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Campaign</dt>
                  <dd className="font-bold text-[#1C1E26]">Phase 2 – Student Voting</dd>
                </div>
                <div className="sm:col-span-2 pt-1 border-t border-slate-200">
                  <dt className="text-slate-500">Participation Reward</dt>
                  <dd className="font-bold text-[#FC8019]">
                    ₹{rewardInr} per eligible and successfully verified vote (first {siteConfig.rewardCap} verified votes).
                  </dd>
                </div>
              </dl>
              <div className="pt-3 border-t border-slate-200 text-xs text-slate-600">
                <p className="font-semibold text-[#1C1E26]">
                  Thank you for participating in Swiggy Campus Connect!
                </p>
                <p className="text-[#FC8019] font-semibold mt-0.5">
                  Your Vote. Your Voice. Your Campus.
                </p>
              </div>
            </section>
          </article>

          {/* Optional Pre-Vote Feedback */}
          <div className="pt-2 border-t border-slate-200">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Write Feedback to Us (Optional — you can also add feedback on the 256-Bit Secured Page after voting)
            </label>
            <textarea
              rows={2}
              maxLength={400}
              value={feedbackNote}
              onChange={(e) => onChangeFeedbackNote(e.target.value)}
              placeholder="Share why you agree or do not agree, or suggest campus outlets/timings..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
            />
          </div>

          {/* Mandatory Tick Box Below All Terms & Conditions */}
          <label
            ref={tickBoxRef}
            className="flex items-start gap-3 p-4 rounded-2xl border border-slate-200 bg-[#FFF5EC]/40 hover:border-[#FC8019] cursor-pointer transition-colors"
          >
            <input
              type="checkbox"
              checked={termsTicked}
              onChange={(e) => setTermsTicked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#FC8019] rounded cursor-pointer shrink-0"
            />
            <span className="text-xs sm:text-sm font-medium text-[#1C1E26] leading-snug">
              I have read and understood all Official Terms &amp; Conditions above, confirm this vote belongs to{' '}
              <span className="font-semibold">{studentName}</span> ({studentEmail}), and confirm my vote (
              <span className="font-bold text-[#FC8019]">{stance}</span>).
            </span>
          </label>

          {submitError && (
            <p className="text-xs font-semibold text-red-600">{submitError}</p>
          )}

          {/* Action Buttons Below Tick Box */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5 text-[#FC8019]" />
              Opens 256-Bit Secured Page &amp; ₹{rewardInr} Reward next
            </span>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!termsTicked || submitting}
                onClick={onConfirmVote}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {submitting ? (
                  'Recording Verified Vote...'
                ) : (
                  <>
                    <Vote className="w-4 h-4" />
                    Vote Done &amp; Open 256-Bit Page
                    <CheckCircle2 className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
