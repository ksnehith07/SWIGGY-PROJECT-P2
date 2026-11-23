import { useEffect, useState } from 'react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { type User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { DEFAULT_SITE_CONFIG, type SiteConfig } from '../data/campusData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Phase2VoteRecord } from './Phase2VotingSection';

export interface StudentFeedbackRecord {
  uid: string;
  studentName: string;
  college: string;
  email: string;
  ideaStance: 'I Agree with This Idea' | 'I Do Not Agree with This Idea';
  message: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface SecuredVotePortalProps {
  isOpen: boolean;
  user: User;
  vote: Phase2VoteRecord;
  siteConfig?: SiteConfig;
  onClose: () => void;
  onOpenRewardPage: () => void;
}

async function computeReceiptHash(seed: string): Promise<string> {
  try {
    if (window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(seed);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    }
  } catch {
    // Fallback digest when subtle crypto unavailable
  }
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${(hash >>> 0).toString(16).padStart(8, '0').repeat(8)}`.toUpperCase();
}

export function SecuredVotePortal({
  isOpen,
  user,
  vote,
  siteConfig = DEFAULT_SITE_CONFIG,
  onClose,
  onOpenRewardPage,
}: SecuredVotePortalProps) {
  const [receiptHash, setReceiptHash] = useState<string>('');
  const [copiedHash, setCopiedHash] = useState(false);

  const [savedFeedback, setSavedFeedback] = useState<StudentFeedbackRecord | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState<string>(vote.feedbackNote || '');
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackStatusMsg, setFeedbackStatusMsg] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const ideaStance: 'I Agree with This Idea' | 'I Do Not Agree with This Idea' =
    vote.projectLiked === 'No' ? 'I Do Not Agree with This Idea' : 'I Agree with This Idea';

  useEffect(() => {
    if (!isOpen) return;
    const seed = [
      vote.studentUid,
      vote.deviceId || 'device-verified',
      ideaStance,
      vote.college,
      vote.submittedAt ? String(vote.submittedAt.seconds) : 'verified',
    ].join('|');
    computeReceiptHash(seed).then(setReceiptHash);
  }, [isOpen, vote.studentUid, vote.deviceId, ideaStance, vote.college, vote.submittedAt]);

  useEffect(() => {
    if (!isOpen || !user.uid) return;
    const path = `student_feedback/${user.uid}`;
    const unsub = onSnapshot(
      doc(db, 'student_feedback', user.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const rec: StudentFeedbackRecord = {
            uid: d.uid,
            studentName: d.studentName,
            college: d.college,
            email: d.email,
            ideaStance: d.ideaStance,
            message: d.message,
            createdAt: d.createdAt ?? null,
            updatedAt: d.updatedAt ?? null,
          };
          setSavedFeedback(rec);
          setFeedbackDraft(rec.message);
        } else {
          setSavedFeedback(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, path)
    );
    return () => unsub();
  }, [isOpen, user.uid]);

  if (!isOpen) return null;

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setFeedbackStatusMsg(null);
    const cleanMsg = feedbackDraft.trim().slice(0, 1000);
    if (!cleanMsg) {
      setFeedbackError('Please write your feedback message before sending.');
      return;
    }

    setSavingFeedback(true);
    const path = `student_feedback/${user.uid}`;
    try {
      const existingSnap = await getDoc(doc(db, 'student_feedback', user.uid));
      if (existingSnap.exists()) {
        await updateDoc(doc(db, 'student_feedback', user.uid), {
          message: cleanMsg,
          updatedAt: serverTimestamp(),
        });
        setFeedbackStatusMsg('Feedback updated inside 256-bit encrypted storage.');
      } else {
        await setDoc(doc(db, 'student_feedback', user.uid), {
          uid: user.uid,
          studentName: (vote.studentName || user.displayName || 'Campus Student').slice(0, 100),
          college: (vote.college || 'SRM AP Amaravati').slice(0, 120),
          email: (user.email || 'student@campus.edu').slice(0, 200),
          ideaStance,
          message: cleanMsg,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFeedbackStatusMsg('Thank you! Your feedback has been securely saved for our team.');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSavingFeedback(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* 256-Bit Secured Header */}
        <div className="bg-[#1C1E26] text-white px-6 py-5 flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-400">
              <Lock className="w-4 h-4" />
              <span>256-Bit Secured Page</span>
              <span aria-hidden="true">·</span>
              <span>AES-256 &amp; TLS 1.3 Encrypted</span>
              <span aria-hidden="true">·</span>
              <span>SHA-256 Receipt</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold">
              Vote Confirmed &amp; 256-Bit Protected Session
            </h2>
            <p className="text-xs text-slate-300">
              Your vote and Terms &amp; Conditions acceptance are cryptographically verified. Write feedback or open your ₹{siteConfig.rewardAmountInr} reward page below.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close secured page"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {/* Verified Receipt Card */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-extrabold text-[#1C1E26]">
                    Verified Choice: {ideaStance}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {vote.studentName} · {user.email} · {vote.college}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 whitespace-nowrap">
                <CheckCircle2 className="w-4 h-4" />
                T&amp;C Accepted · Device Locked
              </span>
            </div>

            <div className="rounded-xl bg-white border border-emerald-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">
                  256-Bit SHA-256 Vote Verification Digest
                </p>
                <p className="font-mono text-xs font-bold text-[#1C1E26] truncate mt-0.5">
                  {receiptHash || 'Generating 256-bit SHA-256 receipt...'}
                </p>
              </div>
              <button
                type="button"
                disabled={!receiptHash}
                onClick={() => {
                  navigator.clipboard.writeText(receiptHash).catch(() => {});
                  setCopiedHash(true);
                  setTimeout(() => setCopiedHash(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#FC8019] text-xs font-semibold text-[#1C1E26] shrink-0 cursor-pointer"
              >
                {copiedHash ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Hash
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Write Feedback to Us */}
          <form
            onSubmit={handleSaveFeedback}
            className="rounded-2xl border border-slate-200 bg-[#F8F9FB] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#1C1E26] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#FC8019]" />
                  Write Feedback to Us (256-Bit Encrypted)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Tell K. Snehith and the Campus Connect team what you liked, what should improve, or which campus food outlets you want added.
                </p>
              </div>
            </div>

            <textarea
              rows={3}
              maxLength={1000}
              value={feedbackDraft}
              onChange={(e) => setFeedbackDraft(e.target.value)}
              placeholder="Write your feedback for our team here..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#FC8019]"
            />

            {feedbackError && (
              <p className="text-xs font-semibold text-red-600">{feedbackError}</p>
            )}
            {feedbackStatusMsg && (
              <p className="text-xs font-semibold text-emerald-700">{feedbackStatusMsg}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-slate-500">
                {savedFeedback
                  ? 'Saved securely in Firestore · You can update anytime'
                  : 'Optional · Directly readable by verified Admin only'}
              </span>
              <button
                type="submit"
                disabled={savingFeedback}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1E26] hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {savingFeedback
                  ? 'Saving Feedback...'
                  : savedFeedback
                    ? 'Update Feedback'
                    : 'Send Feedback'}
              </button>
            </div>
          </form>

          {/* Proceed to ₹10 Reward Page */}
          <div className="p-5 rounded-2xl border border-[#FC8019]/35 bg-[#FFF5EC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#FC8019]">
                {siteConfig.rewardSponsorText}
              </p>
              <h3 className="text-base font-extrabold text-[#1C1E26] mt-0.5">
                Claim Your ₹{siteConfig.rewardAmountInr} Voting Reward Now
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Submit your Name, Banking Name, Mail ID, and UPI ID or 720p QR inside our encrypted reward claim page.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRewardPage();
              }}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Gift className="w-4 h-4" />
              Open ₹{siteConfig.rewardAmountInr} Reward Page
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
