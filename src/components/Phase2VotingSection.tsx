import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import { type User } from 'firebase/auth';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Gift,
  Lock,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  ThumbsDown,
  ThumbsUp,
  Vote,
} from 'lucide-react';
import { CAMPUSES, DEFAULT_SITE_CONFIG, type SiteConfig } from '../data/campusData';
import {
  getDeviceVoteId,
  getLocalDeviceVotedUid,
  markLocalDeviceVoted,
} from '../lib/deviceFingerprint';
import { db, handleFirestoreError, OperationType, signInWithGoogle } from '../lib/firebase';
import { RewardClaimPanel } from './RewardClaimPanel';
import { SecuredVotePortal } from './SecuredVotePortal';
import { VotingTermsModal, type IdeaStance } from './VotingTermsModal';

export interface Phase2VoteRecord {
  studentUid: string;
  deviceId?: string;
  studentName: string;
  college: string;
  projectLiked: 'Yes, I like it' | "It's okay" | 'No';
  q1WouldUse: 'Yes, definitely' | 'Probably yes' | 'Not sure' | 'No';
  q2TopFeature:
    | 'Campus Food Ordering'
    | 'Student Exclusive Deals'
    | 'Group Ordering'
    | 'Campus Pickup'
    | 'Order Tracking';
  q3OrderingMethod: 'Campus Delivery' | 'Campus Pickup' | 'Both';
  q4MealCombos: 'Yes, very much' | 'Somewhat' | 'No';
  q5RecommendScore: number;
  termsAccepted?: boolean;
  latitude?: number;
  longitude?: number;
  feedbackNote?: string;
  submittedAt: Timestamp | null;
}

interface Phase2VotingSectionProps {
  user: User | null;
  selectedCollege: string;
  prototypeDwellSeconds: number;
  requiredDwellSeconds: number;
  votingUnlocked: boolean;
  onOpenPrototype: () => void;
  siteConfig?: SiteConfig;
}

function getCountdownParts(targetIso: string, nowMs: number) {
  const parsed = Date.parse(targetIso);
  const targetMs = Number.isNaN(parsed)
    ? Date.parse(DEFAULT_SITE_CONFIG.votingOpenAt)
    : parsed;
  const diff = Math.max(0, targetMs - nowMs);
  const isOpen = diff === 0;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return {
    isOpen,
    targetDate: new Date(targetMs),
    days,
    hours,
    minutes,
    seconds,
  };
}

