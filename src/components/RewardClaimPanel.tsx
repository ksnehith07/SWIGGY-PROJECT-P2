import { useEffect, useState } from 'react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { type User } from 'firebase/auth';
import { CheckCircle2, Gift, Lock, QrCode, Upload, X } from 'lucide-react';
import { DEFAULT_SITE_CONFIG, type SiteConfig } from '../data/campusData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

export interface RewardClaimRecord {
  uid: string;
  claimNumber: number;
  claimantName: string;
  payoutMethod: 'UPI ID' | 'UPI QR';
  upiId?: string;
  qrImageData?: string;
  bankingName: string;
  emailId: string;
  college: string;
  rewardAmount: number;
  paymentStatus: 'Pending' | 'Processing' | 'Paid' | 'Issue';
  transactionRef?: string;
  mailSent: boolean;
  mailSentAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface RewardClaimPanelProps {
  user: User;
  selectedCollege: string;
  defaultName: string;
  isModalOpen: boolean;
  onCloseModal: () => void;
  siteConfig?: SiteConfig;
}

function compressQrImage(
  file: File
): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        // 720p high-clarity target: keep up to 1280px longest edge and at least 720px shortest edge when source permits
        const maxLongEdge = 1280;
        const targetShortEdge = 720;
        const shortEdge = Math.min(img.width, img.height);
        const longEdge = Math.max(img.width, img.height);

        let scale = 1;
        if (shortEdge > targetShortEdge) {
          scale = targetShortEdge / shortEdge;
        }
        if (longEdge * scale > maxLongEdge) {
          scale = maxLongEdge / longEdge;
        }
        scale = Math.min(1, scale);

        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        const qualities = [0.92, 0.85, 0.76, 0.68];
        let dataUrl = '';
        for (const q of qualities) {
          const candidate = canvas.toDataURL('image/jpeg', q);
          dataUrl = candidate;
          if (candidate.length <= 680000) {
            break;
          }
        }

        URL.revokeObjectURL(objectUrl);
        if (dataUrl.length > 690000) {
          reject(
            new Error(
              '720p QR image exceeds upload size limit. Please crop closer to the QR code.'
            )
          );
          return;
        }
        resolve({ dataUrl, width: w, height: h });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read the selected QR image file.'));
    };
    img.src = objectUrl;
  });
}

