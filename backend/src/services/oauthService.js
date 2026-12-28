const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/userModel");
const messages = require("../constants/messages");

const API_URL = () => process.env.API_URL || "http://localhost:5000";
const FRONTEND_URL = () => process.env.FRONTEND_URL || "http://localhost:5173";

// v19.0 expired 2026-05-21; v26.0 is the current Graph API version.
const GRAPH_VERSION = "v26.0";

const providers = {
  google: {
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
    clientId: () => process.env.GOOGLE_CLIENT_ID,
    clientSecret: () => process.env.GOOGLE_CLIENT_SECRET,
    async profile(accessToken) {
      const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error(messages.oauth.profileRequestFailed("Google"));
      const data = await res.json();
      return {
        id: data.sub,
        name: data.name,
        email: data.email,
        picture: data.picture,
        emailVerified: data.email_verified === true,
      };
    },
  },
  facebook: {
    authUrl: `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`,
    tokenUrl: `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`,
    scope: "email",
    clientId: () => process.env.FACEBOOK_APP_ID,
    clientSecret: () => process.env.FACEBOOK_APP_SECRET,
    async profile(accessToken) {
      const res = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me?fields=id,name,email,picture.type(large)&access_token=${accessToken}`,
      );
      if (!res.ok) throw new Error(messages.oauth.profileRequestFailed("Facebook"));
      const data = await res.json();
      // Facebook exposes no email_verified equivalent. Mitigations in signIn:
      // a profile id is required, local-password accounts are refused, and
      // admins are blocked.
      return {
        id: data.id,
        name: data.name,
        email: data.email,
        picture: data.picture?.data?.url,
      };
    },
  },
};

const isConfigured = (provider) => {
  const p = providers[provider];
  return Boolean(p && p.clientId() && p.clientSecret());
};

const redirectUri = (provider) =>
  `${API_URL()}/user/auth/${provider}/callback`;

const buildAuthUrl = (provider) => {
  const p = providers[provider];
  const params = new URLSearchParams({
    client_id: p.clientId(),
    redirect_uri: redirectUri(provider),
    response_type: "code",
    scope: p.scope,
    state: crypto.randomBytes(16).toString("hex"),
  });

  if (provider === "google") params.set("access_type", "offline");
  if (provider === "google") params.set("prompt", "select_account");

  return { url: `${p.authUrl}?${params}`, state: params.get("state") };
};

const exchangeCode = async (provider, code) => {
  const p = providers[provider];
  const params = new URLSearchParams({
    client_id: p.clientId(),
    client_secret: p.clientSecret(),
    redirect_uri: redirectUri(provider),
    code,
    grant_type: "authorization_code",
  });

  // Google's token endpoint rejects GET (404); POST form body works for both providers.
  const res = await fetch(p.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
  });
  const data = await res.json();
  if (!res.ok || !data.access_token)
    throw new Error(
      data.error_description || data.error?.message || data.error || messages.oauth.tokenExchangeFailed,
    );

  return data.access_token;
};

const signIn = async (provider, accessToken) => {
  const info = await providers[provider].profile(accessToken);
  if (!String(info.id ?? "").trim())
    throw new Error(messages.oauth.missingProfileId(provider));
  if (provider === "google" && info.emailVerified !== true)
    throw new Error(messages.oauth.emailNotVerified);
  if (!info.email) throw new Error(messages.oauth.noEmail);

  let user = await User.findOne({
    $or: [
      { provider, providerId: info.id },
      { linkedProviders: { $elemMatch: { provider, providerId: info.id } } },
    ],
  });

  if (!user) {
    const byEmail = await User.findOne({ email: info.email });
    if (byEmail?.role === "admin") throw new Error(messages.oauth.adminBlocked);
    if (byEmail?.provider === "local" && byEmail.passwordHash) {
      throw new Error(messages.oauth.localAccount);
    }
    user = byEmail;
  }

  if (user) {
    if (user.role === "admin") throw new Error(messages.oauth.adminBlocked);
    if (user.isBlocked) throw new Error(messages.auth.accountBlockedSupport);
    const links = user.linkedProviders || [];
    const existing = links.find((link) => link.provider === provider);
    const primaryId = user.provider === provider ? user.providerId : null;
    const linkedId = existing?.providerId || primaryId;
    if (linkedId && linkedId !== info.id) {
      throw new Error(messages.oauth.linkedElsewhere(provider));
    }
    // Keep a local primary and any earlier provider as-is so password login
    // and the original OAuth link keep working; links accumulate instead.
    if (!existing) {
      user.linkedProviders.push({ provider, providerId: info.id });
    }
    user.emailVerified = true;
    if (!user.name && info.name) user.name = info.name;
    // a photo the user uploaded always wins over the provider's
    if (!user.avatar?.url && info.picture) user.avatar = { url: info.picture };
    await user.save();
  } else {
    const random = crypto.randomBytes(24).toString("hex");
    user = await User.create({
      name: info.name || info.email.split("@")[0],
      email: info.email,
      phone: null,
      passwordHash: await bcrypt.hash(random, 10),
      provider,
      providerId: info.id,
      linkedProviders: [{ provider, providerId: info.id }],
      emailVerified: true,
      avatar: info.picture ? { url: info.picture } : undefined,
    });
  }

  return {
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar?.url || null,
    },
  };
};

module.exports = {
  isConfigured,
  buildAuthUrl,
  exchangeCode,
  signIn,
  FRONTEND_URL,
};