export function Phase2VotingSection({
  user,
  selectedCollege,
  prototypeDwellSeconds,
  requiredDwellSeconds,
  votingUnlocked,
  onOpenPrototype,
  siteConfig = DEFAULT_SITE_CONFIG,
}: Phase2VotingSectionProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [deviceId, setDeviceId] = useState<string>('');
  const [checkingExisting, setCheckingExisting] = useState(false);
  const [existingVote, setExistingVote] = useState<Phase2VoteRecord | null>(null);
  const [deviceAlreadyVotedByOther, setDeviceAlreadyVotedByOther] = useState(false);

  const [studentName, setStudentName] = useState(user?.displayName || '');
  const [college, setCollege] = useState(selectedCollege);
  const [feedbackNote, setFeedbackNote] = useState('');

  const [pendingStance, setPendingStance] = useState<IdeaStance>('I Agree with This Idea');
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [securedPageOpen, setSecuredPageOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [rewardModalOpen, setRewardModalOpen] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    setCollege(selectedCollege);
  }, [selectedCollege]);

  useEffect(() => {
    if (user?.displayName && !studentName) {
      setStudentName(user.displayName);
    }
  }, [user, studentName]);

  useEffect(() => {
    let active = true;
    getDeviceVoteId().then((id) => {
      if (active) setDeviceId(id);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setExistingVote(null);
      const localUid = getLocalDeviceVotedUid();
      setDeviceAlreadyVotedByOther(Boolean(localUid));
      return;
    }

    let cancelled = false;
    const checkExisting = async () => {
      setCheckingExisting(true);
      const votePath = `phase2_votes/${user.uid}`;
      try {
        const currentDeviceId = deviceId || (await getDeviceVoteId());
        if (!deviceId && !cancelled) setDeviceId(currentDeviceId);

        const voteSnap = await getDoc(doc(db, 'phase2_votes', user.uid));
        if (!cancelled && voteSnap.exists()) {
          const data = voteSnap.data();
          setExistingVote({
            studentUid: data.studentUid,
            deviceId: data.deviceId,
            studentName: data.studentName,
            college: data.college,
            projectLiked: data.projectLiked ?? 'Yes, I like it',
            q1WouldUse: data.q1WouldUse,
            q2TopFeature: data.q2TopFeature,
            q3OrderingMethod: data.q3OrderingMethod,
            q4MealCombos: data.q4MealCombos,
            q5RecommendScore: Number(data.q5RecommendScore),
            termsAccepted: Boolean(data.termsAccepted),
            feedbackNote: data.feedbackNote,
            submittedAt: data.submittedAt ?? null,
          });
          setDeviceAlreadyVotedByOther(false);
          markLocalDeviceVoted(user.uid);
        } else if (!cancelled) {
          setExistingVote(null);
          const localUid = getLocalDeviceVotedUid();
          if (user.emailVerified && currentDeviceId) {
            const devSnap = await getDoc(doc(db, 'device_votes', currentDeviceId));
            if (!cancelled) {
              if (devSnap.exists()) {
                setDeviceAlreadyVotedByOther(devSnap.data()?.voterUid !== user.uid);
              } else {
                setDeviceAlreadyVotedByOther(Boolean(localUid && localUid !== user.uid));
              }
            }
          } else {
            setDeviceAlreadyVotedByOther(Boolean(localUid && localUid !== user.uid));
          }
        }
      } catch (err) {
        if (!cancelled) {
          handleFirestoreError(err, OperationType.GET, votePath);
        }
      } finally {
        if (!cancelled) setCheckingExisting(false);
      }
    };

    checkExisting();
    return () => {
      cancelled = true;
    };
  }, [user, deviceId]);

  const countdown = getCountdownParts(
    siteConfig.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt,
    nowMs
  );
  const votingStatus = siteConfig.votingStatus || 'auto';
  const isVotingStopped = votingStatus === 'stopped';
  const isVotingActive =
    votingStatus === 'started' || (votingStatus === 'auto' && countdown.isOpen);

  const handleOpenTermsForStance = (stance: IdeaStance) => {
    setSubmitError(null);
    if (isVotingStopped) {
      setSubmitError('Voting is currently stopped by the administrator.');
      return;
    }
    if (!isVotingActive) {
      setSubmitError(
        `Voting opens on ${countdown.targetDate.toLocaleDateString(undefined, {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}.`
      );
      return;
    }
    if (!votingUnlocked) {
      setSubmitError(
        `Please stay inside the Full-Page Prototype for ${requiredDwellSeconds} seconds before voting.`
      );
      return;
    }
    if (!user || !user.emailVerified) {
      setSubmitError('Verified Google Mail login is mandatory to cast your vote.');
      return;
    }
    const cleanName = (studentName || user.displayName || '').trim();
    if (!cleanName) {
      setSubmitError('Please enter your full name before continuing to Terms & Conditions.');
      return;
    }
    setPendingStance(stance);
    setTermsModalOpen(true);
  };

  const handleConfirmVoteAfterTerms = async () => {
    setSubmitError(null);
    if (!user || !user.emailVerified) {
      setSubmitError('Verified Google Mail login is mandatory to cast your vote.');
      return;
    }
    const cleanName = (studentName || user.displayName || '').trim();
    if (!cleanName) {
      setSubmitError('Please enter your full name.');
      return;
    }

    if (!navigator.geolocation) {
      setSubmitError('Geolocation is not supported by your browser.');
      return;
    }

    setSubmitting(true);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        await submitVoteWithLocation(latitude, longitude);
      },
      (error) => {
        setSubmitting(false);
        switch (error.code) {
          case error.PERMISSION_DENIED:
            setSubmitError('Location access was denied. Please allow location access in your browser to cast your verified vote.');
            break;
          case error.POSITION_UNAVAILABLE:
            setSubmitError('Location information is unavailable.');
            break;
          case error.TIMEOUT:
            setSubmitError('Location request timed out. Please try again.');
            break;
          default:
            setSubmitError('An unknown error occurred while requesting location access.');
            break;
        }
      },
      { timeout: 12000, enableHighAccuracy: true }
    );
  };

  const submitVoteWithLocation = async (latitude: number, longitude: number) => {
    const currentDeviceId = deviceId || (await getDeviceVoteId());
    const votePath = `phase2_votes/${user!.uid}`;

    try {
      const [alreadyVote, alreadyDevice] = await Promise.all([
        getDoc(doc(db, 'phase2_votes', user!.uid)),
        getDoc(doc(db, 'device_votes', currentDeviceId)),
      ]);

      if (alreadyVote.exists()) {
        const data = alreadyVote.data();
        setExistingVote({
          studentUid: data.studentUid,
          deviceId: data.deviceId,
          studentName: data.studentName,
          college: data.college,
          projectLiked: data.projectLiked ?? 'Yes, I like it',
          q1WouldUse: data.q1WouldUse,
          q2TopFeature: data.q2TopFeature,
          q3OrderingMethod: data.q3OrderingMethod,
          q4MealCombos: data.q4MealCombos,
          q5RecommendScore: Number(data.q5RecommendScore),
          termsAccepted: Boolean(data.termsAccepted),
          feedbackNote: data.feedbackNote,
          submittedAt: data.submittedAt ?? null,
          latitude: data.latitude,
          longitude: data.longitude,
        });
        setTermsModalOpen(false);
        setSecuredPageOpen(true);
        setSubmitting(false);
        return;
      }

      if (alreadyDevice.exists()) {
        setDeviceAlreadyVotedByOther(true);
        setSubmitError('One Device, One Vote only: a vote has already been cast from this device.');
        setSubmitting(false);
        return;
      }

      const agreed = pendingStance === 'I Agree with This Idea';
      const cleanName = (studentName || user!.displayName || '').trim();
      const votePayload: Record<string, unknown> = {
        studentUid: user!.uid,
        deviceId: currentDeviceId,
        studentName: cleanName.slice(0, 100),
        college: college.slice(0, 120),
        projectLiked: agreed ? 'Yes, I like it' : 'No',
        q1WouldUse: agreed ? 'Yes, definitely' : 'No',
        q2TopFeature: 'Campus Food Ordering',
        q3OrderingMethod: 'Both',
        q4MealCombos: agreed ? 'Yes, very much' : 'Somewhat',
        q5RecommendScore: agreed ? 5 : 1,
        termsAccepted: true,
        latitude,
        longitude,
        submittedAt: serverTimestamp(),
      };
      const cleanNote = feedbackNote.trim().slice(0, 400);
      if (cleanNote.length > 0) {
        votePayload.feedbackNote = cleanNote;
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'phase2_votes', user!.uid), votePayload);
      batch.set(doc(db, 'device_votes', currentDeviceId), {
        deviceId: currentDeviceId,
        voterUid: user!.uid,
        votedAt: serverTimestamp(),
      });
      await batch.commit();

      markLocalDeviceVoted(user!.uid);
      const confirmed = await getDoc(doc(db, 'phase2_votes', user!.uid));
      const cData = confirmed.data();
      setExistingVote({
        studentUid: user!.uid,
        deviceId: currentDeviceId,
        studentName: cleanName,
        college,
        projectLiked: agreed ? 'Yes, I like it' : 'No',
        q1WouldUse: agreed ? 'Yes, definitely' : 'No',
        q2TopFeature: 'Campus Food Ordering',
        q3OrderingMethod: 'Both',
        q4MealCombos: agreed ? 'Yes, very much' : 'Somewhat',
        q5RecommendScore: agreed ? 5 : 1,
        termsAccepted: true,
        feedbackNote: cleanNote || undefined,
        submittedAt: cData?.submittedAt ?? null,
        latitude,
        longitude,
      });
      setTermsModalOpen(false);
      setJustSubmitted(true);
      setSecuredPageOpen(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, votePath);
    } finally {
      setSubmitting(false);
    }
  };

  const dwellPct = Math.min(100, Math.round((prototypeDwellSeconds / requiredDwellSeconds) * 100));
  const formattedOpenDate = countdown.targetDate.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <section id="phase2-voting" className="py-16 border-t border-slate-200 bg-[#F8F9FB]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
            {siteConfig.rewardSponsorText} · First {siteConfig.rewardCap} Votes
          </p>
          <h2 className="text-3xl font-extrabold text-[#1C1E26] mt-2 text-balance">
            Review Full Plan &amp; Cast 1-Click Vote to Get ₹{siteConfig.rewardAmountInr}
          </h2>
          <p className="text-base text-slate-600 mt-2 leading-relaxed">
            Like our Phase 1 voting page, inspect our daily 9–11 PM &amp; 1:20–2:10 AM plan and prototype, then cast 1 simple verified vote. Verified Mail login &amp; strictly One Device = One Vote apply.
          </p>
        </div>

        {/* Rule Badges Strip (Unboxed typographic bar) */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 border-y border-slate-200 py-3">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C1E26]">
            <CalendarClock className="w-4 h-4 text-[#FC8019]" />
            {isVotingStopped
              ? 'Voting Stopped by Admin'
              : isVotingActive
                ? 'Voting Live Now'
                : `Opens ${formattedOpenDate}`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C1E26]">
            <MailCheck className="w-4 h-4 text-[#FC8019]" />
            Verified Mail Login Required
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C1E26]">
            <Smartphone className="w-4 h-4 text-[#FC8019]" />
            One Device · One Vote Only
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <Gift className="w-4 h-4" />
            ₹{siteConfig.rewardAmountInr} Instant UPI / 720p QR Claim
          </span>
        </div>

        {/* VOTING STOPPED BY ADMIN BANNER */}
        {isVotingStopped && !existingVote && (
          <div className="bg-white border border-amber-200 rounded-2xl p-6 sm:p-8 space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-700">
              <Lock className="w-4 h-4" />
              Voting Paused by Administrator
            </div>
            <h3 className="text-xl font-bold text-[#1C1E26]">
              Phase 2 Voting Is Currently Stopped
            </h3>
            <p className="text-sm text-slate-600">
              The administrator has temporarily paused new votes. Voting will reopen once started by the admin.
            </p>
          </div>
        )}

        {/* LIVE COUNTDOWN TIMER WHEN IN AUTO MODE BEFORE OPENING DATE (26TH) */}
        {!isVotingStopped && !isVotingActive && (
          <div className="bg-[#1C1E26] text-white rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
                Voting Opens on {formattedOpenDate}
              </p>
              <h3 className="text-xl sm:text-2xl font-extrabold">
                Countdown to Phase 2 Voting &amp; ₹{siteConfig.rewardAmountInr} Reward
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
                Voting opens at 12:00 AM on the 26th of this month. Click Vote once the timer completes to view the 5-second prototype and cast your vote.
              </p>
            </div>

            <div className="grid grid-cols-4 gap-3 sm:gap-4">
              {[
                { label: 'Days', value: countdown.days },
                { label: 'Hours', value: countdown.hours },
                { label: 'Minutes', value: countdown.minutes },
                { label: 'Seconds', value: countdown.seconds },
              ].map((unit) => (
                <div
                  key={unit.label}
                  className="rounded-2xl bg-white/5 border border-white/10 p-4 text-center"
                >
                  <p className="text-2xl sm:text-4xl font-extrabold font-mono tabular-nums text-[#FC8019]">
                    {String(unit.value).padStart(2, '0')}
                  </p>
                  <p className="text-[11px] uppercase tracking-wider text-slate-300 mt-1">
                    {unit.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ONLY SHOW VOTING GATE / BALLOT WHEN VOTING IS ACTIVE (OR SHOW EXISTING VOTE IF ALREADY RECORDED) */}
        {(isVotingActive || existingVote) && (
          <>
            {/* Prototype Stay Rule (5-8s) */}
            {!votingUnlocked && !existingVote && (
              <div className="bg-white border border-[#FC8019]/40 rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-xl">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FC8019]">
                      <Clock className="w-4 h-4" />
                      Prototype Review Rule · Stay {requiredDwellSeconds} Seconds in Prototype
                    </div>
                    <h3 className="text-xl font-bold text-[#1C1E26]">
                      Click Vote to review our {requiredDwellSeconds}-second Prototype &amp; cast your vote
                    </h3>
                    <p className="text-sm text-slate-600">
                      Clicking Vote opens our interactive prototype for {requiredDwellSeconds} seconds, then lets you stay in the prototype or submit your ₹{siteConfig.rewardAmountInr} reward vote.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenPrototype}
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white font-bold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Vote className="w-4 h-4" />
                    Vote
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                    <span>Prototype review progress</span>
                    <span className="font-mono tabular-nums font-bold text-[#1C1E26]">
                      {Math.min(prototypeDwellSeconds, requiredDwellSeconds)}s / {requiredDwellSeconds}s
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#FC8019] rounded-full transition-all duration-300"
                      style={{ width: `${dwellPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Authenticated + One Device Check & 1-Button Ballot */}
            {votingUnlocked || existingVote ? (
              !user ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-xl">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="w-4 h-4" />
                      Mail Login Mandatory · One Device, One Vote
                    </div>
                    <h3 className="text-xl font-bold text-[#1C1E26]">
                      Sign in with Google Mail to Cast Vote &amp; Get ₹{siteConfig.rewardAmountInr}
                    </h3>
                    <p className="text-sm text-slate-600">
                      Verified Google email login is required before voting. Each device and email account is locked to one vote only.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => signInWithGoogle()}
                    className="px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In with Mail to Vote
                  </button>
                </div>
              ) : checkingExisting ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
                  Verifying mail &amp; device voting eligibility...
                </div>
              ) : existingVote ? (
                <div className="bg-white border border-emerald-200 rounded-2xl p-8 space-y-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-lg font-bold text-[#1C1E26]">
                          {justSubmitted
                            ? `Vote Done! 256-Bit Secured Receipt & ₹${siteConfig.rewardAmountInr} Ready`
                            : 'Verified Vote Recorded (256-Bit Secured · 1 Per Device & Mail)'}
                        </h3>
                        <p className="text-sm text-slate-600 mt-0.5">
                          <span className="font-semibold">{existingVote.studentName}</span> ({existingVote.college}) ·{' '}
                          <span className="font-semibold text-[#1C1E26]">
                            {existingVote.projectLiked === 'No'
                              ? 'I Do Not Agree with This Idea'
                              : 'I Agree with This Idea'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSecuredPageOpen(true)}
                        className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#1C1E26] hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5 text-emerald-400" />
                        256-Bit Secured Page &amp; Feedback
                      </button>
                      <button
                        type="button"
                        onClick={() => setRewardModalOpen(true)}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Gift className="w-4 h-4" />
                        Open ₹{siteConfig.rewardAmountInr} Reward Page
                      </button>
                    </div>
                  </div>
                </div>
              ) : deviceAlreadyVotedByOther ? (
                <div className="bg-white border border-amber-200 rounded-2xl p-8 flex items-start gap-4">
                  <ShieldAlert className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-[#1C1E26]">
                      One Device · One Vote Limit Reached
                    </h3>
                    <p className="text-sm text-slate-700">
                      This device has already been used to cast a verified Phase 2 vote. To keep the ₹{siteConfig.rewardAmountInr} voting reward fair across students, multiple accounts on the same device are blocked.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      Mail Verified ({user.email}) · {requiredDwellSeconds}s Review Done
                    </div>
                    <span className="text-xs font-semibold text-[#FC8019]">
                      Choose Option -&gt; Read T&amp;C &amp; Tick Box -&gt; 256-Bit Secured Page
                    </span>
                  </div>

                  {/* Quick Summary of Full Plan */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl bg-[#F8F9FB] border border-slate-200">
                      <p className="font-semibold text-[#FC8019]">Section 1 · Night Orders</p>
                      <p className="font-bold text-[#1C1E26] mt-0.5">{siteConfig.slot1Title}</p>
                      <p className="text-slate-500 mt-0.5">{siteConfig.slot1Delivery}</p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F8F9FB] border border-slate-200">
                      <p className="font-semibold text-[#FC8019]">Section 2 · Midnight Slot</p>
                      <p className="font-bold text-[#1C1E26] mt-0.5">{siteConfig.slot2Title}</p>
                      <p className="text-slate-500 mt-0.5">{siteConfig.slot2Delivery}</p>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F8F9FB] border border-slate-200">
                      <p className="font-semibold text-emerald-700">Section 3 · Clearance</p>
                      <p className="font-bold text-[#1C1E26] mt-0.5">Operations Manager Gate</p>
                      <p className="text-slate-500 mt-0.5">{siteConfig.managerRuleLabel}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Campus / College
                      </label>
                      <select
                        value={college}
                        onChange={(e) => setCollege(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#FC8019]"
                      >
                        {CAMPUSES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {submitError && (
                    <p className="text-xs font-medium text-red-600">{submitError}</p>
                  )}

                  {/* Equal Two-Option Vote Choice: Both Open T&C -> Tick Box -> 256-Bit Secured Page -> Feedback & ₹10 Reward */}
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="font-semibold text-[#1C1E26]">
                        Choose your decision to open Terms &amp; Conditions and cast your vote:
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-500">
                        <Lock className="w-3.5 h-3.5 text-[#FC8019]" />
                        Both choices get the exact same ₹{siteConfig.rewardAmountInr} reward
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleOpenTermsForStance('I Agree with This Idea')}
                        className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white font-bold text-sm transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ThumbsUp className="w-4 h-4" />
                        I Agree with This Idea
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenTermsForStance('I Do Not Agree with This Idea')}
                        className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-[#1C1E26] hover:bg-slate-800 text-white font-bold text-sm transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ThumbsDown className="w-4 h-4" />
                        I Do Not Agree with This Idea
                      </button>
                    </div>
                  </div>
                </div>
              )
            ) : null}
          </>
        )}
      </div>

      {user && (
        <VotingTermsModal
          isOpen={termsModalOpen}
          stance={pendingStance}
          onChangeStance={setPendingStance}
          studentName={(studentName || user.displayName || 'Campus Student').trim()}
          studentEmail={user.email || ''}
          college={college}
          feedbackNote={feedbackNote}
          onChangeFeedbackNote={setFeedbackNote}
          submitting={submitting}
          submitError={submitError}
          siteConfig={siteConfig}
          onClose={() => {
            if (!submitting) setTermsModalOpen(false);
          }}
          onConfirmVote={handleConfirmVoteAfterTerms}
        />
      )}

      {user && existingVote && (
        <SecuredVotePortal
          isOpen={securedPageOpen}
          user={user}
          vote={existingVote}
          siteConfig={siteConfig}
          onClose={() => setSecuredPageOpen(false)}
          onOpenRewardPage={() => setRewardModalOpen(true)}
        />
      )}

      {user && existingVote && (
        <RewardClaimPanel
          user={user}
          selectedCollege={existingVote.college || selectedCollege}
          defaultName={existingVote.studentName}
          isModalOpen={rewardModalOpen}
          onCloseModal={() => setRewardModalOpen(false)}
          siteConfig={siteConfig}
        />
      )}
    </section>
  );
}