export function RewardClaimPanel({
  user,
  selectedCollege,
  defaultName,
  isModalOpen,
  onCloseModal,
  siteConfig = DEFAULT_SITE_CONFIG,
}: RewardClaimPanelProps) {
  const [claimedCount, setClaimedCount] = useState<number>(0);
  const [counterMaxClaims, setCounterMaxClaims] = useState<number>(siteConfig.rewardCap);
  const [counterAmountInr, setCounterAmountInr] = useState<number>(siteConfig.rewardAmountInr);
  const [existingClaim, setExistingClaim] = useState<RewardClaimRecord | null>(null);
  const [loadingClaim, setLoadingClaim] = useState(true);

  const [claimantName, setClaimantName] = useState(defaultName || user.displayName || '');
  const [payoutMethod, setPayoutMethod] = useState<'UPI ID' | 'UPI QR'>('UPI ID');
  const [upiId, setUpiId] = useState('');
  const [qrImageData, setQrImageData] = useState('');
  const [qrDimensions, setQrDimensions] = useState<{ width: number; height: number } | null>(null);
  const [bankingName, setBankingName] = useState(defaultName || user.displayName || '');
  const [emailId, setEmailId] = useState(user.email || '');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultName && !claimantName) setClaimantName(defaultName);
    if (defaultName && !bankingName) setBankingName(defaultName);
  }, [defaultName, claimantName, bankingName]);

  useEffect(() => {
    const unsubCounter = onSnapshot(
      doc(db, 'reward_meta', 'counter'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setClaimedCount(Number(data?.claimedCount ?? 0));
          setCounterMaxClaims(Number(data?.maxClaims ?? siteConfig.rewardCap));
          setCounterAmountInr(Number(data?.rewardAmountInr ?? siteConfig.rewardAmountInr));
        } else {
          setClaimedCount(0);
          setCounterMaxClaims(siteConfig.rewardCap);
          setCounterAmountInr(siteConfig.rewardAmountInr);
        }
      },
      () => {
        // Fallback silently on counter listener error
      }
    );

    const claimPath = `reward_claims/${user.uid}`;
    const unsubClaim = onSnapshot(
      doc(db, 'reward_claims', user.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setExistingClaim({
            uid: d.uid,
            claimNumber: Number(d.claimNumber),
            claimantName: d.claimantName,
            payoutMethod: d.payoutMethod,
            upiId: d.upiId,
            qrImageData: d.qrImageData,
            bankingName: d.bankingName,
            emailId: d.emailId,
            college: d.college,
            rewardAmount: Number(d.rewardAmount),
            paymentStatus: d.paymentStatus,
            transactionRef: d.transactionRef,
            mailSent: Boolean(d.mailSent),
            mailSentAt: d.mailSentAt ?? null,
            createdAt: d.createdAt ?? null,
            updatedAt: d.updatedAt ?? null,
          });
        } else {
          setExistingClaim(null);
        }
        setLoadingClaim(false);
      },
      (err) => {
        setLoadingClaim(false);
        handleFirestoreError(err, OperationType.GET, claimPath);
      }
    );

    return () => {
      unsubCounter();
      unsubClaim();
    };
  }, [user.uid, siteConfig.rewardCap, siteConfig.rewardAmountInr]);

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please upload a valid PNG or JPG UPI QR image.');
      return;
    }
    try {
      const result = await compressQrImage(file);
      setQrImageData(result.dataUrl);
      setQrDimensions({ width: result.width, height: result.height });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process QR image.');
    }
  };

  const handleSubmitReward = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = claimantName.trim();
    const cleanBanking = bankingName.trim();
    const cleanEmail = emailId.trim();
    const cleanUpi = upiId.trim();

    if (!cleanName || !cleanBanking || !cleanEmail) {
      setErrorMsg('Please complete Name, Banking Name, and Mail ID.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid Mail ID.');
      return;
    }
    if (payoutMethod === 'UPI ID' && cleanUpi.length < 3) {
      setErrorMsg('Please enter a valid UPI ID (e.g. name@okicici).');
      return;
    }
    if (payoutMethod === 'UPI QR' && !qrImageData.startsWith('data:image/')) {
      setErrorMsg('Please upload your UPI QR code image.');
      return;
    }

    setSubmitting(true);
    const claimPath = `reward_claims/${user.uid}`;
    try {
      const counterSnap = await getDoc(doc(db, 'reward_meta', 'counter'));
      const currentCount = counterSnap.exists() ? Number(counterSnap.data()?.claimedCount ?? 0) : 0;
      const effectiveMaxClaims = counterSnap.exists()
        ? Number(counterSnap.data()?.maxClaims ?? siteConfig.rewardCap)
        : siteConfig.rewardCap;
      const effectiveAmountInr = counterSnap.exists()
        ? Number(counterSnap.data()?.rewardAmountInr ?? siteConfig.rewardAmountInr)
        : siteConfig.rewardAmountInr;

      if (currentCount >= effectiveMaxClaims) {
        setErrorMsg(`All ${effectiveMaxClaims} ₹${effectiveAmountInr} voting rewards have already been claimed.`);
        setSubmitting(false);
        return;
      }
      const nextNumber = currentCount + 1;

      const batch = writeBatch(db);
      const claimPayload: Record<string, unknown> = {
        uid: user.uid,
        claimNumber: nextNumber,
        claimantName: cleanName.slice(0, 100),
        payoutMethod,
        bankingName: cleanBanking.slice(0, 120),
        emailId: cleanEmail.slice(0, 200),
        college: selectedCollege.slice(0, 120),
        rewardAmount: effectiveAmountInr,
        paymentStatus: 'Pending',
        mailSent: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payoutMethod === 'UPI ID') {
        claimPayload.upiId = cleanUpi.slice(0, 120);
      } else {
        claimPayload.qrImageData = qrImageData;
      }

      batch.set(doc(db, 'reward_claims', user.uid), claimPayload);

      if (!counterSnap.exists()) {
        batch.set(doc(db, 'reward_meta', 'counter'), {
          claimedCount: 1,
          maxClaims: effectiveMaxClaims,
          rewardAmountInr: effectiveAmountInr,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(doc(db, 'reward_meta', 'counter'), {
          claimedCount: nextNumber,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, claimPath);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isModalOpen) return null;

  const activeCap = counterMaxClaims || siteConfig.rewardCap;
  const activeAmount = counterAmountInr || siteConfig.rewardAmountInr;
  const remainingSlots = Math.max(0, activeCap - claimedCount);

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Reward Header */}
        <div className="bg-[#1C1E26] text-white px-6 py-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
              <Gift className="w-4 h-4" />
              <span>{siteConfig.rewardSponsorText}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <Lock className="w-3.5 h-3.5" />
                256-Bit Encrypted
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold">
              Claim Your ₹{activeAmount} Voting Reward
            </h2>
            <p className="text-xs text-slate-300">
              Available strictly for the first {activeCap} verified student votes ·{' '}
              <span className="font-mono tabular-nums text-[#FC8019] font-semibold">
                {claimedCount} / {activeCap} Claimed ({remainingSlots} left)
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseModal}
            aria-label="Close reward page"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8">
          {loadingClaim ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Loading your ₹10 reward claim status...
            </p>
          ) : existingClaim ? (
            <div className="space-y-5">
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-[#1C1E26]">
                    Reward Claim #{existingClaim.claimNumber} Submitted
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    K. Snehith will review your details and update your ₹10 payout status and send a confirmation mail.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Claimant Name</p>
                  <p className="font-semibold text-[#1C1E26] mt-0.5">
                    {existingClaim.claimantName}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Banking Name</p>
                  <p className="font-semibold text-[#1C1E26] mt-0.5">
                    {existingClaim.bankingName}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Payout Method ({existingClaim.payoutMethod})</p>
                  <p className="font-mono font-semibold text-[#1C1E26] mt-0.5 truncate">
                    {existingClaim.payoutMethod === 'UPI ID'
                      ? existingClaim.upiId
                      : 'UPI QR Uploaded'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Mail ID</p>
                  <p className="font-mono text-[#1C1E26] mt-0.5 truncate">
                    {existingClaim.emailId}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Payment Status</p>
                  <p className="font-bold text-[#FC8019] mt-0.5">
                    ₹{existingClaim.rewardAmount} · {existingClaim.paymentStatus}
                    {existingClaim.transactionRef ? ` (Ref: ${existingClaim.transactionRef})` : ''}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Email Notification</p>
                  <p className="font-semibold text-[#1C1E26] mt-0.5">
                    {existingClaim.mailSent ? 'Confirmation Mail Sent' : 'Queued for Admin Mail'}
                  </p>
                </div>
              </div>

              {existingClaim.payoutMethod === 'UPI QR' &&
                existingClaim.qrImageData?.startsWith('data:image/') && (
                  <div className="flex flex-col items-center p-4 rounded-2xl bg-slate-50 border border-slate-200">
                    <p className="text-xs font-semibold text-slate-600 mb-2">Uploaded UPI QR</p>
                    <img
                      src={existingClaim.qrImageData}
                      alt="Submitted UPI QR Code"
                      className="w-36 h-36 object-contain rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                )}

              <button
                type="button"
                onClick={onCloseModal}
                className="w-full py-3 rounded-xl bg-[#1C1E26] hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
              >
                Return to Website
              </button>
            </div>
          ) : remainingSlots === 0 ? (
            <div className="space-y-4 text-center py-6">
              <p className="text-base font-bold text-[#1C1E26]">
                {activeCap}-Vote Reward Cap Reached
              </p>
              <p className="text-sm text-slate-600">
                Thank you for voting! All {activeCap} ₹{activeAmount} voting rewards sponsored by K. Snehith have been claimed.
              </p>
              <button
                type="button"
                onClick={onCloseModal}
                className="px-6 py-2.5 rounded-xl bg-[#1C1E26] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitReward} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={claimantName}
                    onChange={(e) => setClaimantName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Banking Name (As per Bank / UPI)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={bankingName}
                    onChange={(e) => setBankingName(e.target.value)}
                    placeholder="Account holder name"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mail ID (For ₹10 Payout Confirmation)
                </label>
                <input
                  type="email"
                  required
                  maxLength={200}
                  value={emailId}
                  onChange={(e) => setEmailId(e.target.value)}
                  placeholder="student@college.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                />
              </div>

              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Choose Payout Method (UPI ID or Upload UPI QR)
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  {(['UPI ID', 'UPI QR'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPayoutMethod(method)}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        payoutMethod === method
                          ? 'bg-white text-[#1C1E26] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                {payoutMethod === 'UPI ID' ? (
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="e.g. yourname@okaxis or 9876543210@ybl"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:border-[#FC8019]"
                  />
                ) : (
                  <div className="border border-dashed border-slate-300 rounded-2xl p-4 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <QrCode className="w-8 h-8 text-[#FC8019] shrink-0" />
                      <div className="text-xs">
                        <p className="font-semibold text-[#1C1E26]">
                          Upload UPI QR Image (720p HD)
                        </p>
                        <p className="text-slate-500">
                          PNG or JPG · Saved in crisp 720p clarity for instant scanning
                        </p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#FC8019] text-xs font-semibold text-[#1C1E26] cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[#FC8019]" />
                      {qrImageData ? 'Change 720p QR' : 'Select QR Image'}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleQrUpload}
                        className="sr-only"
                      />
                    </label>
                  </div>
                )}

                {payoutMethod === 'UPI QR' && qrImageData.startsWith('data:image/') && (
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <img
                      src={qrImageData}
                      alt="UPI QR Preview"
                      className="w-20 h-20 object-contain rounded-lg bg-white border border-slate-200"
                    />
                    <div className="text-xs text-emerald-800">
                      <p className="font-semibold">720p UPI QR ready for submission</p>
                      {qrDimensions && (
                        <p className="font-mono text-[11px] text-emerald-700 mt-0.5">
                          Resolution: {qrDimensions.width} × {qrDimensions.height}px
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {errorMsg && (
                <p className="text-xs font-medium text-red-600">{errorMsg}</p>
              )}

              <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:flex-1 py-3 px-5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-300 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'Submitting Reward Claim...'
                    : `Submit Details for ₹${activeAmount} Reward`}
                </button>
                <button
                  type="button"
                  onClick={onCloseModal}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
