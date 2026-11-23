import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { type User } from 'firebase/auth';
import { Check, Copy, Link2, Plus, UserPlus, Users } from 'lucide-react';
import { CAMPUS_RESTAURANTS, CampusRestaurant, MenuItem } from '../data/campusData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { FoodImage } from './FoodImage';

interface GroupMemberItem {
  itemId: string;
  addedByUid: string;
  memberName: string;
  menuItemId: string;
  itemName: string;
  unitPrice: number;
  quantity: number;
}

interface GroupSession {
  groupId: string;
  hostName: string;
  college: string;
  restaurantId: string;
  restaurantName: string;
  status: 'open' | 'placed';
}

interface GroupOrderingPanelProps {
  user: User | null;
  selectedCollege: string;
  onOrderPlaced: (summary: { restaurantName: string; totalAmount: number; itemCount: number }) => void;
}

function generateGroupCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'SCC-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function GroupOrderingPanel({
  user,
  selectedCollege,
  onOrderPlaced,
}: GroupOrderingPanelProps) {
  const availableOutlets = CAMPUS_RESTAURANTS.filter((r) => r.available);
  const [selectedOutletId, setSelectedOutletId] = useState(availableOutlets[0].id);
  const [hostName, setHostName] = useState(user?.displayName || 'Snehith (Host)');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [activeMemberName, setActiveMemberName] = useState(user?.displayName || 'Snehith');
  const [copiedLink, setCopiedLink] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [session, setSession] = useState<GroupSession | null>(null);
  const [items, setItems] = useState<GroupMemberItem[]>([]);
  const [isFirestoreBacked, setIsFirestoreBacked] = useState(false);

  useEffect(() => {
    if (user?.displayName) {
      setHostName(user.displayName);
      setActiveMemberName(user.displayName);
    }
  }, [user]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('group');
    if (code && /^[a-zA-Z0-9_-]{4,64}$/.test(code)) {
      setJoinCodeInput(code);
    }
  }, []);

  useEffect(() => {
    if (!isFirestoreBacked || !session || !user) return;
    const path = `group_orders/${session.groupId}/items`;
    const q = query(collection(db, 'group_orders', session.groupId, 'items'), orderBy('createdAt', 'asc'));

    const unsubGroup = onSnapshot(
      doc(db, 'group_orders', session.groupId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setSession({
            groupId: data.groupId,
            hostName: data.hostName,
            college: data.college,
            restaurantId: data.restaurantId,
            restaurantName: data.restaurantName,
            status: data.status,
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `group_orders/${session.groupId}`)
    );

    const unsubItems = onSnapshot(
      q,
      (snap) => {
        const next: GroupMemberItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            itemId: data.itemId,
            addedByUid: data.addedByUid,
            memberName: data.memberName,
            menuItemId: data.menuItemId,
            itemName: data.itemName,
            unitPrice: Number(data.unitPrice),
            quantity: Number(data.quantity),
          };
        });
        setItems(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );

    return () => {
      unsubGroup();
      unsubItems();
    };
  }, [isFirestoreBacked, session?.groupId, user]);

  const activeOutlet: CampusRestaurant =
    CAMPUS_RESTAURANTS.find((r) => r.id === (session?.restaurantId || selectedOutletId)) ||
    availableOutlets[0];

  const handleCreateGroup = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    const groupId = generateGroupCode();
    const outlet = CAMPUS_RESTAURANTS.find((r) => r.id === selectedOutletId) || availableOutlets[0];
    const cleanHost = hostName.trim() || 'Student Host';

    if (user && user.emailVerified) {
      const groupPath = `group_orders/${groupId}`;
      try {
        await setDoc(doc(db, 'group_orders', groupId), {
          groupId,
          hostUid: user.uid,
          hostName: cleanHost.slice(0, 100),
          college: selectedCollege.slice(0, 120),
          restaurantId: outlet.id,
          restaurantName: outlet.name,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setIsFirestoreBacked(true);
        setSession({
          groupId,
          hostName: cleanHost,
          college: selectedCollege,
          restaurantId: outlet.id,
          restaurantName: outlet.name,
          status: 'open',
        });
        setItems([]);
        setStatusMessage(`Group order ${groupId} created and synced live.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, groupPath);
      }
    } else {
      setIsFirestoreBacked(false);
      setSession({
        groupId,
        hostName: cleanHost,
        college: selectedCollege,
        restaurantId: outlet.id,
        restaurantName: outlet.name,
        status: 'open',
      });
      setItems([
        {
          itemId: 'sim-1',
          addedByUid: 'sim-host',
          memberName: cleanHost,
          menuItemId: outlet.menu[0].id,
          itemName: outlet.menu[0].name,
          unitPrice: outlet.menu[0].price,
          quantity: 1,
        },
      ]);
      setStatusMessage(`Simulated group session ${groupId} ready. Sign in with Google for live multi-device sync.`);
    }
  };

  const handleJoinGroup = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    const code = joinCodeInput.trim().toUpperCase();
    if (!code || !/^[a-zA-Z0-9_-]{4,64}$/.test(code)) {
      setErrorMessage('Enter a valid group invite code (e.g., SCC-4829AB).');
      return;
    }

    if (user) {
      try {
        const snap = await getDoc(doc(db, 'group_orders', code));
        if (!snap.exists()) {
          setErrorMessage(`No active Firestore group found for code ${code}. You can create a new group instead.`);
          return;
        }
        const data = snap.data();
        setIsFirestoreBacked(true);
        setSession({
          groupId: data.groupId,
          hostName: data.hostName,
          college: data.college,
          restaurantId: data.restaurantId,
          restaurantName: data.restaurantName,
          status: data.status,
        });
        setStatusMessage(`Joined live group ${code} at ${data.restaurantName}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `group_orders/${code}`);
      }
    } else {
      const outlet = availableOutlets[0];
      setIsFirestoreBacked(false);
      setSession({
        groupId: code,
        hostName: 'Ananya (Host)',
        college: selectedCollege,
        restaurantId: outlet.id,
        restaurantName: outlet.name,
        status: 'open',
      });
      setItems([
        {
          itemId: 'sim-join-1',
          addedByUid: 'sim-ananya',
          memberName: 'Ananya (Host)',
          menuItemId: outlet.menu[0].id,
          itemName: outlet.menu[0].name,
          unitPrice: outlet.menu[0].price,
          quantity: 1,
        },
      ]);
      setStatusMessage(`Joined simulated group session ${code}.`);
    }
  };

  const handleAddItemForMember = async (menuItem: MenuItem, memberOverride?: string) => {
    if (!session || session.status === 'placed') return;
    const memberName = (memberOverride || activeMemberName || 'Student').trim().slice(0, 80);
    const itemId = `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    if (isFirestoreBacked && user && user.emailVerified) {
      const itemPath = `group_orders/${session.groupId}/items/${itemId}`;
      try {
        await setDoc(doc(db, 'group_orders', session.groupId, 'items', itemId), {
          itemId,
          addedByUid: user.uid,
          memberName,
          menuItemId: menuItem.id,
          itemName: menuItem.name,
          unitPrice: menuItem.price,
          quantity: 1,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, itemPath);
      }
    } else {
      setItems((prev) => [
        ...prev,
        {
          itemId,
          addedByUid: 'sim-member',
          memberName,
          menuItemId: menuItem.id,
          itemName: menuItem.name,
          unitPrice: menuItem.price,
          quantity: 1,
        },
      ]);
    }
  };

  const handleSimulatePeerJoin = async () => {
    if (!session || session.status === 'placed') return;
    const samplePeers = ['Rohan (Hostel C)', 'Meera (CSE-2)', 'Vikram (ECE)', 'Diya (Library)'];
    const randomPeer = samplePeers[Math.floor(Math.random() * samplePeers.length)];
    const randomMenu = activeOutlet.menu[Math.floor(Math.random() * activeOutlet.menu.length)];
    await handleAddItemForMember(randomMenu, randomPeer);
    setStatusMessage(`${randomPeer} added ${randomMenu.name} to the group basket.`);
  };

  const handlePlaceCombinedOrder = async () => {
    if (!session || items.length === 0) return;
    const totalAmount = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const itemCount = items.reduce((s, i) => s + i.quantity, 0);

    if (isFirestoreBacked && user && user.emailVerified) {
      try {
        await updateDoc(doc(db, 'group_orders', session.groupId), {
          status: 'placed',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `group_orders/${session.groupId}`);
      }
    } else {
      setSession({ ...session, status: 'placed' });
    }
    onOrderPlaced({
      restaurantName: `${session.restaurantName} (Group · ${session.groupId})`,
      totalAmount,
      itemCount,
    });
  };

  const shareUrl = session
    ? `${window.location.origin}${window.location.pathname}?group=${session.groupId}`
    : '';

  const handleCopyInvite = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(true);
    }
  };

  const membersMap = new Map<string, GroupMemberItem[]>();
  items.forEach((it) => {
    const existing = membersMap.get(it.memberName) || [];
    existing.push(it);
    membersMap.set(it.memberName, existing);
  });
  const memberList = Array.from(membersMap.entries());
  const groupTotal = items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);

  return (
    <div className="space-y-8">
      {!session ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-slate-200 rounded-2xl p-6 bg-white space-y-5">
            <div>
              <p className="text-xs font-semibold text-[#FC8019] uppercase tracking-wider">
                Host a Hostel or Study Group Order
              </p>
              <h3 className="text-xl font-bold text-[#1C1E26] mt-1">
                Create New Group Order
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                Pick one campus outlet, generate a shareable link, and let friends add their meals to one combined basket.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Host Student Name
                </label>
                <input
                  type="text"
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  maxLength={100}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#FC8019]"
                  placeholder="Enter your name"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Campus Restaurant
                </label>
                <select
                  value={selectedOutletId}
                  onChange={(e) => setSelectedOutletId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-[#FC8019]"
                >
                  {availableOutlets.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name} — {outlet.cuisine}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleCreateGroup}
                className="w-full py-3 px-5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                Create Group &amp; Generate Invite Link
              </button>
            </div>
          </div>

          <div className="border border-slate-200 rounded-2xl p-6 bg-slate-50/70 space-y-5">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Have an Invite Code?
              </p>
              <h3 className="text-xl font-bold text-[#1C1E26] mt-1">
                Join Existing Group Order
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                Paste a friend&apos;s group code (for example <span className="font-mono">SCC-4829AB</span>) to add your items to their order.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Group Invitation Code
                </label>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder="e.g. SCC-DEMO26"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-mono uppercase focus:outline-none focus:border-[#FC8019]"
                />
              </div>

              <button
                type="button"
                onClick={handleJoinGroup}
                className="w-full py-3 px-5 rounded-xl bg-[#1C1E26] hover:bg-slate-800 text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                Join Group Session
              </button>

              {errorMessage && (
                <p className="text-xs text-red-600 font-medium">{errorMessage}</p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="border border-slate-200 rounded-2xl p-6 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-[#FC8019]">Group {session.groupId}</span>
                <span aria-hidden="true">·</span>
                <span>Host: {session.hostName}</span>
                <span aria-hidden="true">·</span>
                <span>{session.status === 'open' ? 'Open for Items' : 'Demo Order Placed'}</span>
              </div>
              <h3 className="text-xl font-bold text-[#1C1E26]">{session.restaurantName}</h3>
              <p className="text-xs text-slate-500">{session.college}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#1C1E26] cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}
              </button>

              {session.status === 'open' && (
                <button
                  type="button"
                  onClick={handleSimulatePeerJoin}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#FC8019] text-[#FC8019] hover:bg-[#FFF5EC] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Simulate Classmate Joining
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSession(null);
                  setItems([]);
                  setStatusMessage(null);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                Leave Group
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 overflow-x-auto">
            <Link2 className="w-4 h-4 text-[#FC8019] shrink-0" />
            <span className="font-mono truncate">{shareUrl}</span>
          </div>

          {statusMessage && (
            <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5">
              {statusMessage}
            </p>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 border border-slate-200 rounded-2xl p-6 bg-white space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-base font-bold text-[#1C1E26]">Add Your Food Items</h4>
                  <p className="text-xs text-slate-500">
                    Switch participant name to demonstrate multiple students ordering together.
                  </p>
                </div>
                <input
                  type="text"
                  value={activeMemberName}
                  onChange={(e) => setActiveMemberName(e.target.value)}
                  maxLength={80}
                  aria-label="Active group member name"
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium w-44 focus:outline-none focus:border-[#FC8019]"
                  placeholder="Your name"
                />
              </div>

              <div className="divide-y divide-slate-100">
                {activeOutlet.menu.map((menuItem) => (
                  <div key={menuItem.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <FoodImage
                        src={menuItem.image}
                        alt={menuItem.name}
                        className="w-16 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1C1E26] truncate">
                          {menuItem.name}
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums">
                          ₹{menuItem.price} · {menuItem.prepTime}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={session.status === 'placed'}
                      onClick={() => handleAddItemForMember(menuItem)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FFF5EC] hover:bg-[#FC8019] text-[#FC8019] hover:text-white border border-[#FC8019]/30 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add for {activeMemberName.split(' ')[0] || 'Me'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-200 rounded-2xl p-6 bg-slate-50/70 space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#FC8019]" />
                  <h4 className="text-base font-bold text-[#1C1E26]">
                    Group Members ({memberList.length})
                  </h4>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {items.length} item{items.length === 1 ? '' : 's'}
                </span>
              </div>

              {memberList.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl bg-white">
                  No items added yet. Add an item or click &ldquo;Simulate Classmate Joining&rdquo;.
                </p>
              ) : (
                <div className="space-y-3">
                  {memberList.map(([memberName, memberItems]) => {
                    const memberSubtotal = memberItems.reduce(
                      (s, it) => s + it.unitPrice * it.quantity,
                      0
                    );
                    return (
                      <div
                        key={memberName}
                        className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-[#1C1E26]">
                          <span>{memberName}</span>
                          <span className="font-mono tabular-nums">₹{memberSubtotal}</span>
                        </div>
                        <ul className="space-y-1">
                          {memberItems.map((it) => (
                            <li
                              key={it.itemId}
                              className="flex items-center justify-between text-xs text-slate-600"
                            >
                              <span className="truncate pr-2">
                                {it.quantity}× {it.itemName}
                              </span>
                              <span className="font-mono tabular-nums shrink-0">
                                ₹{it.unitPrice * it.quantity}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between text-base font-bold text-[#1C1E26]">
                  <span>Combined Group Total</span>
                  <span className="font-mono tabular-nums">₹{groupTotal}</span>
                </div>
                <button
                  type="button"
                  disabled={items.length === 0 || session.status === 'placed'}
                  onClick={handlePlaceCombinedOrder}
                  className="w-full py-3 px-4 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {session.status === 'placed'
                    ? 'Demo Group Order Sent to Tracker'
                    : 'Place Combined Demo Order'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
