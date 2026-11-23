export type FoodCategory =
  | 'All'
  | 'Breakfast'
  | 'Lunch'
  | 'Dinner'
  | 'Snacks'
  | 'Beverages'
  | 'Fast Food';

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: Exclude<FoodCategory, 'All'>;
  isVeg: boolean;
  prepTime: string;
  image: string;
  isPopular?: boolean;
}

export interface CampusRestaurant {
  id: string;
  name: string;
  cuisine: string;
  categories: Exclude<FoodCategory, 'All'>[];
  rating: number;
  prepTime: string;
  priceRange: string;
  available: boolean;
  campusZone: string;
  pickupCounter: string;
  image: string;
  menu: MenuItem[];
}

export interface StudentOffer {
  id: string;
  title: string;
  badgeText: string;
  description: string;
  outletId: string;
  outletName: string;
  originalPrice: number;
  comboPrice: number;
  validWindow: string;
  image: string;
  menuItem: MenuItem;
}

export const CAMPUSES = [
  'SRM AP Amaravati',
  'VIT AP',
  'VVIT AP',
  'Vignan Guntur AP',
  'NRI Autonomous',
  'NRI Degree College',
  'NRI Institutes',
] as const;

export type VotingStatus = 'auto' | 'started' | 'stopped';

export interface SiteConfig {
  heroTitle: string;
  heroSubtitle: string;
  slot1Title: string;
  slot1Delivery: string;
  slot2Title: string;
  slot2Delivery: string;
  managerRuleLabel: string;
  requiredDwellSeconds: number;
  rewardAmountInr: number;
  rewardCap: number;
  rewardSponsorText: string;
  votingOpenAt: string;
  votingCloseAt: string;
  votingStatus: VotingStatus;
}

export interface Phase1Summary {
  totalResponses: number;
  campusDemandPct: number;
  lateNightNeedPct: number;
  affordabilityConcernPct: number;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  heroTitle: 'Bridging Campus Dining Gaps with Swiggy Campus Connect',
  heroSubtitle:
    'Built for SRM AP Amaravati, VIT AP, VVIT AP, Vignan Guntur AP, NRI Autonomous, NRI Degree College, and NRI Institutes — featuring 9:00 PM–11:00 PM ordering (delivery after 11:00 PM), a 1:20 AM–2:10 AM midnight slot, and Operations Manager clearance.',
  slot1Title: '9:00 PM – 11:00 PM Taking Orders',
  slot1Delivery: 'Delivery Time: After 11:00 PM',
  slot2Title: '1:20 AM – 2:10 AM Delivery Window',
  slot2Delivery: 'Delivery Time: 1:20 AM – 2:10 AM',
  managerRuleLabel: 'Before Operations Manager All Operations Cleared',
  requiredDwellSeconds: 5,
  rewardAmountInr: 10,
  rewardCap: 100,
  rewardSponsorText: 'Reward by K. Snehith · ₹10 Per Verified Vote',
  votingOpenAt: '2026-11-26T00:00:00',
  votingCloseAt: '2026-11-30T23:59:59',
  votingStatus: 'auto',
};

