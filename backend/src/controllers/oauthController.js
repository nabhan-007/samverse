const oauthService = require("../services/oauthService");
const tokenService = require("../services/tokenService");
const OauthCode = require("../models/oauthCodeModel");
const User = require("../models/userModel");
const cookies = require("../utils/authCookies");
const { newRefreshToken, hashToken } = require("../utils/token");

const STATE_COOKIE = "oauth_state";
const CODE_TTL_MS = 2 * 60 * 1000;

const start = (provider) => (req, res) => {
  if (!oauthService.isConfigured(provider)) {
    return res.status(503).json({
      success: false,
      message: `${provider} sign-in is not configured yet`,
    });
  }

  const { url, state } = oauthService.buildAuthUrl(provider);
  res.cookie(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 20 * 60 * 1000,
  });
  res.redirect(url);
};

const callback = (provider) => async (req, res, next) => {
  const fail = (message) =>
    res.redirect(
      `${oauthService.FRONTEND_URL()}/auth/callback?error=${encodeURIComponent(message)}`,
    );

  try {
    const { code, state, error } = req.query;
    if (error) return fail("Sign-in was cancelled");
    if (!code) return fail("No authorisation code returned");

    if (!state || state !== cookies.readCookie(req, STATE_COOKIE))
      return fail("Sign-in expired. Try again.");

    res.clearCookie(STATE_COOKIE);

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
      `${oauthService.FRONTEND_URL()}/auth/callback?code=${encodeURIComponent(raw)}`,
    );
  } catch (err) {
    console.error(`[oauth:${provider}]`, err.cause || err);
    fail(err.message || "Sign-in failed");
  }
};

const exchange = async (req, res, next) => {
  try {
    const raw = req.body?.code;
    if (!raw || typeof raw !== "string")
      return res
        .status(401)
        .json({ success: false, message: "Sign in expired. Try again." });

    // usedAt flips in the same atomic update that finds the code, so two
    // parallel exchanges cannot both win.
    const record = await OauthCode.findOneAndUpdate(
      { codeHash: hashToken(raw), usedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!record)
      return res
        .status(401)
        .json({ success: false, message: "Sign in expired. Try again." });

    const user = await User.findById(record.user).select("-passwordHash");
    if (!user)
      return res.status(401).json({ success: false, message: "Sign in again" });
    if (user.isBlocked)
      return res
        .status(403)
        .json({ success: false, message: "Account blocked. Contact support." });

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
