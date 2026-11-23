import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Maximize2,
  Menu,
  Minimize2,
  ShieldCheck,
  Vote,
  X,
} from 'lucide-react';
import { AdminAnalyticsDashboard } from './components/AdminAnalyticsDashboard';
import { CampusOrderingSection } from './components/CampusOrderingSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FoodImage } from './components/FoodImage';
import { Phase2VotingSection } from './components/Phase2VotingSection';
import {
  CAMPUSES,
  DEFAULT_SITE_CONFIG,
  PHASE1_BASELINE,
  type Phase1Summary,
  type SiteConfig,
} from './data/campusData';
import {
  auth,
  db,
  handleFirestoreError,
  isAuthorizedAdmin,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';

function detectInitialPage(): 'public' | 'admin' {
  const params = new URLSearchParams(window.location.search);
  if (params.get('view') === 'admin' || window.location.hash === '#admin') {
    return 'admin';
  }
  return 'public';
}

export default function App() {
  const [activePage, setActivePage] = useState<'public' | 'admin'>(detectInitialPage);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [phase1Summary, setPhase1Summary] = useState<Phase1Summary>({
    totalResponses: PHASE1_BASELINE.totalResponses,
    campusDemandPct: PHASE1_BASELINE.campusDemandPct,
    lateNightNeedPct: PHASE1_BASELINE.lateNightNeedPct,
    affordabilityConcernPct: PHASE1_BASELINE.affordabilityConcernPct,
  });
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [selectedCollege, setSelectedCollege] = useState<string>(CAMPUSES[0]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Full-Page Prototype View + Dwell Rule (5–8 seconds stay required before voting)
  const [fullPrototypeOpen, setFullPrototypeOpen] = useState(false);
  const [isPrototypeMaximized, setIsPrototypeMaximized] = useState(true);
  const [prototypeDwellSeconds, setPrototypeDwellSeconds] = useState(0);
  const [showPostDwellPrompt, setShowPostDwellPrompt] = useState(false);
  const [hasPromptedPostDwell, setHasPromptedPostDwell] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const requiredDwellSeconds = Math.max(5, Math.min(8, siteConfig.requiredDwellSeconds || 5));

  useEffect(() => {
    testFirestoreConnection();
  }, []);

  useEffect(() => {
    const onHashOrPop = () => {
      setActivePage(detectInitialPage());
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, []);

  useEffect(() => {
    const unsubConfig = onSnapshot(
      doc(db, 'site_config', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setSiteConfig({
            heroTitle: typeof data.heroTitle === 'string' ? data.heroTitle : DEFAULT_SITE_CONFIG.heroTitle,
            heroSubtitle:
              typeof data.heroSubtitle === 'string' ? data.heroSubtitle : DEFAULT_SITE_CONFIG.heroSubtitle,
            slot1Title: typeof data.slot1Title === 'string' ? data.slot1Title : DEFAULT_SITE_CONFIG.slot1Title,
            slot1Delivery:
              typeof data.slot1Delivery === 'string' ? data.slot1Delivery : DEFAULT_SITE_CONFIG.slot1Delivery,
            slot2Title: typeof data.slot2Title === 'string' ? data.slot2Title : DEFAULT_SITE_CONFIG.slot2Title,
            slot2Delivery:
              typeof data.slot2Delivery === 'string' ? data.slot2Delivery : DEFAULT_SITE_CONFIG.slot2Delivery,
            managerRuleLabel:
              typeof data.managerRuleLabel === 'string'
                ? data.managerRuleLabel
                : DEFAULT_SITE_CONFIG.managerRuleLabel,
            requiredDwellSeconds:
              typeof data.requiredDwellSeconds === 'number'
                ? Math.max(5, Math.min(8, data.requiredDwellSeconds))
                : DEFAULT_SITE_CONFIG.requiredDwellSeconds,
            rewardAmountInr:
              typeof data.rewardAmountInr === 'number'
                ? data.rewardAmountInr
                : DEFAULT_SITE_CONFIG.rewardAmountInr,
            rewardCap: typeof data.rewardCap === 'number' ? data.rewardCap : DEFAULT_SITE_CONFIG.rewardCap,
            rewardSponsorText:
              typeof data.rewardSponsorText === 'string'
                ? data.rewardSponsorText
                : DEFAULT_SITE_CONFIG.rewardSponsorText,
            votingOpenAt:
              typeof data.votingOpenAt === 'string' && data.votingOpenAt.length >= 10
                ? data.votingOpenAt
                : DEFAULT_SITE_CONFIG.votingOpenAt,
            votingCloseAt:
              typeof data.votingCloseAt === 'string' && data.votingCloseAt.length >= 10
                ? data.votingCloseAt
                : DEFAULT_SITE_CONFIG.votingCloseAt,
            votingStatus:
              data.votingStatus === 'started' ||
              data.votingStatus === 'stopped' ||
              data.votingStatus === 'auto'
                ? data.votingStatus
                : DEFAULT_SITE_CONFIG.votingStatus,
          });
        } else {
          setSiteConfig(DEFAULT_SITE_CONFIG);
        }
      },
      () => {
        // Keep defaults if offline
      }
    );

    const unsubPhase1 = onSnapshot(
      doc(db, 'phase1_summary', 'baseline'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setPhase1Summary({
            totalResponses:
              typeof data.totalResponses === 'number'
                ? data.totalResponses
                : PHASE1_BASELINE.totalResponses,
            campusDemandPct:
              typeof data.campusDemandPct === 'number'
                ? data.campusDemandPct
                : PHASE1_BASELINE.campusDemandPct,
            lateNightNeedPct:
              typeof data.lateNightNeedPct === 'number'
                ? data.lateNightNeedPct
                : PHASE1_BASELINE.lateNightNeedPct,
            affordabilityConcernPct:
              typeof data.affordabilityConcernPct === 'number'
                ? data.affordabilityConcernPct
                : PHASE1_BASELINE.affordabilityConcernPct,
          });
        }
      },
      () => {
        // Keep defaults if offline
      }
    );

    return () => {
      unsubConfig();
      unsubPhase1();
    };
  }, []);

  useEffect(() => {
    const clock = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    if (!fullPrototypeOpen) return;
    const timer = window.setInterval(() => {
      setPrototypeDwellSeconds((prev) =>
        prev >= requiredDwellSeconds ? prev : prev + 1
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [fullPrototypeOpen, requiredDwellSeconds]);

  useEffect(() => {
    if (fullPrototypeOpen && prototypeDwellSeconds >= requiredDwellSeconds && !hasPromptedPostDwell) {
      setShowPostDwellPrompt(true);
      setHasPromptedPostDwell(true);
    }
  }, [fullPrototypeOpen, prototypeDwellSeconds, requiredDwellSeconds, hasPromptedPostDwell]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser && nextUser.emailVerified && nextUser.email) {
        const userPath = `users/${nextUser.uid}`;
        try {
          const ref = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(ref);
          if (!snap.exists()) {
            await setDoc(ref, {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || 'Campus Student').slice(0, 100),
              email: nextUser.email.slice(0, 200),
              college: selectedCollege.slice(0, 120),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const savedCollege = snap.data()?.college;
            if (
              typeof savedCollege === 'string' &&
              CAMPUSES.includes(savedCollege as (typeof CAMPUSES)[number])
            ) {
              setSelectedCollege(savedCollege);
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, userPath);
        }
      }
    });

    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    }
  };

  const switchPage = (page: 'public' | 'admin') => {
    setMobileMenuOpen(false);
    setFullPrototypeOpen(false);
    setActivePage(page);
    const url = new URL(window.location.href);
    if (page === 'admin') {
      url.searchParams.set('view', 'admin');
    } else {
      url.searchParams.delete('view');
      url.hash = '';
    }
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    setFullPrototypeOpen(false);
    if (activePage !== 'public') {
      switchPage('public');
    }
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  };

  const votingUnlocked = prototypeDwellSeconds >= requiredDwellSeconds;
  const isAdmin = isAuthorizedAdmin(user);
  const parsedOpenMs = Date.parse(siteConfig.votingOpenAt || DEFAULT_SITE_CONFIG.votingOpenAt);
  const parsedCloseMs = Date.parse(siteConfig.votingCloseAt || DEFAULT_SITE_CONFIG.votingCloseAt);
  const targetOpenMs = Number.isNaN(parsedOpenMs)
    ? Date.parse(DEFAULT_SITE_CONFIG.votingOpenAt)
    : parsedOpenMs;
  const targetCloseMs = Number.isNaN(parsedCloseMs)
    ? Date.parse(DEFAULT_SITE_CONFIG.votingCloseAt)
    : parsedCloseMs;
  const votingOpenDate = new Date(targetOpenMs);
  const votingCloseDate = new Date(targetCloseMs);
  const isVotingStopped = siteConfig.votingStatus === 'stopped';
  const isVotingExpired = siteConfig.votingStatus === 'auto' && nowMs > targetCloseMs;
  const isVotingOpenWindow =
    siteConfig.votingStatus === 'started' ||
    (siteConfig.votingStatus === 'auto' && nowMs >= targetOpenMs && nowMs <= targetCloseMs);
  const heroDiffMs = Math.max(0, isVotingOpenWindow ? targetCloseMs - nowMs : targetOpenMs - nowMs);
  const heroCountdown = {
    days: Math.floor(heroDiffMs / (1000 * 60 * 60 * 24)),
    hours: Math.floor((heroDiffMs / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((heroDiffMs / (1000 * 60)) % 60),
    seconds: Math.floor((heroDiffMs / 1000) % 60),
  };
  const shortOpenDateLabel = votingOpenDate.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });

  const handleHomeVoteClick = () => {
    if (!votingUnlocked) {
      setIsPrototypeMaximized(true);
      setFullPrototypeOpen(true);
      return;
    }
    scrollToSection('phase2-voting');
  };

  if (activePage === 'admin') {
    return (
      <ErrorBoundary>
        <AdminAnalyticsDashboard
          user={user}
          siteConfig={siteConfig}
          phase1Summary={phase1Summary}
          onBackToSite={() => switchPage('public')}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-white text-[#1C1E26]">
        {/* Top Bar Contract: Brand Wordmark — 5 Single-Line Nav Links — 1 Primary Action */}
        <header className="sticky top-0 z-40 bg-white/95 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('overview');
              }}
              className="text-lg font-extrabold tracking-tight text-[#1C1E26] whitespace-nowrap shrink-0"
            >
              Swiggy <span className="text-[#FC8019]">Campus Connect</span>
            </a>

            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a
                href="#phase2-voting"
                onClick={(e) => {
                  e.preventDefault();
                  if (!isVotingOpenWindow || isVotingStopped || votingUnlocked) {
                    scrollToSection('phase2-voting');
                  } else {
                    handleHomeVoteClick();
                  }
                }}
                className="text-[#FC8019] font-bold hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 text-base"
              >
                Vote
              </a>
              <button
                type="button"
                onClick={() => switchPage('admin')}
                className="hover:text-[#FC8019] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Admin Console{isAdmin ? ' · Verified' : ''}
              </button>
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              {!authReady ? (
                <span className="text-xs text-slate-400 whitespace-nowrap">Loading...</span>
              ) : user ? (
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#1C1E26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign Out ({(user.displayName || 'Student').split(' ')[0]})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Student Sign In
                </button>
              )}

              <button
                type="button"
                aria-label="Toggle navigation menu"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (!isVotingOpenWindow || isVotingStopped || votingUnlocked) {
                    scrollToSection('phase2-voting');
                  } else {
                    handleHomeVoteClick();
                  }
                }}
                className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-bold text-[#FC8019] hover:bg-[#FFF5EC] cursor-pointer"
              >
                Vote
              </button>
              <button
                type="button"
                onClick={() => switchPage('admin')}
                className="block w-full text-left px-3 py-2.5 rounded-xl text-sm font-semibold text-[#1C1E26] hover:bg-[#FFF5EC] hover:text-[#FC8019] cursor-pointer"
              >
                Admin Console (Separate Page)
              </button>
            </div>
          )}
        </header>

        {authError && (
          <div className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-700 text-center">
            {authError}
          </div>
        )}

        <main className="flex-1">
          {/* PHASE 2 VOTING & REWARD CLAIM (ONLY VOTE BUTTON SECTION ON STARTING PAGE) */}
          <Phase2VotingSection
            user={user}
            selectedCollege={selectedCollege}
            prototypeDwellSeconds={prototypeDwellSeconds}
            requiredDwellSeconds={requiredDwellSeconds}
            votingUnlocked={votingUnlocked}
            siteConfig={siteConfig}
            onOpenPrototype={() => {
              setIsPrototypeMaximized(true);
              setFullPrototypeOpen(true);
            }}
          />
        </main>

        {/* Clean Footer */}
        <footer className="border-t border-slate-200 bg-[#1C1E26] text-slate-300 py-8 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
            <div>
              <p className="font-bold text-white text-sm">Swiggy Campus Connect</p>
              <p className="text-slate-400 mt-1">
                Swiggy Food for Thought Challenge 2.0 · Team Lead: Karampudi Snehith · SRM AP, VIT AP, VVIT AP, Vignan Guntur, NRI Autonomous, NRI Degree College &amp; NRI Institutes
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-400">
              <span>Prototype Data Disclaimer: No real ordering payments</span>
              <span aria-hidden="true">·</span>
              <span>
                {siteConfig.rewardSponsorText} (First {siteConfig.rewardCap} votes)
              </span>
            </div>
          </div>
        </footer>

        {/* FULL-PAGE PROTOTYPE OVERLAY WITH MAXIMIZE & CLOSE BUTTONS */}
        {fullPrototypeOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center">
            <div
              className={`bg-white flex flex-col overflow-hidden transition-all ${
                isPrototypeMaximized
                  ? 'w-full h-full rounded-none'
                  : 'w-[94vw] h-[88vh] max-w-6xl rounded-3xl border border-slate-200 shadow-2xl'
              }`}
            >
              {/* Full-Page Prototype Toolbar */}
              <div className="bg-[#1C1E26] text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                    Swiggy <span className="text-[#FC8019]">Campus Connect</span> · Full Prototype
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {votingUnlocked ? (
                    <button
                      type="button"
                      onClick={() => scrollToSection('phase2-voting')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Vote &amp; Claim ₹{siteConfig.rewardAmountInr} Unlocked
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-xs font-mono tabular-nums text-amber-300 whitespace-nowrap">
                      <Clock className="w-3.5 h-3.5" />
                      Stay {requiredDwellSeconds - prototypeDwellSeconds}s to unlock Vote
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsPrototypeMaximized((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isPrototypeMaximized ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        Maximize
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFullPrototypeOpen(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    Close
                  </button>
                </div>
              </div>

              {/* Scrollable Prototype Body */}
              <div className="flex-1 overflow-y-auto bg-white">
                <CampusOrderingSection
                  user={user}
                  selectedCollege={selectedCollege}
                  onChangeCollege={setSelectedCollege}
                  onJumpToVoting={() => scrollToSection('phase2-voting')}
                  inFullPagePrototype
                  siteConfig={siteConfig}
                />
              </div>

              {/* Post 5-Second Question Prompt: Stay in Prototype or Vote Now */}
              {showPostDwellPrompt && (
                <div
                  className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="prototype-dwell-question"
                >
                  <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-7 space-y-5">
                    <div className="space-y-2">
                      <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="w-4 h-4" />
                        {requiredDwellSeconds}-Second Prototype Review Completed
                      </div>
                      <h3
                        id="prototype-dwell-question"
                        className="text-xl font-extrabold text-[#1C1E26] leading-snug"
                      >
                        Do you want to stay in the Prototype or go to Vote?
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                        Your voting access is now unlocked. Choose to keep exploring the campus ordering prototype or proceed directly to cast your verified vote.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowPostDwellPrompt(false)}
                        className="px-4 py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs sm:text-sm font-bold text-[#1C1E26] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Stay in Prototype
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPostDwellPrompt(false);
                          scrollToSection('phase2-voting');
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Vote className="w-4 h-4" />
                        Vote Now
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
