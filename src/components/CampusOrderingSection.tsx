import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { type User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  PackageCheck,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Truck,
  Users,
  Utensils,
} from 'lucide-react';
import {
  CAMPUS_RESTAURANTS,
  CAMPUSES,
  CampusRestaurant,
  DEFAULT_SITE_CONFIG,
  FOOD_CATEGORIES,
  FoodCategory,
  MenuItem,
  OPERATIONS_SCHEDULE,
  ORDER_TRACKING_STAGES,
  type SiteConfig,
  STUDENT_OFFERS,
} from '../data/campusData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { CartDrawer, type CartEntry } from './CartDrawer';
import { FoodImage } from './FoodImage';
import { GroupOrderingPanel } from './GroupOrderingPanel';

type OrderingTab = 'discover' | 'offers' | 'group' | 'tracking';

interface DemoOrderState {
  orderId: string;
  restaurantName: string;
  fulfillmentMode: 'Campus Pickup' | 'Campus Delivery';
  totalAmount: number;
  itemCount: number;
  stageIndex: number;
  isFirestoreBacked: boolean;
  placedTimeLabel: string;
  slotLabel: string;
  managerCleared: boolean;
}

interface CampusOrderingSectionProps {
  user: User | null;
  selectedCollege: string;
  onChangeCollege: (college: string) => void;
  onJumpToVoting: () => void;
  inFullPagePrototype?: boolean;
  siteConfig?: SiteConfig;
}

