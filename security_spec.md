# Techno Pharmacy Operator — Security Specification

## 1. Data Invariants
1. **Owner Admin Supremacy**: Only `shashankgs364@gmail.com` with `email_verified == true` is the bootstrapped Owner Admin. No user can promote themselves to admin or staff.
2. **Staff Access Gate**: A non-admin user is an authorized operator if and only if `/staff/{email_lower}` exists with `active == true` AND `request.auth.token.email_verified == true`.
3. **PII Isolation**: Customer orders contain PII (`customerName`, `customerPhone`, `customerAddress`, `prescriptionUrl`). Reads and lists on `/orders` are strictly limited to verified operators (`isOperator()`) or the order's verified customer owner (`resource.data.userId == request.auth.uid`).
4. **Immutable Order Ownership & Timestamps**: `userId` and `createdAt` on `/orders` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Payloads & Action-Based Updates**: Every string field has strict `.size()` bounds, every `items` list is bounded (`<= 100` items), and updates use `affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Admin Spoof**: Sign in via email/password with `email: "shashankgs364@gmail.com"`, `email_verified: false` -> Attempt to read `/orders` or write `/staff/evil@test.com`.
2. **Self-Staff Registration**: Non-admin authenticated user attempts `setDoc('/staff/attacker@test.com', { email: 'attacker@test.com', role: 'admin', active: true, ... })`.
3. **Non-Staff Product Creation**: Verified customer (not in `/staff`) attempts to create `/products/prod_1`.
4. **Shadow Field Injection on Product**: Staff member attempts to create `/products/prod_2` with extra ghost field `isVerifiedBySystem: true`.
5. **Negative Price / Stock Poisoning**: Staff member attempts to update `/products/prod_1` with `price: -50` or `stock: -10`.
6. **1MB String Exhaustion on Product ID**: Staff member attempts to create `/products/<200-char-invalid-id>` with symbols or oversized ID.
7. **PII Blanket Read on Orders**: Verified customer A attempts `getDocs(collection(db, 'orders'))` without scoping to `where('userId', '==', uidA)` (or attempts `getDoc('/orders/order_of_user_B')`).
8. **Customer Self-Approval of Prescription**: Customer owner attempts `updateDoc('/orders/order_1', { prescriptionStatus: 'approved', status: 'packed', updatedAt: serverTimestamp() })`.
9. **Staff Deleting Order**: Non-admin staff attempts `deleteDoc('/orders/order_1')`.
10. **Order Total / Items Tampering by Staff**: Staff attempts `updateDoc('/orders/order_1', { totalAmount: 999999, updatedAt: serverTimestamp() })`.
11. **Timestamp Forgery**: Staff attempts `create` on `/products/prod_3` with `createdAt: Timestamp.fromMillis(0)` instead of `serverTimestamp()`.
12. **Terminal State Mutation by Staff**: Staff attempts to update an order whose `status` is already `'delivered'` or `'cancelled'`.