export const OPERATIONS_SCHEDULE = [
  {
    id: 'section-1',
    sectionLabel: 'Section 1 · Night Hostel Slot',
    title: '9:00 PM – 11:00 PM Taking Orders',
    deliveryLabel: 'Delivery Time: After 11:00 PM',
    description:
      'Students across SRM AP, VIT AP, VVIT AP, Vignan Guntur, NRI Autonomous, NRI Degree College, and NRI Institutes place orders between 9:00 PM and 11:00 PM. Consolidated batches are dispatched starting right after 11:00 PM.',
    orderWindow: '9:00 PM – 11:00 PM Daily',
    dispatchWindow: 'After 11:00 PM',
  },
  {
    id: 'section-2',
    sectionLabel: 'Section 2 · Midnight Express Slot',
    title: '1:20 AM – 2:10 AM Delivery Window',
    deliveryLabel: 'Delivery Time: 1:20 AM – 2:10 AM',
    description:
      'Dedicated midnight study & hostel delivery batch running strictly between 1:20 AM and 2:10 AM for late-night hunger and exam preparation hours.',
    orderWindow: 'Queued prior to 1:10 AM',
    dispatchWindow: '1:20 AM – 2:10 AM Daily',
  },
  {
    id: 'section-3',
    sectionLabel: 'Section 3 · Pre-Dispatch Gate',
    title: 'Operations Manager Clearance',
    deliveryLabel: 'Verified Before Every Dispatch',
    description:
      'Before any delivery leaves, the Campus Operations Manager verifies outlet counts, hostel gate batching, rider assignment, and student PIN codes across all operations.',
    orderWindow: 'Pre-Dispatch Audit',
    dispatchWindow: 'Manager Approved',
  },
] as const;

export const FOOD_CATEGORIES: FoodCategory[] = [
  'All',
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snacks',
  'Beverages',
  'Fast Food',
];

const IMG_BIRYANI = '/src/assets/images/campus_biryani_bowl_1795465846138.jpg';
const IMG_DOSA = '/src/assets/images/campus_masala_dosa_1795465847034.jpg';
const IMG_CAFE = '/src/assets/images/campus_cafe_combo_1795465846463.jpg';
const IMG_CHAI = '/src/assets/images/campus_chai_snacks_1795465847299.jpg';
const IMG_THALI = '/src/assets/images/campus_thali_meal_1795465847622.jpg';

