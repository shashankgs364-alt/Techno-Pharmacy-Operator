import type { Timestamp } from 'firebase/firestore';

export const OWNER_ADMIN_EMAIL = 'shashankgs364@gmail.com';

export const VALIDATION_LIMITS = {
  SKU_MAX: 64,
  NAME_MAX: 160,
  BRAND_MAX: 120,
  COMPOSITION_MAX: 500,
  GENERIC_NAME_MAX: 200,
  CATEGORY_MAX: 80,
  DESCRIPTION_MAX: 2000,
  DOSAGE_MAX: 200,
  MANUFACTURER_MAX: 160,
  PRICE_MAX: 1000000,
  MRP_MAX: 1000000,
  STOCK_MAX: 1000000,
  SEARCH_TOKENS_MAX: 50,
  IMAGE_URL_MAX: 200000,
  STAFF_NAME_MAX: 100,
  RIDER_NAME_MAX: 120,
  RIDER_PHONE_MAX: 24,
  VEHICLE_NUMBER_MAX: 40,
  REJECTION_REASON_MAX: 500,
  EMAIL_REGEX: /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/,
} as const;

export const PRODUCT_CATEGORIES = [
  'Medicines',
  'Baby Care',
  'Personal Care',
  'Women Care',
  'Health & Nutrition',
  'OTC',
  'Vitamins & Supplements',
  'Diabetic Care',
  'Household',
  'Ayurvedic',
  'Devices',
  'Combo Packs',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const ORDER_STATUS_STEPS = [
  'Order Placed',
  'Prescription Verified',
  'Packed',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
] as const;

export type CanonicalOrderStatus = (typeof ORDER_STATUS_STEPS)[number];

export type OperatorRole = 'admin' | 'staff';

export interface Product {
  id: string;
  sku: string;
  name: string;
  nameLower: string;
  brand: string;
  composition: string;
  genericName: string;
  category: ProductCategory | string;
  description: string;
  dosage: string;
  manufacturer: string;
  price: number;
  mrp: number;
  stock: number;
  requiresPrescription: boolean;
  imageUrl: string;
  active: boolean;
  isSample: boolean;
  searchTokens: string[];
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface ProductFormValues {
  sku: string;
  name: string;
  brand: string;
  composition: string;
  genericName: string;
  category: string;
  description: string;
  dosage: string;
  manufacturer: string;
  price: string;
  mrp: string;
  stock: string;
  requiresPrescription: boolean;
  imageUrl: string;
  active: boolean;
  isSample: boolean;
}

export interface OrderItem {
  productId?: string;
  name: string;
  brand?: string;
  dosage?: string;
  price: number;
  mrp?: number;
  quantity: number;
  imageUrl?: string;
  requiresPrescription?: boolean;
}

export type PrescriptionStatus = 'not_required' | 'pending' | 'approved' | 'rejected';

export interface Order {
  id: string;
  userId: string;
  orderNumber?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  customerEmail?: string;
  items: OrderItem[];
  subtotal?: number;
  deliveryFee?: number;
  discount?: number;
  totalAmount: number;
  paymentMethod?: string;
  paymentStatus?: string;
  notes?: string;
  requiresPrescription: boolean;
  prescriptionUrl?: string;
  prescriptionStatus: PrescriptionStatus;
  prescriptionRejectionReason?: string;
  prescriptionReviewedBy?: string;
  prescriptionReviewedAt?: Timestamp | Date | null;
  status: string;
  canonicalStatus: CanonicalOrderStatus;
  packedBy?: string;
  packedAt?: Timestamp | Date | null;
  riderId?: string;
  riderName?: string;
  riderPhone?: string;
  deliveredAt?: Timestamp | Date | null;
  cashCollected?: number | boolean | null;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
  raw: Record<string, unknown>;
}

export interface Rider {
  id: string; // normalized lowercase email
  email: string;
  name: string;
  phone: string;
  vehicleNumber: string;
  active: boolean;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export interface StaffMember {
  id: string;
  email: string;
  name?: string;
  role: OperatorRole;
  active: boolean;
  addedBy: string;
  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
}

export function normalizeOrderStatus(rawStatus: unknown): CanonicalOrderStatus {
  const s = String(rawStatus ?? 'Order Placed').trim().toLowerCase();
  if (s === 'prescription verified' || s === 'prescription_verified' || s === 'confirmed' || s === 'rx_approved') {
    return 'Prescription Verified';
  }
  if (s === 'packed' || s === 'ready_for_pickup' || s === 'ready') {
    return 'Packed';
  }
  if (s === 'out for delivery' || s === 'out_for_delivery' || s === 'dispatched' || s === 'shipped' || s === 'picked_up' || s === 'in_transit') {
    return 'Out for Delivery';
  }
  if (s === 'delivered' || s === 'completed') {
    return 'Delivered';
  }
  if (s === 'cancelled' || s === 'canceled' || s === 'rejected') {
    return 'Cancelled';
  }
  return 'Order Placed';
}

export function buildSearchTokens(name: string, brand: string): string[] {
  const combined = `${name} ${brand}`.toLowerCase();
  const words = combined
    .split(/[\s,./()\-_+]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    if (!seen.has(w)) {
      seen.add(w);
      unique.push(w);
      if (unique.length >= VALIDATION_LIMITS.SEARCH_TOKENS_MAX) break;
    }
  }
  return unique;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatFirestoreDate(val: unknown): string {
  if (!val) return 'Just now';
  let date: Date | null = null;
  if (val instanceof Date) {
    date = val;
  } else if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    date = (val as { toDate: () => Date }).toDate();
  } else if (typeof val === 'number' || typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return 'Just now';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatAddressValue(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const parts = [
      obj.line1 ?? obj.street ?? obj.addressLine1 ?? obj.flat,
      obj.line2 ?? obj.area ?? obj.addressLine2 ?? obj.locality,
      obj.landmark,
      obj.city,
      obj.state,
      obj.pincode ?? obj.postalCode ?? obj.zip,
    ]
      .filter((p) => typeof p === 'string' || typeof p === 'number')
      .map((p) => String(p).trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
  }
  return '';
}

export function normalizeProduct(id: string, raw: Record<string, unknown>): Product {
  const name = String(raw.name ?? 'Unnamed Product');
  const brand = String(raw.brand ?? '');
  const price = Number(raw.price ?? 0);
  const mrp = Number(raw.mrp ?? price);
  const stock = Number(raw.stock ?? 0);
  const rawCategory = String(raw.category ?? 'Medicines');
  const tokens = Array.isArray(raw.searchTokens)
    ? raw.searchTokens.map((t) => String(t).toLowerCase()).filter(Boolean)
    : buildSearchTokens(name, brand);

  return {
    id: String(raw.id ?? id),
    sku: String(raw.sku ?? ''),
    name,
    nameLower: String(raw.nameLower ?? name.toLowerCase()),
    brand,
    composition: String(raw.composition ?? ''),
    genericName: String(raw.genericName ?? ''),
    category: rawCategory,
    description: String(raw.description ?? ''),
    dosage: String(raw.dosage ?? ''),
    manufacturer: String(raw.manufacturer ?? ''),
    price: Number.isFinite(price) ? price : 0,
    mrp: Number.isFinite(mrp) ? mrp : 0,
    stock: Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0,
    requiresPrescription: Boolean(
      raw.requiresPrescription ?? raw.prescriptionRequired ?? false
    ),
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
    active: raw.active !== undefined ? Boolean(raw.active) : true,
    isSample: Boolean(raw.isSample ?? false),
    searchTokens: tokens,
    createdAt: (raw.createdAt as Timestamp | Date | undefined) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | Date | undefined) ?? null,
  };
}

export function normalizeOrder(id: string, raw: Record<string, unknown>): Order {
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items: OrderItem[] = rawItems.map((entry: unknown) => {
    const item = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    return {
      productId:
        typeof item.productId === 'string'
          ? item.productId
          : typeof item.id === 'string'
          ? item.id
          : undefined,
      name: String(item.name ?? item.productName ?? item.title ?? 'Medicine Item'),
      brand: typeof item.brand === 'string' ? item.brand : undefined,
      dosage: typeof item.dosage === 'string' ? item.dosage : undefined,
      price: Number(item.price ?? item.unitPrice ?? 0) || 0,
      mrp: item.mrp !== undefined ? Number(item.mrp) : undefined,
      quantity: Math.max(1, Number(item.quantity ?? item.qty ?? 1) || 1),
      imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : undefined,
      requiresPrescription: Boolean(
        item.requiresPrescription ?? item.prescriptionRequired ?? false
      ),
    };
  });

  const addressObj =
    (raw.deliveryAddress && typeof raw.deliveryAddress === 'object'
      ? (raw.deliveryAddress as Record<string, unknown>)
      : raw.shippingAddress && typeof raw.shippingAddress === 'object'
      ? (raw.shippingAddress as Record<string, unknown>)
      : raw.address && typeof raw.address === 'object'
      ? (raw.address as Record<string, unknown>)
      : null);

  const customerName = String(
    raw.customerName ??
      raw.name ??
      raw.userName ??
      raw.fullName ??
      addressObj?.name ??
      addressObj?.fullName ??
      'Customer'
  );

  const customerPhone = String(
    raw.customerPhone ??
      raw.phone ??
      raw.phoneNumber ??
      raw.mobile ??
      addressObj?.phone ??
      addressObj?.phoneNumber ??
      ''
  );

  const customerAddress =
    formatAddressValue(raw.customerAddress) ||
    formatAddressValue(raw.deliveryAddress) ||
    formatAddressValue(raw.shippingAddress) ||
    formatAddressValue(raw.address);

  const prescriptionUrl =
    typeof raw.prescriptionUrl === 'string' && raw.prescriptionUrl.trim()
      ? raw.prescriptionUrl
      : typeof raw.prescriptionImageUrl === 'string' && raw.prescriptionImageUrl.trim()
      ? raw.prescriptionImageUrl
      : typeof raw.prescriptionPhotoUrl === 'string' && raw.prescriptionPhotoUrl.trim()
      ? raw.prescriptionPhotoUrl
      : typeof raw.rxUrl === 'string' && raw.rxUrl.trim()
      ? raw.rxUrl
      : Array.isArray(raw.prescriptionUrls) && typeof raw.prescriptionUrls[0] === 'string'
      ? String(raw.prescriptionUrls[0])
      : undefined;

  const hasRxItem = items.some((i) => i.requiresPrescription);
  const requiresPrescription = Boolean(
    raw.requiresPrescription ?? raw.prescriptionRequired ?? (Boolean(prescriptionUrl) || hasRxItem)
  );

  const rawRxStatus = String(raw.prescriptionStatus ?? '').toLowerCase();
  let prescriptionStatus: PrescriptionStatus = 'not_required';
  if (
    rawRxStatus === 'approved' ||
    rawRxStatus === 'rejected' ||
    rawRxStatus === 'pending' ||
    rawRxStatus === 'not_required'
  ) {
    prescriptionStatus = rawRxStatus;
  } else if (requiresPrescription || prescriptionUrl) {
    prescriptionStatus = 'pending';
  }

  const rawStatus = String(raw.status ?? 'Order Placed').trim();
  const canonicalStatus = normalizeOrderStatus(rawStatus);
  const computedTotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalAmount =
    Number(raw.totalAmount ?? raw.grandTotal ?? raw.total ?? raw.amount ?? computedTotal) ||
    computedTotal;

  let cashCollected: number | boolean | null = null;
  if (typeof raw.cashCollected === 'boolean') {
    cashCollected = raw.cashCollected;
  } else if (typeof raw.cashCollected === 'number' && Number.isFinite(raw.cashCollected)) {
    cashCollected = raw.cashCollected;
  }

  return {
    id,
    userId: String(raw.userId ?? raw.customerId ?? raw.uid ?? ''),
    orderNumber: typeof raw.orderNumber === 'string' ? raw.orderNumber : undefined,
    customerName,
    customerPhone,
    customerAddress,
    customerEmail:
      typeof raw.customerEmail === 'string'
        ? raw.customerEmail
        : typeof raw.email === 'string'
        ? raw.email
        : typeof raw.userEmail === 'string'
        ? raw.userEmail
        : undefined,
    items,
    subtotal: raw.subtotal !== undefined ? Number(raw.subtotal) : undefined,
    deliveryFee: raw.deliveryFee !== undefined ? Number(raw.deliveryFee) : undefined,
    discount: raw.discount !== undefined ? Number(raw.discount) : undefined,
    totalAmount,
    paymentMethod: typeof raw.paymentMethod === 'string' ? raw.paymentMethod : undefined,
    paymentStatus: typeof raw.paymentStatus === 'string' ? raw.paymentStatus : undefined,
    notes:
      typeof raw.notes === 'string'
        ? raw.notes
        : typeof raw.deliveryInstructions === 'string'
        ? raw.deliveryInstructions
        : undefined,
    requiresPrescription,
    prescriptionUrl,
    prescriptionStatus,
    prescriptionRejectionReason:
      typeof raw.prescriptionRejectionReason === 'string'
        ? raw.prescriptionRejectionReason
        : undefined,
    prescriptionReviewedBy:
      typeof raw.prescriptionReviewedBy === 'string'
        ? raw.prescriptionReviewedBy
        : undefined,
    prescriptionReviewedAt:
      (raw.prescriptionReviewedAt as Timestamp | Date | undefined) ?? null,
    status: rawStatus,
    canonicalStatus,
    packedBy: typeof raw.packedBy === 'string' ? raw.packedBy : undefined,
    packedAt: (raw.packedAt as Timestamp | Date | undefined) ?? null,
    riderId: typeof raw.riderId === 'string' && raw.riderId.trim() ? raw.riderId : undefined,
    riderName: typeof raw.riderName === 'string' && raw.riderName.trim() ? raw.riderName : undefined,
    riderPhone: typeof raw.riderPhone === 'string' && raw.riderPhone.trim() ? raw.riderPhone : undefined,
    deliveredAt: (raw.deliveredAt as Timestamp | Date | undefined) ?? null,
    cashCollected,
    createdAt: (raw.createdAt as Timestamp | Date | undefined) ?? null,
    updatedAt: (raw.updatedAt as Timestamp | Date | undefined) ?? null,
    raw,
  };
}
