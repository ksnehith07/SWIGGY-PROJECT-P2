import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { type User } from 'firebase/auth';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Gift,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Package,
  Pencil,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Users,
  Vote,
  X,
} from 'lucide-react';
import {
  CAMPUSES,
  DEFAULT_SITE_CONFIG,
  ORDER_TRACKING_STAGES,
  PHASE1_BASELINE,
  type Phase1Summary,
  type SiteConfig,
  type VotingStatus,
} from '../data/campusData';
import { clearLocalDeviceVoted } from '../lib/deviceFingerprint';
import {
  ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isAuthorizedAdmin,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from '../lib/firebase';
import type { Phase2VoteRecord } from './Phase2VotingSection';
import type { RewardClaimRecord } from './RewardClaimPanel';
import type { StudentFeedbackRecord } from './SecuredVotePortal';

type AdminSection =
  | 'overview'
  | 'rewards'
  | 'phase2'
  | 'users'
  | 'orders'
  | 'pages'
  | 'phase1';

interface AdminUserRecord {
  uid: string;
  displayName: string;
  email: string;
  college: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface AdminDemoOrderRecord {
  orderId: string;
  studentUid: string;
  restaurantName: string;
  fulfillmentMode: 'Campus Pickup' | 'Campus Delivery';
  totalAmount: number;
  stageIndex: number;
  itemCount: number;
  createdAt?: Timestamp | null;
}

interface AdminGroupOrderRecord {
  groupId: string;
  hostUid: string;
  hostName: string;
  college: string;
  restaurantId: string;
  restaurantName: string;
  status: 'open' | 'placed';
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface AdminAnalyticsDashboardProps {
  user: User | null;
  siteConfig: SiteConfig;
  phase1Summary: Phase1Summary;
  onBackToSite: () => void;
}

function escapeCsv(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function AdminAnalyticsDashboard({
  user,
  siteConfig,
  phase1Summary,
  onBackToSite,
}: AdminAnalyticsDashboardProps) {
  const isAdmin = isAuthorizedAdmin(user);
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [loading, setLoading] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [adminSignInError, setAdminSignInError] = useState<string | null>(null);
  const [adminSignInPending, setAdminSignInPending] = useState(false);

  // Live Firestore Collections
  const [phase2Votes, setPhase2Votes] = useState<Phase2VoteRecord[]>([]);
  const [studentFeedbacks, setStudentFeedbacks] = useState<StudentFeedbackRecord[]>([]);
  const [rewardClaims, setRewardClaims] = useState<RewardClaimRecord[]>([]);
  const [usersList, setUsersList] = useState<AdminUserRecord[]>([]);
  const [demoOrders, setDemoOrders] = useState<AdminDemoOrderRecord[]>([]);
  const [groupOrders, setGroupOrders] = useState<AdminGroupOrderRecord[]>([]);
  const [counterCount, setCounterCount] = useState<number>(0);

  // Filters
  const [voteSearch, setVoteSearch] = useState('');
  const [rewardSearch, setRewardSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');

  // Inline 2-step delete confirmations (never window.confirm)
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Rewards payout editing & modals
  const [draftStatus, setDraftStatus] = useState<Record<string, RewardClaimRecord['paymentStatus']>>(
    {}
  );
  const [draftUtr, setDraftUtr] = useState<Record<string, string>>({});
  const [copiedUpiUid, setCopiedUpiUid] = useState<string | null>(null);
  const [qrPreviewClaim, setQrPreviewClaim] = useState<RewardClaimRecord | null>(null);
  const [mailModalClaim, setMailModalClaim] = useState<RewardClaimRecord | null>(null);
  const [mailCopied, setMailCopied] = useState(false);

  // Inline User editing
  const [editingUserUid, setEditingUserUid] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserCollege, setEditUserCollege] = useState<string>(CAMPUSES[0]);

  // Edit User Pages (/site_config/main)
  const [pageDraft, setPageDraft] = useState<SiteConfig>({
    ...DEFAULT_SITE_CONFIG,
    ...siteConfig,
    votingOpenAt: siteConfig.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt,
    votingStatus: siteConfig.votingStatus || DEFAULT_SITE_CONFIG.votingStatus,
  });
  const [pageDirty, setPageDirty] = useState(false);
  const [savingPageConfig, setSavingPageConfig] = useState(false);

  // Edit Phase 1 Vote Count (/phase1_summary/baseline)
  const [phase1Draft, setPhase1Draft] = useState<Phase1Summary>(phase1Summary);
  const [phase1Dirty, setPhase1Dirty] = useState(false);
  const [savingPhase1, setSavingPhase1] = useState(false);

  const handleAdminSignIn = async () => {
    setAdminSignInError(null);
    setAdminSignInPending(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAdminSignInError(
        err instanceof Error ? err.message : 'Google sign-in could not be completed.'
      );
    } finally {
      setAdminSignInPending(false);
    }
  };

  useEffect(() => {
    if (!pageDirty) {
      setPageDraft({
        ...DEFAULT_SITE_CONFIG,
        ...siteConfig,
        votingOpenAt: siteConfig.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt,
        votingStatus: siteConfig.votingStatus || DEFAULT_SITE_CONFIG.votingStatus,
      });
    }
  }, [siteConfig, pageDirty]);

  useEffect(() => {
    if (!phase1Dirty) {
      setPhase1Draft(phase1Summary);
    }
  }, [phase1Summary, phase1Dirty]);

  useEffect(() => {
    if (!isAdmin) {
      setPhase2Votes([]);
      setStudentFeedbacks([]);
      setRewardClaims([]);
      setUsersList([]);
      setDemoOrders([]);
      setGroupOrders([]);
      return;
    }

    setLoading(true);

    const unsubVotes = onSnapshot(
      query(collection(db, 'phase2_votes'), orderBy('submittedAt', 'desc')),
      (snap) => {
        setPhase2Votes(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              studentUid: data.studentUid,
              deviceId: typeof data.deviceId === 'string' ? data.deviceId : undefined,
              studentName: data.studentName,
              college: data.college,
              projectLiked: data.projectLiked ?? 'Yes, I like it',
              q1WouldUse: data.q1WouldUse,
              q2TopFeature: data.q2TopFeature,
              q3OrderingMethod: data.q3OrderingMethod,
              q4MealCombos: data.q4MealCombos,
              q5RecommendScore: Number(data.q5RecommendScore),
              termsAccepted: Boolean(data.termsAccepted),
              latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
              longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
              feedbackNote: data.feedbackNote,
              submittedAt: data.submittedAt ?? null,
            };
          })
        );
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'phase2_votes');
      }
    );

    const unsubRewards = onSnapshot(
      query(collection(db, 'reward_claims'), orderBy('claimNumber', 'asc')),
      (snap) => {
        setRewardClaims(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: data.uid,
              claimNumber: Number(data.claimNumber),
              claimantName: data.claimantName,
              payoutMethod: data.payoutMethod,
              upiId: data.upiId,
              qrImageData: data.qrImageData,
              bankingName: data.bankingName,
              emailId: data.emailId,
              college: data.college,
              rewardAmount: Number(data.rewardAmount),
              paymentStatus: data.paymentStatus,
              transactionRef: data.transactionRef,
              mailSent: Boolean(data.mailSent),
              mailSentAt: data.mailSentAt ?? null,
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reward_claims')
    );

    const unsubCounter = onSnapshot(
      doc(db, 'reward_meta', 'counter'),
      (snap) => {
        setCounterCount(snap.exists() ? Number(snap.data()?.claimedCount ?? 0) : 0);
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'reward_meta/counter')
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), orderBy('updatedAt', 'desc')),
      (snap) => {
        setUsersList(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: data.uid,
              displayName: data.displayName,
              email: data.email,
              college: data.college,
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubDemoOrders = onSnapshot(
      query(collection(db, 'demo_orders'), orderBy('createdAt', 'desc')),
      (snap) => {
        setDemoOrders(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              orderId: data.orderId,
              studentUid: data.studentUid,
              restaurantName: data.restaurantName,
              fulfillmentMode: data.fulfillmentMode,
              totalAmount: Number(data.totalAmount),
              stageIndex: Number(data.stageIndex),
              itemCount: Number(data.itemCount),
              createdAt: data.createdAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'demo_orders')
    );

    const unsubGroupOrders = onSnapshot(
      query(collection(db, 'group_orders'), orderBy('createdAt', 'desc')),
      (snap) => {
        setGroupOrders(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              groupId: data.groupId,
              hostUid: data.hostUid,
              hostName: data.hostName,
              college: data.college,
              restaurantId: data.restaurantId,
              restaurantName: data.restaurantName,
              status: data.status,
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'group_orders')
    );

    const unsubFeedback = onSnapshot(
      query(collection(db, 'student_feedback'), orderBy('updatedAt', 'desc')),
      (snap) => {
        setStudentFeedbacks(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: data.uid,
              studentName: data.studentName,
              college: data.college,
              email: data.email,
              ideaStance:
                data.ideaStance === 'I Do Not Agree with This Idea'
                  ? 'I Do Not Agree with This Idea'
                  : 'I Agree with This Idea',
              message: data.message,
              createdAt: data.createdAt ?? null,
              updatedAt: data.updatedAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'student_feedback')
    );

    return () => {
      unsubVotes();
      unsubFeedback();
      unsubRewards();
      unsubCounter();
      unsubUsers();
      unsubDemoOrders();
      unsubGroupOrders();
    };
  }, [isAdmin]);

  const notify = (msg: string) => {
    setActionError(null);
    setActionBanner(msg);
  };

  const voteStats = useMemo(() => {
    const total = phase2Votes.length;
    const agreedCount = phase2Votes.filter((v) => v.projectLiked !== 'No').length;
    const disagreedCount = phase2Votes.filter((v) => v.projectLiked === 'No').length;
    const likedCount = agreedCount;
    const positiveUse = phase2Votes.filter(
      (v) => v.q1WouldUse === 'Yes, definitely' || v.q1WouldUse === 'Probably yes'
    ).length;
    const avgScore =
      total > 0
        ? (phase2Votes.reduce((s, v) => s + v.q5RecommendScore, 0) / total).toFixed(2)
        : '0.00';

    const featureCounts: Record<string, number> = {
      'Campus Food Ordering': 0,
      'Student Exclusive Deals': 0,
      'Group Ordering': 0,
      'Campus Pickup': 0,
      'Order Tracking': 0,
    };
    const methodCounts: Record<string, number> = {
      'Campus Delivery': 0,
      'Campus Pickup': 0,
      Both: 0,
    };
    const q1Counts: Record<string, number> = {
      'Yes, definitely': 0,
      'Probably yes': 0,
      'Not sure': 0,
      No: 0,
    };

    phase2Votes.forEach((v) => {
      if (v.q2TopFeature in featureCounts) featureCounts[v.q2TopFeature] += 1;
      if (v.q3OrderingMethod in methodCounts) methodCounts[v.q3OrderingMethod] += 1;
      if (v.q1WouldUse in q1Counts) q1Counts[v.q1WouldUse] += 1;
    });

    return {
      total,
      agreedCount,
      disagreedCount,
      likedPct: total > 0 ? Math.round((likedCount / total) * 100) : 0,
      adoptionPct: total > 0 ? Math.round((positiveUse / total) * 100) : 0,
      avgScore,
      featureCounts,
      methodCounts,
      q1Counts,
    };
  }, [phase2Votes]);

  const rewardStats = useMemo(() => {
    const total = rewardClaims.length;
    const paidClaims = rewardClaims.filter((r) => r.paymentStatus === 'Paid');
    const paidCount = paidClaims.length;
    const pendingCount = total - paidCount;
    const mailedCount = rewardClaims.filter((r) => r.mailSent).length;
    const totalInr = rewardClaims.reduce((s, r) => s + r.rewardAmount, 0);
    const paidInr = paidClaims.reduce((s, r) => s + r.rewardAmount, 0);
    return {
      total,
      paidCount,
      pendingCount,
      mailedCount,
      totalInr,
      paidInr,
    };
  }, [rewardClaims]);

  const filteredVotes = useMemo(() => {
    const q = voteSearch.trim().toLowerCase();
    if (!q) return phase2Votes;
    return phase2Votes.filter(
      (v) =>
        v.studentName.toLowerCase().includes(q) ||
        v.college.toLowerCase().includes(q) ||
        v.q2TopFeature.toLowerCase().includes(q) ||
        (v.feedbackNote || '').toLowerCase().includes(q)
    );
  }, [phase2Votes, voteSearch]);

  const filteredRewards = useMemo(() => {
    const q = rewardSearch.trim().toLowerCase();
    if (!q) return rewardClaims;
    return rewardClaims.filter(
      (r) =>
        r.claimantName.toLowerCase().includes(q) ||
        r.bankingName.toLowerCase().includes(q) ||
        r.emailId.toLowerCase().includes(q) ||
        (r.upiId || '').toLowerCase().includes(q) ||
        r.college.toLowerCase().includes(q)
    );
  }, [rewardClaims, rewardSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return usersList;
    return usersList.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.college.toLowerCase().includes(q)
    );
  }, [usersList, userSearch]);

  // CSV Exports
  const handleExportVotesCsv = () => {
    const headers = [
      'Student UID',
      'Student Name',
      'College',
      'Idea Stance',
      'T&C Accepted',
      'Q1 Would Use',
      'Q2 Top Feature',
      'Q3 Preferred Method',
      'Q4 Meal Combos',
      'Q5 Recommend Score',
      'Feedback Note',
      'Submitted At',
    ];
    const rows = phase2Votes.map((v) => [
      escapeCsv(v.studentUid),
      escapeCsv(v.studentName),
      escapeCsv(v.college),
      escapeCsv(v.projectLiked === 'No' ? 'I Do Not Agree with This Idea' : 'I Agree with This Idea'),
      escapeCsv(v.termsAccepted ? 'Yes' : 'No'),
      escapeCsv(v.q1WouldUse),
      escapeCsv(v.q2TopFeature),
      escapeCsv(v.q3OrderingMethod),
      escapeCsv(v.q4MealCombos),
      escapeCsv(v.q5RecommendScore),
      escapeCsv(v.feedbackNote || ''),
      escapeCsv(v.submittedAt ? v.submittedAt.toDate().toISOString() : ''),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `swiggy-campus-phase2-votes-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportRewardsCsv = () => {
    const headers = [
      'Claim #',
      'Student Name',
      'Banking Name',
      'Mail ID',
      'College',
      'Payout Method',
      'UPI ID',
      'Amount INR',
      'Payment Status',
      'Transaction Ref',
      'Mail Sent',
    ];
    const rows = rewardClaims.map((r) => [
      escapeCsv(r.claimNumber),
      escapeCsv(r.claimantName),
      escapeCsv(r.bankingName),
      escapeCsv(r.emailId),
      escapeCsv(r.college),
      escapeCsv(r.payoutMethod),
      escapeCsv(r.upiId || 'QR Uploaded'),
      escapeCsv(r.rewardAmount),
      escapeCsv(r.paymentStatus),
      escapeCsv(r.transactionRef || ''),
      escapeCsv(r.mailSent ? 'Yes' : 'No'),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `swiggy-campus-rewards-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Reward CRUD
  const handleUpdatePaymentStatus = async (claim: RewardClaimRecord) => {
    const nextStatus = draftStatus[claim.uid] ?? claim.paymentStatus;
    const nextUtr = (draftUtr[claim.uid] ?? claim.transactionRef ?? '').trim().slice(0, 100);
    setBusyKey(`reward_save_${claim.uid}`);
    const path = `reward_claims/${claim.uid}`;
    try {
      await updateDoc(doc(db, 'reward_claims', claim.uid), {
        paymentStatus: nextStatus,
        transactionRef: nextUtr,
        updatedAt: serverTimestamp(),
      });
      notify(`Updated claim #${claim.claimNumber} (${claim.claimantName}) to ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteRewardClaim = async (claim: RewardClaimRecord) => {
    setBusyKey(`reward_del_${claim.uid}`);
    const path = `reward_claims/${claim.uid}`;
    try {
      const counterRef = doc(db, 'reward_meta', 'counter');
      const counterSnap = await getDoc(counterRef);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'reward_claims', claim.uid));
      const nextCount = Math.max(0, rewardClaims.length - 1);
      if (counterSnap.exists()) {
        batch.update(counterRef, {
          claimedCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setConfirmDeleteKey(null);
      notify(`Deleted reward claim #${claim.claimNumber} (${claim.claimantName}) and synced counter to ${nextCount}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncRewardCounter = async () => {
    setBusyKey('sync_counter');
    try {
      await setDoc(doc(db, 'reward_meta', 'counter'), {
        claimedCount: rewardClaims.length,
        maxClaims: siteConfig.rewardCap,
        rewardAmountInr: siteConfig.rewardAmountInr,
        updatedAt: serverTimestamp(),
      });
      notify(`Synced reward counter to ${rewardClaims.length} / ${siteConfig.rewardCap} claims.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'reward_meta/counter');
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkMailSent = async (claim: RewardClaimRecord) => {
    setBusyKey(`reward_mail_${claim.uid}`);
    try {
      await updateDoc(doc(db, 'reward_claims', claim.uid), {
        mailSent: true,
        mailSentAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify(`Marked confirmation mail sent for ${claim.emailId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reward_claims/${claim.uid}`);
    } finally {
      setBusyKey(null);
    }
  };

  const buildRewardEmail = (claim: RewardClaimRecord) => {
    const subject = `Swiggy Campus Connect — ₹${claim.rewardAmount} Voting Reward Update (Claim #${claim.claimNumber})`;
    const statusLine =
      claim.paymentStatus === 'Paid'
        ? `Your ₹${claim.rewardAmount} voting reward sponsored by K. Snehith has been PAID${
            claim.transactionRef ? ` (UTR / Ref: ${claim.transactionRef})` : ''
          }.`
        : `Your ₹${claim.rewardAmount} voting reward sponsored by K. Snehith is currently marked as: ${claim.paymentStatus}.`;

    const body = [
      `Hi ${claim.claimantName},`,
      '',
      `Thank you for reviewing the Swiggy Campus Connect prototype and submitting your verified Phase 2 vote!`,
      '',
      statusLine,
      '',
      `Reward Claim #${claim.claimNumber} of ${siteConfig.rewardCap}`,
      `Banking Name: ${claim.bankingName}`,
      `Payout Method: ${claim.payoutMethod}${claim.upiId ? ` (${claim.upiId})` : ''}`,
      `College: ${claim.college}`,
      '',
      `Best regards,`,
      `K. Snehith`,
      `Team Lead · Swiggy Campus Connect`,
    ].join('\n');

    return {
      subject,
      body,
      mailtoHref: `mailto:${encodeURIComponent(claim.emailId)}?subject=${encodeURIComponent(
        subject
      )}&body=${encodeURIComponent(body)}`,
    };
  };

  // Phase 2 Vote Delete (also removes One-Device lock when deviceId is recorded)
  const handleDeleteVote = async (vote: Phase2VoteRecord) => {
    setBusyKey(`vote_del_${vote.studentUid}`);
    const path = `phase2_votes/${vote.studentUid}`;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'phase2_votes', vote.studentUid));
      if (vote.deviceId && /^[a-zA-Z0-9_-]{1,128}$/.test(vote.deviceId)) {
        batch.delete(doc(db, 'device_votes', vote.deviceId));
      }
      await batch.commit();
      clearLocalDeviceVoted();
      setConfirmDeleteKey(null);
      notify(`Deleted Phase 2 vote by ${vote.studentName} and cleared device vote lock.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteFeedback = async (fb: StudentFeedbackRecord) => {
    setBusyKey(`fb_del_${fb.uid}`);
    const path = `student_feedback/${fb.uid}`;
    try {
      await deleteDoc(doc(db, 'student_feedback', fb.uid));
      setConfirmDeleteKey(null);
      notify(`Deleted student feedback from ${fb.studentName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyKey(null);
    }
  };

  // User Edit & Delete
  const handleStartEditUser = (u: AdminUserRecord) => {
    setEditingUserUid(u.uid);
    setEditUserName(u.displayName);
    setEditUserCollege(u.college || CAMPUSES[0]);
  };

  const handleSaveUserEdit = async (u: AdminUserRecord) => {
    const cleanName = editUserName.trim().slice(0, 100);
    if (!cleanName) {
      setActionError('Student display name cannot be empty.');
      return;
    }
    setBusyKey(`user_save_${u.uid}`);
    const path = `users/${u.uid}`;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        displayName: cleanName,
        college: editUserCollege.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      setEditingUserUid(null);
      notify(`Updated user profile for ${u.email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUser = async (u: AdminUserRecord) => {
    setBusyKey(`user_del_${u.uid}`);
    const path = `users/${u.uid}`;
    try {
      await deleteDoc(doc(db, 'users', u.uid));
      setConfirmDeleteKey(null);
      notify(`Deleted user profile for ${u.email}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyKey(null);
    }
  };

  // Demo Orders & Group Orders Admin Control
  const handleSetDemoOrderStage = async (order: AdminDemoOrderRecord, stageIndex: number) => {
    const clamped = Math.max(0, Math.min(4, stageIndex));
    setBusyKey(`order_stage_${order.orderId}`);
    const path = `demo_orders/${order.orderId}`;
    try {
      await updateDoc(doc(db, 'demo_orders', order.orderId), {
        stageIndex: clamped,
      });
      notify(`Updated order #${order.orderId} to stage 0${clamped + 1}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteDemoOrder = async (order: AdminDemoOrderRecord) => {
    setBusyKey(`order_del_${order.orderId}`);
    const path = `demo_orders/${order.orderId}`;
    try {
      await deleteDoc(doc(db, 'demo_orders', order.orderId));
      setConfirmDeleteKey(null);
      notify(`Deleted demo order #${order.orderId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleCloseGroupOrder = async (group: AdminGroupOrderRecord) => {
    setBusyKey(`group_close_${group.groupId}`);
    const path = `group_orders/${group.groupId}`;
    try {
      await updateDoc(doc(db, 'group_orders', group.groupId), {
        status: 'placed',
        updatedAt: serverTimestamp(),
      });
      notify(`Marked group session ${group.groupId} as placed.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteGroupOrder = async (group: AdminGroupOrderRecord) => {
    setBusyKey(`group_del_${group.groupId}`);
    const path = `group_orders/${group.groupId}`;
    try {
      await deleteDoc(doc(db, 'group_orders', group.groupId));
      setConfirmDeleteKey(null);
      notify(`Deleted group session ${group.groupId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    } finally {
      setBusyKey(null);
    }
  };

  // Edit User Pages (/site_config/main)
  const saveSiteConfig = async (configToSave: SiteConfig, customBanner?: string) => {
    setActionError(null);
    const votingOpenAtRaw = (configToSave.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt)
      .trim()
      .slice(0, 40);
    const votingCloseAtRaw = (configToSave.votingCloseAt || DEFAULT_SITE_CONFIG.votingCloseAt)
      .trim()
      .slice(0, 40);
    const nextVotingStatus: VotingStatus =
      configToSave.votingStatus === 'started' ||
      configToSave.votingStatus === 'stopped' ||
      configToSave.votingStatus === 'auto'
        ? configToSave.votingStatus
        : DEFAULT_SITE_CONFIG.votingStatus;

    const payload: SiteConfig = {
      heroTitle: configToSave.heroTitle.trim().slice(0, 140),
      heroSubtitle: configToSave.heroSubtitle.trim().slice(0, 400),
      slot1Title: configToSave.slot1Title.trim().slice(0, 120),
      slot1Delivery: configToSave.slot1Delivery.trim().slice(0, 120),
      slot2Title: configToSave.slot2Title.trim().slice(0, 120),
      slot2Delivery: configToSave.slot2Delivery.trim().slice(0, 120),
      managerRuleLabel: configToSave.managerRuleLabel.trim().slice(0, 160),
      requiredDwellSeconds: Math.max(5, Math.min(8, Math.round(configToSave.requiredDwellSeconds))),
      rewardAmountInr: Math.max(1, Math.min(500, Math.round(configToSave.rewardAmountInr))),
      rewardCap: Math.max(1, Math.min(1000, Math.round(configToSave.rewardCap))),
      rewardSponsorText: configToSave.rewardSponsorText.trim().slice(0, 160),
      votingOpenAt: votingOpenAtRaw,
      votingCloseAt: votingCloseAtRaw,
      votingStatus: nextVotingStatus,
    };

    if (payload.heroTitle.length < 5 || payload.heroSubtitle.length < 10) {
      setActionError('Hero title (5+ chars) and subtitle (10+ chars) are required.');
      return;
    }
    if (
      payload.slot1Title.length < 3 ||
      payload.slot1Delivery.length < 3 ||
      payload.slot2Title.length < 3 ||
      payload.slot2Delivery.length < 3 ||
      payload.managerRuleLabel.length < 3 ||
      payload.rewardSponsorText.length < 3
    ) {
      setActionError('All schedule and reward labels must be at least 3 characters.');
      return;
    }
    if (payload.votingOpenAt.length < 10 || Number.isNaN(Date.parse(payload.votingOpenAt))) {
      setActionError('Voting Open date must be a valid ISO date/time (e.g., 2026-11-26T00:00:00).');
      return;
    }

    setSavingPageConfig(true);
    try {
      const counterRef = doc(db, 'reward_meta', 'counter');
      const counterSnap = await getDoc(counterRef);
      const batch = writeBatch(db);
      batch.set(doc(db, 'site_config', 'main'), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      if (counterSnap.exists()) {
        batch.update(counterRef, {
          maxClaims: payload.rewardCap,
          rewardAmountInr: payload.rewardAmountInr,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      setPageDirty(false);
      notify(customBanner || 'Published live updates to public user pages.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_config/main');
    } finally {
      setSavingPageConfig(false);
    }
  };

  const handleSetVotingStatus = async (nextStatus: VotingStatus) => {
    const updated: SiteConfig = {
      ...DEFAULT_SITE_CONFIG,
      ...siteConfig,
      votingOpenAt: siteConfig.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt,
      votingStatus: nextStatus,
    };
    setPageDraft((prev) => ({ ...prev, votingStatus: nextStatus }));
    const msg =
      nextStatus === 'started'
        ? 'Voting STARTED live for all students (countdown bypassed).'
        : nextStatus === 'stopped'
          ? 'Voting STOPPED live across the public website and database.'
          : 'Voting returned to Auto Timer mode (opens on configured date).';
    await saveSiteConfig(updated, msg);
  };

  // Edit Phase 1 Vote Count (/phase1_summary/baseline)
  const savePhase1Summary = async (summaryToSave: Phase1Summary) => {
    setActionError(null);
    const totalResponses = Math.max(0, Math.round(Number(summaryToSave.totalResponses) || 0));
    const clampPct = (v: number) =>
      Math.max(0, Math.min(100, Math.round((Number(v) || 0) * 10) / 10));

    const payload: Phase1Summary = {
      totalResponses,
      campusDemandPct: clampPct(summaryToSave.campusDemandPct),
      lateNightNeedPct: clampPct(summaryToSave.lateNightNeedPct),
      affordabilityConcernPct: clampPct(summaryToSave.affordabilityConcernPct),
    };

    setSavingPhase1(true);
    const path = 'phase1_summary/baseline';
    try {
      await setDoc(doc(db, 'phase1_summary', 'baseline'), {
        ...payload,
        lastArchivedAt: serverTimestamp(),
      });
      setPhase1Dirty(false);
      notify(`Updated Phase 1 vote count to ${payload.totalResponses} verified responses.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSavingPhase1(false);
    }
  };

  // Unauthenticated Standalone Gate
  if (!user) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] text-[#1C1E26] flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-lg font-extrabold tracking-tight">
              Swiggy <span className="text-[#FC8019]">Admin Console</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C1E26] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Public Website
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FC8019]">
              <Lock className="w-4 h-4" />
              Separate Administrator Portal
            </div>
            <h1 className="text-2xl font-extrabold text-[#1C1E26]">
              Administrator Sign-In Required
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              This dedicated Admin Console manages user pages, ₹{siteConfig.rewardAmountInr} reward payouts and deletions, Phase 2 votes, student profiles, and campus orders. Sign in with the authorized Google account to continue.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleAdminSignIn}
                disabled={adminSignInPending}
                className="px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:opacity-60 disabled:cursor-wait text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                {adminSignInPending ? 'Signing in…' : 'Admin Sign In with Google'}
              </button>
              <button
                type="button"
                onClick={onBackToSite}
                className="px-5 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Return to Website
              </button>
            </div>
            {adminSignInError && (
              <p role="alert" className="text-sm text-red-700">
                Google sign-in failed: {adminSignInError}
              </p>
            )}
          </div>
        </main>
      </div>
    );
  }

  // Unauthorized Non-Admin Standalone Gate
  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] text-[#1C1E26] flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between">
          <span className="text-lg font-extrabold tracking-tight">
            Swiggy <span className="text-[#FC8019]">Admin Console</span>
          </span>
          <button
            type="button"
            onClick={onBackToSite}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C1E26] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Public Website
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="max-w-xl w-full bg-white border border-amber-200 rounded-2xl p-8 space-y-5">
            <div className="flex items-start gap-4">
              <ShieldAlert className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <h1 className="text-xl font-bold text-[#1C1E26]">Admin Access Restricted</h1>
                <p className="text-sm text-slate-700">
                  Signed in as <span className="font-mono">{user.email}</span>. Only verified administrator{' '}
                  <span className="font-mono font-semibold">{ADMIN_EMAIL}</span> can open the standalone Admin Console.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onBackToSite}
                className="px-5 py-2.5 rounded-xl bg-[#1C1E26] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                Back to Public Website
              </button>
              <button
                type="button"
                onClick={() => signOutUser()}
                className="px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Switch Google Account
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const navItems: { id: AdminSection; label: string; count?: string | number; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'rewards',
      label: `₹${siteConfig.rewardAmountInr} Rewards`,
      count: `${rewardClaims.length}/${siteConfig.rewardCap}`,
      icon: Gift,
    },
    { id: 'phase2', label: 'Phase 2 Votes', count: phase2Votes.length, icon: Vote },
    { id: 'users', label: 'Users', count: usersList.length, icon: Users },
    {
      id: 'orders',
      label: 'Orders & Groups',
      count: demoOrders.length + groupOrders.length,
      icon: Package,
    },
    { id: 'pages', label: 'Edit User Pages', icon: FileText },
    {
      id: 'phase1',
      label: 'Phase 1 Count',
      count: phase1Summary.totalResponses,
      icon: BarChart3,
    },
  ];

  const activeNavMeta = navItems.find((n) => n.id === activeSection) || navItems[0];
  const maxFeatureCount = Math.max(1, ...Object.values(voteStats.featureCounts));

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-[#1C1E26] flex flex-col lg:flex-row">
      {/* Standalone Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <p className="text-sm font-extrabold tracking-tight text-[#1C1E26]">
              Swiggy <span className="text-[#FC8019]">Admin</span>
            </p>
            <p className="text-[11px] text-slate-500 truncate max-w-[190px]">
              Campus Connect Control
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Admin navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setConfirmDeleteKey(null);
                  setActiveSection(item.id);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFF5EC] text-[#FC8019]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-[#1C1E26]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-3 py-2 text-[11px] text-slate-500 truncate">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verified Admin
            </span>
            <p className="truncate font-mono mt-0.5">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1C1E26] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            View Public Site
          </button>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
          <div className="h-16 px-4 sm:px-8 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Admin Console / {activeNavMeta.label}
              </p>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#1C1E26] truncate">
                {activeNavMeta.label}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {activeSection === 'phase2' && (
                <button
                  type="button"
                  disabled={phase2Votes.length === 0}
                  onClick={handleExportVotesCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Votes CSV
                </button>
              )}
              {activeSection === 'rewards' && (
                <button
                  type="button"
                  disabled={rewardClaims.length === 0}
                  onClick={handleExportRewardsCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Payouts CSV
                </button>
              )}
              <button
                type="button"
                onClick={onBackToSite}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#1C1E26] cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Public Site
              </button>
            </div>
          </div>

          {/* Mobile Section Strip */}
          <div className="lg:hidden px-4 py-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setConfirmDeleteKey(null);
                  setActiveSection(item.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSection === item.id
                    ? 'bg-[#FC8019] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {actionBanner && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              <span>{actionBanner}</span>
              <button
                type="button"
                onClick={() => setActionBanner(null)}
                aria-label="Dismiss notification"
                className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {actionError && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="p-1 text-red-700 hover:text-red-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* SECTION 1: OVERVIEW */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              {/* Instant Admin Voting Start / Stop Control */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Live Voting Control
                  </p>
                  <h2 className="text-base font-extrabold text-[#1C1E26] mt-0.5">
                    {siteConfig.votingStatus === 'started'
                      ? 'Voting Started · Live for All Students'
                      : siteConfig.votingStatus === 'stopped'
                        ? 'Voting Stopped by Admin · New Votes Blocked'
                        : `Auto Timer Mode · Opens ${new Date(
                            Date.parse(siteConfig.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt)
                          ).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingPageConfig || siteConfig.votingStatus === 'started'}
                    onClick={() => handleSetVotingStatus('started')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      siteConfig.votingStatus === 'started'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start Voting
                  </button>
                  <button
                    type="button"
                    disabled={savingPageConfig || siteConfig.votingStatus === 'stopped'}
                    onClick={() => handleSetVotingStatus('stopped')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      siteConfig.votingStatus === 'stopped'
                        ? 'bg-red-600 text-white'
                        : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop Voting
                  </button>
                  <button
                    type="button"
                    disabled={savingPageConfig || siteConfig.votingStatus === 'auto'}
                    onClick={() => handleSetVotingStatus('auto')}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      siteConfig.votingStatus === 'auto'
                        ? 'bg-[#1C1E26] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-[#FC8019]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    Use 26th Timer
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Phase 2 Votes</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {voteStats.total}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {voteStats.agreedCount} agreed · {voteStats.disagreedCount} not agreed · {studentFeedbacks.length} notes
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Reward Claims</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#FC8019] mt-1">
                    {rewardStats.total} / {siteConfig.rewardCap}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    ₹{rewardStats.paidInr} paid · ₹{rewardStats.totalInr - rewardStats.paidInr} pending
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Registered Users</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {usersList.length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Verified Google profiles</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Demo &amp; Group Orders</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {demoOrders.length + groupOrders.length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {demoOrders.length} solo · {groupOrders.length} group
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Phase 1 Votes</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                    {phase1Summary.totalResponses}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Editable in Phase 1 tab</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    section: 'rewards' as AdminSection,
                    title: `Manage & Delete ₹${siteConfig.rewardAmountInr} Rewards`,
                    desc: 'Verify UPI IDs or 720p QR images, update Paid status + UTR, send email updates, or delete test claims.',
                  },
                  {
                    section: 'pages' as AdminSection,
                    title: 'Edit Live User Pages & Open Timer',
                    desc: 'Update voting opening countdown (26th), hero title, 9–11 PM and 1:20–2:10 AM slots, dwell seconds, and reward cap.',
                  },
                  {
                    section: 'users' as AdminSection,
                    title: 'Manage Student Users',
                    desc: 'Inspect registered Google accounts, edit campus assignments/names, or remove test profiles.',
                  },
                  {
                    section: 'orders' as AdminSection,
                    title: 'Operations Manager Dispatch Control',
                    desc: 'Advance demo order stages, close open group sessions, or clear test order logs.',
                  },
                  {
                    section: 'phase2' as AdminSection,
                    title: 'Phase 2 Votes & Student Feedback',
                    desc: 'Inspect Agree / Not Agree ballots, T&C confirmation, 256-bit secured student feedback, and export CSV.',
                  },
                  {
                    section: 'phase1' as AdminSection,
                    title: 'Update Phase 1 Vote Count',
                    desc: `Currently showing ${phase1Summary.totalResponses} Phase 1 votes. Edit response totals and percentages live.`,
                  },
                ].map((card) => (
                  <button
                    key={card.section}
                    type="button"
                    onClick={() => setActiveSection(card.section)}
                    className="text-left bg-white border border-slate-200 hover:border-[#FC8019] rounded-2xl p-5 transition-colors cursor-pointer"
                  >
                    <h2 className="text-base font-bold text-[#1C1E26]">{card.title}</h2>
                    <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{card.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 2: REWARDS (UPDATE, MAIL, QR, DELETE, SYNC) */}
          {activeSection === 'rewards' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Claims / Counter</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {rewardStats.total} / {siteConfig.rewardCap}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Firestore counter: {counterCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Paid Out</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                    {rewardStats.paidCount} (₹{rewardStats.paidInr})
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Pending Payouts</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#FC8019] mt-1">
                    {rewardStats.pendingCount} (₹{rewardStats.totalInr - rewardStats.paidInr})
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Mails Dispatched</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {rewardStats.mailedCount} / {rewardStats.total}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#1C1E26]">
                      Reward Claims &amp; Payout Control
                    </h2>
                    <p className="text-xs text-slate-500">
                      Update UPI payout status, send confirmation emails, or delete claims (automatically updates slot counter).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="search"
                      value={rewardSearch}
                      onChange={(e) => setRewardSearch(e.target.value)}
                      placeholder="Search name, UPI, mail..."
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs w-52 focus:outline-none focus:border-[#FC8019]"
                    />
                    <button
                      type="button"
                      disabled={busyKey === 'sync_counter'}
                      onClick={handleSyncRewardCounter}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Sync Counter
                    </button>
                  </div>
                </div>

                {filteredRewards.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No matching reward claims found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <th className="py-3 px-4 font-semibold">#</th>
                          <th className="py-3 px-4 font-semibold">Student / Bank</th>
                          <th className="py-3 px-4 font-semibold">Mail ID</th>
                          <th className="py-3 px-4 font-semibold">UPI ID / QR</th>
                          <th className="py-3 px-4 font-semibold">Payment Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredRewards.map((claim) => {
                          const currentDraftStatus = draftStatus[claim.uid] ?? claim.paymentStatus;
                          const currentDraftUtr = draftUtr[claim.uid] ?? claim.transactionRef ?? '';
                          const delKey = `reward:${claim.uid}`;
                          const isConfirming = confirmDeleteKey === delKey;

                          return (
                            <tr key={claim.uid} className="hover:bg-slate-50/60 align-top">
                              <td className="py-3.5 px-4 font-mono font-bold tabular-nums text-[#FC8019]">
                                #{claim.claimNumber}
                                <p className="text-[11px] font-normal text-slate-500">
                                  ₹{claim.rewardAmount}
                                </p>
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-bold text-[#1C1E26]">{claim.claimantName}</p>
                                <p className="text-slate-500 mt-0.5">
                                  {claim.bankingName} · {claim.college}
                                </p>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-slate-700">
                                {claim.emailId}
                              </td>
                              <td className="py-3.5 px-4">
                                {claim.payoutMethod === 'UPI ID' ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-semibold text-[#1C1E26]">
                                      {claim.upiId}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(claim.upiId || '').catch(() => {});
                                        setCopiedUpiUid(claim.uid);
                                        setTimeout(() => setCopiedUpiUid(null), 1500);
                                      }}
                                      aria-label="Copy UPI ID"
                                      className="p-1 text-slate-400 hover:text-[#FC8019] cursor-pointer"
                                    >
                                      {copiedUpiUid === claim.uid ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setQrPreviewClaim(claim)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#FC8019] font-semibold text-[#1C1E26] cursor-pointer"
                                  >
                                    <QrCode className="w-3.5 h-3.5 text-[#FC8019]" />
                                    View QR
                                  </button>
                                )}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    value={currentDraftStatus}
                                    onChange={(e) =>
                                      setDraftStatus((prev) => ({
                                        ...prev,
                                        [claim.uid]: e.target.value as RewardClaimRecord['paymentStatus'],
                                      }))
                                    }
                                    aria-label={`Payment status for ${claim.claimantName}`}
                                    className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-xs focus:outline-none focus:border-[#FC8019]"
                                  >
                                    <option value="Pending">Pending</option>
                                    <option value="Processing">Processing</option>
                                    <option value="Paid">Paid</option>
                                    <option value="Issue">Issue</option>
                                  </select>
                                  <input
                                    type="text"
                                    value={currentDraftUtr}
                                    onChange={(e) =>
                                      setDraftUtr((prev) => ({
                                        ...prev,
                                        [claim.uid]: e.target.value,
                                      }))
                                    }
                                    maxLength={100}
                                    placeholder="UTR / Ref"
                                    className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#FC8019]"
                                  />
                                  <button
                                    type="button"
                                    disabled={busyKey === `reward_save_${claim.uid}`}
                                    onClick={() => handleUpdatePaymentStatus(claim)}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#1C1E26] hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs cursor-pointer"
                                  >
                                    {busyKey === `reward_save_${claim.uid}` ? '...' : 'Save'}
                                  </button>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMailCopied(false);
                                      setMailModalClaim(claim);
                                    }}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                                      claim.mailSent
                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        : 'bg-[#FC8019] hover:bg-[#E86C09] text-white'
                                    }`}
                                  >
                                    <Mail className="w-3.5 h-3.5" />
                                    {claim.mailSent ? 'Sent' : 'Mail'}
                                  </button>

                                  {isConfirming ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={busyKey === `reward_del_${claim.uid}`}
                                        onClick={() => handleDeleteRewardClaim(claim)}
                                        className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(null)}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(delKey)}
                                      aria-label={`Delete reward claim #${claim.claimNumber}`}
                                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: PHASE 2 VOTES */}
          {activeSection === 'phase2' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Voting Gate Status</p>
                  <p className="text-sm font-bold text-[#1C1E26] mt-0.5">
                    {siteConfig.votingStatus === 'started'
                      ? 'Started (Voting Open Now)'
                      : siteConfig.votingStatus === 'stopped'
                        ? 'Stopped by Admin'
                        : `Auto Countdown (${siteConfig.votingOpenAt})`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingPageConfig || siteConfig.votingStatus === 'started'}
                    onClick={() => handleSetVotingStatus('started')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                      siteConfig.votingStatus === 'started'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start Voting
                  </button>
                  <button
                    type="button"
                    disabled={savingPageConfig || siteConfig.votingStatus === 'stopped'}
                    onClick={() => handleSetVotingStatus('stopped')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                      siteConfig.votingStatus === 'stopped'
                        ? 'bg-red-600 text-white'
                        : 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop Voting
                  </button>
                  <button
                    type="button"
                    disabled={savingPageConfig || siteConfig.votingStatus === 'auto'}
                    onClick={() => handleSetVotingStatus('auto')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      siteConfig.votingStatus === 'auto'
                        ? 'bg-[#1C1E26] text-white'
                        : 'border border-slate-200 text-slate-700 hover:border-[#FC8019]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    26th Timer
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Total Phase 2 Votes</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {voteStats.total}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Agreed vs Not Agreed</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#FC8019] mt-1">
                    {voteStats.agreedCount} / {voteStats.disagreedCount}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">{voteStats.likedPct}% agreed</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">256-Bit Student Feedback</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                    {studentFeedbacks.length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Secured portal notes</p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Avg. Recommend Score</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {voteStats.avgScore} / 5
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <h2 className="text-base font-bold text-[#1C1E26]">Feature Popularity (Q2)</h2>
                  <div className="space-y-3.5">
                    {Object.entries(voteStats.featureCounts).map(([feature, count]) => {
                      const pct = voteStats.total > 0 ? Math.round((count / voteStats.total) * 100) : 0;
                      const barWidth = Math.round((count / maxFeatureCount) * 100);
                      return (
                        <div key={feature} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700">{feature}</span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#FC8019] rounded-full"
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
                  <div>
                    <h2 className="text-base font-bold text-[#1C1E26] mb-3">
                      Preferred Ordering Method (Q3)
                    </h2>
                    <div className="space-y-3">
                      {Object.entries(voteStats.methodCounts).map(([method, count]) => {
                        const pct = voteStats.total > 0 ? Math.round((count / voteStats.total) * 100) : 0;
                        return (
                          <div key={method} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-700">{method}</span>
                              <span className="font-mono tabular-nums text-slate-600">
                                {count} ({pct}%)
                              </span>
                            </div>
                            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#1C1E26] rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {Object.entries(voteStats.q1Counts).map(([label, count]) => (
                      <div key={label} className="p-3 rounded-xl bg-slate-50 text-center">
                        <p className="text-lg font-bold font-mono tabular-nums text-[#1C1E26]">
                          {count}
                        </p>
                        <p className="text-[11px] text-slate-600 truncate mt-0.5">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#1C1E26]">
                      Verified Phase 2 Student Ballots
                    </h2>
                    <p className="text-xs text-slate-500">
                      Inspect responses or remove test/invalid votes.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={voteSearch}
                    onChange={(e) => setVoteSearch(e.target.value)}
                    placeholder="Filter by name, campus, feature..."
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs w-full sm:w-64 focus:outline-none focus:border-[#FC8019]"
                  />
                </div>

                {loading ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Loading Phase 2 voting records...
                  </div>
                ) : filteredVotes.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No matching Phase 2 student votes found.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Student</th>
                          <th className="py-3 px-4 font-semibold">Campus</th>
                          <th className="py-3 px-4 font-semibold">Idea Stance</th>
                          <th className="py-3 px-4 font-semibold">Location (GPS)</th>
                          <th className="py-3 px-4 font-semibold">T&amp;C Rule</th>
                          <th className="py-3 px-4 font-semibold">Top Feature</th>
                          <th className="py-3 px-4 font-semibold text-right">Score</th>
                          <th className="py-3 px-4 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredVotes.map((v) => {
                          const delKey = `vote:${v.studentUid}`;
                          const isConfirming = confirmDeleteKey === delKey;
                          const agreed = v.projectLiked !== 'No';
                          return (
                            <tr key={v.studentUid} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4 font-semibold text-[#1C1E26]">
                                {v.studentName}
                                {v.feedbackNote && (
                                  <p className="text-[11px] font-normal text-slate-500 truncate max-w-[200px]">
                                    {v.feedbackNote}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4 text-slate-600">{v.college}</td>
                              <td className="py-3 px-4 font-semibold">
                                <span className={agreed ? 'text-emerald-700' : 'text-slate-700'}>
                                  {agreed ? 'Agreed with Idea' : 'Did Not Agree'}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                {v.latitude !== undefined && v.longitude !== undefined ? (
                                  <a
                                    href={`https://www.google.com/maps?q=${v.latitude},${v.longitude}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono text-[11px] text-[#FC8019] hover:underline"
                                    title="View voter location on Google Maps"
                                  >
                                    {v.latitude.toFixed(4)}, {v.longitude.toFixed(4)}
                                  </a>
                                ) : (
                                  <span className="text-slate-400">Not recorded</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                {v.termsAccepted ? 'Accepted' : 'Legacy'}
                              </td>
                              <td className="py-3 px-4 text-slate-700">{v.q2TopFeature}</td>
                              <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-[#FC8019]">
                                {v.q5RecommendScore}/5
                              </td>
                              <td className="py-3 px-4 text-right">
                                {isConfirming ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyKey === `vote_del_${v.studentUid}`}
                                      onClick={() => handleDeleteVote(v)}
                                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(delKey)}
                                    aria-label={`Delete vote by ${v.studentName}`}
                                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 256-Bit Secured Student Feedback */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <MessageSquare className="w-4 h-4 text-[#FC8019] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-base font-bold text-[#1C1E26]">
                        Student Feedback from 256-Bit Secured Page ({studentFeedbacks.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Encrypted direct suggestions submitted after voting across Agree and Not Agree voters.
                      </p>
                    </div>
                  </div>
                </div>

                {studentFeedbacks.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No student feedback messages submitted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Student</th>
                          <th className="py-3 px-4 font-semibold">Email &amp; Campus</th>
                          <th className="py-3 px-4 font-semibold">Stance</th>
                          <th className="py-3 px-4 font-semibold">Feedback Message</th>
                          <th className="py-3 px-4 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {studentFeedbacks.map((fb) => {
                          const delKey = `fb:${fb.uid}`;
                          const isConfirming = confirmDeleteKey === delKey;
                          const agreed = fb.ideaStance !== 'I Do Not Agree with This Idea';
                          return (
                            <tr key={fb.uid} className="hover:bg-slate-50/70 align-top">
                              <td className="py-3.5 px-4 font-semibold text-[#1C1E26] whitespace-nowrap">
                                {fb.studentName}
                              </td>
                              <td className="py-3.5 px-4">
                                <p className="font-mono text-slate-700">{fb.email}</p>
                                <p className="text-slate-500 mt-0.5">{fb.college}</p>
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap font-semibold">
                                <span className={agreed ? 'text-emerald-700' : 'text-slate-700'}>
                                  {fb.ideaStance}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-700 max-w-md leading-relaxed">
                                {fb.message}
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                {isConfirming ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={busyKey === `fb_del_${fb.uid}`}
                                      onClick={() => handleDeleteFeedback(fb)}
                                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(delKey)}
                                    aria-label={`Delete feedback by ${fb.studentName}`}
                                    className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 4: USERS MANAGEMENT */}
          {activeSection === 'users' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1C1E26]">
                    Registered Student Profiles ({usersList.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Edit student display names or assigned campus, or delete test profiles.
                  </p>
                </div>
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user name, email, campus..."
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs w-full sm:w-64 focus:outline-none focus:border-[#FC8019]"
                />
              </div>

              {filteredUsers.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No matching user profiles found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="py-3 px-4 font-semibold">Student Name</th>
                        <th className="py-3 px-4 font-semibold">Email</th>
                        <th className="py-3 px-4 font-semibold">Campus</th>
                        <th className="py-3 px-4 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredUsers.map((u) => {
                        const isEditing = editingUserUid === u.uid;
                        const delKey = `user:${u.uid}`;
                        const isConfirming = confirmDeleteKey === delKey;

                        return (
                          <tr key={u.uid} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editUserName}
                                  onChange={(e) => setEditUserName(e.target.value)}
                                  maxLength={100}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#FC8019] text-xs w-48 focus:outline-none"
                                />
                              ) : (
                                <span className="font-semibold text-[#1C1E26]">{u.displayName}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-600">{u.email}</td>
                            <td className="py-3 px-4">
                              {isEditing ? (
                                <select
                                  value={editUserCollege}
                                  onChange={(e) => setEditUserCollege(e.target.value)}
                                  className="px-2.5 py-1.5 rounded-lg border border-[#FC8019] text-xs bg-white focus:outline-none"
                                >
                                  {CAMPUSES.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-slate-700">{u.college}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyKey === `user_save_${u.uid}`}
                                      onClick={() => handleSaveUserEdit(u)}
                                      className="px-3 py-1.5 rounded-lg bg-[#FC8019] text-white font-semibold cursor-pointer"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingUserUid(null)}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditUser(u)}
                                      aria-label={`Edit user ${u.displayName}`}
                                      className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:border-[#FC8019] cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    {isConfirming ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={busyKey === `user_del_${u.uid}`}
                                          onClick={() => handleDeleteUser(u)}
                                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteKey(null)}
                                          className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(delKey)}
                                        aria-label={`Delete user ${u.displayName}`}
                                        className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION 5: ORDERS & GROUP SESSIONS */}
          {activeSection === 'orders' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200">
                  <h2 className="text-base font-bold text-[#1C1E26]">
                    Demo Campus Orders ({demoOrders.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Operations Manager override: advance dispatch stages or remove test orders.
                  </p>
                </div>
                {demoOrders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No demo orders saved yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Order ID</th>
                          <th className="py-3 px-4 font-semibold">Outlet &amp; Mode</th>
                          <th className="py-3 px-4 font-semibold">Items / Total</th>
                          <th className="py-3 px-4 font-semibold">Current Stage</th>
                          <th className="py-3 px-4 font-semibold text-right">Manager Control</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {demoOrders.map((ord) => {
                          const stageLabel =
                            ORDER_TRACKING_STAGES[ord.stageIndex]?.title || 'Order Placed';
                          const delKey = `order:${ord.orderId}`;
                          const isConfirming = confirmDeleteKey === delKey;
                          return (
                            <tr key={ord.orderId} className="hover:bg-slate-50/60">
                              <td className="py-3 px-4 font-mono font-bold text-[#1C1E26]">
                                #{ord.orderId}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#1C1E26]">{ord.restaurantName}</p>
                                <p className="text-slate-500">{ord.fulfillmentMode}</p>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums">
                                {ord.itemCount} items · ₹{ord.totalAmount}
                              </td>
                              <td className="py-3 px-4 font-semibold text-[#FC8019]">
                                0{ord.stageIndex + 1}/05 · {stageLabel}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={ord.stageIndex >= 4 || busyKey === `order_stage_${ord.orderId}`}
                                    onClick={() => handleSetDemoOrderStage(ord, ord.stageIndex + 1)}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#1C1E26] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold cursor-pointer"
                                  >
                                    Advance Stage
                                  </button>
                                  {isConfirming ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteDemoOrder(ord)}
                                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(null)}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(delKey)}
                                      aria-label={`Delete order ${ord.orderId}`}
                                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-slate-200">
                  <h2 className="text-base font-bold text-[#1C1E26]">
                    Campus Group Ordering Sessions ({groupOrders.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Close open hostel group baskets or delete test group rooms.
                  </p>
                </div>
                {groupOrders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No group order rooms created yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                          <th className="py-3 px-4 font-semibold">Group Code</th>
                          <th className="py-3 px-4 font-semibold">Host &amp; Campus</th>
                          <th className="py-3 px-4 font-semibold">Restaurant</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {groupOrders.map((grp) => {
                          const delKey = `group:${grp.groupId}`;
                          const isConfirming = confirmDeleteKey === delKey;
                          return (
                            <tr key={grp.groupId} className="hover:bg-slate-50/60">
                              <td className="py-3 px-4 font-mono font-bold text-[#FC8019]">
                                {grp.groupId}
                              </td>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#1C1E26]">{grp.hostName}</p>
                                <p className="text-slate-500">{grp.college}</p>
                              </td>
                              <td className="py-3 px-4 text-slate-700">{grp.restaurantName}</td>
                              <td className="py-3 px-4 font-semibold text-[#1C1E26]">
                                {grp.status === 'open' ? 'Open' : 'Placed'}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {grp.status === 'open' && (
                                    <button
                                      type="button"
                                      disabled={busyKey === `group_close_${grp.groupId}`}
                                      onClick={() => handleCloseGroupOrder(grp)}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#1C1E26] text-white font-semibold cursor-pointer"
                                    >
                                      Mark Placed
                                    </button>
                                  )}
                                  {isConfirming ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteGroupOrder(grp)}
                                        className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(null)}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(delKey)}
                                      aria-label={`Delete group ${grp.groupId}`}
                                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 6: EDIT USER PAGES (/site_config/main) */}
          {activeSection === 'pages' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveSiteConfig(pageDraft);
              }}
              className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-extrabold text-[#1C1E26]">
                    Edit Public User Pages &amp; Schedule Rules
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Changes saved here publish immediately to the student website, prototype timing cards, voting dwell timer, and reward modal.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingPageConfig}
                  onClick={() => {
                    setPageDraft(DEFAULT_SITE_CONFIG);
                    setPageDirty(false);
                    saveSiteConfig(DEFAULT_SITE_CONFIG);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset to Defaults
                </button>
              </div>

              <div className="grid grid-cols-1 gap-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Homepage Hero Headline (5–140 chars)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={140}
                    value={pageDraft.heroTitle}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, heroTitle: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Homepage Hero Subtitle (10–400 chars)
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={10}
                    maxLength={400}
                    value={pageDraft.heroSubtitle}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, heroSubtitle: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Section 1 · Night Slot Title
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={pageDraft.slot1Title}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, slot1Title: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Section 1 · Delivery Label
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={pageDraft.slot1Delivery}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, slot1Delivery: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Section 2 · Midnight Slot Title
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={pageDraft.slot2Title}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, slot2Title: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Section 2 · Midnight Delivery Label
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={120}
                    value={pageDraft.slot2Delivery}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, slot2Delivery: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Section 3 · Operations Manager Rule Label
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={160}
                    value={pageDraft.managerRuleLabel}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, managerRuleLabel: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Prototype Stay Rule (5–8 sec)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={8}
                      required
                      value={pageDraft.requiredDwellSeconds}
                      onChange={(e) => {
                        setPageDirty(true);
                        setPageDraft((p) => ({
                          ...p,
                          requiredDwellSeconds: Number(e.target.value) || 6,
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Reward Per Vote (₹ INR)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      required
                      value={pageDraft.rewardAmountInr}
                      onChange={(e) => {
                        setPageDirty(true);
                        setPageDraft((p) => ({
                          ...p,
                          rewardAmountInr: Number(e.target.value) || 10,
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Reward Vote Cap (1–1000)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      required
                      value={pageDraft.rewardCap}
                      onChange={(e) => {
                        setPageDirty(true);
                        setPageDraft((p) => ({
                          ...p,
                          rewardCap: Number(e.target.value) || 100,
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#F8F9FB] border border-slate-200 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                    <div>
                      <label className="block text-xs font-bold text-[#1C1E26]">
                        Voting Start / Stop Mode (`votingStatus`)
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Start voting immediately, stop all voting, or follow the scheduled opening timer automatically.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'started', label: 'Start Voting' },
                          { id: 'stopped', label: 'Stop Voting' },
                          { id: 'auto', label: 'Auto (Timer)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPageDirty(true);
                            setPageDraft((p) => ({ ...p, votingStatus: opt.id }));
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            pageDraft.votingStatus === opt.id
                              ? 'bg-[#FC8019] text-white'
                              : 'border border-slate-200 bg-white text-[#1C1E26] hover:border-[#FC8019]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-bold text-[#1C1E26]">
                        Voting Opening Timer Target (`votingOpenAt`)
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Used when mode is Auto (Default: 26th of this month).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPageDirty(true);
                          setPageDraft((p) => ({
                            ...p,
                            votingOpenAt: DEFAULT_SITE_CONFIG.votingOpenAt,
                            votingStatus: 'auto',
                          }));
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#FC8019] text-[11px] font-semibold text-[#1C1E26] cursor-pointer"
                      >
                        Set 26th of This Month
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={10}
                    maxLength={40}
                    value={pageDraft.votingOpenAt}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, votingOpenAt: e.target.value }));
                    }}
                    placeholder="2026-11-26T00:00:00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono focus:outline-none focus:border-[#FC8019]"
                  />
                  <p className="text-[11px] text-slate-500">
                    Parsed preview:{' '}
                    <span className="font-semibold text-[#1C1E26]">
                      {Number.isNaN(Date.parse(pageDraft.votingOpenAt))
                        ? 'Invalid date format'
                        : new Date(Date.parse(pageDraft.votingOpenAt)).toLocaleString()}
                    </span>
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#F8F9FB] border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-bold text-[#1C1E26]">
                        Voting Closing Timer Target (`votingCloseAt`)
                      </label>
                      <p className="text-[11px] text-slate-500">
                        Used when mode is Auto (Default: 30th of this month).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPageDirty(true);
                        setPageDraft((p) => ({
                          ...p,
                          votingCloseAt: DEFAULT_SITE_CONFIG.votingCloseAt,
                        }));
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#FC8019] text-[11px] font-semibold text-[#1C1E26] cursor-pointer"
                    >
                      Set Default Close
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={10}
                    maxLength={40}
                    value={pageDraft.votingCloseAt}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, votingCloseAt: e.target.value }));
                    }}
                    placeholder="2026-11-30T23:59:59"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono focus:outline-none focus:border-[#FC8019]"
                  />
                  <p className="text-[11px] text-slate-500">
                    Parsed close preview:{' '}
                    <span className="font-semibold text-[#1C1E26]">
                      {Number.isNaN(Date.parse(pageDraft.votingCloseAt))
                        ? 'Invalid date format'
                        : new Date(Date.parse(pageDraft.votingCloseAt)).toLocaleString()}
                    </span>
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Reward Banner Text
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={160}
                    value={pageDraft.rewardSponsorText}
                    onChange={(e) => {
                      setPageDirty(true);
                      setPageDraft((p) => ({ ...p, rewardSponsorText: e.target.value }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingPageConfig}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-300 text-white text-sm font-semibold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {savingPageConfig ? 'Publishing Live Changes...' : 'Save Changes to User Pages'}
                </button>
              </div>
            </form>
          )}

          {/* SECTION 7: PHASE 1 VOTE COUNT & STATS CONTROL */}
          {activeSection === 'phase1' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Total Phase 1 Votes</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {phase1Summary.totalResponses}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Campus Connect Demand</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#FC8019] mt-1">
                    {phase1Summary.campusDemandPct}%
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Late-Night Gap Reported</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {phase1Summary.lateNightNeedPct}%
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <p className="text-xs text-slate-500">Budget Combo Demand</p>
                  <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1C1E26] mt-1">
                    {phase1Summary.affordabilityConcernPct}%
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  savePhase1Summary(phase1Draft);
                }}
                className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#1C1E26]">
                      Change Phase 1 Vote Count &amp; Survey Percentages
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Updates publish immediately to the Overview metrics strip and Phase 1 Results section without touching Phase 2 votes.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingPhase1}
                    onClick={() => {
                      const baseline: Phase1Summary = {
                        totalResponses: PHASE1_BASELINE.totalResponses,
                        campusDemandPct: PHASE1_BASELINE.campusDemandPct,
                        lateNightNeedPct: PHASE1_BASELINE.lateNightNeedPct,
                        affordabilityConcernPct: PHASE1_BASELINE.affordabilityConcernPct,
                      };
                      setPhase1Draft(baseline);
                      setPhase1Dirty(false);
                      savePhase1Summary(baseline);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset to {PHASE1_BASELINE.totalResponses}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Phase 1 Vote Count
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      step={1}
                      required
                      value={phase1Draft.totalResponses}
                      onChange={(e) => {
                        setPhase1Dirty(true);
                        setPhase1Draft((p) => ({
                          ...p,
                          totalResponses: Math.max(0, Math.round(Number(e.target.value) || 0)),
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Want Campus Connect (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      required
                      value={phase1Draft.campusDemandPct}
                      onChange={(e) => {
                        setPhase1Dirty(true);
                        setPhase1Draft((p) => ({
                          ...p,
                          campusDemandPct: Number(e.target.value) || 0,
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Need Night Delivery (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      required
                      value={phase1Draft.lateNightNeedPct}
                      onChange={(e) => {
                        setPhase1Dirty(true);
                        setPhase1Draft((p) => ({
                          ...p,
                          lateNightNeedPct: Number(e.target.value) || 0,
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Budget Combo Demand (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.1}
                      required
                      value={phase1Draft.affordabilityConcernPct}
                      onChange={(e) => {
                        setPhase1Dirty(true);
                        setPhase1Draft((p) => ({
                          ...p,
                          affordabilityConcernPct: Number(e.target.value) || 0,
                        }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:border-[#FC8019]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPhase1}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-300 text-white text-sm font-semibold cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {savingPhase1 ? 'Saving Phase 1 Count...' : 'Save Phase 1 Vote Count'}
                  </button>
                </div>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#1C1E26] mb-4">
                  Phase 1 Baseline College Breakdown
                </h2>
                <div className="space-y-3">
                  {PHASE1_BASELINE.collegeBreakdown.map((row) => (
                    <div key={row.college} className="flex items-center gap-4 text-sm">
                      <span className="w-52 text-slate-700 font-medium truncate">{row.college}</span>
                      <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1C1E26] rounded-full"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((row.responses / Math.max(1, phase1Summary.totalResponses)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono tabular-nums text-slate-600">
                        {row.responses}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* 720p HD UPI QR Preview Modal */}
      {qrPreviewClaim && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#FC8019]">
                  Claim #{qrPreviewClaim.claimNumber} · ₹{qrPreviewClaim.rewardAmount} · 720p HD UPI QR
                </p>
                <h3 className="text-base font-bold text-[#1C1E26]">
                  {qrPreviewClaim.claimantName}
                </h3>
                <p className="text-xs text-slate-500">
                  Bank Name: {qrPreviewClaim.bankingName} · {qrPreviewClaim.emailId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrPreviewClaim(null)}
                aria-label="Close QR preview"
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {qrPreviewClaim.qrImageData?.startsWith('data:image/') ? (
              <div className="space-y-3">
                <img
                  src={qrPreviewClaim.qrImageData}
                  alt={`720p UPI QR for ${qrPreviewClaim.claimantName}`}
                  className="w-full max-h-[62vh] object-contain rounded-xl border border-slate-200 bg-slate-50"
                />
                <div className="flex justify-end">
                  <a
                    href={qrPreviewClaim.qrImageData}
                    download={`upi-qr-claim-${qrPreviewClaim.claimNumber}.jpg`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 hover:border-[#FC8019] text-xs font-semibold text-[#1C1E26]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download 720p QR
                  </a>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 text-center py-8">QR image unavailable.</p>
            )}
          </div>
        </div>
      )}

      {/* Send Mail Modal */}
      {mailModalClaim && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 shadow-2xl">
            {(() => {
              const emailData = buildRewardEmail(mailModalClaim);
              return (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#FC8019]">
                        Send Payout Mail · Claim #{mailModalClaim.claimNumber}
                      </p>
                      <h3 className="text-lg font-bold text-[#1C1E26]">
                        To: {mailModalClaim.emailId}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMailModalClaim(null)}
                      aria-label="Close mail modal"
                      className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <p className="font-semibold text-[#1C1E26]">Subject: {emailData.subject}</p>
                    <pre className="whitespace-pre-wrap font-sans text-slate-700 leading-relaxed">
                      {emailData.body}
                    </pre>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <a
                      href={emailData.mailtoHref}
                      onClick={() => handleMarkMailSent(mailModalClaim)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs font-semibold"
                    >
                      <Mail className="w-4 h-4" />
                      Open Mail App &amp; Mark Sent
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          .writeText(`To: ${mailModalClaim.emailId}\nSubject: ${emailData.subject}\n\n${emailData.body}`)
                          .catch(() => {});
                        setMailCopied(true);
                        handleMarkMailSent(mailModalClaim);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#1C1E26] cursor-pointer"
                    >
                      {mailCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      {mailCopied ? 'Copied & Marked Sent' : 'Copy Mail Text'}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