export const CAMPUS_RESTAURANTS: CampusRestaurant[] = [
  {
    id: 'nawab-campus-handi',
    name: 'Amaravati Dum Handi Kitchen',
    cuisine: 'Andhra & Hyderabadi Biryani Bowls',
    categories: ['Dinner', 'Lunch'],
    rating: 4.7,
    prepTime: 'Slot 1 / Slot 2 Batch',
    priceRange: '₹110–₹210',
    available: true,
    campusZone: 'Mangalagiri–Amaravati Hub',
    pickupCounter: 'Gate Bay 01 · Manager Verified',
    image: IMG_BIRYANI,
    menu: [
      {
        id: 'nawab-chicken-dum',
        name: 'Student Mini Chicken Dum Biryani',
        description:
          'Fragrant saffron basmati rice slow-cooked with spiced chicken, served with mint raita.',
        price: 149,
        category: 'Dinner',
        isVeg: false,
        prepTime: '15 mins',
        image: IMG_BIRYANI,
        isPopular: true,
      },
      {
        id: 'nawab-paneer-handi',
        name: 'Chargrilled Paneer Handi Biryani',
        description:
          'Smoky marinated paneer cubes layered with caramelized onions and aromatic rice.',
        price: 135,
        category: 'Dinner',
        isVeg: true,
        prepTime: '15 mins',
        image: IMG_BIRYANI,
      },
      {
        id: 'nawab-mirchi-combo',
        name: 'Midnight Biryani + Masala Soda Combo',
        description:
          'Single-serve dum bowl packed leak-proof for the 11:00 PM & 1:20 AM campus slots.',
        price: 169,
        category: 'Dinner',
        isVeg: false,
        prepTime: '18 mins',
        image: IMG_BIRYANI,
      },
    ],
  },
  {
    id: 'dakshin-tiffin-express',
    name: 'Dakshin Night Tiffin Express',
    cuisine: 'South Indian Dosas, Idli & Filter Kaapi',
    categories: ['Breakfast', 'Snacks', 'Beverages'],
    rating: 4.8,
    prepTime: '8–12 mins',
    priceRange: '₹45–₹120',
    available: true,
    campusZone: 'Guntur–Vijayawada Highway Hub',
    pickupCounter: 'Hostel Counter 02 · Express',
    image: IMG_DOSA,
    menu: [
      {
        id: 'dakshin-ghee-dosa',
        name: 'Crispy Ghee Karam Masala Dosa',
        description:
          'Golden fermented crepe with spiced potato masala, Guntur karam podi, coconut chutney, and sambar.',
        price: 75,
        category: 'Breakfast',
        isVeg: true,
        prepTime: '8 mins',
        image: IMG_DOSA,
        isPopular: true,
      },
      {
        id: 'dakshin-idli-vada',
        name: '2 Ghee Idli + 1 Medu Vada Box',
        description:
          'Steamed fluffy idlis and crispy medu vada sealed warm for late-night hostel study.',
        price: 55,
        category: 'Snacks',
        isVeg: true,
        prepTime: '6 mins',
        image: IMG_DOSA,
      },
      {
        id: 'dakshin-filter-coffee',
        name: 'Strong Campus Filter Kaapi',
        description:
          'Freshly brewed South Indian decoction with frothed milk in a spill-proof cup.',
        price: 35,
        category: 'Beverages',
        isVeg: true,
        prepTime: '4 mins',
        image: IMG_CHAI,
      },
    ],
  },
  {
    id: 'quad-bistro-grill',
    name: 'Campus Quad Bistro & Cold Brew',
    cuisine: 'Burgers, Fries & Midnight Coffee',
    categories: ['Fast Food', 'Snacks', 'Beverages'],
    rating: 4.6,
    prepTime: '12–16 mins',
    priceRange: '₹79–₹189',
    available: true,
    campusZone: 'Central Student Plaza',
    pickupCounter: 'Bistro Pickup Shelf',
    image: IMG_CAFE,
    menu: [
      {
        id: 'quad-peri-burger',
        name: 'Peri-Peri Paneer Crunch Burger',
        description:
          'Flame-seared peri-peri paneer slab, crisp iceberg lettuce, and chipotle mayo on brioche.',
        price: 119,
        category: 'Fast Food',
        isVeg: true,
        prepTime: '12 mins',
        image: IMG_CAFE,
        isPopular: true,
      },
      {
        id: 'quad-waffle-fries',
        name: 'Cajun Seasoned Waffle Fries',
        description:
          'Crisp lattice-cut potatoes dusted with smoked paprika and campus herb salt.',
        price: 79,
        category: 'Snacks',
        isVeg: true,
        prepTime: '8 mins',
        image: IMG_CAFE,
      },
      {
        id: 'quad-iced-coffee',
        name: 'Double Shot Midnight Cold Coffee',
        description:
          'Rich espresso shaken with chilled milk for 1:20 AM–2:10 AM exam prep sessions.',
        price: 89,
        category: 'Beverages',
        isVeg: true,
        prepTime: '5 mins',
        image: IMG_CAFE,
      },
    ],
  },
  {
    id: 'kulhad-chai-adda',
    name: 'Hostel Gate Chai & Samosa Adda',
    cuisine: 'Kulhad Chai, Bun Maska & Evening Snacks',
    categories: ['Snacks', 'Beverages'],
    rating: 4.7,
    prepTime: '5–10 mins',
    priceRange: '₹29–₹95',
    available: true,
    campusZone: 'Hostel Block Main Gate',
    pickupCounter: 'Window 01 · Quick Grab',
    image: IMG_CHAI,
    menu: [
      {
        id: 'adda-chai-samosa',
        name: '2 Punjabi Samosa + Kulhad Masala Chai',
        description:
          'Flaky spiced potato samosas with mint chutney and ginger-cardamom kulhad chai.',
        price: 59,
        category: 'Snacks',
        isVeg: true,
        prepTime: '6 mins',
        image: IMG_CHAI,
        isPopular: true,
      },
      {
        id: 'adda-bun-maska',
        name: 'Toasted Irani Bun Maska',
        description: 'Warm sweetened milk bun generously layered with whipped cultured butter.',
        price: 45,
        category: 'Snacks',
        isVeg: true,
        prepTime: '5 mins',
        image: IMG_CHAI,
      },
      {
        id: 'adda-ginger-chai',
        name: 'Adrak Elaichi Kulhad Chai (250 ml)',
        description: 'Slow-simmered Assam tea infused with crushed ginger and green cardamom.',
        price: 29,
        category: 'Beverages',
        isVeg: true,
        prepTime: '4 mins',
        image: IMG_CHAI,
      },
    ],
  },
  {
    id: 'annapurna-student-thali',
    name: 'Annapurna Student Meal Kitchen',
    cuisine: 'Homestyle Thalis & Budget Bowls',
    categories: ['Lunch', 'Dinner'],
    rating: 4.7,
    prepTime: '10–15 mins',
    priceRange: '₹89–₹159',
    available: true,
    campusZone: 'Amaravati–Guntur Corridor',
    pickupCounter: 'Batch Tray Bay 03',
    image: IMG_THALI,
    menu: [
      {
        id: 'annapurna-budget-thali',
        name: '99-Rupee Campus Value Thali',
        description:
          'Paneer butter masala, yellow dal tadka, 3 phulka rotis, jeera rice, salad, and gulab jamun.',
        price: 99,
        category: 'Dinner',
        isVeg: true,
        prepTime: '10 mins',
        image: IMG_THALI,
        isPopular: true,
      },
      {
        id: 'annapurna-rajma-bowl',
        name: 'Homestyle Rajma Chawal Bowl',
        description:
          'Slow-simmered red kidney bean curry over steamed basmati rice with pickled onions.',
        price: 89,
        category: 'Dinner',
        isVeg: true,
        prepTime: '9 mins',
        image: IMG_THALI,
      },
    ],
  },
  {
    id: 'midnight-wok-station',
    name: 'Midnight Wok & Momos',
    cuisine: 'Indo-Chinese Bowls & Steamed Momos',
    categories: ['Fast Food', 'Dinner', 'Snacks'],
    rating: 4.4,
    prepTime: 'Slot 2 Midnight Ready',
    priceRange: '₹95–₹180',
    available: false,
    campusZone: 'Near Campus Main Gate',
    pickupCounter: 'Opens for 9:00 PM Slot 1',
    image: IMG_CAFE,
    menu: [
      {
        id: 'wok-hakka-bowl',
        name: 'Chilli Paneer & Hakka Noodle Box',
        description: 'Wok-tossed noodles with crisp chilli paneer and roasted garlic sauce.',
        price: 139,
        category: 'Dinner',
        isVeg: true,
        prepTime: '18 mins',
        image: IMG_CAFE,
      },
    ],
  },
];

