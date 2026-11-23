import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { MenuItem } from '../data/campusData';

export interface CartEntry {
  item: MenuItem;
  restaurantId: string;
  restaurantName: string;
  quantity: number;
}

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartEntry[];
  fulfillmentMode: 'Campus Pickup' | 'Campus Delivery';
  onChangeFulfillment: (mode: 'Campus Pickup' | 'Campus Delivery') => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
  onPlaceDemoOrder: () => void;
  selectedCollege: string;
  submitting: boolean;
}

export function CartDrawer({
  isOpen,
  onClose,
  items,
  fulfillmentMode,
  onChangeFulfillment,
  onUpdateQty,
  onRemoveItem,
  onPlaceDemoOrder,
  selectedCollege,
  submitting,
}: CartDrawerProps) {
  if (!isOpen) return null;

  const subtotal = items.reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0);
  const deliveryFee = items.length === 0 || fulfillmentMode === 'Campus Pickup' ? 0 : 12;
  const studentSavings = items.length > 0 ? Math.min(15, Math.round(subtotal * 0.05)) : 0;
  const total = Math.max(0, subtotal + deliveryFee - studentSavings);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45">
      <div className="w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#FC8019]" />
            <div>
              <h3 className="text-base font-bold text-[#1C1E26]">Campus Cart</h3>
              <p className="text-xs text-slate-500 truncate max-w-[230px]">{selectedCollege}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
              Order Preference
            </p>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              {(['Campus Pickup', 'Campus Delivery'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeFulfillment(mode)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    fulfillmentMode === mode
                      ? 'bg-white text-[#1C1E26] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              {fulfillmentMode === 'Campus Pickup'
                ? 'Zero delivery fee · Collect directly at the outlet express counter.'
                : 'Flat ₹12 runner fee · Delivered to hostel block or library plaza.'}
            </p>
          </div>

          {items.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-2xl px-4">
              <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">Your campus cart is empty</p>
              <p className="text-xs text-slate-500 mt-1">
                Browse campus outlets or student combos to add items for prototype testing.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
              {items.map((entry) => (
                <div key={entry.item.id} className="p-4 flex items-start justify-between gap-3 bg-white">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-500 truncate">{entry.restaurantName}</p>
                    <p className="text-sm font-semibold text-[#1C1E26] mt-0.5">
                      {entry.item.name}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                      ₹{entry.item.price} × {entry.quantity} = ₹{entry.item.price * entry.quantity}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.item.id, -1)}
                        aria-label={`Decrease ${entry.item.name} quantity`}
                        className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2 text-xs font-mono font-semibold tabular-nums">
                        {entry.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.item.id, 1)}
                        aria-label={`Increase ${entry.item.name} quantity`}
                        className="p-1.5 text-[#FC8019] hover:text-[#E86C09] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(entry.item.id)}
                      aria-label={`Remove ${entry.item.name}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {items.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Item Subtotal</span>
                <span className="font-mono tabular-nums">₹{subtotal}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{fulfillmentMode === 'Campus Pickup' ? 'Campus Pickup Fee' : 'Campus Runner Fee'}</span>
                <span className="font-mono tabular-nums">
                  {deliveryFee === 0 ? '₹0' : `₹${deliveryFee}`}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Student Connect Prototype Discount</span>
                <span className="font-mono tabular-nums">-₹{studentSavings}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-[#1C1E26]">
                <span>Total Amount</span>
                <span className="font-mono tabular-nums">₹{total}</span>
              </div>
            </div>
          )}
        </div>

        <div className="p-6 border-t border-slate-200 bg-white space-y-3">
          <p className="text-xs text-slate-500 text-center">
            Demonstration checkout only. No real payments or financial transactions are processed.
          </p>
          <button
            type="button"
            disabled={items.length === 0 || submitting}
            onClick={onPlaceDemoOrder}
            className="w-full py-3 px-5 rounded-xl bg-[#FC8019] hover:bg-[#E86C09] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm transition-colors cursor-pointer"
          >
            {submitting
              ? 'Creating Demo Order...'
              : items.length === 0
                ? 'Add Items to Place Demo Order'
                : `Place Demo Order · ₹${total}`}
          </button>
        </div>
      </div>
    </div>
  );
}
