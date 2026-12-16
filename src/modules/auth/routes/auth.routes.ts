export const sendOtpThrottle = { default: { limit: 30, ttl: 60_000 } };

export const authRoutes = {
  prefix: "auth",
  bootstrapSuperAdminPath: "bootstrap-super-admin",
  sendOtpPath: "send-otp",
  verifyOtpPath: "verify-otp",
  refreshPath: "refresh",
  logoutPath: "logout",
  logoutAllPath: "logout-all",
  getMePath: "me",
} as const;