export const STUDENT_OFFERS: StudentOffer[] = [
  {
    id: 'offer-under-99-thali',
    title: '99-Rupee Night Slot Thali',
    badgeText: 'Student Meal Combo',
    description:
      'Full balanced dinner thali priced for campus budgets during the 9:00 PM – 11:00 PM order window.',
    outletId: 'annapurna-student-thali',
    outletName: 'Annapurna Student Meal Kitchen',
    originalPrice: 145,
    comboPrice: 99,
    validWindow: 'Slot 1 · 9:00 PM – 11:00 PM Orders',
    image: IMG_THALI,
    menuItem: CAMPUS_RESTAURANTS[4].menu[0],
  },
  {
    id: 'offer-chai-samosa-sprint',
    title: 'Midnight Study Chai & Samosa Combo',
    badgeText: 'Affordable Deal',
    description:
      '2 hot Punjabi samosas + 1 kulhad masala chai dispatched in the 1:20 AM – 2:10 AM hostel batch.',
    outletId: 'kulhad-chai-adda',
    outletName: 'Hostel Gate Chai & Samosa Adda',
    originalPrice: 85,
    comboPrice: 59,
    validWindow: 'Slot 2 · 1:20 AM – 2:10 AM Delivery',
    image: IMG_CHAI,
    menuItem: CAMPUS_RESTAURANTS[3].menu[0],
  },
  {
    id: 'offer-quad-study-combo',
    title: 'Exam Night Burger & Cold Coffee',
    badgeText: 'Special Campus Offer',
    description:
      'Peri-Peri Paneer Burger paired with Double Shot Cold Coffee for late-night hostel wings.',
    outletId: 'quad-bistro-grill',
    outletName: 'Campus Quad Bistro & Cold Brew',
    originalPrice: 208,
    comboPrice: 149,
    validWindow: 'Slot 1 & Slot 2 · Night Batch',
    image: IMG_CAFE,
    menuItem: {
      id: 'combo-quad-burger-coffee',
      name: 'Exam Night Burger + Cold Coffee Combo',
      description: 'Peri-Peri Paneer Crunch Burger + Double Shot Midnight Cold Coffee.',
      price: 149,
      category: 'Fast Food',
      isVeg: true,
      prepTime: '12 mins',
      image: IMG_CAFE,
    },
  },
  {
    id: 'offer-morning-dosa',
    title: 'Hostel Ghee Karam Dosa Deal',
    badgeText: 'Limited-Time Night Slot',
    description:
      'Freshly roasted ghee karam masala dosa dispatched right after 11:00 PM with zero pickup fee.',
    outletId: 'dakshin-tiffin-express',
    outletName: 'Dakshin Night Tiffin Express',
    originalPrice: 95,
    comboPrice: 69,
    validWindow: 'After 11:00 PM Batch Dispatch',
    image: IMG_DOSA,
    menuItem: {
      id: 'combo-morning-dosa-deal',
      name: 'Hostel Ghee Karam Dosa Deal',
      description: 'Crispy Ghee Karam Masala Dosa verified by Operations Manager.',
      price: 69,
      category: 'Breakfast',
      isVeg: true,
      prepTime: '8 mins',
      image: IMG_DOSA,
    },
  },
];

