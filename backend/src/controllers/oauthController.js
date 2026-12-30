const oauthService = require("../services/oauthService");
const tokenService = require("../services/tokenService");
const OauthCode = require("../models/oauthCodeModel");
const User = require("../models/userModel");
const cookies = require("../utils/authCookies");
const { newRefreshToken, hashToken } = require("../utils/token");
const {
  FORBIDDEN,
  SERVICE_UNAVAILABLE,
  UNAUTHORIZED,
} = require("../constants/httpStatus");
const messages = require("../constants/messages");

const STATE_COOKIE = "oauth_state";
const NEXT_COOKIE = "oauth_next";
const CODE_TTL_MS = 2 * 60 * 1000;

// Clear-cookie options must match what was set, or browsers keep the old cookie.
const cookieOptions = (withMaxAge = false) => ({
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  ...(withMaxAge ? { maxAge: 20 * 60 * 1000 } : {}),
});

// Only same-origin shopper paths may be carried through the provider redirect.
const safeNext = (raw) => {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "";
  if (raw.startsWith("//") || raw.includes("\\")) return "";
  const path = raw.split(/[?#]/)[0].toLowerCase();
  if (path.startsWith("/admin")) return "";
  return raw;
};

const start = (provider) => (req, res) => {
  if (!oauthService.isConfigured(provider)) {
    return res.status(SERVICE_UNAVAILABLE).json({
      success: false,
      message: messages.oauth.notConfigured(provider),
    });
  }

  const { url, state } = oauthService.buildAuthUrl(provider);
  res.cookie(STATE_COOKIE, state, cookieOptions(true));

  const nextPath = safeNext(req.query.next);
  if (nextPath) {
    res.cookie(NEXT_COOKIE, nextPath, cookieOptions(true));
  } else {
    res.clearCookie(NEXT_COOKIE, cookieOptions());
  }
  res.redirect(url);
};

const callback = (provider) => async (req, res, next) => {
  const nextPath = safeNext(cookies.readCookie(req, NEXT_COOKIE));
  const nextQuery = nextPath ? `&next=${encodeURIComponent(nextPath)}` : "";
  const fail = (message) =>
    res.redirect(
      `${oauthService.FRONTEND_URL()}/auth/callback?error=${encodeURIComponent(message)}${nextQuery}`,
    );

  try {
    const { code, state, error } = req.query;
    if (error) return fail(messages.oauth.cancelled);
    if (!code) return fail(messages.oauth.noCode);

    if (!state || state !== cookies.readCookie(req, STATE_COOKIE))
      return fail(messages.oauth.expired);

    res.clearCookie(STATE_COOKIE, cookieOptions());
    res.clearCookie(NEXT_COOKIE, cookieOptions());

    const accessToken = await oauthService.exchangeCode(provider, code);
    const { user } = await oauthService.signIn(provider, accessToken);

    // The URL can land in history and logs, so it carries a one-time code the
    // SPA swaps for a session. No token ever appears in the redirect.
    const raw = newRefreshToken();
    await OauthCode.create({
      codeHash: hashToken(raw),
      user: user.id,
      expiresAt: new Date(Date.now() + CODE_TTL_MS),
    });

    res.redirect(
      `${oauthService.FRONTEND_URL()}/auth/callback?code=${encodeURIComponent(raw)}${nextQuery}`,
    );
  } catch (err) {
    console.error(`[oauth:${provider}]`, err.cause || err);
    fail(err.message || messages.oauth.failed);
  }
};

const exchange = async (req, res, next) => {
  try {
    const raw = req.body?.code;
    if (!raw || typeof raw !== "string")
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.oauth.sessionExpired });

    // usedAt flips in the same atomic update that finds the code, so two
    // parallel exchanges cannot both win.
    const record = await OauthCode.findOneAndUpdate(
      { codeHash: hashToken(raw), usedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!record)
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.oauth.sessionExpired });

    const user = await User.findById(record.user).select("-passwordHash");
    if (!user)
      return res
        .status(UNAUTHORIZED)
        .json({ success: false, message: messages.auth.signInAgain });
    if (user.isBlocked)
      return res
        .status(FORBIDDEN)
        .json({ success: false, message: messages.auth.accountBlockedSupport });

    const { token, refreshToken } = await tokenService.issue(user);
    cookies.setRefresh(res, "user", refreshToken);
    res.json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar?.url || null,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { start, callback, exchange };
