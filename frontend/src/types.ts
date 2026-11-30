// Typed API contracts for the responses the frontend actually consumes.
//
// Every shape below was derived from the backend controllers and Mongoose
// models (productController, messageController, authController,
// aiController + Product / Message / User schemas) — not guessed. Where a
// field is populated on some endpoints and a plain id string on others,
// the type is the union of both.
//
// These types are checked by `npm run typecheck` (tsc --noEmit) and used
// at the axios call sites through JSDoc annotations. The .jsx call sites
// themselves are NOT typechecked (tsconfig has checkJs: false), so the
// annotations are editor hints, not compiler-enforced — a drift between
// a DTO and the live API is caught by the tests, not by tsc.

export type ProductCategory =
  | 'Mobiles'
  | 'Laptops'
  | 'Audio'
  | 'Accessories'
  | 'Books'
  | 'Cycles'
  | 'Furniture'
  | 'Study Materials'
  | 'Gadgets'
  | 'Electronics'
  | 'Clothes'
  | 'Others';

export type ProductCondition = 'Like New' | 'Excellent' | 'Good' | 'Average';
export type ProductStatus = 'active' | 'sold';
export type UserRole = 'student' | 'seller';

/** A populated user reference: `seller` on listings, `sender`/`receiver` on messages. */
export interface UserSummary {
  _id: string;
  /** Not a server field — the frontend defensively reads `.id` as a fallback for `_id`. */
  id?: string;
  name: string;
  college?: string;
}

/** The logged-in user as returned by /auth/me, login, register and verify-email. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  college: string;
  phone: string;
  role: UserRole;
}

export interface ProductDTO {
  _id: string;
  title: string;
  description: string;
  category: ProductCategory;
  price: number;
  condition: ProductCondition;
  images: string[];
  status: ProductStatus;
  isDemo: boolean;
  /** Populated { _id, name, college } on list / detail / mine; a plain id string on purchase / confirm-sale. */
  seller: string | UserSummary;
  /** Populated { _id, name } on /products/mine only; otherwise an id string or null. */
  purchaseRequestedBy: string | { _id: string; name: string } | null;
  purchaseRequestedAt: string | null;
  purchasedBy: string | null;
  college: string;
  location: string;
  createdAt: string;
  updatedAt: string;
}

/** The populated product inside a message: getMessages includes `seller` (id string), sendMessage does not. */
export interface MessageProductRef {
  _id: string;
  title: string;
  price: number;
  images: string[];
  status: ProductStatus;
  seller?: string;
}

export interface MessageDTO {
  _id: string;
  sender: UserSummary;
  receiver: UserSummary;
  product: MessageProductRef;
  /** Absent when the message is a photo-only message. */
  content?: string;
  /** Absent when the message is text-only. */
  image?: string;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Generic `{ message }` success body (forgot-password, reset-password, logout, delete, block/report acks). */
export interface MessageResponse {
  message: string;
}

export interface MeResponse {
  user: AuthUser;
}

/** Login / register / verify-email: register (OTP sent) has no `user` yet. */
export interface AuthResponse {
  message: string;
  user?: AuthUser;
}

export interface ResetOtpResponse {
  message: string;
  resetToken: string;
}

export interface CsrfTokenResponse {
  token: string;
}

export interface UnreadCountResponse {
  unread: number;
}

export interface BlockedListResponse {
  blocked: string[];
}

export interface BlockResponse {
  blocked: boolean;
  userId: string;
}

export interface ReportResponse {
  message: string;
  report: string;
}

export interface MarkReadResponse {
  marked: number;
}

export interface UploadResponse {
  url: string;
}

export interface SendMessageResponse {
  message: string;
  data: MessageDTO;
}

export interface ProductResponse {
  message: string;
  product: ProductDTO;
}

export interface PriceSuggestionResponse {
  suggestedPrice: number;
  marketRange: string;
  reason: string;
}
