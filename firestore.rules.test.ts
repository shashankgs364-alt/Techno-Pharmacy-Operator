/**
 * Firestore Security Rules Test Specification (Dirty Dozen Adversarial Suite)
 * Reference specification matching security_spec.md and firestore.rules.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 'DD-01',
    name: 'Unverified Admin Spoof',
    auth: { uid: 'spoof-uid', token: { email: 'shashankgs364@gmail.com', email_verified: false } },
    operation: 'LIST orders',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Self-Staff Registration',
    auth: { uid: 'attacker-uid', token: { email: 'attacker@test.com', email_verified: true } },
    operation: 'CREATE staff/attacker@test.com',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Non-Staff Product Creation',
    auth: { uid: 'customer-uid', token: { email: 'customer@test.com', email_verified: true } },
    operation: 'CREATE products/prod_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection on Product',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'CREATE products/prod_2 with extra field isVerifiedBySystem',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Negative Price / Stock Poisoning',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'UPDATE products/prod_1 with price: -50',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Oversized Invalid Product ID',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'CREATE products/<200-char-invalid-id>',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'PII Blanket Read on Orders by Customer',
    auth: { uid: 'customer-a', token: { email: 'a@test.com', email_verified: true } },
    operation: 'LIST orders without userId == customer-a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Customer Self-Approval of Prescription',
    auth: { uid: 'customer-a', token: { email: 'a@test.com', email_verified: true } },
    operation: 'UPDATE orders/order_1 setting prescriptionStatus: approved',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Staff Deleting Order',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'DELETE orders/order_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Order Total Tampering by Staff',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'UPDATE orders/order_1 modifying totalAmount',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Timestamp Forgery on Product Create',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'CREATE products/prod_3 with forged createdAt',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Terminal State Mutation by Staff',
    auth: { uid: 'staff-uid', token: { email: 'staff@technopharmacy.in', email_verified: true } },
    operation: 'UPDATE orders/delivered_order by non-admin staff',
    expected: 'PERMISSION_DENIED',
  },
] as const;