export const PHASE1_BASELINE = {
  totalResponses: 126,
  campusDemandPct: 91.3,
  lateNightNeedPct: 84.1,
  affordabilityConcernPct: 78.6,
  pickupInterestPct: 73.8,
  lastArchivedAt: '2026-10-18T18:30:00Z',
  topPainPoints: [
    { label: 'Off-campus outlets unavailable after 9:00 PM & midnight', pct: 84 },
    { label: 'High delivery & platform fees on ₹60–₹120 student snacks', pct: 79 },
    { label: 'No coordinated batch delivery slots to AP hostel gates', pct: 74 },
    { label: 'No split group ordering for hostel wings & study clubs', pct: 68 },
  ],
  collegeBreakdown: [
    { college: 'SRM AP Amaravati', responses: 41 },
    { college: 'VIT AP', responses: 35 },
    { college: 'VVIT AP', responses: 26 },
    { college: 'Vignan Guntur AP', responses: 24 },
  ],
};

export const ORDER_TRACKING_STAGES = [
  {
    key: 'placed',
    title: 'Order Placed (Slot Queued)',
    subtitle: 'Order captured in 9:00 PM–11:00 PM or Midnight batch',
  },
  {
    key: 'accepted',
    title: 'Restaurant & Manager Accepted',
    subtitle: 'Outlet kitchen & Operations Manager verified batch item count',
  },
  {
    key: 'preparing',
    title: 'Preparing & Sealing Food',
    subtitle: 'Packed in insulated leak-proof campus boxes for batch dispatch',
  },
  {
    key: 'ready',
    title: 'Dispatched (Post-11 PM / 1:20–2:10 AM)',
    subtitle: 'Manager-cleared campus runner en route to hostel gate / pickup bay',
  },
  {
    key: 'delivered',
    title: 'Delivered',
    subtitle: 'Collected by student with verified 4-digit campus PIN',
  },
] as const;