export function CampusOrderingSection({
  user,
  selectedCollege,
  onChangeCollege,
  onJumpToVoting,
  inFullPagePrototype = false,
  siteConfig = DEFAULT_SITE_CONFIG,
}: CampusOrderingSectionProps) {
  const [activeTab, setActiveTab] = useState<OrderingTab>('discover');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FoodCategory>('All');
  const [pickupOnlyFilter, setPickupOnlyFilter] = useState(false);

  const [selectedRestaurant, setSelectedRestaurant] = useState<CampusRestaurant | null>(null);
  const [itemQuantities, setItemQuantities] = useState<Record<string, number>>({});
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [fulfillmentMode, setFulfillmentMode] = useState<'Campus Pickup' | 'Campus Delivery'>(
    'Campus Delivery'
  );
  const [selectedSlot, setSelectedSlot] = useState<'slot1' | 'slot2'>('slot1');
  const [placingOrder, setPlacingOrder] = useState(false);

  const [activeOrder, setActiveOrder] = useState<DemoOrderState>({
    orderId: 'SCC-DEMO-2048',
    restaurantName: 'Dakshin Night Tiffin Express',
    fulfillmentMode: 'Campus Delivery',
    totalAmount: 130,
    itemCount: 2,
    stageIndex: 2,
    isFirestoreBacked: false,
    placedTimeLabel: 'Demo Order · Slot 1 (9:00 PM – 11:00 PM)',
    slotLabel: 'Section 1 · Delivery After 11:00 PM',
    managerCleared: true,
  });
  const [autoAdvanceTracking, setAutoAdvanceTracking] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const groupCode = params.get('group');
    if (groupCode && /^[a-zA-Z0-9_-]{4,64}$/.test(groupCode)) {
      setActiveTab('group');
    }
  }, []);

  useEffect(() => {
    if (!autoAdvanceTracking) return;
    const timer = window.setInterval(() => {
      setActiveOrder((prev) => {
        if (prev.stageIndex >= 4) {
          setAutoAdvanceTracking(false);
          return prev;
        }
        return { ...prev, stageIndex: prev.stageIndex + 1 };
      });
    }, 2400);
    return () => window.clearInterval(timer);
  }, [autoAdvanceTracking]);

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CAMPUS_RESTAURANTS.filter((rest) => {
      const matchesCategory =
        selectedCategory === 'All' || rest.categories.includes(selectedCategory);
      const matchesPickup = !pickupOnlyFilter || rest.available;
      const matchesQuery =
        !q ||
        rest.name.toLowerCase().includes(q) ||
        rest.cuisine.toLowerCase().includes(q) ||
        rest.menu.some((m) => m.name.toLowerCase().includes(q));
      return matchesCategory && matchesPickup && matchesQuery;
    });
  }, [searchQuery, selectedCategory, pickupOnlyFilter]);

  const totalCartItems = cart.reduce((sum, entry) => sum + entry.quantity, 0);

  const getPendingQty = (itemId: string) => itemQuantities[itemId] ?? 1;

  const setPendingQty = (itemId: string, next: number) => {
    setItemQuantities((prev) => ({
      ...prev,
      [itemId]: Math.max(1, Math.min(10, next)),
    }));
  };

  const handleAddToCart = (
    item: MenuItem,
    restaurantId: string,
    restaurantName: string,
    explicitQty?: number
  ) => {
    const qty = explicitQty ?? getPendingQty(item.id);
    setCart((prev) => {
      const existing = prev.find((e) => e.item.id === item.id);
      if (existing) {
        return prev.map((e) =>
          e.item.id === item.id ? { ...e, quantity: Math.min(25, e.quantity + qty) } : e
        );
      }
      return [...prev, { item, restaurantId, restaurantName, quantity: qty }];
    });
  };

  const handleUpdateCartQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((e) => (e.item.id === itemId ? { ...e, quantity: e.quantity + delta } : e))
        .filter((e) => e.quantity > 0)
    );
  };

  const handleRemoveCartItem = (itemId: string) => {
    setCart((prev) => prev.filter((e) => e.item.id !== itemId));
  };

  const handlePlaceDemoOrder = async () => {
    if (cart.length === 0) return;
    setPlacingOrder(true);
    const subtotal = cart.reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0);
    const deliveryFee = fulfillmentMode === 'Campus Pickup' ? 0 : 12;
    const studentSavings = Math.min(15, Math.round(subtotal * 0.05));
    const totalAmount = Math.max(1, subtotal + deliveryFee - studentSavings);
    const itemCount = cart.reduce((sum, entry) => sum + entry.quantity, 0);
    const restaurantName =
      cart.length === 1
        ? cart[0].restaurantName
        : `${cart[0].restaurantName} + ${cart.length - 1} more`;
    const orderId = `SCC_${Date.now().toString().slice(-6)}`;

    let backed = false;
    if (user && user.emailVerified) {
      const path = `demo_orders/${orderId}`;
      try {
        await setDoc(doc(db, 'demo_orders', orderId), {
          orderId,
          studentUid: user.uid,
          restaurantName: restaurantName.slice(0, 120),
          fulfillmentMode,
          totalAmount,
          stageIndex: 0,
          itemCount,
          createdAt: serverTimestamp(),
        });
        backed = true;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }

    setActiveOrder({
      orderId,
      restaurantName,
      fulfillmentMode,
      totalAmount,
      itemCount,
      stageIndex: 0,
      isFirestoreBacked: backed,
      placedTimeLabel: `Placed at ${new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}`,
      slotLabel:
        selectedSlot === 'slot1'
          ? 'Section 1 · 9:00–11:00 PM Orders (Delivery After 11:00 PM)'
          : 'Section 2 · 1:20 AM – 2:10 AM Delivery Window',
      managerCleared: true,
    });
    setCart([]);
    setCartOpen(false);
    setPlacingOrder(false);
    setActiveTab('tracking');
  };

  const handleAdvanceOrderStage = async () => {
    const nextStage = Math.min(4, activeOrder.stageIndex + 1);
    if (nextStage === activeOrder.stageIndex) return;

    if (activeOrder.isFirestoreBacked && user && user.emailVerified) {
      const path = `demo_orders/${activeOrder.orderId}`;
      try {
        await updateDoc(doc(db, 'demo_orders', activeOrder.orderId), {
          stageIndex: nextStage,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    }

    setActiveOrder((prev) => ({ ...prev, stageIndex: nextStage }));
  };

  const featureCards = [
    {
      title: 'Campus Food',
      desc: 'Order from AP campus kitchens during the 9:00 PM – 11:00 PM slot.',
      icon: Utensils,
      onClick: () => {
        setPickupOnlyFilter(false);
        setSelectedRestaurant(null);
        setActiveTab('discover');
      },
    },
    {
      title: 'Student Exclusive Deals',
      desc: '₹59–₹149 student meal combos built for hostel & night schedules.',
      icon: Tag,
      onClick: () => setActiveTab('offers'),
    },
    {
      title: 'Group Ordering',
      desc: 'Share one invite link so hostel roommates can add meals together.',
      icon: Users,
      onClick: () => setActiveTab('group'),
    },
    {
      title: 'Campus Pickup',
      desc: 'Collect at hostel gates or pickup bays with ₹0 platform fee.',
      icon: Store,
      onClick: () => {
        setPickupOnlyFilter(true);
        setSelectedRestaurant(null);
        setFulfillmentMode('Campus Pickup');
        setActiveTab('discover');
      },
    },
    {
      title: 'Order Tracking',
      desc: 'Follow Operations Manager verification through final delivery.',
      icon: Truck,
      onClick: () => setActiveTab('tracking'),
    },
    {
      title: `Student Feedback & ₹${siteConfig.rewardAmountInr} Reward`,
      desc: `Vote after staying ${siteConfig.requiredDwellSeconds}s in the prototype and claim ₹${siteConfig.rewardAmountInr} (first ${siteConfig.rewardCap} votes).`,
      icon: MessageSquare,
      onClick: onJumpToVoting,
    },
  ];

  return (
    <section
      id={inFullPagePrototype ? undefined : 'campus-ordering-system'}
      className={
        inFullPagePrototype
          ? 'py-6 bg-white'
          : 'py-12 sm:py-16 bg-white border-t border-slate-200'
      }
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Campus Ordering Header Bar */}
        <div className="border border-slate-200 rounded-2xl p-4 sm:p-5 bg-[#F8F9FB] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5">
            <div>
              <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
                Phase 2 Campus Ordering Prototype
              </p>
              <h2 className="text-xl font-extrabold text-[#1C1E26]">Campus Ordering System</h2>
            </div>

            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <MapPin className="w-4 h-4 text-[#FC8019] shrink-0" />
              <select
                aria-label="Selected college or campus"
                value={selectedCollege}
                onChange={(e) => onChangeCollege(e.target.value)}
                className="text-xs font-semibold text-[#1C1E26] bg-transparent focus:outline-none pr-2 max-w-[220px] truncate cursor-pointer"
              >
                {CAMPUSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 lg:max-w-xl lg:justify-end">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab !== 'discover') setActiveTab('discover');
                }}
                placeholder="Search food and restaurants..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#FC8019]"
              />
            </div>

            <div className="flex items-center gap-2.5 justify-between sm:justify-end">
              <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 truncate max-w-[160px]">
                {user ? user.displayName || user.email : 'Guest Student'}
              </div>

              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Cart ({totalCartItems})
              </button>
            </div>
          </div>
        </div>

        {/* Hero Section */}
        <div className="rounded-3xl bg-[#1C1E26] text-white p-7 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
              Serving {selectedCollege} · Prototype Demonstration
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.1] text-balance">
              Your Campus. Your Food. Your Convenience.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
              Discover affordable meals, order during scheduled campus windows, and receive manager-verified hostel gate deliveries across SRM AP, VIT AP, VVIT AP, Vignan Guntur, NRI Autonomous, NRI Degree College, and NRI Institutes.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('discover');
                  setSelectedRestaurant(null);
                }}
                className="px-5 py-3 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Explore Campus Outlets
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('group')}
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Start Hostel Group Order
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-400">Section 1 Orders</p>
              <p className="text-lg font-extrabold font-mono tabular-nums text-[#FC8019] mt-1">
                9:00–11:00 PM
              </p>
              <p className="text-xs text-slate-300 mt-1">Delivery After 11:00 PM</p>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-400">Section 2 Midnight</p>
              <p className="text-lg font-extrabold font-mono tabular-nums text-white mt-1">
                1:20–2:10 AM
              </p>
              <p className="text-xs text-slate-300 mt-1">Dedicated night delivery</p>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-400">Operations Control</p>
              <p className="text-lg font-extrabold font-mono tabular-nums text-white mt-1">
                Manager Gate
              </p>
              <p className="text-xs text-slate-300 mt-1">Verified before dispatch</p>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
              <p className="text-xs text-slate-400">Student Combos</p>
              <p className="text-lg font-extrabold font-mono tabular-nums text-[#FC8019] mt-1">
                ₹59–₹149
              </p>
              <p className="text-xs text-slate-300 mt-1">Demo campus meal pricing</p>
            </div>
          </div>
        </div>

        {/* PLANNED DAILY OPERATIONS SCHEDULE (SECTION 1, SECTION 2, SECTION 3 MANAGER GATE) */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
                Daily Campus Operations Plan
              </p>
              <h3 className="text-xl font-extrabold text-[#1C1E26] mt-0.5">
                Order Windows, Midnight Delivery &amp; Manager Clearance
              </h3>
            </div>
            <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedSlot('slot1')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedSlot === 'slot1'
                    ? 'bg-white text-[#1C1E26] shadow-sm'
                    : 'text-slate-600 hover:text-[#1C1E26]'
                }`}
              >
                Slot 1 (9–11 PM)
              </button>
              <button
                type="button"
                onClick={() => setSelectedSlot('slot2')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedSlot === 'slot2'
                    ? 'bg-white text-[#1C1E26] shadow-sm'
                    : 'text-slate-600 hover:text-[#1C1E26]'
                }`}
              >
                Slot 2 (1:20–2:10 AM)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {OPERATIONS_SCHEDULE.map((slot, index) => {
              const title =
                index === 0
                  ? siteConfig.slot1Title
                  : index === 1
                    ? siteConfig.slot2Title
                    : slot.title;
              const deliveryLabel =
                index === 0
                  ? siteConfig.slot1Delivery
                  : index === 1
                    ? siteConfig.slot2Delivery
                    : siteConfig.managerRuleLabel;

              return (
                <div
                  key={slot.id}
                  className={`rounded-2xl p-5 border transition-colors ${
                    (index === 0 && selectedSlot === 'slot1') ||
                    (index === 1 && selectedSlot === 'slot2')
                      ? 'border-[#FC8019] bg-[#FFF5EC]/60'
                      : 'border-slate-200 bg-[#F8F9FB]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[#FC8019]">
                    <span>{slot.sectionLabel}</span>
                    {index === 2 ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <Clock className="w-4 h-4 text-[#FC8019]" />
                    )}
                  </div>
                  <h4 className="text-base font-extrabold text-[#1C1E26] mt-2">{title}</h4>
                  <p className="text-xs font-semibold text-emerald-700 mt-1">{deliveryLabel}</p>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">{slot.description}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6 Main Feature Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {featureCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <button
                key={card.title}
                type="button"
                onClick={card.onClick}
                className="group text-left border border-slate-200 hover:border-[#FC8019] rounded-2xl p-5 bg-white transition-all hover:-translate-y-0.5 cursor-pointer"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-[#FFF5EC] text-[#FC8019] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-mono text-slate-400">0{idx + 1}</span>
                </div>
                <h3 className="text-base font-bold text-[#1C1E26] group-hover:text-[#FC8019] transition-colors">
                  {card.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{card.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'discover', label: 'Restaurants & Menu' },
                { id: 'offers', label: 'Student Exclusive Offers' },
                { id: 'group', label: 'Group Ordering' },
                { id: 'tracking', label: 'Order Tracking' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-[#1C1E26] shadow-sm'
                    : 'text-slate-600 hover:text-[#1C1E26]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <p className="text-xs text-slate-500">
            Prototype Data · {selectedCollege} · No real financial transactions
          </p>
        </div>

        {/* TAB 1: RESTAURANT DISCOVERY & MENU */}
        {activeTab === 'discover' && (
          <div className="space-y-6">
            {selectedRestaurant ? (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={() => setSelectedRestaurant(null)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-[#1C1E26] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back to All Campus Outlets
                </button>

                <div className="border border-slate-200 rounded-2xl p-6 bg-[#F8F9FB] flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      Prototype Outlet · {selectedRestaurant.campusZone} ·{' '}
                      {selectedRestaurant.pickupCounter}
                    </p>
                    <h3 className="text-2xl font-extrabold text-[#1C1E26] mt-1">
                      {selectedRestaurant.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1.5">
                      <span>{selectedRestaurant.cuisine}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#1C1E26]">
                        <Star className="w-3.5 h-3.5 text-[#FC8019] fill-[#FC8019]" />
                        {selectedRestaurant.rating}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedRestaurant.prepTime}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedRestaurant.priceRange}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCartOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-[#1C1E26] text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    View Cart ({totalCartItems})
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {selectedRestaurant.menu.map((item) => {
                    const qty = getPendingQty(item.id);
                    return (
                      <div
                        key={item.id}
                        className="border border-slate-200 rounded-2xl overflow-hidden bg-white flex flex-col"
                      >
                        <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                          <FoodImage
                            src={item.image}
                            alt={item.name}
                            fallbackLabel={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span>
                                {item.isVeg ? 'Veg' : 'Non-Veg'} · {item.category}
                              </span>
                              <span>{item.prepTime}</span>
                            </div>
                            <h4 className="text-base font-bold text-[#1C1E26] mt-1">{item.name}</h4>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {item.description}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                            <span className="text-base font-bold font-mono tabular-nums text-[#1C1E26]">
                              ₹{item.price}
                            </span>

                            <div className="flex items-center gap-2">
                              <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                                <button
                                  type="button"
                                  onClick={() => setPendingQty(item.id, qty - 1)}
                                  className="px-2 py-1 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="px-2 text-xs font-mono font-semibold tabular-nums">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setPendingQty(item.id, qty + 1)}
                                  className="px-2 py-1 text-xs font-bold text-[#FC8019] cursor-pointer"
                                >
                                  +
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={!selectedRestaurant.available}
                                onClick={() =>
                                  handleAddToCart(
                                    item,
                                    selectedRestaurant.id,
                                    selectedRestaurant.name
                                  )
                                }
                                className="px-3.5 py-2 rounded-lg bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Add
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FOOD_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-[#FC8019] border-[#FC8019] text-white'
                            : 'bg-white border-slate-200 text-slate-600 hover:text-[#1C1E26]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPickupOnlyFilter((v) => !v)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      pickupOnlyFilter
                        ? 'bg-[#1C1E26] border-[#1C1E26] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pickupOnlyFilter ? 'Showing Available Outlets' : 'Filter: Open Now'}
                  </button>
                </div>

                {filteredRestaurants.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-2xl p-10 text-center">
                    <p className="text-sm font-semibold text-slate-800">
                      No matching campus outlets found
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Try clearing your search query or switching to the All category.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredRestaurants.map((rest) => (
                      <div
                        key={rest.id}
                        className="border border-slate-200 rounded-2xl overflow-hidden bg-white flex flex-col transition-transform hover:-translate-y-0.5"
                      >
                        <div className="aspect-[4/3] bg-slate-100 overflow-hidden relative">
                          <FoodImage
                            src={rest.image}
                            alt={rest.name}
                            fallbackLabel={rest.name}
                            className={`w-full h-full object-cover ${
                              rest.available ? '' : 'grayscale opacity-75'
                            }`}
                          />
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                          <div>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span>
                                Prototype Data · {rest.categories.slice(0, 2).join(' / ')}
                              </span>
                              <span
                                className={
                                  rest.available
                                    ? 'font-semibold text-emerald-700'
                                    : 'font-semibold text-slate-500'
                                }
                              >
                                {rest.available ? 'Available' : 'Unavailable'}
                              </span>
                            </div>

                            <h3 className="text-lg font-bold text-[#1C1E26] mt-1">{rest.name}</h3>
                            <p className="text-xs text-slate-600 mt-0.5">{rest.cuisine}</p>

                            <div className="flex items-center gap-2 text-xs text-slate-600 mt-2.5">
                              <span className="inline-flex items-center gap-1 font-semibold text-[#1C1E26]">
                                <Star className="w-3.5 h-3.5 text-[#FC8019] fill-[#FC8019]" />
                                {rest.rating}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-slate-400" />
                                {rest.prepTime}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{rest.priceRange}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedRestaurant(rest)}
                            className="w-full py-2.5 px-4 rounded-xl bg-[#FFF5EC] hover:bg-[#FC8019] text-[#FC8019] hover:text-white border border-[#FC8019]/30 text-xs font-bold transition-colors cursor-pointer"
                          >
                            View Menu
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: STUDENT EXCLUSIVE OFFERS */}
        {activeTab === 'offers' && (
          <div className="space-y-6">
            <div className="border border-amber-200 bg-amber-50/70 rounded-2xl p-4 text-xs text-amber-900">
              <strong className="font-semibold">Demonstration Offers Only:</strong> These student meal combos and night-slot deals are prototype examples for the Swiggy Food for Thought Challenge 2.0, not live commercial Swiggy offers.
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {STUDENT_OFFERS.map((offer) => (
                <div
                  key={offer.id}
                  className="border border-slate-200 rounded-2xl overflow-hidden bg-white grid grid-cols-1 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto bg-slate-100">
                    <FoodImage
                      src={offer.image}
                      alt={offer.title}
                      fallbackLabel={offer.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="sm:col-span-7 p-5 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#FC8019]">
                        {offer.badgeText} · Demo Offer
                      </p>
                      <h3 className="text-base font-bold text-[#1C1E26] mt-1">{offer.title}</h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {offer.description}
                      </p>
                      <p className="text-xs text-slate-500 mt-2">
                        {offer.outletName} · {offer.validWindow}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                      <div className="flex items-baseline gap-2">
                        <span className="text-lg font-extrabold font-mono tabular-nums text-[#1C1E26]">
                          ₹{offer.comboPrice}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                          ₹{offer.originalPrice}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          handleAddToCart(offer.menuItem, offer.outletId, offer.outletName, 1);
                          setCartOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Demo Combo
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: CAMPUS GROUP ORDERING */}
        {activeTab === 'group' && (
          <GroupOrderingPanel
            user={user}
            selectedCollege={selectedCollege}
            onOrderPlaced={({ restaurantName, totalAmount, itemCount }) => {
              setActiveOrder({
                orderId: `GRP_${Date.now().toString().slice(-6)}`,
                restaurantName,
                fulfillmentMode: 'Campus Delivery',
                totalAmount,
                itemCount,
                stageIndex: 0,
                isFirestoreBacked: false,
                placedTimeLabel: `Group Placed at ${new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`,
                slotLabel:
                  selectedSlot === 'slot1'
                    ? 'Section 1 · Delivery After 11:00 PM'
                    : 'Section 2 · 1:20 AM – 2:10 AM Delivery Window',
                managerCleared: true,
              });
              setActiveTab('tracking');
            }}
          />
        )}

        {/* TAB 4: VISUAL ORDER TRACKING */}
        {activeTab === 'tracking' && (
          <div className="border border-slate-200 rounded-2xl p-6 sm:p-8 bg-white space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
              <div>
                <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
                  Demonstration Order Status Tracker · {activeOrder.slotLabel}
                </p>
                <h3 className="text-2xl font-extrabold text-[#1C1E26] mt-1">
                  Order #{activeOrder.orderId} · {activeOrder.restaurantName}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {activeOrder.placedTimeLabel} · {activeOrder.fulfillmentMode} ·{' '}
                  <span className="font-mono tabular-nums">
                    {activeOrder.itemCount} item{activeOrder.itemCount === 1 ? '' : 's'} (₹
                    {activeOrder.totalAmount})
                  </span>
                  {' · '}
                  <span className="font-semibold text-emerald-700">
                    Operations Manager Verified Before Dispatch
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={activeOrder.stageIndex >= 4}
                  onClick={handleAdvanceOrderStage}
                  className="px-4 py-2 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {activeOrder.stageIndex >= 4 ? 'Order Delivered' : 'Advance Demo Stage'}
                </button>
                <button
                  type="button"
                  onClick={() => setAutoAdvanceTracking((v) => !v)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {autoAdvanceTracking ? 'Pause Simulation' : 'Auto-Simulate Progress'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              {ORDER_TRACKING_STAGES.map((stage, idx) => {
                const completed = idx <= activeOrder.stageIndex;
                const current = idx === activeOrder.stageIndex;
                return (
                  <div
                    key={stage.key}
                    className={`rounded-2xl p-4 border transition-colors ${
                      current
                        ? 'border-[#FC8019] bg-[#FFF5EC]'
                        : completed
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span
                        className={`text-xs font-mono font-bold ${
                          current
                            ? 'text-[#FC8019]'
                            : completed
                              ? 'text-emerald-700'
                              : 'text-slate-400'
                        }`}
                      >
                        0{idx + 1}
                      </span>
                      {completed ? (
                        <CheckCircle2
                          className={`w-4 h-4 ${
                            current ? 'text-[#FC8019]' : 'text-emerald-600'
                          }`}
                        />
                      ) : (
                        <PackageCheck className="w-4 h-4 text-slate-300" />
                      )}
                    </div>
                    <p className="text-sm font-bold text-[#1C1E26]">{stage.title}</p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{stage.subtitle}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        fulfillmentMode={fulfillmentMode}
        onChangeFulfillment={setFulfillmentMode}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onPlaceDemoOrder={handlePlaceDemoOrder}
        selectedCollege={selectedCollege}
        submitting={placingOrder}
      />
    </section>
  );
}
